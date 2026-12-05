# SignPak Commons: backend

Express 4 + Node.js 22+ + MongoDB (Mongoose). Cookie-based authentication,
local-by-default media storage, optional Google Drive storage, and a
layered service/repository architecture.

## Run it

```bash
cd backend
npm install
cp .env.example .env      # set local MongoDB URI, JWT secret, and admin password
npm run dev               # http://localhost:5000
npm test                  # unit, integration, and security suites
```

Use Node.js 22+ and a MongoDB instance (local or Atlas). Environment values are
validated while loading the app. The standalone server binds its listener and
initializes MongoDB, selected storage drivers, and the configured admin.
Requests wait for the same shared initialization to finish. In production it runs
as a Docker container (`Dockerfile`) under Coolify behind Traefik on the team's Hostinger
server; Nginx + PM2 on a bare server is the documented alternative. See
[deploy/README.md](../deploy/README.md).

## Architecture

```text
routes -> middlewares -> controllers -> services -> repositories -> models -> MongoDB
```

Dependencies point downward: controllers do not query models, services do not
read `req` or write `res`, and repositories encapsulate persistence without
business rules.

| Folder | Responsibility |
| --- | --- |
| `src/routes/` | Map URLs and methods to controllers and compose route guards. |
| `src/middlewares/` | Auth, roles, Zod validation, uploads, rate limits, origin/access checks, errors. |
| `src/controllers/` | Translate requests to service calls and standard responses. |
| `src/services/` | Business rules and coordination of repositories, storage, and providers. |
| `src/services/storage/` | Local and Google Drive storage implementations. |
| `src/repositories/` | MongoDB queries and persistence operations. |
| `src/models/` | Mongoose schemas, indexes, and JSON serialization. |
| `src/config/` | Validated environment, database connection, and shared constants. |
| `src/docs/openapi.js` | OpenAPI schema for the JSON spec and development Swagger UI. |
| `tests/` | `unit/`, `integration/` and `security/` suites, with shared fixtures in `support/`. |
| `scripts/` | `e2e-server.js` (the API the Playwright suite uses) and `check-coverage.js` (the coverage gate). |

`src/app.js` composes the Express app without binding a port;
`src/services/initialization.js` initializes MongoDB, storage, and the configured
admin idempotently; `server.js` is the entry point (startup warnings, listener, graceful
shutdown on `SIGTERM`/`SIGINT`).

Read the [documentation index](docs/README.md), [API](docs/API.md),
[architecture](docs/ARCHITECTURE.md), [module reference](docs/MODULE-REFERENCE.md),
[setup](docs/setup.md), [design decisions](docs/design-docs/ARCHITECTURE-DECISIONS.md),
and [test-case inventory](docs/TEST-CASES.md).

## Responses

```jsonc
// Success
{ "data": { "id": "...", "title": "..." } }

// Failure
{ "error": { "code": "VALIDATION_ERROR", "message": "Some fields need attention.", "fields": { "email": "Enter a valid email address." } } }
```

Known errors include `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403),
`NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413),
`VALIDATION_ERROR` (422), `TOO_MANY_REQUESTS` (429), and `INTERNAL_ERROR` (500).
Successful deletes return `204` with no body. Responses include an
`X-Request-Id` for log correlation.

## Endpoint overview

All paths are under `/api/v1`.

| Method + path | Access | Notes |
| --- | --- | --- |
| `GET /health` | Public | Reports database readiness. |
| `/auth/*` | Public | Signup, login (5 wrong passwords lock the account for 15 minutes), email verification (code plus the sign-up password), password reset, logout (ends every session of the account), and session. |
| `GET/PATCH/DELETE /users/me` | Authenticated user | Read or update profile; contributors can delete their account after confirming their password. Submitted recordings remain stored. |
| `POST /users/me/password` | Authenticated user | Change the password; every other session ends. |
| `GET /categories`; `POST/PATCH/DELETE /categories/:id` | Public read; admin write | Deleting a category unassigns its videos. |
| `GET /videos`, `GET /videos/:id[/file/poster]` | Public or admin | Public visibility is published and categorised only; file streaming supports byte ranges. |
| `POST /videos`; `PATCH/DELETE /videos/:id` | Admin | Manage reference videos and optional posters. |
| `GET /demo-video[/file]`; `POST/DELETE /demo-video` | Public read; admin write | Singleton public walkthrough media. |
| `GET/POST /submissions` | Authenticated user | Contributors list their own; admins list all. New submissions are append-only. |
| `POST /contact` | Signed-in account or recording-deletion request | Other topics require the account email; deletion requests can be submitted without signing in at any time. |
| `POST /contact/:id/verify`, `POST /contact/:id/resend` | Anyone | Confirm a signed-out deletion request with the emailed six-digit code, or ask for a new one (once a minute). |
| `/admin/users*`, `/admin/restrictions*`, `/admin/stats`, `/admin/messages*`, `/admin/deletion-lookup` | Admin | Account moderation, access restrictions, statistics, the inbox, and acting on deletion requests (find the contributor, delete their recordings, mark the request done). |
| `GET /admin/submissions`, `GET /admin/submissions/export` | Admin | Browse every submission with filters, and download the ML export as CSV or JSON (B5). See [DATASET.md](docs/DATASET.md) for turning it into trimmed clips. |
| `GET /admin/audit` | Admin | The activity log: who did what and when, a page at a time, filtered by admin or action (S7). |

See [API.md](docs/API.md) for the complete route table, limits, visibility, and
request behavior. The OpenAPI JSON is available at `/api/v1/docs.json` in every
environment. Interactive Swagger UI (`/api/v1/docs`, `/docs`, `/api-docs`) is only
mounted outside production.

## Operational rules

- Authentication uses an HTTP-only `signpak_token` cookie. Email verification is
  followed by consent acceptance before a new account is activated and signed
  in. Existing contributors must accept the current consent version before
  submitting; password reset invalidates existing sessions.
- Account deletion removes sign-in access and the account record but deliberately
  retains submitted recordings and contribution data. A recording/data deletion
  request can be sent through the contact form before or after account deletion,
  without a deadline. Recordings already used in a released model cannot be
  removed from that model.
- Each team member has their own admin account (S7): they sign up normally, their email
  goes in `ADMIN_EMAILS`, and the server is restarted. Admins not on `ADMIN_EMAIL` or
  `ADMIN_EMAILS` go back to normal accounts at startup. Every admin action is in the
  activity log (`GET /admin/audit`, Admin → Activity).
- `CLIENT_ORIGIN` controls credentialed CORS and the check for browser
  state-changing requests that carry an `Origin` header.
- The global, auth, contact, and upload rate limits can be disabled with
  `RATE_LIMIT_ENABLED=false`; keep them enabled in production.
- `STORAGE_DRIVER` selects reference and demo media storage.
  `ARCHIVE_STORAGE_DRIVER` independently selects append-only contributor archive
  storage. Both default to local; Google Drive credentials can be shared or
  configured separately for archives.
- Upload defaults are 90 MB for base/demo videos and 100 MB for contributor
  recordings. File contents are verified by signature, not browser MIME type.
- Reference and demo-video uploads accept browser-reported `width` and `height`
  in pixels, each from 0 to 16,384. Zero represents unknown dimensions; these
  values are metadata for responsive playback, not server-side media probes.
- `SUBMISSION_COOLDOWN_MS` defaults to 30 seconds per contributor/video pair,
  starting when the server accepts an upload for processing. Atomic claiming
  prevents simultaneous duplicate submissions; failed processing releases the
  claim.
- Contact messages are emailed through Brevo to the team inbox (`CONTACT_INBOX_EMAIL`),
  with replies going to the sender. A signed-in account can send from its own
  email; quotas are one general/partnership message per account per UTC day and
  25 such messages per UTC day site-wide by default. Deletion requests are exempt
  from both. Signed-out visitors may send only deletion requests, two per IP and per
  device per UTC day, confirmed with a code emailed to the account (at most 5 codes
  per request and 5 code emails per address per day). Quotas answer 403, 409 or 429;
  they never restrict a device or IP.

## Testing

Run from `backend/`:

```bash
npm run test:unit          # tests/unit
npm run test:integration   # tests/integration
npm run test:security      # tests/security
npm test                   # all three, serially
npm run test:coverage      # c8, then the floors in coverage-thresholds.json
```

The commands run Node's built-in test runner serially. Integration and security
suites use MongoDB Memory Server unless `MONGODB_URI_TEST` is supplied. That
configured database is dropped by the tests, so use only a disposable database.
Email and contact delivery are captured in memory rather than sent. Every case,
with the requirement and review-checklist item it covers, is listed in
[docs/TEST-CASES.md](docs/TEST-CASES.md).

End-to-end tests live in `e2e/` at the repository root (`npm run e2e` there);
`npm run e2e:server` here starts the API they drive.

## Current limitation

The server stores submission trim and mirror metadata but does not use FFmpeg to
probe or physically edit the uploaded recording. For the ML team, `scripts/prepare-dataset.js`
applies them on a team machine, with the ffmpeg that `npm install` brings (the `ffmpeg-static`
devDependency): see `docs/DATASET.md`.

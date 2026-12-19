# Backend Setup

This guide explains how to install, configure, run, test, and deploy the SignPak Commons backend.

## 1. Prerequisites

Install:

- Node.js 22 or newer
- npm
- MongoDB 7+ locally, or a MongoDB Atlas cluster
- Git

The backend does not require Google Drive for local development. Local storage is the default.

## 2. Install the backend

From the repository root:

```bash
cd backend
npm install
```

Windows PowerShell uses the same commands:

```powershell
Set-Location backend
npm install
```

Dependency changes: regenerate `package-lock.json` with npm 10
(`npx npm@10 install --package-lock-only`), because CI installs with the npm bundled with
Node 22. A lockfile written by npm 11 omits entries npm 10 requires and fails `npm ci` there.

CI also runs `npm audit --omit=dev --audit-level=high` as a **required** job (since Phase 3).
To fix an advisory, take the newest release at least two weeks old that fixes it:
`npx npm@10 install <package>@<version> --before=<date two weeks ago>`, then
`npx npm@10 audit fix --before=<same date>` for transitive fixes. The patched minimums are
pinned by `tests/unit/dependencyFloors.test.js`.

## 3. Create the environment file

Copy the committed template. Never commit the resulting `.env` file.

`.env.example` is for **local development**. A production server starts from
`.env.production.example` instead, which already holds the production settings
(`NODE_ENV=production`, `TRUST_PROXY=true`, HTTPS-only `SameSite=Lax` cookies, Google Drive
storage, 10-minute codes); the server guide in [deploy/README.md](../../deploy/README.md)
walks through it.

macOS/Linux:

```bash
cp .env.example .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

The application loads `.env` automatically through `dotenv`. `src/config/env.js` validates every value at startup and stops the process with a readable error when a required value is missing or invalid.

## 4. Configure MongoDB

### Local MongoDB

Start MongoDB and use:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/signpakcommons
```

### MongoDB Atlas

1. Create a cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with access to the application database.
3. Add the backend server IP to Atlas Network Access. For local development, use your current IP rather than opening access to everyone.
4. Select **Connect > Drivers** and copy the Node.js connection string.
5. Replace the username, password, cluster host, and database name in `.env`:

```env
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@CLUSTER.mongodb.net/signpakcommons?retryWrites=true&w=majority
```

URL-encode special characters in the database username or password.

## 5. Environment variables

### Runtime and networking

| Variable | Where to get it | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Set manually: `development`, `test`, or `production` | Selects runtime behavior and production cookie defaults. |
| `PORT` | Set manually; default `5000` | Port used by the Express server. |
| `MONGODB_URI` | Your MongoDB connection string (section 4) | The database. Required. |
| `HOST` | Coolify: `0.0.0.0`. Bare server: leave unset | Address the server listens on. Unset: `127.0.0.1` in production, so only Nginx on the same machine can reach Node (nobody can bypass it and forge `X-Forwarded-For`); `0.0.0.0` in development and test. In the Coolify container set `HOST=0.0.0.0`, or Traefik cannot reach it; that is safe only while the application publishes no host port ("Ports Mappings" empty), so Traefik is the only way in. The server warns at startup when it runs in a container on loopback. |
| `REQUEST_TIMEOUT_MS` | Set manually; default `1800000` (30 minutes), allowed 60000–3600000 | How long one request, body included, may take to arrive (Node's `server.requestTimeout`). 30 minutes lets a 300 MB video file through at about 1.4 Mbps; Node's own 300 s would cut off a 100 MB recording below about 2.7 Mbps. The proxy must allow as long: Traefik's entry point `readTimeout=1800s` under Coolify (deploy/README.md). |
| `LOG_LEVEL` | Set manually: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent` | Controls structured log verbosity. |
| `TRUST_PROXY` | Set `true` behind a trusted reverse proxy | Enables Express proxy awareness for client IPs used by rate limits and access restrictions. It trusts exactly one proxy: Traefik under Coolify, or Nginx on a bare server. |
| `CLIENT_ORIGIN` | Frontend URL, for example `http://localhost:5173` | CORS allowlist and state-changing request origin check. Separate multiple origins with commas. |

### Authentication and cookies

| Variable | Where to get it | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | Generate locally with the command below, or use a secret manager | Signs authentication tokens. Use a unique value of at least 32 characters. |
| `JWT_EXPIRES_DAYS` | Set manually; default `7` | Token lifetime in days. |
| `EMAIL_HASH_SECRET` | Generate **once** with `openssl rand -hex 32`; required in production | Keys the email hashes in `DeletionLog` and `DeletedAccount` (C3), so a stored hash can't be reversed with a list of addresses. **Never change it and back it up with the other secrets**: with a new value, old deletion records can no longer be matched to a new deletion request. Outside production an empty value falls back to a fixed development key. |
| `COOKIE_SECURE` | Usually leave unset; production defaults to `true` | Sends cookies only over HTTPS when true. Use false only for local HTTP development. |
| `COOKIE_SAMESITE` | Usually `lax`; use `none` only for cross-site HTTPS deployment | Controls cross-site cookie behavior. `none` requires `COOKIE_SECURE=true`. |
| `BCRYPT_ROUNDS` | Set manually from `4` to `15`; default `12` | Password hashing cost. Increase only when deployment CPU allows it. |
| `AUTH_OTP_TTL_MINUTES` | Set manually; default `10`, range `1`–`30` | Lifetime of email verification and password-reset codes (10 minutes matches the SRS). |
| `AUTH_OTP_RESEND_SECONDS` | Set manually; default `60`, range `0`–`3600` | Minimum interval between verification-code resend requests. |
| `AUTH_OTP_MAX_ATTEMPTS` | Set manually; default `5`, range `1`–`10` | Maximum code verification attempts. A wrong sign-up password at the verify step counts as one. |
| `AUTH_LOCKOUT_ATTEMPTS` | Set manually; default `5`, range `1`–`50` | Wrong passwords in a row before an account is locked (S2, SE-4). The count resets after a successful login, a password reset or a password change. |
| `AUTH_LOCKOUT_MINUTES` | Set manually; default `15`, range `1`–`1440` | How long a locked account refuses every login, even with the right password. Forgot password still works and ends the lock. |
| `BREVO_API_KEY` | Brevo → SMTP & API → API keys; keep secret | Sends verification, reset and deletion-request codes. Required in production. |
| `BREVO_SENDER_EMAIL` | A sender on a domain authenticated in Brevo; production uses `no-reply@signpak.tech` (D2) | The address the codes come from. Required in production. |
| `BREVO_SENDER_NAME` | Set manually; default `SignPak Commons` | The sender name shown in the inbox. |
| `EMAIL_DRIVER` | `brevo` or `capture`; default `brevo` | How verification and reset codes are delivered. `capture` keeps them in memory for the automated tests and never sends anything; the server refuses to start with `capture` when `NODE_ENV=production`. |

Generate a JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Admin bootstrap

| Variable | Where to get it | Purpose |
| --- | --- | --- |
| `ADMIN_EMAIL` | Choose the initial administrator email | Creates or promotes the admin account at startup. |
| `ADMIN_PASSWORD` | Choose a strong password, at least 8 characters and at most 72 | Sets the initial administrator password. |
| `ADMIN_FIRST_NAME` | Set manually; default `Admin` | Initial admin profile first name. |
| `ADMIN_SURNAME` | Set manually; default `Signpak` | Initial admin profile surname. |
| `ADMIN_EMAILS` | Optional; the team members' emails, comma-separated | More admin accounts (S7). Each must be a finished sign-up. |

The admin is ensured on every startup. Changing `ADMIN_PASSWORD` later does not reset an existing admin password.

**More admins (S7).** Each team member gets their own admin account, so nobody shares a
password and the activity log (Admin → Activity) shows who did what:

1. The team member signs up on the site in the normal way (email code and consent).
2. Add their email to `ADMIN_EMAILS` (in Coolify's environment variables, or `backend/.env`
   on a bare server), for example `ADMIN_EMAILS=nida@example.com,omar@example.com`.
3. Restart the API (Coolify: **Restart**; bare server: `pm2 reload deploy/ecosystem.config.cjs`). At startup every verified account on
   `ADMIN_EMAIL` or `ADMIN_EMAILS` becomes an admin.

To remove an admin, delete their email from the list and restart: at startup an admin who is
not on either list goes back to a normal account. The `ADMIN_EMAIL` account always stays an
admin, and the last active admin is never demoted. Each promotion and demotion is in the
activity log, by "System". An email that has not finished signing up is skipped until it has.

### Storage

| Variable | Where to get it | Purpose |
| --- | --- | --- |
| `STORAGE_DRIVER` | `local` or `gdrive` | Storage for readable base videos and posters. Use `local` for development. |
| `ARCHIVE_STORAGE_DRIVER` | `local` or `gdrive` | Append-only storage for contributor recordings. Use `gdrive` for production archives. |
| `ARCHIVE_TIMEZONE` | `Asia/Karachi` | The time zone whose calendar day goes in take file names (`…__take-01__2026-12-19.webm`). An IANA name; checked at startup. |
| `UPLOAD_DIR` | Local filesystem path; default `uploads` | Local storage root. Uploads land in its `tmp` subdirectory and are deleted once stored (also with Google Drive storage); at startup, temp files more than an hour old are removed. |
| `MAX_VIDEO_UPLOAD_MB` | Set manually; default `90` | Maximum reference-video or demo-video upload size, in MiB. |
| `MAX_RECORDING_UPLOAD_MB` | Set manually; default `100` | Maximum contributor-recording upload size, in MiB. |
| `MAX_FILE_UPLOAD_MB` | Set manually; default `300`, at most 2048 | Phase 14: maximum size of a contributor's uploaded video file (`POST /submissions/file`), in MiB. The file is converted on the server and only the converted MP4 is stored. Keep the frontend's `VITE_MAX_FILE_UPLOAD_MB` the same. |
| `TRANSCODE_CONCURRENCY` | Set manually; default `1`, allowed 1–4 | How many uploaded files ffmpeg converts at once, two threads each. Up to 3 more wait; past that the API answers 503 "busy, try again shortly". |
| `FFMPEG_PATH` | Set manually; default `ffmpeg` (from PATH) | The ffmpeg binary. The Docker image installs Debian's ffmpeg; the tests and the E2E server use the npm `ffmpeg-static` binary. |
| `FFPROBE_PATH` | Set manually; default `ffprobe` (from PATH) | The ffprobe binary. The Docker image installs it with ffmpeg; the tests use `@ffprobe-installer/ffprobe`. |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Service-account JSON from Google Cloud | Shared Google Drive credentials, available as fallback for either driver. |
| `GOOGLE_OAUTH_CLIENT_ID` | Google OAuth client configuration | Shared OAuth client ID; set with the corresponding secret and refresh token. |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Google OAuth client configuration | Shared OAuth client secret. |
| `GOOGLE_OAUTH_REFRESH_TOKEN` | OAuth consent flow | Shared OAuth refresh token. |
| `GOOGLE_DRIVE_FOLDER_ID` | ID of the shared Google Drive root folder | Shared parent folder; archive storage can fall back to this folder. |
| `GOOGLE_ARCHIVE_OAUTH_CLIENT_ID` | Optional second Google OAuth client | Archive-specific OAuth client ID. |
| `GOOGLE_ARCHIVE_OAUTH_CLIENT_SECRET` | Optional second Google OAuth client | Archive-specific OAuth client secret. |
| `GOOGLE_ARCHIVE_OAUTH_REFRESH_TOKEN` | OAuth consent flow for archive account | Archive-specific refresh token. |
| `GOOGLE_ARCHIVE_SERVICE_ACCOUNT_JSON` | Optional second service-account JSON | Archive-specific service-account credentials. |
| `GOOGLE_ARCHIVE_DRIVE_FOLDER_ID` | Optional archive folder ID | Archive-specific parent folder; falls back to `GOOGLE_DRIVE_FOLDER_ID`. |

For each OAuth account, provide **all three** values (client ID, client secret,
refresh token). The archive driver prefers complete archive-specific OAuth
credentials; otherwise it can use archive-specific service-account JSON, then the
shared credentials.

### Application controls

| Variable | Where to get it | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_ENABLED` | `true` or `false`; default `true` | Enables API and upload rate limits. Keep enabled outside local debugging. |
| `SUBMISSION_COOLDOWN_MS` | Set manually; default `30000` | Minimum delay between submissions for the same user and reference video. |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis database REST URL | Optional shared cache for public landing-page counts. Set together with `UPSTASH_REDIS_REST_TOKEN`. |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis database REST token; keep secret | Enables the public stats cache. Cached values expire after 12 hours; the API continues using MongoDB if Redis is unavailable. |
| `CONTACT_INBOX_EMAIL` | The team address(es), comma-separated, 1 to 5 | Required in production. Contact-form messages are emailed here through Brevo (with `BREVO_SENDER_EMAIL` as the sender); replies go to the visitor. Addresses are trimmed, lowercased and de-duplicated; an invalid one stops the server from starting. |
| `CONTACT_DAILY_LIMIT` | Set manually; default `25` | Maximum successfully delivered messages per UTC day. |
| `CONTACT_USER_DAILY_LIMIT` | Set manually; default `1` | Maximum contact messages per account per UTC day. |
| `CONTACT_SENDER_DAILY_LIMIT` | Set manually; default `2` | Signed-out recording/data deletion requests allowed per IP address and per device each UTC day. A request over either limit gets 429; nothing is ever blocked (S4). |
| `CONTACT_CODE_EMAILS_PER_DAY` | Set manually; default `5` | Deletion-request code emails sent to one address each UTC day, across all requests. Past it no code is sent, but the visitor sees the same answer as when one is (no account guessing). Each request also gets at most 5 codes in total. (S4) |
| `E2E_TEST_HOOKS` | Leave unset outside the test environment; default `false` | Test-only. With `NODE_ENV=test`, mounts `GET /__test/emails` so the Playwright suite can read captured codes. The server refuses to start when this is set with `NODE_ENV=production`. |

In production, `BREVO_API_KEY`, a valid `BREVO_SENDER_EMAIL` and
`CONTACT_INBOX_EMAIL` are required. The OTP, contact, and upload values above
have validated ranges; see `.env.example` for the development template.

## 6. Google Drive append-only archives

Google Drive is optional for base videos and submission archives. When
`ARCHIVE_STORAGE_DRIVER=gdrive`, contributor recordings are created under this
structure:

```text
{GOOGLE_DRIVE_FOLDER_ID}/
  commons/
    {userId}_{sequence}/
      {category_slug}/
        {video_slug}/
          {video_slug}.webm
```

A repeated submission receives the next sequence number instead of replacing an existing file. The API writes the file and stores its pointer and metadata in MongoDB. It does not expose a read, update, or delete route for archived recordings.

### Keep the Google OAuth app "In production"

With OAuth credentials, the Google Cloud **OAuth consent screen** must be published (**In
production**). In "Testing" mode Google expires refresh tokens after **7 days** and every
upload then fails. When that happens the API logs, at `error` level:

```text
Google Drive refresh token expired or revoked; make sure the OAuth app is In production and create a new token
```

with `driver` (`gdrive` or `gdrive-archive`) and `replace` (the env variable to update). It
usually appears at startup, because storage initialization reads the root Drive folder; then
`/api/v1/health` shows `"storage":false` (and answers 503). The rest of the site keeps working:
login and browsing do not need storage, and the container's own check (`/api/v1/health/live`)
stays healthy, so only uploads and playback from Drive fail. Fix: publish the app, create a new
refresh token, put it in that variable, and restart.

### Configure Google credentials

1. Open [Google Cloud Console](https://console.cloud.google.com/), create or select
   a project, and enable **Google Drive API**.
2. Choose either a service account or OAuth credentials for each configured
   driver. Service-account JSON can be stored in a secret manager as one
   environment value. OAuth requires a client ID, client secret, and refresh
   token generated through the Google OAuth consent flow.
3. Create a folder in Google Drive and copy its ID from the folder URL:

```text
https://drive.google.com/drive/folders/FOLDER_ID
```

4. For service-account credentials, share the folder with the service account
   email (usually `name@project.iam.gserviceaccount.com`) and grant permission to
   create files and folders.
5. Set the selected storage driver to `gdrive`, the corresponding folder ID, and
   its credentials. For shared service-account credentials:

```env
ARCHIVE_STORAGE_DRIVER=gdrive
GOOGLE_ARCHIVE_DRIVE_FOLDER_ID=FOLDER_ID
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
```

When using the archive-specific service-account JSON, set
`GOOGLE_ARCHIVE_SERVICE_ACCOUNT_JSON` instead of the shared
`GOOGLE_SERVICE_ACCOUNT_JSON`. For a separate OAuth account, use the
`GOOGLE_ARCHIVE_OAUTH_*` variables. Keep all credentials in a host secret manager
or local `.env`; never put them in `public/`, source control, or frontend
environment variables.

`STORAGE_DRIVER=gdrive` stores reference and demo videos, which must remain
readable by their intended users. `ARCHIVE_STORAGE_DRIVER=gdrive` controls
contributor recording archives independently. Archive-specific OAuth credentials
and folder IDs allow archives to use a separate Google account.

## 7. Start the backend

Development mode restarts when source files change:

```bash
npm run dev
```

Production-style start:

```bash
npm start
```

`server.js` logs any configuration warnings, binds the HTTP listener and starts service
initialization; requests await the same shared initialization promise before routing. In
production it runs in the Docker image from `backend/Dockerfile` under Coolify (or under PM2,
`deploy/ecosystem.config.cjs`, on a bare server); `SIGTERM` drains in-flight requests and
closes MongoDB before exiting. Initialization does the following:

1. Validate environment variables while loading the app.
2. Connect to MongoDB if it is not already connected.
3. Initialize selected storage drivers.
4. Create or promote the configured admin account.

Check the service:

- API root: `http://localhost:5000/`
- Health: `http://localhost:5000/api/v1/health`
- Swagger UI: `http://localhost:5000/docs`
- OpenAPI JSON: `http://localhost:5000/docs.json`

## 8. Run tests

Tests are split by level, so each can run on its own (see
[docs/FIX-PLAN.md](../../docs/FIX-PLAN.md) section 4):

| Script | Runs | Location |
| --- | --- | --- |
| `npm run test:unit` | functions, services and drivers with their dependencies faked | `tests/unit/` |
| `npm run test:integration` | HTTP requests against the real Express app with MongoDB in memory | `tests/integration/` |
| `npm run test:security` | the route access matrix and the test-hook guard | `tests/security/` |
| `npm test` | all three, serially | |
| `npm run test:coverage` | all three under c8, then the coverage floors | `coverage/` |

Shared fixtures live in `tests/support/`: `helpers.js` (environment, HTTP client, sample
files), `apiContext.js` (app plus a fresh in-memory database and seeded accounts),
`fakeDriveDriver.js` (an in-memory stand-in for Google Drive) and `routeInventory.js` (the
router walk the access-matrix test uses).

The suite starts `mongodb-memory-server` unless `MONGODB_URI_TEST` is set; the first run
downloads a MongoDB binary of roughly 600 MB and caches it under `node_modules/.cache/`. To
use a disposable MongoDB database instead, set `MONGODB_URI_TEST` before running tests — the
suite drops that database, so never point it at real data.

Authentication email goes through the capture driver in tests (`EMAIL_DRIVER` defaults to
`capture` when `NODE_ENV=test`), so no mail is sent and the codes can be read back in-process.

Coverage floors live in `coverage-thresholds.json` and are enforced by
`scripts/check-coverage.js`. They may only be raised.

End-to-end tests live in `e2e/` at the repository root and are run with `npm run e2e` from
there; `npm run e2e:server` in this folder starts the API they use (in-memory MongoDB, local
storage, captured email, test hooks on). See [e2e/README.md](../../e2e/README.md).

`.github/workflows/ci.yml` runs the whole gate — backend, frontend, e2e, deploy files and the
dependency audit — on every push and pull request. All jobs are required; the audit job stopped
being "allowed to fail" in Phase 3.

## 9. Frontend connection

The frontend uses the API base configured by `VITE_API_ORIGIN`. For local development, the Vite proxy can forward `/api` to the backend. Make sure:

```env
CLIENT_ORIGIN=http://localhost:5173
```

The browser must send credentials for the HTTP-only authentication cookie. In production the site is `https://commons.signpak.tech` (Vercel, `VITE_API_ORIGIN=https://api.commons.signpak.tech`) and the API is `https://api.commons.signpak.tech`: two hosts of one site, so the host-only `SameSite=Lax` cookie is sent on every request the site makes (decision D2). Set `CLIENT_ORIGIN=https://commons.signpak.tech`.

## 10. Production checklist

The step-by-step guide is [deploy/README.md](../../deploy/README.md): Coolify on the team's
server (the main path: Docker image from `backend/Dockerfile`, Traefik, DNS, Vercel), and Nginx +
PM2 on a bare server as the alternative. Take the variables from `.env.production.example`.

- Use MongoDB Atlas or a managed MongoDB deployment.
- Set `TRUST_PROXY=true` (the API is behind Traefik or Nginx); the server warns at startup otherwise.
- Under Coolify set `HOST=0.0.0.0` and publish no host port.
- Check `GET /api/v1/health` reports `"status":"ok"`, `"database":"connected"` and
  `"storage":true` (the image's health check does this for every Coolify deploy;
  `deploy/deploy.sh` on a bare server).
- Set `NODE_ENV=production`.
- Generate a unique `JWT_SECRET` and store it in the host secret manager.
- Set a strong admin password and never expose it to the frontend.
- Set the exact production frontend URL in `CLIENT_ORIGIN`.
- Use HTTPS with `COOKIE_SECURE=true`.
- Keep `COOKIE_SAMESITE=lax`: site and API are `commons.signpak.tech` and `api.commons.signpak.tech`, one site. `none` would only be needed across sites, which Safari, iOS, Brave and private windows block.
- Use `ARCHIVE_STORAGE_DRIVER=gdrive` with dedicated archive credentials and a restricted Drive folder for append-only recordings.
- Keep `RATE_LIMIT_ENABLED=true`.
- Leave `EMAIL_DRIVER=brevo` and `E2E_TEST_HOOKS` unset; the server refuses to start otherwise.
- Confirm the upload limits match available storage and request limits.
- Never commit `.env`, Google service-account JSON, JWT secrets, or database credentials.

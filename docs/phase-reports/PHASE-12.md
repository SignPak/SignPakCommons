# Phase 12 – Contact messages through Brevo

## Phase and branch

| | |
| --- | --- |
| Phase | 12 – Send contact-form messages through Brevo instead of Web3Forms |
| Branch | `feat/contact-via-brevo` (from `main` @ `7051690`, Phase 11 merged) |
| Commits / PR | listed in the PR; a commit cannot contain its own hash |
| Versions | backend `1.0.17 → 1.0.18`; frontend `1.0.18 → 1.0.19` (the react-router update below only) |

## Why

The API posted every contact message to Web3Forms from the server
(`src/services/external/sendContactWeb3Forms.js`). Web3Forms blocks server-side calls on its free
plan: they need a paid plan and a safelisted server IP. In production every message would have
been saved for the admin inbox but never delivered. We already send the sign-up and reset codes
through Brevo (free plan: 300 emails a day), so contact messages now go through Brevo too, to a
team inbox, and Web3Forms is removed completely.

## The change on Coolify

On the API application in Coolify (Environment Variables), before deploying this version:

1. **Remove `WEB3FORMS_ACCESS_KEY`** if present. (Leaving it does no harm: the server ignores it.)
2. **Add `CONTACT_INBOX_EMAIL`**: the team address(es) that receive contact-form messages,
   comma-separated, 1 to 5. Without it the server refuses to start in production, with
   `CONTACT_INBOX_EMAIL: Required in production: the team inbox address(es), comma-separated,
   that receive contact-form messages.` in the logs.

`BREVO_API_KEY` and `BREVO_SENDER_EMAIL` are already set for the codes; contact emails use the
same sender, so they count toward the same 300 a day.

## What changed

### Config (`src/config/env.js`)
- `WEB3FORMS_ACCESS_KEY` and its production guard are gone. A leftover value is not in the
  schema, so it is ignored.
- `CONTACT_INBOX_EMAIL`: a comma-separated list, trimmed, lowercased and de-duplicated; every
  entry must be a valid address, at most 5. Required in production (the message above); optional
  in development and test (then empty).

### Email driver seam (`src/services/email/`)
- Every driver has `sendContact({ name, email, topic, message, verification })` next to
  `sendOtp`; `emailService.sendContact` calls the selected driver.
- `email/contactEmail.js` (new) builds the email once for both drivers:
  - **To:** every `CONTACT_INBOX_EMAIL` address. **Reply-to:** the visitor (`{ email, name }`).
  - **Subject:** the old format, `SignPak Commons: <topic label>[ (<verification>)] — <name>`.
    Control characters (CR and LF included) become a space, and it is cut at 200 characters, so
    nothing from the visitor can add a header.
  - **HTML:** topic, verification status, name, email and message, each HTML-escaped
    (`& < > " '`); the message is escaped first and then gets `<br>` for its line breaks.
  - **Plain text:** the same content, unescaped.
- `external/sendContactBrevo.js` (new; replaces `sendContactWeb3Forms.js`, deleted) sends it
  from `{ BREVO_SENDER_NAME, BREVO_SENDER_EMAIL }`. On any failure it logs at error level
  `{ topic, status, code }` (Brevo's HTTP status and error code) and nothing else, never the
  message or the visitor's email (Brevo's own error text can quote the request, so the error
  object isn't logged either), then throws `AppError(502, 'CONTACT_DELIVERY_FAILED')` with the
  same text as before. Missing Brevo settings or inbox (possible only outside production) are
  logged by name and give the same 502.
- `captureDriver.sendContact` keeps `{ kind: 'contact', to, replyTo, topic, verification,
  subject, at }`, without the body, in the same capped list as the codes.
  `listCapturedEmails` (used by `/__test/emails` and the tests) returns only code emails;
  the new `listCapturedContacts` returns the contact items.
- `contactService.deliver` is now `(args) => emailService.sendContact(args)`, still a
  replaceable property: `scripts/e2e-server.js` replaces it to log only.

The rest of the contact flow is unchanged: the message is saved, delivered, and on a delivery
failure removed again with its quota released; signed-out deletion requests still get their
code by email after the response.

### Web3Forms references removed
`git grep -n -i web3forms` now finds only `CHANGELOG.md`, the earlier phase reports, this
report and `backend/tests/unit/env-guards.test.js`. That test proves an old
`WEB3FORMS_ACCESS_KEY` is ignored, so it has to name the variable.

Changed: both `.env` examples (`CONTACT_INBOX_EMAIL=` with the comment "Team inbox(es) that
receive contact-form messages, comma-separated"), `backend/README.md`, `docs/API.md` (also: a
Brevo failure is 502), `docs/MODULE-REFERENCE.md`, `docs/ARCHITECTURE.md`, `docs/setup.md` (the
`CONTACT_INBOX_EMAIL` row; production needs `BREVO_API_KEY`, a valid `BREVO_SENDER_EMAIL` and
`CONTACT_INBOX_EMAIL`), the OpenAPI spec (`/contact`: Brevo delivery and the 502),
`scripts/e2e-server.js`, `deploy/README.md` (the prerequisites, the secrets list, and a
`CONTACT_INBOX_EMAIL` note in 2.5), `deploy/scripts/check-docker-image.sh`, `e2e/README.md`,
`e2e/tests/contact.spec.js`, and one line each in `docs/CLAUDE-CODE-KICKOFF.md` and
`docs/FIX-PLAN.md`.

## Tests

Written first and run against the old code: the new unit and env-guard cases failed (no
`sendContactBrevo.js`, no `sendContact`, and production refused to start without
`WEB3FORMS_ACCESS_KEY`), and the integration file failed on the missing `listCapturedContacts`.

| ID | File | Test |
| --- | --- | --- |
| U-223 | `sendContactBrevo.test.js` | every visitor value is HTML-escaped in htmlContent (`<script>`, quotes, `&`), and the message keeps its line breaks |
| U-224 | `sendContactBrevo.test.js` | the verification status is in the subject and the body; topic and verification are escaped too |
| U-225 | `sendContactBrevo.test.js` | the subject keeps its format, loses CR/LF and control characters, and is capped at 200 characters |
| U-226 | `sendContactBrevo.test.js` | every inbox address is a recipient, the sender is the Brevo sender, and replies go to the visitor |
| U-227 | `sendContactBrevo.test.js` | a Brevo failure (mocked client, 401) gives 502 `CONTACT_DELIVERY_FAILED`; the one log line is `{ topic, status, code }` and has neither the message nor the email |
| U-228 | `sendContactBrevo.test.js` | a network failure (no status) is also a 502 with a clean log line |
| U-229 | `emailDriver.test.js` | the capture driver records a contact item (no body); `listCapturedEmails` still shows only codes |
| U-230 | `emailDriver.test.js` | `contactService.deliver` goes through `emailService.sendContact`; the brevo driver uses `sendContactBrevo` |
| U-231 | `env-guards.test.js` | production refuses to start without `CONTACT_INBOX_EMAIL` (unset, empty, or only commas), with the clear message |
| U-232 | `env-guards.test.js` | `CONTACT_INBOX_EMAIL` is split, trimmed, lowercased and de-duplicated |
| U-233 | `env-guards.test.js` | an invalid address, or more than five, stops the server from starting; five after de-duplication is fine |
| U-234 | `env-guards.test.js` | `CONTACT_INBOX_EMAIL` is optional outside production |
| U-235 | `env-guards.test.js` | the old contact-provider key is no longer required, and one left in the environment is ignored |
| I-168 | `api-contact.test.js` | a signed-in message (capture driver) records exactly one contact item, to both inbox addresses, reply-to the sender, with the right subject |
| I-169 | `api-contact.test.js` | a signed-out deletion request records one contact item marked "verification pending", with a CR/LF in the name flattened |

Updated, not weakened: every test and support file that set `WEB3FORMS_ACCESS_KEY` now sets
`CONTACT_INBOX_EMAIL` (`tests/support/productionApp.js`, `tests/support/helpers.js`,
`listen-address`, `listenHost`, `deployConfig`, `env-guards`), and the comment in
`contactRules.test.js`. `tests/support/apiContext.js` still records each delivery for the
existing assertions, and now also passes it on to the real `deliver`, so every integration test
that sends a contact message goes through `emailService.sendContact` and the capture driver.
The quota, verification and deletion-request tests are unchanged and pass.

`docs/TEST-CASES.md`: the 15 rows, a section 7 row, and the counts (backend unit 41 files /
235 cases, integration 24 / 169; total 117 / 797).

## Gate

Run locally on the final code (Windows 11, Node 22, Docker Engine 29.9):

| Check | Result |
| --- | --- |
| Backend `npm run test:unit` | 235 tests, 235 passed, 0 failed |
| Backend `npm run test:integration` | 169 tests, 169 passed, 0 failed |
| Backend `npm run test:security` | 82 tests, 82 passed, 0 failed |
| Backend `npm run test:coverage` | 486 passed; lines 95.28% (floor 85%), branches 90.25% (floor 75%); every group above its floor |
| Lint (`frontend`: `npm run lint`; the backend has no linter) | clean, 0 problems |
| Docker image: `docker build` + `deploy/scripts/check-docker-image.sh` | all checks passed (non-root, contents, bcrypt, healthy, `/health` ok, 900000 ms timeout, loopback warning, storage-failing step, graceful stop), with `CONTACT_INBOX_EMAIL` set and no Web3Forms key |
| The image without `CONTACT_INBOX_EMAIL` in production (by hand) | refuses to start, exit 1: `CONTACT_INBOX_EMAIL: Required in production: …` |
| E2E `tests/contact.spec.js`, Chromium, Firefox, WebKit | 6 passed (2 tests × 3 browsers) |
| `npm audit --omit=dev --audit-level=high` (backend) | passes (exit 0): nothing high or critical. It lists one new **moderate** advisory, mongoose 7.0.0–7.8.13 `sanitizeFilter` bypass (GHSA-25v4-hrwm-qj9f), the same on `main`. The API never uses `sanitizeFilter`, and no dependency changed in this phase; 7.8.14 can come in a dependency update once it is two weeks old. |
| `git grep -n -i web3forms` | only `CHANGELOG.md`, earlier phase reports, this report and the one env-guard test |

CI runs the full gate (all jobs) on the PR; the result is in the PR.

## CI's audit: react-router

The first CI run on this PR failed the required "Dependency audit (high and above)" job. Two high
advisories had been published for `react-router` up to 7.18.4 (GHSA-2rq8-3rm6-2w8f, a DoS in
server-side rendering, and GHSA-qhgm-jj2j-75wj, prototype pollution in its turbo-stream
deserializer); the site uses neither SSR nor React Router's data loading, but the audit is a
required gate. Nothing in this phase caused it: `main` had the same versions. My local gate had
audited only the backend, which is how I missed it before pushing.

- `react-router-dom` `^7.9.0 → ^7.18.6`, with npm 10 and `--before=2026-11-21` (the newest
  release at least two weeks old; 7.18.5 is the first fixed one). The lockfile changed only for
  `react-router`, `react-router-dom` and their `set-cookie-parser` (2.7.2 → 2.7.3); both npm 10
  and npm 11 accept it (`npm ci --dry-run`).
- New FU-95 in `frontend/test/unit/dependencyFloors.test.js`: react-router and
  react-router-dom at or above 7.18.5. It failed on 7.18.4 before the update.
- Frontend gate after the update: lint clean; 219 tests passed; coverage above its floors
  (lines 55.19%); build passes; main chunk 268.95 kB (limit 300 kB). `npm audit --omit=dev
  --audit-level=high`: 0 vulnerabilities in frontend and e2e.
- Full E2E after the update (`npm run e2e`, Chromium, Firefox, WebKit): 87 passed, 6 skipped (the Chromium-only cases, as before).

## Not changed
- The contact form in the frontend: it calls the same endpoint with the same answers.
- The E2E server still replaces `deliver` with a log line, so a test run sends nothing.
- Brevo's 300 emails a day are shared by codes and contact messages. With the site-wide cap of
  25 general messages a day, plus deletion requests, this is far below the limit.

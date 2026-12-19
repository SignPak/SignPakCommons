# Test-case inventory and traceability

Every automated test in the project, mapped to the requirement it covers and the review
checklist item it guards. This table is the source for Section 9 of the SRS/final report.

- **Requirements** are SRS identifiers. A row cites a requirement only when the test
  asserts that behaviour directly:
  - **FR13.x** — the contribution-site functional requirements.
  - **OR-19** — the consent notice.
  - **UI 3.1.1.3** — the public landing page. **QA-3** — service availability (health).
    **QA-20** — accessibility (SRS C.3): no serious WCAG 2.1 AA problem.
  - **SE-1** role-based access control · **SE-2** sessions, JWT and logout ·
    **SE-3** password hashing · **SE-4** login lockout · **SE-6** data separation between
    contributors · **SE-9** the API requires a valid token · **SE-10** server-side input
    validation.
  - **—** with a note marks a test that guards something the SRS does not specify: *test
    infrastructure* (the fake Drive driver and the capture email store), *deployment safety*
    (test-only switches that must never reach production), *API metadata*, *browser
    hardening* (the site's CSP and security headers, S8), *bundle size*, *deploy updates* (a
    tab opened before a deploy reloads once for the new build's chunks), *documentation* (the
    OpenAPI spec and env docs match the code), *API client* (requests and responses of
    `frontend/src/services/api.js` with no user-visible behaviour of their own) or *frontend
    helpers* (small formatting and validation functions).
- **Checklist** is the ID from `docs/SignPakCommons review checklist.md` (C1–C5, S1–S10,
  B1–B8), or `—` when a test covers behaviour that was already correct.
- **Level** is unit, integration, security or E2E, matching the layout in
  `docs/FIX-PLAN.md` section 4.1.

Counts as of **Phase 16.1** (backend 1.0.22, frontend 1.0.25):

| Level | Where | Files | Cases |
| --- | --- | ---: | ---: |
| Unit (backend) | `backend/tests/unit/` | 46 | 273 |
| Integration (backend) | `backend/tests/integration/` | 28 | 202 |
| Security (backend) | `backend/tests/security/` | 9 | 88 |
| Unit (frontend) | `frontend/test/unit/` | 30 | 204 |
| Integration (frontend) | `frontend/test/integration/` | 10 | 128 |
| End-to-end | `e2e/tests/` | 25 | 143 (each test once per project that runs it: the three desktop browsers, Chromium only for the recording flows, the editor's axe check, the upload limit, the desktop three-signs test and the slow-uploads test; the phone specs on an Android phone, and the layout and three-files specs on an iPhone too) |
| **Total** | | **148** | **1038** |

The backend security count is per-route: the access matrix produces one case per route (59
today) plus the completeness check; the hook suite adds three, the production-error suite
three, the listen-address suite two, the upload-type suite three, the contact-verification
suite four, the admin-deletion suite two, the JWT suite six and the file-upload suite four (Phase 14). Frontend cases count each `it.each` row separately.

## 1. Backend unit tests — `backend/tests/unit/`

| ID | Test file | Test name | Requirement | Checklist | Level |
| --- | --- | --- | --- | --- | --- |
| U-01 | `safeName.test.js` | safeName uses its fallback for nullish and blank values | FR13.8 | — | unit |
| U-02 | `safeName.test.js` | safeName replaces reserved path characters and collapses whitespace | FR13.8, SE-10 | — | unit |
| U-03 | `safeName.test.js` | safeName caps its output at 100 characters | FR13.8, SE-10 | — | unit |
| U-04 | `localStorage.test.js` | local driver stores named files in folders and appends suffixes on collisions | FR13.8 | — | unit |
| U-05 | `localStorage.test.js` | local driver handles named files without an extension and dotfiles | FR13.8 | — | unit |
| U-06 | `localStorage.test.js` | local driver generates unique UUID keys when no file name is supplied | FR13.8 | — | unit |
| U-07 | `localStorage.test.js` | local driver rejects paths escaping the storage root and keeps the source file | FR13.8, SE-10 | — | unit |
| U-08 | `localStorage.test.js` | local driver stat reports missing files and remove is idempotent | FR13.8 | — | unit |
| U-09 | `localStorage.test.js` | storageService forwards named folder and file name to the local driver | FR13.8 | — | unit |
| U-10 | `videoService.test.js` | video create names video and poster from title and category safely | FR13.11 | — | unit |
| U-11 | `videoService.test.js` | video create uses Unassigned and Untitled fallbacks when optional labels are absent | FR13.11 | — | unit |
| U-12 | `videoService.test.js` | video create selects detected video and image extensions | FR13.11, SE-10 | — | unit |
| U-13 | `videoService.test.js` | video create rejects a missing upload, unsupported content, and invalid categories before storage | FR13.11, SE-10 | — | unit |
| U-14 | `videoService.test.js` | poster metadata is cached in Redis for five minutes | FR13.11 | — | unit |
| U-15 | `videoService.test.js` | video create rejects oversized or unsupported posters before storage | FR13.7, SE-10 | — | unit |
| U-16 | `videoService.test.js` | video create accepts a poster exactly at the size limit | FR13.7 | — | unit |
| U-17 | `videoService.test.js` | video create surfaces filesystem errors instead of reporting invalid video content | FR13.11 | — | unit |
| U-18 | `videoService.test.js` | video create removes already stored files when poster storage fails | FR13.8 | B1 (partly) | unit |
| U-19 | `videoService.test.js` | video create removes video and poster if the database write fails | FR13.8 | B1 (partly) | unit |
| U-20 | `fakeDriveDriver.test.js` | fake Drive driver exposes the same interface as the real Google Drive driver | — (test infrastructure, no SRS requirement) | — | unit |
| U-21 | `fakeDriveDriver.test.js` | fake Drive driver stores bytes under an opaque key and leaves the temp file alone | — (test infrastructure, no SRS requirement) | C5 (fixture) | unit |
| U-22 | `fakeDriveDriver.test.js` | fake Drive driver reuses one folder id per path and creates nested folders once | — (test infrastructure, no SRS requirement) | B8 (fixture) | unit |
| U-23 | `fakeDriveDriver.test.js` | fake Drive driver supports byte ranges and idempotent removal | — (test infrastructure, no SRS requirement) | — | unit |
| U-24 | `fakeDriveDriver.test.js` | fake Drive driver can be told to fail on save, stat and remove | — (test infrastructure, no SRS requirement) | B1 (fixture) | unit |
| U-25 | `emailDriver.test.js` | the capture driver records recipient, purpose and code without sending anything | — (test infrastructure, no SRS requirement) | — | unit |
| U-26 | `emailDriver.test.js` | captured codes can be filtered by recipient and purpose, newest first | — (test infrastructure, no SRS requirement) | — | unit |
| U-27 | `emailDriver.test.js` | the capture store keeps only the last 100 codes and can be cleared | — (test infrastructure, no SRS requirement) | — | unit |
| U-28 | `emailDriver.test.js` | the test environment selects the capture driver and brevo stays the default elsewhere | — (deployment safety, no SRS requirement) | — | unit |
| U-29 | `emailDriver.test.js` | authService sends its codes through the email driver | FR13.1 | — | unit |
| U-30 | `env-guards.test.js` | a valid production configuration starts with brevo mail and no test hooks | — (deployment safety, no SRS requirement) | — | unit |
| U-31 | `env-guards.test.js` | production refuses to start with E2E_TEST_HOOKS enabled | — (deployment safety, no SRS requirement) | — | unit |
| U-32 | `env-guards.test.js` | production refuses to start with the capture email driver | — (deployment safety, no SRS requirement) | — | unit |
| U-33 | `env-guards.test.js` | an unknown email driver is rejected in every environment | — (deployment safety, no SRS requirement) | — | unit |
| U-34 | `env-guards.test.js` | test environments may enable the hooks and the capture driver | — (deployment safety, no SRS requirement) | — | unit |
| U-35 | `traceability.test.js` | TEST-CASES.md has one well-formed row per test ID | — (test infrastructure, no SRS requirement) | — | unit |
| U-36 | `traceability.test.js` | TEST-CASES.md cites only requirement IDs the SRS defines | — (test infrastructure, no SRS requirement) | — | unit |
| U-37 | `traceability.test.js` | every row in TEST-CASES.md points at a test that exists | — (test infrastructure, no SRS requirement) | — | unit |
| U-38 | `initialization.test.js` | S5: production 503 bodies carry no detail | — (deployment safety, no SRS requirement) | S5 | unit |
| U-39 | `initialization.test.js` | S5: development 503 bodies keep the detail for debugging | — (deployment safety, no SRS requirement) | S5 | unit |
| U-40 | `initialization.test.js` | S5: a missing error still gives a well-formed body | — (deployment safety, no SRS requirement) | S5 | unit |
| U-41 | `startupChecks.test.js` | S3: warns when TRUST_PROXY is off in production | — (deployment safety, no SRS requirement) | S3 | unit |
| U-42 | `startupChecks.test.js` | S3: no proxy warning in production when TRUST_PROXY is on | — (deployment safety, no SRS requirement) | S3 | unit |
| U-43 | `startupChecks.test.js` | S3: no proxy warning outside production | — (deployment safety, no SRS requirement) | S3 | unit |
| U-44 | `gracefulShutdown.test.js` | C1: shutdown stops accepting requests, closes MongoDB and exits 0 | QA-3 | C1 | unit |
| U-45 | `gracefulShutdown.test.js` | C1: a second signal during shutdown is ignored | QA-3 | C1 | unit |
| U-46 | `gracefulShutdown.test.js` | C1: shutdown forces exit 1 when draining takes too long | QA-3 | C1 | unit |
| U-47 | `gracefulShutdown.test.js` | C1: a failure while closing exits 1 instead of hanging | QA-3 | C1 | unit |
| U-48 | `healthController.test.js` | C1: health is ok only when the database and storage are both up | QA-3 | C1 | unit |
| U-49 | `healthController.test.js` | C1: health exposes booleans and counters only | QA-3 | C1 | unit |
| U-50 | `requestLog.test.js` | S3: request logs record the client IP Express resolved, not the proxy socket | — (deployment safety, no SRS requirement) | S3 | unit |
| U-51 | `requestLog.test.js` | S3: request logs fall back to the socket address when req.ip is unavailable | — (deployment safety, no SRS requirement) | S3 | unit |
| U-52 | `deployConfig.test.js` | C1: nginx config sets the body limit, unbuffered uploads, timeouts and forwarding headers | FR13.7, QA-3 | C1, S3 | unit |
| U-53 | `deployConfig.test.js` | C1: nginx body limit leaves room above the API upload limit | FR13.7 | C1 | unit |
| U-54 | `deployConfig.test.js` | C1: PM2 runs exactly one fork-mode process | QA-3 | C1, S3 | unit |
| U-55 | `deployConfig.test.js` | C1: deploy.sh stops on errors and fails unless health reports ok | QA-3 | C1 | unit |
| U-56 | `deployConfig.test.js` | C1: deploy files name api.commons.signpak.tech and commons.signpak.tech, with no placeholders left | — (deployment safety, no SRS requirement) | C1 | unit |
| U-57 | `deployConfig.test.js` | C1: the production env template is a valid production configuration once filled in | — (deployment safety, no SRS requirement) | C1, C4, S3 | unit |
| U-58 | `listenHost.test.js` | S3: production listens on 127.0.0.1 by default, so only Nginx can reach Node | FR13.12 | S3 | unit |
| U-59 | `listenHost.test.js` | S3: development and test listen on 0.0.0.0 by default | FR13.12 | S3 | unit |
| U-60 | `listenHost.test.js` | S3: an explicit HOST wins in every environment | FR13.12 | S3 | unit |
| U-61 | `listenHost.test.js` | S3: a blank HOST is rejected instead of silently meaning "all interfaces" | FR13.12 | S3 | unit |
| U-62 | `sniffVideo.test.js` | B6: accepts every listed video major brand | FR13.8, SE-10 | B6 | unit |
| U-63 | `sniffVideo.test.js` | B6: rejects audio, image and 3GP major brands even when they list video brands | FR13.8, SE-10 | B6 | unit |
| U-64 | `sniffVideo.test.js` | B6: an unknown major brand is accepted only through a listed compatible brand | FR13.8, SE-10 | B6 | unit |
| U-65 | `sniffVideo.test.js` | B6: a rejected compatible brand vetoes an unknown major brand | FR13.8, SE-10 | B6 | unit |
| U-66 | `sniffVideo.test.js` | B6: compatible brands past the end of the ftyp box are ignored | FR13.8, SE-10 | B6 | unit |
| U-67 | `sniffVideo.test.js` | B6: box size 0 (box runs to end of file) and short files are handled | FR13.8, SE-10 | B6 | unit |
| U-68 | `sniffVideo.test.js` | B6: WebM is still recognised and other content is still rejected | FR13.8, SE-10 | B6 | unit |
| U-69 | `storageService.test.js` | C5: removes the temp file after a Drive upload | FR13.8 | C5 | unit |
| U-70 | `storageService.test.js` | C5: removes the temp file after a Drive archive (contributor recording) | FR13.8 | C5 | unit |
| U-71 | `storageService.test.js` | C5: removes the temp file when the Drive upload fails, too | FR13.8 | C5 | unit |
| U-72 | `storageService.test.js` | D3: an invalid_grant from Drive logs the clear refresh-token message | FR13.8 | — | unit |
| U-73 | `storageService.test.js` | D3: an invalid_grant while initializing storage logs the message and still fails startup | FR13.8 | — | unit |
| U-74 | `storageService.test.js` | D3: other storage failures do not mention the refresh token | FR13.8 | — | unit |
| U-75 | `storageService.test.js` | D3: invalid_grant is recognised in the shapes googleapis produces | FR13.8 | — | unit |
| U-76 | `storageService.test.js` | the storage test seam refuses to run outside NODE_ENV=test | — (deployment safety, no SRS requirement) | — | unit |
| U-77 | `googleDriveDriver.test.js` | B8: concurrent uploads to the same folder path create each Drive folder exactly once | FR13.8 | B8 | unit |
| U-78 | `googleDriveDriver.test.js` | B8: sibling paths share their common parent folders | FR13.8 | B8 | unit |
| U-79 | `googleDriveDriver.test.js` | B8: a failed folder lookup is retried by the next upload, not cached | FR13.8 | B8 | unit |
| U-80 | `googleDriveDriver.test.js` | the Drive driver reads service-account JSON through utils/parseCredentials.js | FR13.8 | — | unit |
| U-81 | `googleDriveDriver.test.js` | the Drive driver still names itself when no credentials are configured | FR13.8 | — | unit |
| U-82 | `googleDriveDriver.test.js` | parseServiceAccountCredentials accepts quoted and double-encoded JSON and fixes key newlines | FR13.8 | — | unit |
| U-83 | `cleanupOrder.test.js` | B1: a failing file removal still releases the submission cooldown and rethrows the original error | FR13.8, FR13.9 | B1 | unit |
| U-84 | `cleanupOrder.test.js` | B1: a failing cooldown release is logged and does not hide the original error | FR13.8, FR13.9 | B1 | unit |
| U-85 | `cleanupOrder.test.js` | B1: one failing removal does not stop the others, and video create rethrows the original error | FR13.11 | B1 | unit |
| U-86 | `cleanupOrder.test.js` | B1: a failing rollback of the new demo video rethrows the original error | FR13.11 | B1 | unit |
| U-87 | `cleanupOrder.test.js` | B1: a failed removal of the previous demo file keeps the new demo video | FR13.11 | B1 | unit |
| U-88 | `localStorage.test.js` | C5: startup removes temp files older than an hour and keeps newer files and subfolders | FR13.8 | C5 | unit |
| U-89 | `localStorage.test.js` | C5: the startup sweep is a no-op on an empty or missing temp folder | FR13.8 | C5 | unit |
| U-90 | `dependencyFloors.test.js` | S1: the version comparison orders releases numerically | — (deployment safety, no SRS requirement) | S1 | unit |
| U-91 | `dependencyFloors.test.js` | S1: production dependencies are at or above their patched versions | — (deployment safety, no SRS requirement) | S1 | unit |
| U-92 | `otp.test.js` | generateOtp returns six digits, never with a leading zero lost | FR13.1, FR13.13 | — | unit |
| U-93 | `otp.test.js` | a code hash is bound to its purpose and subject | FR13.1, FR13.13 | — | unit |
| U-94 | `otp.test.js` | matchesOtp accepts only the right code for the right purpose and subject | FR13.1, FR13.13 | — | unit |
| U-95 | `otp.test.js` | matchesOtp is false without a stored hash or with a malformed one | FR13.1, FR13.13 | — | unit |
| U-96 | `contactRules.test.js` | S4: a signed-out general message is refused with 403 before any quota is touched | FR13.13 | S4 | unit |
| U-97 | `contactRules.test.js` | S4: a signed-in message from another email is refused with 403 | FR13.13 | S4 | unit |
| U-98 | `contactRules.test.js` | S4: the site-wide cap answers 429 and releases the user quota it claimed | FR13.13 | S4 | unit |
| U-99 | `contactRules.test.js` | S4: deletion requests never touch the site-wide cap | FR13.13 | S4 | unit |
| U-100 | `contactRules.test.js` | S4: signed-out deletion requests are limited per IP and per device (default two a day) | FR13.13 | S4 | unit |
| U-101 | `contactRules.test.js` | S4: the per-sender keys are keyed hashes, never the raw IP or device ID | FR13.13 | S4 | unit |
| U-102 | `contactRules.test.js` | S4: a failed forward removes the message and releases every quota it claimed | FR13.13 | S4 | unit |
| U-103 | `contactRules.test.js` | D4: a signed-in deletion request is verified at once and skips the one-a-day quota | FR13.13 | S4 | unit |
| U-104 | `contactRules.test.js` | D4: a signed-out deletion request is saved unverified with a send time, and forwarded as pending | FR13.13 | S4 | unit |
| U-105 | `contactRules.test.js` | D4: a code is emailed when an account uses the email, and none otherwise | FR13.13 | S4 | unit |
| U-106 | `contactRules.test.js` | D4: the send answer is identical with and without an account | FR13.13 | S4 | unit |
| U-107 | `contactRules.test.js` | D4: the right code verifies the request and clears the code | FR13.13 | S4 | unit |
| U-108 | `contactRules.test.js` | D4: an expired code is refused with the generic 400 | FR13.13 | S4 | unit |
| U-109 | `contactRules.test.js` | D4: the fifth wrong attempt clears the code | FR13.13 | S4 | unit |
| U-110 | `contactRules.test.js` | D4: an unknown id, a non-deletion message and a request with no code all give the same 400 | FR13.13 | S4 | unit |
| U-111 | `contactRules.test.js` | D4: resend waits a minute after the last send, then claims the send time and answers the same for everyone | FR13.13 | S4 | unit |
| U-112 | `contactRules.test.js` | D4: resend is refused for signed-in or verified requests | FR13.13 | S4 | unit |
| U-113 | `contactSchemas.test.js` | C2: the contact body accepts the three topics and defaults to general | FR13.13, SE-10 | C2 | unit |
| U-114 | `contactSchemas.test.js` | C2: the contact body refuses an unknown topic, a bad email, and empty or oversized fields | FR13.13, SE-10 | C2 | unit |
| U-115 | `contactSchemas.test.js` | D4: the code body takes exactly six digits | FR13.13, SE-10 | S4 | unit |
| U-116 | `contactSchemas.test.js` | D4: a NoSQL operator object is not a code | FR13.13, SE-10 | S4 | unit |
| U-117 | `contactSchemas.test.js` | D4: the message id must be a 24-character object id | FR13.13, SE-10 | S4 | unit |
| U-118 | `contactRules.test.js` | S4: a signed-out deletion request starts with one code counted | FR13.13 | S4 | unit |
| U-119 | `contactRules.test.js` | S4: a request gets at most five codes, the first included, then resend answers 429 | FR13.13 | S4 | unit |
| U-120 | `contactRules.test.js` | S4: the per-request cap counts and answers the same for an email with no account | FR13.13 | S4 | unit |
| U-121 | `contactRules.test.js` | S4: a resend that loses the race for the send time answers "wait a minute" | FR13.13 | S4 | unit |
| U-122 | `contactRules.test.js` | S4: at most CONTACT_CODE_EMAILS_PER_DAY code emails go to one address a day, across requests | FR13.13 | S4 | unit |
| U-123 | `contactRules.test.js` | S4: a failed code email gives its place in the daily cap back | FR13.13 | S4 | unit |
| U-124 | `emailHash.test.js` | C3: the email hash ignores case and surrounding spaces | FR13.13 | C3 | unit |
| U-125 | `emailHash.test.js` | C3: different addresses get different hashes | FR13.13 | C3 | unit |
| U-126 | `emailHash.test.js` | C3: the hash is keyed, not a plain SHA-256 that an address list could reverse | FR13.13 | C3 | unit |
| U-127 | `emailHash.test.js` | C3: an empty or missing address is refused rather than hashed | FR13.13 | C3 | unit |
| U-128 | `removeAllForUser.test.js` | C3: every file and document is removed, and the counts are returned | FR13.13 | C3 | unit |
| U-129 | `removeAllForUser.test.js` | C3: keeps going after one failed file, and keeps that file's document for a retry | FR13.13 | C3 | unit |
| U-130 | `removeAllForUser.test.js` | C3: writes a deletion log with the counts and the email hash, never the email | FR13.13 | C3 | unit |
| U-131 | `removeAllForUser.test.js` | C3: for an account already deleted, the hash comes from its DeletedAccount record | FR13.13 | C3 | unit |
| U-132 | `removeAllForUser.test.js` | C3: with no submissions, no account and no deleted-account record, the user is not found | FR13.13 | C3 | unit |
| U-133 | `removeAllForUser.test.js` | C3: accountDeleted is never logged before the account deletion has happened | FR13.13 | C3 | unit |
| U-134 | `adminDeletionSchemas.test.js` | C3: the submissions page takes a limit of 1-100 (default 20) and an object-id cursor | FR13.13, SE-10 | C3 | unit |
| U-135 | `adminDeletionSchemas.test.js` | C3: withRecordings accepts only "true" or "false" and defaults to false | FR13.13, SE-10 | C3 | unit |
| U-136 | `adminDeletionSchemas.test.js` | C3: message filters accept only known topics, statuses and true/false | FR13.13, SE-10 | C3 | unit |
| U-137 | `adminDeletionSchemas.test.js` | C3: the deletion lookup needs exactly one of email or message id | FR13.13, SE-10 | C3 | unit |
| U-138 | `env-guards.test.js` | C3: production refuses to start without EMAIL_HASH_SECRET, or with a short one | — (deployment safety, no SRS requirement) | C3 | unit |
| U-139 | `env-guards.test.js` | C3: outside production an empty EMAIL_HASH_SECRET falls back to the development key | — (deployment safety, no SRS requirement) | C3 | unit |
| U-140 | `requestLog.test.js` | C3: an email in the query string is redacted from the logged URL | FR13.13 | C3 | unit |
| U-141 | `lockout.test.js` | S2: the defaults are 5 attempts and 15 minutes | SE-4 | S2 | unit |
| U-142 | `lockout.test.js` | S2: four wrong passwords are plain 401s, the fifth locks the account | SE-4 | S2 | unit |
| U-143 | `lockout.test.js` | S2: while locked even the right password is refused | SE-4 | S2 | unit |
| U-144 | `lockout.test.js` | S2: once the lock has passed the right password works and clears it | SE-4 | S2 | unit |
| U-145 | `lockout.test.js` | S2: after a lock has passed, the count starts again from zero | SE-4 | S2 | unit |
| U-146 | `lockout.test.js` | S2: a successful login resets the count | SE-4 | S2 | unit |
| U-147 | `lockout.test.js` | S2: an unknown email still runs bcrypt (timing) and is never locked | SE-4 | S2 | unit |
| U-148 | `userIndexes.test.js` | S9: the TTL index removes a document as soon as signupExpiresAt passes, 24 h after sign-up | FR13.1 | S9 | unit |
| U-149 | `userIndexes.test.js` | S9: the partial filter matches only unverified contributor accounts | FR13.1 | S9 | unit |
| U-150 | `userIndexes.test.js` | S9: the expiry is never sent to a client | FR13.1 | S9 | unit |
| U-151 | `userIndexes.test.js` | B2: countVerified counts only accounts that finished sign-up | UI 3.1.1.3, FR13.12 | B2 | unit |
| U-152 | `userIndexes.test.js` | codes last 10 minutes by default (FIX-PLAN section 0) | FR13.1 | — | unit |
| U-153 | `consentToken.test.js` | B3: the token carries the version as claim v, and verifying returns it | FR13.1, SE-9 | B3 | unit |
| U-154 | `consentToken.test.js` | B3: a tampered or wrong-purpose token is rejected | FR13.1, SE-9 | B3 | unit |
| U-155 | `consentToken.test.js` | B3: pendingSignup accepts a token for the current version | FR13.1, SE-9 | B3 | unit |
| U-156 | `consentToken.test.js` | B3: pendingSignup refuses a token from before a re-signup (mismatched v) | FR13.1, SE-9 | B3 | unit |
| U-157 | `consentToken.test.js` | B3: a token without v (issued before this change) counts as version 0 | FR13.1, SE-9 | B3 | unit |
| U-158 | `pendingSignupRepo.test.js` | B3: versionMatch(0) also matches an account with no authVersion field; other versions match exactly | FR13.1, SE-9 | B3 | unit |
| U-159 | `pendingSignupRepo.test.js` | B3: updatePendingSignup only updates an unfinished user sign-up at the expected version, bumps the version and selects the code fields | FR13.1, SE-9 | B3 | unit |
| U-160 | `pendingSignupRepo.test.js` | B3: completePendingSignup only finishes an unfinished user sign-up at the token's version | FR13.1, SE-9 | B3 | unit |
| U-161 | `pendingSignupRepo.test.js` | B3: removePendingSignup deletes only an unfinished user sign-up at the token's version | FR13.1, SE-9 | B3 | unit |
| U-162 | `adminSync.test.js` | S7: verified accounts on the list become admins; an unverified one does not | FR13.12, SE-1 | S7 | unit |
| U-163 | `adminSync.test.js` | S7: admins not on the list go back to normal users | FR13.12, SE-1 | S7 | unit |
| U-164 | `adminSync.test.js` | S7: the ADMIN_EMAIL account is never demoted, even when ADMIN_EMAILS leaves it out | FR13.12, SE-1 | S7 | unit |
| U-165 | `adminSync.test.js` | S7: the last active admin is never demoted | FR13.12, SE-1 | S7 | unit |
| U-166 | `adminSync.test.js` | S7: a suspended admin off the list is demoted even when it is not the last | FR13.12, SE-1 | S7 | unit |
| U-167 | `adminSync.test.js` | S7: each promotion and demotion writes one audit entry with the system as actor | FR13.12, SE-1 | S7 | unit |
| U-168 | `adminSync.test.js` | S7: nothing changes when the accounts already match the list | FR13.12, SE-1 | S7 | unit |
| U-169 | `auditService.test.js` | S7: meta drops password, token, secret, hash, code, email, cookie and OTP keys | FR13.12, SE-1 | S7 | unit |
| U-170 | `auditService.test.js` | S7: meta keeps only primitive values, cuts long strings and keeps at most 10 keys | FR13.12, SE-1 | S7 | unit |
| U-171 | `auditService.test.js` | S7: record writes the actor, action, target and cleaned meta | FR13.12, SE-1 | S7 | unit |
| U-172 | `auditService.test.js` | S7: a failed write is logged and does not fail the admin action | FR13.12, SE-1 | S7 | unit |
| U-173 | `loginLog.test.js` | S7: a successful login is logged with the email hash, the IP and outcome success | SE-2 | S7 | unit |
| U-174 | `loginLog.test.js` | S7: a wrong password is logged as wrong-password | SE-2 | S7 | unit |
| U-175 | `loginLog.test.js` | S7: an unknown email is logged as unknown-email | SE-2 | S7 | unit |
| U-176 | `loginLog.test.js` | S7: a locked, suspended or unverified account is logged with that outcome | SE-2 | S7 | unit |
| U-177 | `env-guards.test.js` | S7: ADMIN_EMAILS is optional; ADMIN_EMAIL is always on the admin list | FR13.12, SE-1 | S7 | unit |
| U-178 | `env-guards.test.js` | S7: ADMIN_EMAILS is split on commas, trimmed, lowercased and de-duplicated | FR13.12, SE-1 | S7 | unit |
| U-179 | `env-guards.test.js` | S7: an entry in ADMIN_EMAILS that is not an email stops the server from starting | FR13.12, SE-1 | S7 | unit |
| U-180 | `accountDeletionLog.test.js` | Phase 7 item 5: the log is marked accountDeleted only after the account is deleted | FR13.13 | C3 | unit |
| U-181 | `accountDeletionLog.test.js` | Phase 7 item 5: when the account deletion fails, the log is never marked | FR13.13 | C3 | unit |
| U-182 | `accountDeletionLog.test.js` | Phase 7 item 5: a plain account deletion writes no deletion log | FR13.13 | C3 | unit |
| U-183 | `csv.test.js` | B5: plain values are written as they are | FR13.6, FR13.8 | B5 | unit |
| U-184 | `csv.test.js` | B5: a comma, a quote or a line break is quoted, and quotes are doubled | FR13.6, FR13.8 | B5 | unit |
| U-185 | `csv.test.js` | B5: Urdu text is kept exactly, and quoted only when it holds a comma | FR13.6, FR13.8 | B5 | unit |
| U-186 | `csv.test.js` | B5: null and undefined are empty; numbers and booleans are written plainly | FR13.6, FR13.8 | B5 | unit |
| U-187 | `csv.test.js` | B5: a row ends with CRLF, and the file starts with a UTF-8 BOM so Excel reads Urdu correctly | FR13.6, FR13.8 | B5 | unit |
| U-188 | `statsBuckets.test.js` | B7: one entry per day, and a day with no submissions is 0 | FR13.12 | B7 | unit |
| U-189 | `statsBuckets.test.js` | B7: submissions are counted on their UTC day, across the midnight boundary | FR13.12 | B7 | unit |
| U-190 | `statsBuckets.test.js` | B7: dates before the first day or after the last are left out | FR13.12 | B7 | unit |
| U-191 | `statsBuckets.test.js` | B7: the number of entries is the number of days asked for | FR13.12 | B7 | unit |
| U-192 | `prepareDataset.test.js` | B5: a trim seeks to trimStart and keeps trimEnd - trimStart seconds, without audio | FR13.6 | B5 | unit |
| U-193 | `prepareDataset.test.js` | B5: a mirrored recording is flipped horizontally | FR13.6 | B5 | unit |
| U-194 | `prepareDataset.test.js` | B5: decimal trims keep millisecond precision and no floating-point noise | FR13.6 | B5 | unit |
| U-195 | `prepareDataset.test.js` | B5: a trim that is empty or reversed is refused | FR13.6 | B5 | unit |
| U-196 | `prepareDataset.test.js` | B5: the output is <category>/<video>/<submissionId>.mp4 with safe folder names | FR13.6 | B5 | unit |
| U-197 | `prepareDataset.test.js` | B5: every row is downloaded and converted, and the summary counts them | FR13.6 | B5 | unit |
| U-198 | `prepareDataset.test.js` | B5: a clip that already exists is skipped unless overwrite is set | FR13.6 | B5 | unit |
| U-199 | `prepareDataset.test.js` | B5: a failed row is reported and the run carries on | FR13.6 | B5 | unit |
| U-200 | `deleteAccountOrder.test.js` | Phase 8 item 6: the user is removed first, then the DeletedAccount record is written | FR13.13 | C3 | unit |
| U-201 | `deleteAccountOrder.test.js` | Phase 8 item 6: when the removal fails, no DeletedAccount record is written | FR13.13 | C3 | unit |
| U-202 | `deleteAccountOrder.test.js` | Phase 8 item 6: a failed DeletedAccount write after the removal is logged, not thrown | FR13.13 | C3 | unit |
| U-203 | `prepareDataset.test.js` | B5: FFMPEG_PATH wins over everything, as an override | FR13.6 | B5 | unit |
| U-204 | `prepareDataset.test.js` | B5: without FFMPEG_PATH, the ffmpeg-static binary when it is installed and on disk | FR13.6 | B5 | unit |
| U-205 | `prepareDataset.test.js` | B5: falls back to ffmpeg on PATH when ffmpeg-static is missing, unsupported or not downloaded | FR13.6 | B5 | unit |
| U-206 | `prepareDataset.test.js` | B5: the not-found message says npm install is enough, and names a broken FFMPEG_PATH | FR13.6 | B5 | unit |
| U-207 | `requestId.test.js` | S10: a valid id (letters, digits, hyphens, up to 64 characters) is kept as sent | SE-10 | S10 | unit |
| U-208 | `requestId.test.js` | S10: an id that is too long, empty or has any other character is replaced with a new UUID | SE-10 | S10 | unit |
| U-209 | `requestId.test.js` | S10: no header, or a repeated header (an array), gets a new UUID | SE-10 | S10 | unit |
| U-210 | `docsSync.test.js` | Docs: every API route is in the OpenAPI spec | — (documentation, no SRS requirement) | — | unit |
| U-211 | `docsSync.test.js` | Docs: every environment variable is in .env.example, .env.production.example and setup.md | — (documentation, no SRS requirement) | — | unit |
| U-212 | `traceability.test.js` | every FR13.x requirement and every checklist ID has at least one test | — (test infrastructure, no SRS requirement) | — | unit |
| U-213 | `httpServer.test.js` | D1: the server gets REQUEST_TIMEOUT_MS as requestTimeout; headersTimeout and keepAliveTimeout keep Node's defaults | FR13.8 | C1 (D1, Phase 11) | unit |
| U-214 | `httpServer.test.js` | D1: REQUEST_TIMEOUT_MS defaults to 30 minutes, takes a value, and refuses 0, text and values under 60 s | FR13.8 | C1 (D1, Phase 11) | unit |
| U-215 | `startupChecks.test.js` | D1: in a container, a loopback HOST in production is warned about | — (deployment safety, no SRS requirement) | C1, S3 (D1, Phase 11) | unit |
| U-216 | `deployConfig.test.js` | D1: the Dockerfile builds a slim production image of Node 22 that runs as the node user | QA-3 | C1 (D1, Phase 11) | unit |
| U-217 | `deployConfig.test.js` | D1: .dockerignore sends only the app: no tests, .env files, node_modules, coverage, uploads or scripts | — (deployment safety, no SRS requirement) | C1 (D1, Phase 11) | unit |
| U-218 | `deployConfig.test.js` | D1: the Coolify guide comes first and names the settings the API depends on | FR13.8, QA-3 | C1, S3 (D1, Phase 11) | unit |
| U-219 | `deployConfig.test.js` | D1: CI builds and checks the image, and deploys only from main, after every other job, through a POST webhook | QA-3 | C1 (D1, Phase 11) | unit |
| U-220 | `healthController.test.js` | D1: liveness answers 503 only when the database is down; storage is reported but never fails it | QA-3 | C1 (D1, Phase 11) | unit |
| U-221 | `requestLog.test.js` | D1: both health checks are left out of the request log, and nothing else is | — (deployment safety, no SRS requirement) | C1 (D1, Phase 11) | unit |
| U-222 | `deployConfig.test.js` | D1: the image health check uses /health/live, so a storage failure never takes the API offline | QA-3 | C1 (D1, Phase 11) | unit |
| U-223 | `sendContactBrevo.test.js` | FR13.13: every visitor value is HTML-escaped in htmlContent, and the message keeps its line breaks | FR13.13 | — (Phase 12) | unit |
| U-224 | `sendContactBrevo.test.js` | FR13.13: the verification status is in the subject and the body; topic and verification are escaped too | FR13.13 | — (Phase 12) | unit |
| U-225 | `sendContactBrevo.test.js` | FR13.13: the subject keeps its format, loses CR/LF and control characters, and is capped at 200 characters | FR13.13 | — (Phase 12) | unit |
| U-226 | `sendContactBrevo.test.js` | FR13.13: every CONTACT_INBOX_EMAIL address is a recipient, the sender is the Brevo sender, and replies go to the visitor | FR13.13 | — (Phase 12) | unit |
| U-227 | `sendContactBrevo.test.js` | FR13.13: a Brevo failure gives 502 CONTACT_DELIVERY_FAILED and logs only the topic and Brevo's status and code | FR13.13 | — (Phase 12) | unit |
| U-228 | `sendContactBrevo.test.js` | FR13.13: a network failure (no status from Brevo) is also a 502 with a log line that has no message or email | FR13.13 | — (Phase 12) | unit |
| U-229 | `emailDriver.test.js` | FR13.13: the capture driver records a contact message (no body) and the code lists still show only codes | FR13.13 | — (Phase 12) | unit |
| U-230 | `emailDriver.test.js` | FR13.13: contactService.deliver goes through emailService.sendContact, and the brevo driver sends with Brevo | FR13.13 | — (Phase 12) | unit |
| U-231 | `env-guards.test.js` | FR13.13: production refuses to start without CONTACT_INBOX_EMAIL, with a clear message | FR13.13 | — (Phase 12) | unit |
| U-232 | `env-guards.test.js` | FR13.13: CONTACT_INBOX_EMAIL is split on commas, trimmed, lowercased and de-duplicated | FR13.13 | — (Phase 12) | unit |
| U-233 | `env-guards.test.js` | FR13.13: an invalid address, or more than five, in CONTACT_INBOX_EMAIL stops the server from starting | FR13.13 | — (Phase 12) | unit |
| U-234 | `env-guards.test.js` | FR13.13: CONTACT_INBOX_EMAIL is optional outside production | FR13.13 | — (Phase 12) | unit |
| U-235 | `env-guards.test.js` | FR13.13: the old contact-provider key is no longer required, and one left in the environment is ignored | — (deployment safety, no SRS requirement) | — (Phase 12) | unit |
| U-236 | `videoProcessing.test.js` | FR13.8: the conversion drops all audio, strips all metadata and encodes H.264 yuv420p with faststart | FR13.8 | — (Phase 14) | unit |
| U-237 | `videoProcessing.test.js` | FR13.8: ffmpeg is limited to two threads and runs with stdin closed | FR13.8 | — (Phase 14) | unit |
| U-238 | `videoProcessing.test.js` | FR13.8: the short side becomes 720 (portrait stays portrait), never upscaled, with even sides | FR13.8 | — (Phase 14) | unit |
| U-239 | `videoProcessing.test.js` | FR13.8: ffprobe is asked for JSON streams and format only | FR13.8 | — (Phase 14) | unit |
| U-240 | `videoProcessing.test.js` | FR13.8: a phone video rotated 90° reads as portrait, with its probed duration and audio | FR13.8 | — (Phase 14) | unit |
| U-241 | `videoProcessing.test.js` | SE-10: a file without a video stream, or without a readable length, is refused with 422 | SE-10 | — (Phase 14) | unit |
| U-242 | `videoProcessing.test.js` | SE-10: ffprobe failing on the file (not a video at all) is a 422, not a server error | SE-10 | — (Phase 14) | unit |
| U-243 | `videoProcessing.test.js` | FR13.8: the tools run from an argument array, never through a shell | FR13.8 | — (Phase 14) | unit |
| U-244 | `videoProcessing.test.js` | FR13.8: a tool that runs past its time limit is killed (SIGKILL) and the request gets a clear 422 | FR13.8 | — (Phase 14) | unit |
| U-245 | `videoProcessing.test.js` | FR13.8: cancelling (the client went away) kills the tool | FR13.8 | — (Phase 14) | unit |
| U-246 | `videoProcessing.test.js` | FR13.8: a missing ffmpeg binary is a 503 that says uploads are unavailable, not a crash | FR13.8 | — (Phase 14) | unit |
| U-247 | `videoProcessing.test.js` | FR13.8: one conversion at a time by default; the next waits, and a long queue answers 503 | FR13.8 | — (Phase 14) | unit |
| U-248 | `videoProcessing.test.js` | FR13.8: two may run at once when configured, and a failed task frees its slot | FR13.8 | — (Phase 14) | unit |
| U-249 | `videoProcessing.test.js` | FR13.8: a request cancelled while it waits leaves the queue and never runs | FR13.8 | — (Phase 14) | unit |
| U-250 | `videoProcessing.test.js` | FR13.8: after a successful conversion the converted file is handed over, then deleted | FR13.8 | — (Phase 14) | unit |
| U-251 | `videoProcessing.test.js` | FR13.8: when storing fails, or ffmpeg fails, no temporary file is left | FR13.8 | — (Phase 14) | unit |
| U-252 | `videoProcessing.test.js` | FR13.8: when the request is cancelled mid-conversion, ffmpeg is killed and no temporary file is left | FR13.8 | — (Phase 14) | unit |
| U-253 | `deployConfig.test.js` | FR13.8: the runtime image installs ffmpeg and ffprobe from Debian, without recommended packages, and cleans the apt lists | FR13.8 | — (Phase 14) | unit |
| U-254 | `env-guards.test.js` | FR13.7: MAX_FILE_UPLOAD_MB defaults to 300 and the camera limit stays at 100; a bad value stops the server | FR13.7 | — (Phase 14) | unit |
| U-255 | `env-guards.test.js` | FR13.8: TRANSCODE_CONCURRENCY defaults to 1 and takes 1 to 4; ffmpeg and ffprobe come from PATH unless FFMPEG_PATH / FFPROBE_PATH say otherwise | FR13.8 | — (Phase 14) | unit |
| U-256 | `videoProcessing.test.js` | E1: ffprobe and ffmpeg may open local files only (-protocol_whitelist file, before the input) | FR13.8 | — (Phase 16) | unit |
| U-257 | `mongooseOptions.test.js` | E2: no query asks for the updated document with `new: true` (deprecated in mongoose 9); returnDocument is used instead | — (deployment safety, no SRS requirement) | — (Phase 16) | unit |
| U-258 | `archiveNames.test.js` | D1: folder names keep the letters and case (Urdu too) and drop only slashes, colons, the other characters Windows refuses, and control characters | FR13.8 | — (Phase 16) | unit |
| U-259 | `archiveNames.test.js` | D1: the contributor folder is "Name (id6)", with the last six characters of the id | FR13.8 | — (Phase 16) | unit |
| U-260 | `archiveNames.test.js` | D1: an empty category or sign name falls back to the English title, then the id, never "untitled" | FR13.8 | — (Phase 16) | unit |
| U-261 | `archiveNames.test.js` | D1: the file name carries the sign, a two-digit take number and the date in Pakistan | FR13.8 | — (Phase 16) | unit |
| U-262 | `archiveNames.test.js` | D1: one take's place: commons/<Name (id6)>/<Category>/<Sign>/<file> | FR13.8 | — (Phase 16) | unit |
| U-263 | `googleDriveDriver.test.js` | D3: move() re-parents and renames a file with one files.update, keeping its Drive id | FR13.8 | — (Phase 16) | unit |
| U-264 | `googleDriveDriver.test.js` | D3: move() does nothing for a file already in place with its name | FR13.8 | — (Phase 16) | unit |
| U-265 | `googleDriveDriver.test.js` | D2: renameFolder() is one files.update with the new name | FR13.8 | — (Phase 16) | unit |
| U-266 | `googleDriveDriver.test.js` | D3: removeFolderIfEmpty() deletes a folder of empty folders, and keeps one that holds a file | FR13.8 | — (Phase 16) | unit |
| U-267 | `deployConfig.test.js` | Phase 16.1: the image carries exactly one script, the Drive layout migration, and the image check runs it | — (deployment safety, no SRS requirement) | — (Phase 16.1) | unit |
| U-268 | `migrateDriveLayoutCli.test.js` | M2: the options: a dry run by default, --apply, --limit <n>, --csv <file> and --help | FR13.8 | — (Phase 16.1) | unit |
| U-269 | `migrateDriveLayoutCli.test.js` | M3: --help prints the usage and exits 0 without a database or any environment | FR13.8 | — (Phase 16.1) | unit |
| U-270 | `archiveNames.test.js` | T1: the day is Pakistan's (Asia/Karachi, UTC+5) by default, or the given ARCHIVE_TIMEZONE | FR13.8 | — (Phase 16.1) | unit |
| U-271 | `env-guards.test.js` | T2: ARCHIVE_TIMEZONE defaults to Asia/Karachi, takes any IANA zone or UTC, and refuses anything else | — (deployment safety, no SRS requirement) | — (Phase 16.1) | unit |
| U-272 | `adminBootLog.test.js` | L1: creating the env admin logs its email hash, and no line holds an @ | — (deployment safety, no SRS requirement) | — (Phase 16.1) | unit |
| U-273 | `adminBootLog.test.js` | L1: promoting an existing account to admin logs no email address either | — (deployment safety, no SRS requirement) | — (Phase 16.1) | unit |

## 2. Backend integration tests — `backend/tests/integration/`

Each file uses `tests/support/apiContext.js`: the real Express app, a fresh in-memory
MongoDB, local storage in a temporary folder, captured email and a recording contact sender.

| ID | Test file | Test name | Requirement | Checklist | Level |
| --- | --- | --- | --- | --- | --- |
| I-01 | `api-basics.test.js` | root advertises the API and favicon is ignored | — (API metadata, no SRS requirement) | — | integration |
| I-02 | `api-basics.test.js` | health check reports the database | QA-3 | — | integration |
| I-03 | `api-basics.test.js` | public landing stats return aggregate counts without authentication | UI 3.1.1.3 | B2 (to extend) | integration |
| I-04 | `api-basics.test.js` | unknown routes and bad JSON use the error shape | SE-10 | — | integration |
| I-05 | `api-basics.test.js` | cross-origin writes are refused, allowed origin passes | SE-9 | — | integration |
| I-06 | `api-auth.test.js` | signup validates every field | FR13.1, SE-10 | — | integration |
| I-07 | `api-auth.test.js` | signup only creates an account after consent and never leaks the hash or accepts a role | FR13.1, OR-19, SE-1, SE-2, SE-3 | — | integration |
| I-08 | `api-auth.test.js` | password reset codes are one-time and replace the old password | FR13.1, SE-3 | — | integration |
| I-09 | `api-auth.test.js` | duplicate emails conflict, case-insensitively | FR13.1 | B3 (to change) | integration |
| I-10 | `api-auth.test.js` | login: wrong password and unknown email give the same answer | FR13.1 | — | integration |
| I-11 | `api-auth.test.js` | session, logout and tampered cookies | SE-2 | S6 (to extend) | integration |
| I-12 | `api-auth.test.js` | the env admin exists once, has the admin role, and re-running is harmless | FR13.12, SE-1 | S7 (to extend) | integration |
| I-13 | `api-auth.test.js` | admin-only routes reject contributors and visitors | FR13.12, SE-1, SE-9 | — | integration |
| I-14 | `api-consent.test.js` | creates the account only after consent and records the acceptance time | OR-19 | — | integration |
| I-15 | `api-consent.test.js` | declining consent discards the unfinished signup | OR-19 | — | integration |
| I-16 | `api-consent.test.js` | legacy accounts without consent cannot submit until they accept | OR-19 | — | integration |
| I-17 | `api-profile-connections.test.js` | normalises, validates, and disconnects | FR13.10, SE-9, SE-10 | — | integration |
| I-18 | `api-categories.test.js` | only admins write; names are unique regardless of case | FR13.2, FR13.11, SE-1, SE-10 | — | integration |
| I-19 | `api-categories.test.js` | update and public listing | FR13.2, FR13.11, SE-10 | — | integration |
| I-20 | `api-videos.test.js` | upload needs a real video file | FR13.11, SE-1, SE-10 | B6 (to extend) | integration |
| I-21 | `api-videos.test.js` | admin uploads with and without a poster; the API hides storage internals | FR13.11 | — | integration |
| I-22 | `api-videos.test.js` | admin can register a direct HTTPS video URL with a stored poster | FR13.11 | — | integration |
| I-23 | `api-videos.test.js` | external video URLs require HTTPS and a poster, and cannot be combined with an upload | FR13.11, SE-10 | — | integration |
| I-24 | `api-videos.test.js` | visibility: contributors and visitors only see published, categorised videos | FR13.2, FR13.11, SE-1 | — | integration |
| I-25 | `api-videos.test.js` | published files stream publicly with Range support | FR13.3, SE-1 | — | integration |
| I-26 | `api-videos.test.js` | posters are served as images | FR13.3 | — | integration |
| I-27 | `api-videos.test.js` | editing: moving categories appends to the end of that path | FR13.11, SE-1, SE-10 | — | integration |
| I-28 | `api-demo-video.test.js` | admins can upload, replace, and delete the public demo video | FR13.11, SE-1 | — | integration |
| I-29 | `api-submissions.test.js` | archive and database failures release cooldown and remove any archived file | FR13.8, FR13.9 | B1 | integration |
| I-30 | `api-submissions.test.js` | input is checked before anything is stored | FR13.6, FR13.7, SE-9, SE-10 | — | integration |
| I-31 | `api-submissions.test.js` | a valid submission is stored and listed | FR13.8, SE-6 | — | integration |
| I-32 | `api-submissions.test.js` | COOLDOWN: a second submission for the same video, too soon, is refused and stores nothing | FR13.9 | — | integration |
| I-33 | `api-submissions.test.js` | COOLDOWN: concurrent double-submits for the same video produce exactly one submission | FR13.9 | — | integration |
| I-34 | `api-submissions.test.js` | COOLDOWN: once it elapses, the same video can be submitted again, as a new, separate recording | FR13.9 | — | integration |
| I-35 | `api-submissions.test.js` | a submission can never be edited, deleted, or read once archived | FR13.8 | — | integration |
| I-36 | `api-submissions.test.js` | deleting a base video keeps contributors' submissions on record | FR13.8, FR13.11 | — | integration |
| I-37 | `api-admin-stats-contact.test.js` | stats add up | FR13.12, SE-1 | B7 (to extend) | integration |
| I-38 | `api-admin-stats-contact.test.js` | deleting a category unassigns its videos instead of deleting them | FR13.11 | — | integration |
| I-39 | `api-admin-stats-contact.test.js` | contact delivery requires matching account email and enforces quotas; S4: refusals never block the device | FR13.13, SE-1, SE-10 | S4 | integration |
| I-40 | `api-admin-stats-contact.test.js` | oversized uploads are rejected with 413 | FR13.7, SE-10 | — | integration |
| I-41 | `api-admin-user-controls.test.js` | suspending a user blocks its existing session and login; reactivation restores access | FR13.12, SE-2 | — | integration |
| I-42 | `api-admin-user-controls.test.js` | contributors can delete their account without removing submitted recordings | FR13.13, SE-2 | C3 (to change) | integration |
| I-43 | `api-admin-user-controls.test.js` | admin deletion removes the account and cooldowns but retains submissions and recordings | FR13.12 | C3 (to change) | integration |
| I-44 | `api-admin-user-controls.test.js` | device restrictions reject matching IDs, expose only a hint, and can be removed | FR13.12 | S10 | integration |
| I-45 | `api-admin-user-controls.test.js` | IP restrictions block API traffic while admin routes remain available for recovery | FR13.12 | — | integration |
| I-46 | `api-basics.test.js` | C1: health reports database and storage status | QA-3 | C1 | integration |
| I-47 | `api-basics.test.js` | S3: without TRUST_PROXY a forged X-Forwarded-For is ignored | FR13.12 | S3 | integration |
| I-48 | `api-basics.test.js` | C4: the session cookie is host-only, HttpOnly and SameSite=Lax | SE-2 | C4 | integration |
| I-49 | `api-proxy.test.js` | S3: with TRUST_PROXY=true the client IP comes from X-Forwarded-For | FR13.12 | S3 | integration |
| I-50 | `api-storage-drive.test.js` | C5: removes the temp file after a Drive upload of a reference video and its poster | FR13.8, FR13.11 | C5 | integration |
| I-51 | `api-storage-drive.test.js` | C5: removes the temp file after a Drive upload of a contributor recording | FR13.8 | C5 | integration |
| I-52 | `api-storage-drive.test.js` | C5: removes the temp file after a Drive upload of the demo video | FR13.11 | C5 | integration |
| I-53 | `api-storage-drive.test.js` | B1: when the database write and the Drive clean-up both fail, the original error is returned and the cooldown is released | FR13.8, FR13.9 | B1 | integration |
| I-54 | `api-storage-drive.test.js` | B1: a failed removal of the previous demo video keeps the new one playable | FR13.11 | B1 | integration |
| I-55 | `api-storage-drive.test.js` | B6: .m4a and .3gp recordings are rejected with 422 and nothing is stored | FR13.8, SE-10 | B6 | integration |
| I-56 | `api-storage-drive.test.js` | C5: old temp files are cleared when storage initializes at startup | FR13.8 | C5 | integration |
| I-57 | `api-contact.test.js` | S4: a signed-out general message gets 403 and the device is not blocked afterwards | FR13.13 | S4 | integration |
| I-58 | `api-contact.test.js` | S4: a signed-in message from another email gets 403 and the device is not blocked | FR13.13 | S4 | integration |
| I-59 | `api-contact.test.js` | S4: the site-wide cap answers 429 without blocking, and deletion requests are exempt from it | FR13.13 | S4 | integration |
| I-60 | `api-contact.test.js` | S4: two signed-out deletion requests a day per IP; the third gets 429 and nothing is blocked | FR13.13 | S4 | integration |
| I-61 | `api-contact.test.js` | S4: a failed forward releases the sender quota | FR13.13 | S4 | integration |
| I-62 | `api-contact.test.js` | D4: a signed-out request for an account is saved unverified, a code is emailed, and the code verifies it | FR13.13 | S4 | integration |
| I-63 | `api-contact.test.js` | D4: five wrong codes kill the code, so even the right one fails afterwards | FR13.13 | S4 | integration |
| I-64 | `api-contact.test.js` | D4: an expired code is refused | FR13.13 | S4 | integration |
| I-65 | `api-contact.test.js` | D4: resend is refused within a minute of the last send, then sends a new code | FR13.13 | S4 | integration |
| I-66 | `api-contact.test.js` | D4: a signed-in deletion request is verified at once and does not use the one-a-day quota | FR13.13 | S4 | integration |
| I-67 | `api-contact.test.js` | D4: a request for an email with no account sends no code and stays unverified | FR13.13 | S4 | integration |
| I-68 | `api-contact.test.js` | D4: unknown ids and malformed codes are refused | FR13.13 | S4 | integration |
| I-69 | `api-contact.test.js` | D4: the admin inbox shows verified and status, and never the code fields | FR13.13 | S4 | integration |
| I-70 | `api-contact.test.js` | S4: the sixth code for one request is refused and no sixth email is sent | FR13.13 | S4 | integration |
| I-71 | `api-contact.test.js` | S4: requests from different IPs for the same address stop at five code emails a day | FR13.13 | S4 | integration |
| I-72 | `api-contact.test.js` | S4: two simultaneous resends of one request send one email | FR13.13 | S4 | integration |
| I-73 | `api-admin-deletion.test.js` | C3: deleting recordings removes the Drive files and the documents, and logs it without the email | FR13.13 | C3 | integration |
| I-74 | `api-admin-deletion.test.js` | C3: a partial failure is reported, the failed document is kept, and a retry finishes | FR13.13 | C3 | integration |
| I-75 | `api-admin-deletion.test.js` | C3: deleting an account with withRecordings=true removes the recordings too | FR13.13 | C3 | integration |
| I-76 | `api-admin-deletion.test.js` | C3: the account is kept (409) when a recording cannot be deleted | FR13.13 | C3 | integration |
| I-77 | `api-admin-deletion.test.js` | C3: plain account deletion still keeps the recordings, and records the account | FR13.13 | C3 | integration |
| I-78 | `api-admin-deletion.test.js` | C3: a contributor deleting their own account is recorded too | FR13.13 | C3 | integration |
| I-79 | `api-admin-deletion.test.js` | C3: an unknown contributor id gives 404 | FR13.13 | C3 | integration |
| I-80 | `api-admin-deletion.test.js` | C3: the lookup finds a deleted account by email, and by message id, with its recordings | FR13.13 | C3 | integration |
| I-81 | `api-admin-deletion.test.js` | C3: the lookup finds a current account, and both kinds after a re-signup | FR13.13 | C3 | integration |
| I-82 | `api-admin-deletion.test.js` | C3: the lookup needs exactly one of email or message id | FR13.13 | C3 | integration |
| I-83 | `api-admin-deletion.test.js` | C3: a contributor's submissions are listed a page at a time | FR13.13 | C3 | integration |
| I-84 | `api-admin-deletion.test.js` | C3: messages can be filtered by topic, status and verified | FR13.13, SE-1 | C3 | integration |
| I-85 | `api-admin-deletion.test.js` | C3: marking a message done or rejected records who and when; reopening clears it | FR13.13 | C3 | integration |
| I-86 | `api-account-security.test.js` | S2: five wrong passwords lock the account, even against the right password | SE-4 | S2 | integration |
| I-87 | `api-account-security.test.js` | S2: once the lock has passed, logging in works and clears it | SE-4 | S2 | integration |
| I-88 | `api-account-security.test.js` | S2: a successful login resets the count | SE-4 | S2 | integration |
| I-89 | `api-account-security.test.js` | S2: a password reset ends a lockout | SE-4 | S2 | integration |
| I-90 | `api-account-security.test.js` | S6: after logout the old token no longer works, even if replayed | SE-2, SE-9 | S6 | integration |
| I-91 | `api-account-security.test.js` | S6: logging out on one device ends the session on every other device | SE-2, SE-9 | S6 | integration |
| I-92 | `api-account-security.test.js` | S6: logout without a session still answers 204 | SE-2, SE-9 | S6 | integration |
| I-93 | `api-account-security.test.js` | a wrong current password is refused with 401 and changes nothing | SE-2, SE-3 | — | integration |
| I-94 | `api-account-security.test.js` | a mismatched confirmation or the same password is refused with 422 | SE-2, SE-3 | — | integration |
| I-95 | `api-account-security.test.js` | S6: a password change keeps this session, ends every other one, and the new password works | SE-2, SE-9 | S6 | integration |
| I-96 | `api-account-security.test.js` | S9: a new sign-up expires 24 hours later, and finishing it removes the expiry | FR13.1 | S9 | integration |
| I-97 | `api-account-security.test.js` | S9: sign-ups from before the TTL index get an expiry 24 h after they were created | FR13.1 | S9 | integration |
| I-98 | `api-account-security.test.js` | B3: signing up again with an unfinished email succeeds, updates the details and restarts the expiry | FR13.1 | B3 | integration |
| I-99 | `api-account-security.test.js` | B3: the password is checked with the code, so only the person who chose it can finish | FR13.1 | B3 | integration |
| I-100 | `api-account-security.test.js` | B3: a finished account still answers 409 to a new sign-up | FR13.1 | B3 | integration |
| I-101 | `api-account-security.test.js` | codes expire after 10 minutes | FR13.1 | — | integration |
| I-102 | `api-account-security.test.js` | B2: public and admin stats count only contributors who finished sign-up | UI 3.1.1.3, FR13.12 | B2 | integration |
| I-103 | `api-account-security.test.js` | B3: a consent token from before a re-signup is refused, and the other person never gets an account | FR13.1, SE-9 | B3 | integration |
| I-104 | `api-account-security.test.js` | B3: declining with a token from before a re-signup is refused and the sign-up is kept | FR13.1, SE-9 | B3 | integration |
| I-105 | `api-account-security.test.js` | S2: five wrong current passwords lock the account, the session stays, and login is locked too | SE-4 | S2 | integration |
| I-106 | `api-account-security.test.js` | B3: consent that lands while a re-signup is hashing wins; the re-signup gets 409 and changes nothing | FR13.1, SE-9 | B3 | integration |
| I-107 | `api-account-security.test.js` | B3: a re-signup that commits between consent's check and its write wins; consent gets 400 | FR13.1, SE-9 | B3 | integration |
| I-108 | `api-account-security.test.js` | B3: a re-signup that commits between decline's check and its delete wins; decline gets 400 and the sign-up is kept | FR13.1, SE-9 | B3 | integration |
| I-109 | `api-account-security.test.js` | B3: stress, 10 re-signups racing consent: exactly one wins every time and the other person never logs in | FR13.1, SE-9 | B3 | integration |
| I-110 | `api-account-security.test.js` | B3: the conditional writes treat an account with no authVersion field as version 0 | FR13.1, SE-9 | B3 | integration |
| I-111 | `api-admin-audit.test.js` | S7: category create, update and delete | FR13.12, SE-1 | S7 | integration |
| I-112 | `api-admin-audit.test.js` | S7: video create, update and delete | FR13.12, SE-1 | S7 | integration |
| I-113 | `api-admin-audit.test.js` | S7: demo video upload and delete | FR13.12, SE-1 | S7 | integration |
| I-114 | `api-admin-audit.test.js` | S7: user suspend, reactivate and delete | FR13.12, SE-1 | S7 | integration |
| I-115 | `api-admin-audit.test.js` | S7: deleting recordings writes one entry; deleting an account with its recordings writes two | FR13.12, SE-1 | S7 | integration |
| I-116 | `api-admin-audit.test.js` | S7: restriction create and remove, with only the hint and never the raw IP | FR13.12, SE-1 | S7 | integration |
| I-117 | `api-admin-audit.test.js` | S7: changing a message status | FR13.12, SE-1 | S7 | integration |
| I-118 | `api-admin-audit.test.js` | S7: a refused action (404) writes nothing | FR13.12, SE-1 | S7 | integration |
| I-119 | `api-admin-audit.test.js` | S7: the startup sync promotes a listed account, which then acts under its own name, and demotes it when removed from the list | FR13.12, SE-1 | S7 | integration |
| I-120 | `api-admin-audit.test.js` | S7: the log is listed newest first, a page at a time | FR13.12, SE-1 | S7 | integration |
| I-121 | `api-admin-audit.test.js` | S7: the log filters by admin, by the system and by action | FR13.12, SE-1 | S7 | integration |
| I-122 | `api-admin-audit.test.js` | S7: bad filters and page values are refused with 422 | FR13.12, SE-1 | S7 | integration |
| I-123 | `api-admin-audit.test.js` | S7: an admin who has since been deleted is shown as a deleted account | FR13.12, SE-1 | S7 | integration |
| I-124 | `api-admin-audit.test.js` | S7: no entry holds an email address | FR13.12, SE-1 | S7 | integration |
| I-125 | `api-admin-deletion.test.js` | Phase 7 item 5: when the account deletion itself fails, DeletionLog.accountDeleted stays false and the account is kept | FR13.13 | C3 | integration |
| I-126 | `api-admin-submissions.test.js` | B5: lists every submission newest first, with the export fields and the contributor name for the table | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-127 | `api-admin-submissions.test.js` | B5: filters by category, video, contributor and date range | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-128 | `api-admin-submissions.test.js` | B5: cursor paging returns every row exactly once, even when a row is deleted between pages | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-129 | `api-admin-submissions.test.js` | B5: bad filters are refused with 422 | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-130 | `api-admin-submissions.test.js` | B5: the CSV has exactly the export columns, one row per submission, and survives Urdu, commas and quotes | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-131 | `api-admin-submissions.test.js` | B5: the JSON export is an array of objects with the same columns, and honours the filters | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-132 | `api-admin-submissions.test.js` | B5: neither export holds an email address, nor a name outside contributorFolder and archivePath | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-133 | `api-admin-submissions.test.js` | B5: an export with no matching rows is just the header, or an empty array | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-134 | `api-admin-submissions.test.js` | B5: each export writes one activity entry with the format and the filters | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-135 | `api-admin-submissions.test.js` | B5: an unknown format or a bad filter is refused with 422 | FR13.6, FR13.8, SE-1 | B5 | integration |
| I-136 | `api-admin-stats.test.js` | B7: the summary, activity, categories, top lists and recent list cover the chosen days | FR13.12 | B7 | integration |
| I-137 | `api-admin-stats.test.js` | B7: userId narrows everything to one contributor | FR13.12 | B7 | integration |
| I-138 | `api-admin-stats.test.js` | B7: categoryId narrows everything to one category, and the other categories show 0 | FR13.12 | B7 | integration |
| I-139 | `api-admin-stats.test.js` | B7: the existing fields are still there, and totals stay all-time | FR13.12 | B7 | integration |
| I-140 | `api-admin-stats.test.js` | B7: an empty range gives zeros and no top category | FR13.12 | B7 | integration |
| I-141 | `api-admin-stats.test.js` | B7: bad filters are refused with 422 | FR13.12 | B7 | integration |
| I-142 | `api-admin-users-paging.test.js` | B7: without limit the answer is the full array, as before | FR13.12, SE-6 | B7 | integration |
| I-143 | `api-admin-users-paging.test.js` | B7: with limit, pages of { items, nextCursor, total } cover every account exactly once | FR13.12, SE-6 | B7 | integration |
| I-144 | `api-admin-users-paging.test.js` | B7: role and a name or email search narrow the page | FR13.12, SE-6 | B7 | integration |
| I-145 | `api-admin-users-paging.test.js` | B7: regex characters in the search are matched literally | FR13.12, SE-6 | B7 | integration |
| I-146 | `api-admin-users-paging.test.js` | B7: bad paging values are refused with 422 | FR13.12, SE-6 | B7 | integration |
| I-147 | `api-admin-users-paging.test.js` | B7: ?mine=true gives an admin only their own submissions; without it, everyone's as before | FR13.12, SE-6 | B7 | integration |
| I-148 | `api-admin-users-paging.test.js` | B7: ?limit gives the paged shape; a contributor still sees only their own | FR13.12, SE-6 | B7 | integration |
| I-149 | `api-admin-deletion.test.js` | Phase 8 item 6: when removing the account fails, no DeletedAccount record is left and the lookup shows only the current account | FR13.13 | C3 | integration |
| I-150 | `api-admin-export-stream.test.js` | B5: the CSV is the BOM, the header and one CRLF line per row, quoted where needed, oldest first | FR13.6, FR13.8 | B5 | integration |
| I-151 | `api-admin-export-stream.test.js` | B5: the JSON is "[", one row per line separated by commas, then "]" | FR13.6, FR13.8 | B5 | integration |
| I-152 | `api-admin-export-stream.test.js` | B5: an empty result is the BOM and header alone, or exactly "[]" | FR13.6, FR13.8 | B5 | integration |
| I-153 | `api-admin-export-stream.test.js` | B5: the client leaving part-way closes the MongoDB cursor within 2 s, and the next export still works | FR13.6, FR13.8 | B5 | integration |
| I-154 | `api-admin-export-stream.test.js` | B5: a full export of every row still completes | FR13.6, FR13.8 | B5 | integration |
| I-155 | `api-admin-export-stream.test.js` | B5: a database error part-way cuts the download, is logged as an error, and closes the cursor | FR13.6, FR13.8 | B5 | integration |
| I-156 | `prepare-dataset.test.js` | B5: the run makes both clips at category/title/submissionId.mp4, Urdu title included | FR13.6 | B5 | integration |
| I-157 | `prepare-dataset.test.js` | B5: each clip is trimmed to its trimStart–trimEnd: 2.00 s and 5.00 s | FR13.6 | B5 | integration |
| I-158 | `prepare-dataset.test.js` | B5: the mirrored clip is flipped back (red box on the right); the other is not (red on the left) | FR13.6 | B5 | integration |
| I-159 | `prepare-dataset.test.js` | B5: the clips are H.264 MP4 without audio | FR13.6 | B5 | integration |
| I-160 | `api-request-id.test.js` | S10: a valid incoming X-Request-Id is echoed back unchanged | SE-10 | S10 | integration |
| I-161 | `api-request-id.test.js` | S10: an invalid one is never echoed: the response carries a fresh UUID | SE-10 | S10 | integration |
| I-162 | `api-request-id.test.js` | S10: without the header, every response gets its own UUID | SE-10 | S10 | integration |
| I-163 | `requestTimeout.test.js` | D1: an upload slower than REQUEST_TIMEOUT_MS is cut off with 408; one within it gets its response | FR13.8 | C1 (D1, Phase 11) | integration |
| I-164 | `api-health-live.test.js` | D1: /health/live answers 503 when the database is down | QA-3 | C1 (D1, Phase 11) | integration |
| I-165 | `api-health-live.test.js` | D1: with storage failing, /health/live answers 200 with storage false while /health answers 503 | QA-3 | C1 (D1, Phase 11) | integration |
| I-166 | `api-health-live.test.js` | D1: with storage failing, login and browsing still work | FR13.1, QA-3 | C1 (D1, Phase 11) | integration |
| I-167 | `api-health-live.test.js` | D1: the health checks retry storage, and /health is ok once it works again | QA-3 | C1 (D1, Phase 11) | integration |
| I-168 | `api-contact.test.js` | FR13.13: a signed-in message records exactly one contact email to every inbox address, with replies to the sender | FR13.13 | — (Phase 12) | integration |
| I-169 | `api-contact.test.js` | FR13.13: a signed-out deletion request records one contact email marked verification pending | FR13.13 | — (Phase 12) | integration |
| I-170 | `api-submission-file.test.js` | FR13.8: a phone video is converted: no audio, rotation applied (portrait 720×1280), H.264 yuv420p MP4, no location or device metadata | FR13.8 | — (Phase 14) | integration |
| I-171 | `api-submission-file.test.js` | FR13.8: a small landscape WebM is not upscaled and becomes an MP4 | FR13.8 | — (Phase 14) | integration |
| I-172 | `api-submission-file.test.js` | FR13.8: the original file name is never stored, and the stored length is the probed one | FR13.8 | — (Phase 14) | integration |
| I-173 | `api-submission-file.test.js` | FR13.8: without a trim end the whole probed length is kept; trims are checked against the probed length, not the client's | FR13.8 | — (Phase 14) | integration |
| I-174 | `api-submission-file.test.js` | B5: the export has a source column: upload for files, camera for recordings (old ones included) | FR13.8 | B5 (Phase 14) | integration |
| I-175 | `api-submission-file.test.js` | FR13.8: without the self-recorded declaration the upload is refused with 422 and nothing is kept | FR13.8 | — (Phase 14) | integration |
| I-176 | `api-submission-file.test.js` | SE-10: a file that is not a video (text, or sound only) is refused with 422 | SE-10 | — (Phase 14) | integration |
| I-177 | `api-submission-file.test.js` | FR13.7: a video longer than 10 minutes is refused with 422 | FR13.7 | — (Phase 14) | integration |
| I-178 | `api-submission-file.test.js` | FR13.7: a file over MAX_FILE_UPLOAD_MB is refused with 413 and leaves no temporary file | FR13.7 | — (Phase 14) | integration |
| I-179 | `api-submission-file.test.js` | FR13.8: an upload the client abandons half-way leaves no temporary file | FR13.8 | — (Phase 14) | integration |
| I-180 | `api-admin-submission-delete.test.js` | E3: deletes the submission and its Drive file, and writes a submission.delete entry naming them | FR13.12, SE-1 | — (Phase 16) | integration |
| I-181 | `api-admin-submission-delete.test.js` | E3: without the confirmation, or with a different id, nothing is deleted (422) | FR13.12, SE-10 | — (Phase 16) | integration |
| I-182 | `api-admin-submission-delete.test.js` | E3: a Drive failure keeps the submission (502), so the pointer to the file is not lost | FR13.12 | — (Phase 16) | integration |
| I-183 | `api-admin-submission-delete.test.js` | E3: an unknown submission is 404, and contributors cannot delete (403) | FR13.12, SE-1 | — (Phase 16) | integration |
| I-184 | `api-drive-layout.test.js` | D1: commons/<Name (id6)>/<Category>/<Sign>/<slug>__take-NN__<date>, with readable folder names and take numbers | FR13.8 | — (Phase 16) | integration |
| I-185 | `api-drive-layout.test.js` | D1: an Urdu-only sign title keeps its folder name, and the file name falls back to the video id | FR13.8 | — (Phase 16) | integration |
| I-186 | `api-drive-layout.test.js` | D2: the contributor folder id is kept on the user, and a new name renames that one folder | FR13.8 | — (Phase 16) | integration |
| I-187 | `api-drive-layout.test.js` | D2: a failed rename is logged and the take is still stored | FR13.8 | — (Phase 16) | integration |
| I-188 | `api-drive-layout.test.js` | D1: the user's archive folder is never sent to the browser | FR13.8, SE-6 | — (Phase 16) | integration |
| I-189 | `api-drive-layout.test.js` | D4: takeNumber and contributorFolder are export columns, and archivePath is the new path | FR13.6, FR13.8 | — (Phase 16) | integration |
| I-190 | `api-drive-layout.test.js` | D4: the "by sign" CSV lists sign → contributor → take → Drive link, grouped by sign | FR13.6, FR13.8 | — (Phase 16) | integration |
| I-191 | `api-drive-layout.test.js` | D4: an unknown view is refused | SE-10 | — (Phase 16) | integration |
| I-192 | `api-drive-layout.test.js` | D3: a dry run changes nothing; --apply moves files (same Drive ids), sets archivePath and take numbers, removes empty old folders; a second run does nothing | FR13.8 | — (Phase 16) | integration |
| I-193 | `api-drive-layout.test.js` | D3: a move that fails is reported and left as it was, and a folder that still holds a file is kept | FR13.8 | — (Phase 16) | integration |
| I-194 | `api-drive-layout.test.js` | D1: a take number is never used twice: takes 1 and 2, take 1 deleted, the next take is 3 | FR13.8 | — (Phase 16) | integration |
| I-195 | `api-drive-layout.test.js` | D1: older takes without a number count by how many there are | FR13.8 | — (Phase 16) | integration |
| I-196 | `api-drive-layout.test.js` | D3: a take that already has a number keeps it; only takes without one are numbered, after the highest so far | FR13.8 | — (Phase 16) | integration |
| I-197 | `api-deleted-contributor-folder.test.js` | X1: deleting your own account renames your folder to "Deleted contributor (<id6>)" and keeps the recording | FR13.13 | — (Phase 16.1) | integration |
| I-198 | `api-deleted-contributor-folder.test.js` | X2: an admin deleting the account (recordings kept) renames the folder too | FR13.13 | — (Phase 16.1) | integration |
| I-199 | `api-deleted-contributor-folder.test.js` | X3: an admin deleting the account with its recordings removes the emptied folder | FR13.13 | — (Phase 16.1) | integration |
| I-200 | `api-deleted-contributor-folder.test.js` | X4: a rename that fails still deletes the account, logs the folder id (no name) and adds an activity entry | FR13.13 | — (Phase 16.1) | integration |
| I-201 | `api-drive-layout.test.js` | M1: --limit 1 moves only the first file; the rest is reported "would move", and a later run moves it | FR13.8 | — (Phase 16.1) | integration |
| I-202 | `api-drive-layout.test.js` | T3: the migration names files by the day in Pakistan, as new takes are: 20:30 UTC on the 30th is the 1st | FR13.8 | — (Phase 16.1) | integration |

## 3. Backend security tests — `backend/tests/security/`

| ID | Test file | Test name | Requirement | Checklist | Level |
| --- | --- | --- | --- | --- | --- |
| S-01 | `access-matrix.test.js` | `<METHOD> <path>` enforces its access rules (one case per registered route) | FR13.12, SE-1, SE-9 | — | security |
| S-02 | `access-matrix.test.js` | every registered route has a matrix entry | SE-1, SE-9 | — | security |
| S-03 | `test-hooks.test.js` | E2E_TEST_HOOKS is off in this environment | — (deployment safety, no SRS requirement) | — | security |
| S-04 | `test-hooks.test.js` | GET /__test/emails does not exist without E2E_TEST_HOOKS | — (deployment safety, no SRS requirement) | — | security |
| S-05 | `test-hooks.test.js` | the router stack contains no /__test route | — (deployment safety, no SRS requirement) | — | security |
| S-06 | `production-errors.test.js` | S5: the production 503 has no detail and does not echo the error | — (deployment safety, no SRS requirement) | S5 | security |
| S-07 | `production-errors.test.js` | S5: every route answers with the same generic body while initialization fails | — (deployment safety, no SRS requirement) | S5 | security |
| S-08 | `production-errors.test.js` | C1: the production health check reports the failure as booleans only | QA-3 | C1, S5 | security |
| S-09 | `listen-address.test.js` | S3: the production server answers on loopback, where Nginx connects | FR13.12 | S3 | security |
| S-10 | `listen-address.test.js` | S3: the production server refuses connections on the machine's network addresses | FR13.12 | S3 | security |
| S-11 | `upload-types.test.js` | B6: disguised files are rejected on the contributor recording route | FR13.8, SE-10 | B6 | security |
| S-12 | `upload-types.test.js` | B6: disguised files are rejected on the reference video route | FR13.11, SE-10 | B6 | security |
| S-13 | `upload-types.test.js` | B6: disguised files are rejected on the demo video route | FR13.11, SE-10 | B6 | security |
| S-14 | `contact-verification.test.js` | D4: sending a request answers the same, in shape and time, with and without an account | FR13.13 | S4 | security |
| S-15 | `contact-verification.test.js` | D4: a wrong code and a resend answer the same with and without an account | FR13.13 | S4 | security |
| S-16 | `contact-verification.test.js` | D4: a NoSQL operator in place of the code is rejected as invalid input | FR13.13, SE-10 | S4 | security |
| S-17 | `contact-verification.test.js` | D4: the code routes are rate limited separately from the contact form | FR13.13 | S4 | security |
| S-18 | `admin-deletion.test.js` | C3: no DeletionLog or DeletedAccount document contains the email, in any field | FR13.13 | C3 | security |
| S-19 | `admin-deletion.test.js` | C3: query operators are refused in place of an email, an id or a cursor | FR13.13, SE-10 | C3 | security |
| S-20 | `jwt.test.js` | S6: a correctly signed token for the current version is accepted (control) | SE-2, SE-9 | S6 | security |
| S-21 | `jwt.test.js` | S6: a tampered token is rejected | SE-2, SE-9 | S6 | security |
| S-22 | `jwt.test.js` | S6: an expired token is rejected | SE-2, SE-9 | S6 | security |
| S-23 | `jwt.test.js` | S6: an unsigned (alg: none) token is rejected | SE-2, SE-9 | S6 | security |
| S-24 | `jwt.test.js` | S6: the token from before a logout is rejected afterwards | SE-2, SE-9 | S6 | security |
| S-25 | `jwt.test.js` | S6: the token from before a password change is rejected afterwards | SE-2, SE-9 | S6 | security |
| S-26 | `file-upload.test.js` | SE-1: an admin cannot submit a video file (contributors only) | SE-1 | — (Phase 14) | security |
| S-27 | `file-upload.test.js` | OR-19: a contributor who has not accepted the consent notice cannot upload a file | OR-19 | — (Phase 14) | security |
| S-28 | `file-upload.test.js` | B6: disguised files (photo, sound, text) labelled video/mp4 are refused on the file route | SE-10 | B6 (Phase 14) | security |
| S-29 | `file-upload.test.js` | SE-10: the file route is rate limited: past the upload limit it answers 429 | SE-10 | — (Phase 14) | security |

The matrix in S-01 calls every route as an anonymous visitor, a contributor, a suspended
contributor and an admin. A denied caller must get the exact status (401 or 403); an allowed
caller only has to get past the guards. S-02 compares the table with the live router stack, so
a new route cannot be added without an access decision.

## 4. Frontend unit tests — `frontend/test/unit/`

| ID | Test file | Test name | Requirement | Checklist | Level |
| --- | --- | --- | --- | --- | --- |
| FU-01 | `limits.test.js` | accepts a recording exactly at both limits | FR13.7 | — | unit |
| FU-02 | `limits.test.js` | rejects a recording longer than ten minutes | FR13.7 | — | unit |
| FU-03 | `limits.test.js` | rejects a recording larger than the configured upload limit | FR13.7 | — | unit |
| FU-04 | `AuthValidation.test.jsx` | shows Zod field errors on signup and does not submit invalid values | FR13.1 | — | unit |
| FU-05 | `AuthValidation.test.jsx` | validates auth API payloads before sending a request | FR13.1 | — | unit |
| FU-06 | `AuthValidation.test.jsx` | maps API validation errors back to the corresponding login field | FR13.1 | — | unit |
| FU-07 | `RecorderPanel.test.jsx` | prepares the camera and starts capture after the three-second countdown | FR13.4 | — | unit |
| FU-08 | `RecorderPanel.test.jsx` | does not start a countdown when camera preparation fails | FR13.4 | — | unit |
| FU-09 | `RecorderPanel.test.jsx` | shows a live recording status and lets the user stop recording | FR13.4 | — | unit |
| FU-10 | `RecorderPanel.test.jsx` | shows a notice when the recorder automatically stops at a limit | FR13.4, FR13.7 | — | unit |
| FU-11 | `RecorderPanel.test.jsx` | B1: lets the user review a finished take in place, retake it, or submit it and move on | FR13.5 | — | unit |
| FU-12 | `RecorderPanel.test.jsx` | displays camera errors and disables start while a request is pending | FR13.4 | — | unit |
| FU-13 | `UploadQueueProvider.test.jsx` | refuses oversized recordings before uploading | FR13.7 | — | unit |
| FU-14 | `UploadQueueProvider.test.jsx` | refuses recordings longer than ten minutes before uploading | FR13.7 | — | unit |
| FU-15 | `UploadQueueProvider.test.jsx` | serializes queued uploads and retries a failure | FR13.8 | — | unit |
| FU-16 | `UploadQueueProvider.test.jsx` | shows the remaining cooldown time from a rejected upload in the toast | FR13.9 | — | unit |
| FU-17 | `ProfileDeletion.test.jsx` | warns that recordings remain and requires the current password in its confirmation dialog | FR13.13, OR-19 | C3 (context) | unit |
| FU-18 | `AdminVideos.test.jsx` | requires an explicit poster image or auto-frame choice | FR13.11 | — | unit |
| FU-19 | `AdminVideos.test.jsx` | uploads a selected poster image instead of the auto-generated frame | FR13.11 | — | unit |
| FU-20 | `AdminVideos.test.jsx` | adds a direct HTTPS video URL with a required poster instead of uploading video bytes | FR13.11 | — | unit |
| FU-21 | `seoCatalog.test.js` | C1: SITE_URL defaults to https://commons.signpak.tech | — (deployment safety, no SRS requirement) | C1 | unit |
| FU-22 | `seoCatalog.test.js` | C1: an explicit SITE_URL is used, with a trailing slash trimmed | — (deployment safety, no SRS requirement) | C1 | unit |
| FU-23 | `seoCatalog.test.js` | C1: no longer points at the old signpakcommons.example placeholder | — (deployment safety, no SRS requirement) | C1 | unit |
| FU-24 | `dependencyFloors.test.js` | S1: vite and source-map-js are at or above their patched versions | — (deployment safety, no SRS requirement) | S1 | unit |
| FU-25 | `ContactForm.test.jsx` | C2: a signed-out visitor is offered only the deletion request, with its explanation | FR13.13 | C2 | unit |
| FU-26 | `ContactForm.test.jsx` | C2: a signed-in contributor sees all three topics, general first, with name and email filled in | FR13.13 | C2 | unit |
| FU-27 | `ContactForm.test.jsx` | C2: sending waits until the session check has finished | FR13.13 | C2 | unit |
| FU-28 | `ContactForm.test.jsx` | C2: choosing the deletion topic when signed in explains it is confirmed straight away | FR13.13 | C2 | unit |
| FU-29 | `AdminUsers.test.jsx` | C3: "Delete recordings" confirms with the right count, then deletes them | FR13.12, FR13.13 | C3 | unit |
| FU-30 | `AdminUsers.test.jsx` | C3: nothing is deleted when the admin cancels the confirmation | FR13.12, FR13.13 | C3 | unit |
| FU-31 | `AdminUsers.test.jsx` | C3: "Delete account and recordings" names the count and sends withRecordings | FR13.12, FR13.13 | C3 | unit |
| FU-32 | `AdminUsers.test.jsx` | C3: plain "Delete" says the recordings are kept, and keeps them | FR13.12, FR13.13 | C3 | unit |
| FU-33 | `AdminUsers.test.jsx` | C3: a partial failure is shown, with the number that failed | FR13.12, FR13.13 | C3 | unit |
| FU-34 | `ContactForm.test.jsx` | C2: no field can be filled in until the session check has finished, so nothing typed is lost | FR13.13 | C2 | unit |
| FU-35 | `consentTokenStore.test.js` | B4: a saved token is read back until it expires | FR13.1, OR-19 | B4 | unit |
| FU-36 | `consentTokenStore.test.js` | B4: clear removes it | FR13.1, OR-19 | B4 | unit |
| FU-37 | `consentTokenStore.test.js` | B4: a token without a readable expiry is never stored | FR13.1, OR-19 | B4 | unit |
| FU-38 | `consentTokenStore.test.js` | B4: blocked or corrupt storage falls back to "no token" instead of throwing | FR13.1, OR-19 | B4 | unit |
| FU-39 | `VerifyEmail.test.jsx` | B3: sends the sign-up password with the code | FR13.1 | B3 | unit |
| FU-40 | `VerifyEmail.test.jsx` | B3: the password is required before anything is sent | FR13.1 | B3 | unit |
| FU-41 | `VerifyEmail.test.jsx` | B4: the consent token is saved, so the consent page survives a reload | FR13.1, OR-19 | B4 | unit |
| FU-42 | `VerifyEmail.test.jsx` | B3: a wrong sign-up password from the server is shown next to the password field | FR13.1 | B3 | unit |
| FU-43 | `securityHeaders.test.js` | S8: vercel.json sends exactly securityHeaders() for the production API, on every path | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-44 | `securityHeaders.test.js` | S8: vite preview (the E2E server) sends the same headers | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-45 | `securityHeaders.test.js` | S8: the CSP allows only the site, the API and the listed hosts | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-46 | `securityHeaders.test.js` | S8: no script source allows inline code, eval or a CDN | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-47 | `securityHeaders.test.js` | S8: the other headers | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-48 | `securityHeaders.test.js` | S8: another API origin (the cross-host E2E build) replaces the production one | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-49 | `securityHeaders.test.js` | S8: index.html has no inline script (the theme script is public/theme-init.js) | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-50 | `cspSafeCode.test.js` | S8: a base64 data URL becomes a Blob of the same bytes and type, without fetch | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-51 | `cspSafeCode.test.js` | S8: a percent-encoded (non-base64) data URL is decoded too | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-52 | `cspSafeCode.test.js` | S8: anything that is not a data URL is refused | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-53 | `cspSafeCode.test.js` | S8: isCacheableVideoUrl accepts the site and the API origin, and refuses any other host | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-54 | `cspSafeCode.test.js` | S8: an external video is never fetched: loadVideo rejects at once, so the player streams it | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-55 | `cspSafeCode.test.js` | S8: ffmpeg.load gets the core and wasm from /ffmpeg/ on this origin, never a CDN | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-56 | `cspSafeCode.test.js` | S8: loading a schema module switches Zod to jitless (no new Function under the CSP) | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-57 | `cspSafeCode.test.js` | S8: every schema module gets Zod through src/utils/zod.js, so the setting always applies first | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-58 | `cspSafeCode.test.js` | S8: the saved theme is applied before the app loads, with the matching theme colour | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-59 | `cspSafeCode.test.js` | S8: without a saved theme it follows the system setting | — (browser hardening, no SRS requirement) | S8 | unit |
| FU-60 | `checkBundleSize.test.js` | the limit is 300 kB, as Vite prints sizes (300,000 bytes) | — (bundle size, no SRS requirement) | — | unit |
| FU-61 | `checkBundleSize.test.js` | finds the entry chunk: the module script in index.html, not the theme script or a preload | — (bundle size, no SRS requirement) | — | unit |
| FU-62 | `checkBundleSize.test.js` | passes at the limit and fails one byte over it | — (bundle size, no SRS requirement) | — | unit |
| FU-63 | `AdminVideos.test.jsx` | QA-20: the Quick move select in a video row has an accessible name | QA-20 | — | unit |
| FU-64 | `chunkReload.test.js` | Stale chunks: the first preloadError reloads the page once and stops the error | — (deploy updates, no SRS requirement) | — | unit |
| FU-65 | `chunkReload.test.js` | Stale chunks: another preloadError within 10 s of that reload does not reload again | — (deploy updates, no SRS requirement) | — | unit |
| FU-66 | `chunkReload.test.js` | Stale chunks: a failure 10 s or more after the last reload reloads again | — (deploy updates, no SRS requirement) | — | unit |
| FU-67 | `chunkReload.test.js` | Stale chunks: a second preloadError on the same page never reloads twice | — (deploy updates, no SRS requirement) | — | unit |
| FU-68 | `chunkReload.test.js` | Stale chunks: blocked sessionStorage still reloads once | — (deploy updates, no SRS requirement) | — | unit |
| FU-69 | `chunkReload.test.js` | Stale chunks: installChunkReload listens for vite:preloadError on window and uses sessionStorage | — (deploy updates, no SRS requirement) | — | unit |
| FU-70 | `chunkReload.test.js` | Stale chunks: an import aborted because the visitor is leaving the page does not reload | — (deploy updates, no SRS requirement) | — | unit |
| FU-71 | `chunkReload.test.js` | Stale chunks: a page restored from the back/forward cache handles a missing chunk again | — (deploy updates, no SRS requirement) | — | unit |
| FU-72 | `PageErrorBoundary.test.jsx` | Stale chunks: a page that could not be loaded shows the error and a Reload button | — (deploy updates, no SRS requirement) | — | unit |
| FU-73 | `PageErrorBoundary.test.jsx` | Stale chunks: going to another page clears the error | — (deploy updates, no SRS requirement) | — | unit |
| FU-74 | `PageErrorBoundary.test.jsx` | Stale chunks: while the reload for a new build is pending, the loading line shows instead of the error | — (deploy updates, no SRS requirement) | — | unit |
| FU-75 | `chunkReload.test.js` | Stale chunks: blocked storage and a reload stamp from 2 s ago in history.state: no reload, the error goes through | — (deploy updates, no SRS requirement) | — | unit |
| FU-76 | `chunkReload.test.js` | Stale chunks: blocked storage and an empty history.state: reloads once and writes the stamp to history.state | — (deploy updates, no SRS requirement) | — | unit |
| FU-77 | `chunkReload.test.js` | Stale chunks: with neither storage nor history.state available it does not reload at all | — (deploy updates, no SRS requirement) | — | unit |
| FU-78 | `chunkReload.test.js` | Stale chunks: the newer of the two stamps counts | — (deploy updates, no SRS requirement) | — | unit |
| FU-79 | `utilsCoverage.test.js` | Utils: aspectOf gives width / height, or null when a side is unknown | FR13.11 | — | unit |
| FU-80 | `utilsCoverage.test.js` | Utils: orientationOf calls near-square videos square | FR13.11 | — | unit |
| FU-81 | `utilsCoverage.test.js` | Utils: inspectVideoFile reads the duration and size and grabs a poster frame at most 640 px wide | FR13.11 | — | unit |
| FU-82 | `utilsCoverage.test.js` | Utils: inspectVideoFile keeps the size when the poster cannot be drawn, and gives zeros for an unreadable file | FR13.11 | — | unit |
| FU-83 | `utilsCoverage.test.js` | Utils: GitHub accepts a username or a profile link, and refuses anything else | — (frontend helpers, no SRS requirement) | — | unit |
| FU-84 | `utilsCoverage.test.js` | Utils: LinkedIn accepts a profile slug or link, and always stores the full https link | — (frontend helpers, no SRS requirement) | — | unit |
| FU-85 | `utilsCoverage.test.js` | Utils: safeRouteId keeps plain ids and drops anything that could change a URL | — (frontend helpers, no SRS requirement) | — | unit |
| FU-86 | `utilsCoverage.test.js` | Utils: formatTime shows mm:ss and treats bad input as zero | — (frontend helpers, no SRS requirement) | — | unit |
| FU-87 | `utilsCoverage.test.js` | Utils: formatBytes picks B, KB or MB | — (frontend helpers, no SRS requirement) | — | unit |
| FU-88 | `utilsCoverage.test.js` | Utils: initialsOf and greeting | — (frontend helpers, no SRS requirement) | — | unit |
| FU-89 | `utilsCoverage.test.js` | Utils: two players asking for one video share one download and both hear the progress | — (frontend helpers, no SRS requirement) | — | unit |
| FU-90 | `utilsCoverage.test.js` | Utils: a removed progress listener hears nothing more | — (frontend helpers, no SRS requirement) | — | unit |
| FU-91 | `utilsCoverage.test.js` | Utils: a failed download is forgotten, so the next attempt downloads again | — (frontend helpers, no SRS requirement) | — | unit |
| FU-92 | `utilsCoverage.test.js` | Utils: an expired video is kept for a player still using it, then released | — (frontend helpers, no SRS requirement) | — | unit |
| FU-93 | `utilsCoverage.test.js` | Utils: past the 250 MB budget the oldest videos are dropped first | — (frontend helpers, no SRS requirement) | — | unit |
| FU-94 | `utilsCoverage.test.js` | Utils: prefetchVideo downloads in the background and ignores failures | — (frontend helpers, no SRS requirement) | — | unit |
| FU-95 | `dependencyFloors.test.js` | S1: react-router and react-router-dom are at or above 7.18.5 | — (deployment safety, no SRS requirement) | S1 (Phase 12) | unit |
| FU-96 | `AdminUploadUx.test.jsx` | FR13.11: with “Remove sound” ticked, one click on “Apply changes and upload” processes the video, then uploads it | FR13.11 | — (Phase 13) | unit |
| FU-97 | `AdminUploadUx.test.jsx` | FR13.11: the auto-generated poster can be ticked as soon as a file is chosen, and the frame comes from the processed video | FR13.11 | — (Phase 13) | unit |
| FU-98 | `AdminUploadUx.test.jsx` | FR13.11: when no frame can be taken from the processed video, the form says so and keeps the file | FR13.11 | — (Phase 13) | unit |
| FU-99 | `AdminUploadUx.test.jsx` | FR13.11: a processing failure shows the error in the form and keeps the chosen file | FR13.11 | — (Phase 13) | unit |
| FU-100 | `AdminUploadUx.test.jsx` | FR13.11: “Apply changes” on its own still lets the admin preview first, then the button reads “Upload video” | FR13.11 | — (Phase 13) | unit |
| FU-101 | `AdminUploadUx.test.jsx` | FR13.11: with nothing to process, the button reads “Upload video” and the original file is uploaded | FR13.11 | — (Phase 13) | unit |
| FU-102 | `AdminUploadUx.test.jsx` | QA-20: each disabled control in “Add a base video” says why, next to it, through aria-describedby | QA-20 | — (Phase 13) | unit |
| FU-103 | `AdminUploadUx.test.jsx` | QA-20: while an upload runs, the disabled controls point at the progress display | QA-20 | — (Phase 13) | unit |
| FU-104 | `AdminUploadUx.test.jsx` | FR13.11: the demo video is processed and uploaded in one click, with one progress display | FR13.11 | — (Phase 13) | unit |
| FU-105 | `AdminUploadUx.test.jsx` | QA-20: each disabled control in the demo upload says why, next to it, through aria-describedby | QA-20 | — (Phase 13) | unit |
| FU-106 | `AdminUploadUx.test.jsx` | FR13.11: a demo processing failure shows the error in the form and keeps the chosen file | FR13.11 | — (Phase 13) | unit |
| FU-107 | `FileUpload.test.jsx` | FR13.8: next to recording there is “Upload a video file”, which opens a picker for MP4, MOV and WebM | FR13.8 | — (Phase 14) | unit |
| FU-108 | `FileUpload.test.jsx` | FR13.8: the upload entry is not offered without allowFileUpload (admins), and is disabled while recording | FR13.8 | — (Phase 14) | unit |
| FU-109 | `FileUpload.test.jsx` | FR13.8/B6: a good file is read and kept, and reviewed in place without opening the editor page | FR13.8 | — (Phase 14) | unit |
| FU-110 | `FileUpload.test.jsx` | FR13.7: a file of the wrong type, over the size limit or longer than 10 minutes is refused with a clear message | FR13.7 | — (Phase 14) | unit |
| FU-111 | `FileUpload.test.jsx` | FR13.7: the browser checks accept .mov files with an unusual type, and refuse empty files | FR13.7 | — (Phase 14) | unit |
| FU-112 | `FileUpload.test.jsx` | FR13.8: the same editor (trim, mirror) opens for a file; the preview is muted and says sound is removed | FR13.8 | — (Phase 14) | unit |
| FU-113 | `FileUpload.test.jsx` | FR13.8: Submit stays disabled until “I recorded it myself” is ticked, and says why next to it | FR13.8 | — (Phase 14) | unit |
| FU-114 | `FileUpload.test.jsx` | FR13.8: a camera recording has no tick box, plays with its sound, and is submitted as before | FR13.8 | — (Phase 14) | unit |
| FU-115 | `FileUpload.test.jsx` | FR13.8: when the browser cannot preview the file, the editor says so and allows submitting it untrimmed | FR13.8 | — (Phase 14) | unit |
| FU-116 | `FileUpload.test.jsx` | FR13.8: a file that fails to play after loading switches to the same untrimmed fallback | FR13.8 | — (Phase 14) | unit |
| FU-117 | `FileUpload.test.jsx` | FR13.8: a large file suggests Wi-Fi before it is submitted | FR13.8 | — (Phase 14) | unit |
| FU-118 | `FileUpload.test.jsx` | FR13.8: “Uploading… n%”, then “Processing on the server…”, with the time left for large files | FR13.8 | — (Phase 14) | unit |
| FU-119 | `videoFile.test.js` | FR13.8: a playable file gives its length; the object URL is released afterwards | FR13.8 | — (Phase 14) | unit |
| FU-120 | `videoFile.test.js` | FR13.8: a file the browser cannot play, or plays without a picture, is not previewable | FR13.8 | — (Phase 14) | unit |
| FU-121 | `videoFile.test.js` | FR13.8: a file that never loads gives up after the time limit, as not previewable | FR13.8 | — (Phase 14) | unit |
| FU-122 | `videoFile.test.js` | FR13.7: a recording keeps the recording limits; an uploaded file has its own size limit and the 10-minute length | FR13.7 | — (Phase 14) | unit |
| FU-123 | `UploadQueueProvider.test.jsx` | FR13.8: an uploaded video file goes to the file route with the declaration and trim, then shows “Processing on the server…” until it is accepted | FR13.8 | — (Phase 14) | unit |
| FU-124 | `UploadQueueProvider.test.jsx` | FR13.7: an uploaded file over the file size limit is refused before uploading | FR13.7 | — (Phase 14) | unit |
| FU-125 | `camera.test.js` | FR13.4: on a desktop the camera request is exactly the one used before phone recording | FR13.4 | — (Phase 15) | unit |
| FU-126 | `camera.test.js` | A2: on a phone the camera is asked for its own picture (1280×720 ideal, resizeMode none, no aspect ratio), the chosen camera, and no sound | FR13.4 | — (Phase 15) | unit |
| FU-127 | `camera.test.js` | FR13.4: phone mode means a touch screen at most about 900 px wide, or a sideways phone | FR13.4 | — (Phase 15) | unit |
| FU-128 | `camera.test.js` | A2: a 1280×720 camera picture is centre-cropped to a portrait 3:4 recording | FR13.4 | — (Phase 15) | unit |
| FU-129 | `camera.test.js` | A2: a 640×480 camera picture is centre-cropped to a portrait 3:4 recording | FR13.4 | — (Phase 15) | unit |
| FU-130 | `camera.test.js` | A2: a 1920×1080 camera picture is centre-cropped to a portrait 3:4 recording | FR13.4 | — (Phase 15) | unit |
| FU-131 | `camera.test.js` | A2: a 2560×1440 camera picture is centre-cropped to a portrait 3:4 recording | FR13.4 | — (Phase 15) | unit |
| FU-132 | `camera.test.js` | A2: a 720×1600 camera picture is centre-cropped to a portrait 3:4 recording | FR13.4 | — (Phase 15) | unit |
| FU-133 | `camera.test.js` | FR13.4: the chosen camera is remembered for the session, and anything else reads as the front camera | FR13.4 | — (Phase 15) | unit |
| FU-134 | `camera.test.js` | FR13.4: cameras are counted from the device list, and an unreadable list counts none | FR13.4 | — (Phase 15) | unit |
| FU-135 | `camera.test.js` | FR13.4: a landscape camera is drawn through a canvas into a portrait stream, and stopping it stops the camera | FR13.4 | — (Phase 15) | unit |
| FU-136 | `camera.test.js` | FR13.4: by default the crop is redrawn about 30 times a second, and a camera picture that never arrives is refused | FR13.4 | — (Phase 15) | unit |
| FU-137 | `phoneHooks.test.jsx` | FR13.4: useMediaQuery follows the browser, and is false where matchMedia is missing | FR13.4 | — (Phase 15) | unit |
| FU-138 | `phoneHooks.test.jsx` | FR13.4: the screen is kept awake while recording, released afterwards, and asked again when the tab comes back | FR13.4 | — (Phase 15) | unit |
| FU-139 | `phoneHooks.test.jsx` | FR13.4: without the Wake Lock API, or when it is refused, recording goes on | FR13.4 | — (Phase 15) | unit |
| FU-140 | `phoneCamera.test.jsx` | FR13.4: a desktop asks for the camera exactly as before and records its stream as it comes | FR13.4 | — (Phase 15) | unit |
| FU-141 | `phoneCamera.test.jsx` | FR13.4/A2: on a phone a portrait camera is recorded as it comes, and a landscape one through the 3:4 crop | FR13.4 | — (Phase 15) | unit |
| FU-142 | `phoneCamera.test.jsx` | FR13.4: switching camera stops the old camera before asking for the other one, and the choice lasts the session | FR13.4 | — (Phase 15) | unit |
| FU-143 | `phoneCamera.test.jsx` | FR13.4: a remembered back camera is the one asked for next time in this session | FR13.4 | — (Phase 15) | unit |
| FU-144 | `phoneCamera.test.jsx` | FR13.4: the cameras are counted once the camera is allowed, and a failed switch says why | FR13.4 | — (Phase 15) | unit |
| FU-145 | `PhoneRecorder.test.jsx` | FR13.4: Start recording opens the full-screen camera first; Record then counts down and starts | FR13.4 | — (Phase 15) | unit |
| FU-146 | `PhoneRecorder.test.jsx` | FR13.4: a sideways phone shows "Turn your phone upright to record", disables Record and pauses the countdown | FR13.4 | — (Phase 15) | unit |
| FU-147 | `PhoneRecorder.test.jsx` | FR13.4: sideways, the Record button is disabled and says why, before and inside the camera view | FR13.4 | — (Phase 15) | unit |
| FU-148 | `PhoneRecorder.test.jsx` | FR13.4: Switch camera is hidden with one camera, and with two it switches before recording and between takes | FR13.4 | — (Phase 15) | unit |
| FU-149 | `PhoneRecorder.test.jsx` | FR13.4: the front camera preview is mirrored and the back camera preview is not | FR13.4 | — (Phase 15) | unit |
| FU-150 | `PhoneRecorder.test.jsx` | FR13.4: the example video in the corner can be hidden and shown again | FR13.4 | — (Phase 15) | unit |
| FU-151 | `PhoneRecorder.test.jsx` | FR13.4/B4: the screen is kept awake while the camera view is open, recording or not | FR13.4 | — (Phase 15) | unit |
| FU-152 | `PhoneRecorder.test.jsx` | FR13.4: closing the camera releases it and leaves the full-screen view | FR13.4 | — (Phase 15) | unit |
| FU-153 | `PhoneRecorder.test.jsx` | FR13.4: a desktop keeps the old flow: no full-screen view, no Switch camera and no upright message | FR13.4 | — (Phase 15) | unit |
| FU-154 | `FileUpload.test.jsx` | QA-20: the sound note is below the black preview, not on it, and is not shown when there is no preview | QA-20 | — (Phase 15) | unit |
| FU-155 | `CameraDebug.test.jsx` | A1: it appears only with ?camdebug=1 | FR13.4 | — (Phase 16) | unit |
| FU-156 | `CameraDebug.test.jsx` | A1: it lists the settings, the capabilities, the crop and the screen | FR13.4 | — (Phase 16) | unit |
| FU-157 | `CameraDebug.test.jsx` | A1: a browser without getCapabilities says so, and no crop reads "off" | FR13.4 | — (Phase 16) | unit |
| FU-158 | `CameraDebug.test.jsx` | A1: Copy puts the whole readout on the clipboard | FR13.4 | — (Phase 16) | unit |
| FU-159 | `CameraDebug.test.jsx` | A1: a refused clipboard says how to copy by hand | FR13.4 | — (Phase 16) | unit |
| FU-160 | `camera.test.js` | A2: the 3:4 crop keeps 42% of a 16:9 picture's width (9:16 kept 32%) and 56% of a 4:3 one | FR13.4 | — (Phase 16) | unit |
| FU-161 | `camera.test.js` | A2: only a picture that is landscape while the phone is upright is cropped | FR13.4 | — (Phase 16) | unit |
| FU-162 | `camera.test.js` | A2: a zoomed-in camera is set to its minimum zoom; one at its minimum, or without zoom, is left alone | FR13.4 | — (Phase 16) | unit |
| FU-163 | `phoneCamera.test.jsx` | A2: a zoomed camera is set to its widest before it is used, and a sideways phone is not cropped | FR13.4 | — (Phase 16) | unit |
| FU-164 | `PhoneRecorder.test.jsx` | B1: on a phone the take is reviewed inside the full-screen view, with Submit & next under the thumb | FR13.4, FR13.6 | — (Phase 16) | unit |
| FU-165 | `PhoneRecorder.test.jsx` | B3: the next sign opens with the full-screen view still open and Record ready | FR13.4 | — (Phase 16) | unit |
| FU-166 | `PhoneRecorder.test.jsx` | B5: opened from "Start recording", a phone opens the camera view by itself | FR13.4 | — (Phase 16) | unit |
| FU-167 | `PhoneRecorder.test.jsx` | B5: opened from "Start recording", a desktop shows the recorder with Start recording focused | FR13.4 | — (Phase 16) | unit |
| FU-168 | `PhoneRecorder.test.jsx` | C9.1: on a phone, under the example: Start recording and Upload a video file, without the old heading and paragraph | FR13.4 | — (Phase 16) | unit |
| FU-169 | `SubmitFlow.test.jsx` | B1-B3: Submit & next holds the take for Undo and opens the next unrecorded sign, with the camera still on | FR13.6 | — (Phase 16) | unit |
| FU-170 | `SubmitFlow.test.jsx` | B2: Undo brings the take back to its sign for review | FR13.6 | — (Phase 16) | unit |
| FU-171 | `SubmitFlow.test.jsx` | B3: after the last sign of a category, "Category done" offers the next category, opened ready to record, or the library | FR13.6 | — (Phase 16) | unit |
| FU-172 | `SubmitFlow.test.jsx` | B4: leaving the player page turns the camera off | FR13.4 | — (Phase 16) | unit |
| FU-173 | `SubmitFlow.test.jsx` | B4: a tab hidden for over a minute turns the camera off; back sooner, it stays on | FR13.4 | — (Phase 16) | unit |
| FU-174 | `TakeReview.test.jsx` | B1: Submit & next, Retake and Trim; Submit & next and Retake do what they say | FR13.6 | — (Phase 16) | unit |
| FU-175 | `TakeReview.test.jsx` | B2: the trim applies when a handle is let go, not while it moves; while it moves the take shows that moment | FR13.6 | — (Phase 16) | unit |
| FU-176 | `TakeReview.test.jsx` | C9.10: Mirror is a small toggle inside the trim area; on a phone the trim is a sheet with Done | FR13.6 | — (Phase 16) | unit |
| FU-177 | `TakeReview.test.jsx` | B6: a file waits for "I recorded it myself", says why, and the tick is reported to be kept for the session | FR13.8 | — (Phase 16) | unit |
| FU-178 | `TakeReview.test.jsx` | C9.6: "How submitting works" shows once per account; after Got it it stays away for that account only | FR13.6 | — (Phase 16) | unit |
| FU-179 | `TakeReview.test.jsx` | B1: a take that cannot be queued says why and stays | FR13.6 | — (Phase 16) | unit |
| FU-180 | `TakeReview.test.jsx` | B1: with the upload queue full, Submit & next waits and says so | FR13.6 | — (Phase 16) | unit |
| FU-181 | `UploadQueueProvider.test.jsx` | B2: a submitted take waits with Undo before it uploads, then uploads on its own | FR13.6 | — (Phase 16) | unit |
| FU-182 | `UploadQueueProvider.test.jsx` | B2: Undo takes the take back, with its trim, and nothing is uploaded | FR13.6 | — (Phase 16) | unit |
| FU-183 | `UploadQueueProvider.test.jsx` | B2: submitting the next take uploads the held one at once, and closing the toast does too | FR13.6 | — (Phase 16) | unit |
| FU-184 | `signOrder.test.js` | C9.7: unrecorded signs come first, recorded ones last, each group in category order | FR13.5 | — (Phase 16) | unit |
| FU-185 | `signOrder.test.js` | B3: the next sign is the next unrecorded one after this one, then from the start of the category | FR13.5 | — (Phase 16) | unit |
| FU-186 | `signOrder.test.js` | B3: with everything recorded it is simply the next sign, and after the last one there is none (Category done) | FR13.5 | — (Phase 16) | unit |
| FU-187 | `signOrder.test.js` | B5: Start recording opens the first unrecorded sign of a category, or its first sign when all are recorded | FR13.5 | — (Phase 16) | unit |
| FU-188 | `signOrder.test.js` | C9.7: categories with something left to record come first | FR13.5 | — (Phase 16) | unit |
| FU-189 | `PublicPages.test.jsx` | C1: keeps the hero, a 3-step How it works, the live counts and one call to action | UI 3.1.1.3 | — (Phase 16) | unit |
| FU-190 | `PublicPages.test.jsx` | C2: the perks and unbuilt-feature cards are gone from the landing page and the FAQ | UI 3.1.1.3 | — (Phase 16) | unit |
| FU-191 | `PublicPages.test.jsx` | C1: the old landing anchor /#contact opens the page /contact | UI 3.1.1.3 | — (Phase 16) | unit |
| FU-192 | `PublicPages.test.jsx` | C1: About, Policy and Contact are real pages, linked from the header and the footer | UI 3.1.1.3 | — (Phase 16) | unit |
| FU-193 | `PublicPages.test.jsx` | C1: the policy page lists the data and privacy guidelines and points to the contact form | UI 3.1.1.3 | — (Phase 16) | unit |
| FU-194 | `PublicPages.test.jsx` | C5: the contact page copy does not talk about deletion; that wording belongs to the deletion topic | FR13.13 | — (Phase 16) | unit |
| FU-195 | `PublicPages.test.jsx` | C5: on a phone the deletion explanation waits behind "What happens next?" | FR13.13, FR13.4 | — (Phase 16) | unit |
| FU-196 | `PublicPages.test.jsx` | C5: on a desktop the deletion explanation is shown as it is | FR13.13 | — (Phase 16) | unit |
| FU-197 | `UploadQueueProvider.test.jsx` | Q1: one take uploading and five waiting fit; a seventh waits | FR13.8 | — (Phase 16) | unit |
| FU-198 | `UploadQueueProvider.test.jsx` | Q2: the queued takes are capped at 300 MB in all; an empty queue always takes one | FR13.7, FR13.8 | — (Phase 16) | unit |
| FU-199 | `UploadQueueProvider.test.jsx` | Q3: with uploads hanging, five more takes are queued and a take over the size cap is refused with a reason | FR13.8 | — (Phase 16) | unit |
| FU-200 | `UploadQueueProvider.test.jsx` | Q4: a large take waits while big ones are queued, even with fewer than six takes | FR13.7, FR13.8 | — (Phase 16) | unit |
| FU-201 | `PublicPages.test.jsx` | Phase 16.1: About says you can link your GitHub or LinkedIn on your profile; the removed sections stay removed | UI 3.1.1.3 | — (Phase 16.1) | unit |
| FU-202 | `PublicPages.test.jsx` | Phase 16.1: the policy and the FAQ say where recordings are kept and what deleting the account does to the folder name; the consent notice is unchanged | FR13.13 | — (Phase 16.1) | unit |

## 5. Frontend integration tests — `frontend/test/integration/`

Rendered with the real router, providers and API client; only the network is mocked, with MSW.

| ID | Test file | Test name | Requirement | Checklist | Level |
| --- | --- | --- | --- | --- | --- |
| FI-01 | `Login.test.jsx` | signs the contributor in and puts the session in the auth provider | FR13.1 | — | integration |
| FI-02 | `Login.test.jsx` | shows the server message when the credentials are refused | FR13.1 | — | integration |
| FI-03 | `Login.test.jsx` | puts field errors from a 422 next to their input | FR13.1 | — | integration |
| FI-04 | `Login.test.jsx` | never reaches the network when the form itself is invalid | FR13.1 | — | integration |
| FI-05 | `Contact.test.jsx` | C2: a signed-in contributor who opens the contact page directly gets the signed-in form | FR13.13, UI 3.1.1.3 | C2 | integration |
| FI-06 | `Contact.test.jsx` | C2: a signed-in contributor sends a general message and sees the confirmation | FR13.13 | C2 | integration |
| FI-07 | `Contact.test.jsx` | C2: a signed-out deletion request goes to the verify page with the message id | FR13.13 | C2 | integration |
| FI-08 | `Contact.test.jsx` | C2: a signed-in deletion request needs no code and shows the confirmation | FR13.13 | C2 | integration |
| FI-09 | `Contact.test.jsx` | C2: field errors from a 422 appear next to their input | FR13.13 | C2 | integration |
| FI-10 | `Contact.test.jsx` | C2: a %s from the server shows its message and keeps the form | FR13.13 | C2 | integration |
| FI-11 | `ContactVerify.test.jsx` | D4: the right code confirms the request | FR13.13 | S4 | integration |
| FI-12 | `ContactVerify.test.jsx` | D4: a wrong or expired code shows the server message | FR13.13 | S4 | integration |
| FI-13 | `ContactVerify.test.jsx` | D4: a code that is not six digits never reaches the network | FR13.13 | S4 | integration |
| FI-14 | `ContactVerify.test.jsx` | D4: the resend button waits a minute, then asks for a new code and waits again | FR13.13 | S4 | integration |
| FI-15 | `ContactVerify.test.jsx` | D4: a 429 on resend shows the server message | FR13.13 | S4 | integration |
| FI-16 | `ContactVerify.test.jsx` | D4: a missing or malformed id (%s) shows an invalid-link message | FR13.13 | S4 | integration |
| FI-17 | `AdminMessages.test.jsx` | C3: lists messages with their verification badge, open messages first by default | FR13.13 | C3 | integration |
| FI-18 | `AdminMessages.test.jsx` | C3: the filters reach the API | FR13.13 | C3 | integration |
| FI-19 | `AdminMessages.test.jsx` | C3: find contributor → delete recordings with the confirmed count → mark done | FR13.13 | C3 | integration |
| FI-20 | `AdminMessages.test.jsx` | C3: an unverified request with no current account is flagged for a manual check | FR13.13 | C3 | integration |
| FI-21 | `AdminMessages.test.jsx` | C3: a partial failure is shown and the remaining count is kept | FR13.13 | C3 | integration |
| FI-22 | `ConsentReload.test.jsx` | B4: keeps the visitor on the consent page, and accepting uses the saved token then clears it | FR13.1, OR-19 | B4 | integration |
| FI-23 | `ConsentReload.test.jsx` | B4: declining also clears the saved token | FR13.1, OR-19 | B4 | integration |
| FI-24 | `ConsentReload.test.jsx` | B4: with no saved token the visitor is sent back to verify their email | FR13.1, OR-19 | B4 | integration |
| FI-25 | `AccountSecurity.test.jsx` | S6: sends the three fields and confirms that other devices were signed out | SE-2, SE-9 | S6 | integration |
| FI-26 | `AccountSecurity.test.jsx` | a wrong current password is shown next to that field | SE-2, SE-3 | — | integration |
| FI-27 | `AccountSecurity.test.jsx` | a server field error (same password) is shown next to the new password | SE-2, SE-3 | — | integration |
| FI-28 | `AccountSecurity.test.jsx` | mismatched or short passwords never reach the network | SE-2, SE-3 | — | integration |
| FI-29 | `AccountSecurity.test.jsx` | S6: calls logout and leaves the profile | SE-2, SE-9 | S6 | integration |
| FI-30 | `AccountSecurity.test.jsx` | S6: explains that it ends every session, this one included | SE-2, SE-9 | S6 | integration |
| FI-31 | `ConsentReload.test.jsx` | B3: an expired sign-up step clears the saved token and offers a fresh sign-up | FR13.1, SE-9 | B3 | integration |
| FI-32 | `ConsentReload.test.jsx` | B3: declining with an expired step also clears the saved token | FR13.1, SE-9 | B3 | integration |
| FI-33 | `AdminActivity.test.jsx` | S7: lists entries with the admin name, a readable action, the target and the details | FR13.12, SE-1 | S7 | integration |
| FI-34 | `AdminActivity.test.jsx` | S7: the admin filter offers the admins and System, and sends the chosen one | FR13.12, SE-1 | S7 | integration |
| FI-35 | `AdminActivity.test.jsx` | S7: the action filter sends the chosen action and goes back to page 1 | FR13.12, SE-1 | S7 | integration |
| FI-36 | `AdminActivity.test.jsx` | S7: Previous and Next page through the log | FR13.12, SE-1 | S7 | integration |
| FI-37 | `AdminActivity.test.jsx` | S7: an empty log and a failed request each show a message | FR13.12, SE-1 | S7 | integration |
| FI-38 | `AdminSubmissions.test.jsx` | B5: lists submissions with trim, mirror and the contributor, and Load more follows the cursor | FR13.6, FR13.8 | B5 | integration |
| FI-39 | `AdminSubmissions.test.jsx` | B5: the category, video and date filters reach the API, and a new category clears the video | FR13.6, FR13.8 | B5 | integration |
| FI-40 | `AdminSubmissions.test.jsx` | B5: the contributor search filters by the chosen contributor | FR13.6, FR13.8 | B5 | integration |
| FI-41 | `AdminSubmissions.test.jsx` | B5: Download CSV and Download JSON link to the export with the current filters | FR13.6, FR13.8 | B5 | integration |
| FI-42 | `AdminSubmissions.test.jsx` | B5: an end date before the start date is flagged and nothing is requested | FR13.6, FR13.8 | B5 | integration |
| FI-43 | `AdminDashboard.test.jsx` | B7: renders the key numbers, chart, categories, top lists and recent list from /admin/stats only | FR13.12 | B7 | integration |
| FI-44 | `AdminDashboard.test.jsx` | B7: the days, category and contributor filters reach the stats query | FR13.12 | B7 | integration |
| FI-45 | `AdminDashboard.test.jsx` | B7: an empty range shows the empty notes, and a failed request shows an error | FR13.12 | B7 | integration |
| FI-46 | `apiClient.test.js` | API client: %s sends the right request | — (API client, no SRS requirement) | — | integration |
| FI-47 | `apiClient.test.js` | API client: every request carries the browser's device ID, the same one each time | — (API client, no SRS requirement) | — | integration |
| FI-48 | `apiClient.test.js` | API client: no device ID is sent when browser storage is blocked | — (API client, no SRS requirement) | — | integration |
| FI-49 | `apiClient.test.js` | API client: the less common route builders give the API paths | — (API client, no SRS requirement) | — | integration |
| FI-50 | `apiClient.test.js` | API client: an invalid sign-up never reaches the network and names the fields | SE-10 | — | integration |
| FI-51 | `apiClient.test.js` | API client: an invalid admin query never reaches the network | SE-10 | — | integration |
| FI-52 | `apiClient.test.js` | API client: dates become timestamps and the API's file paths stay on the site | — (API client, no SRS requirement) | — | integration |
| FI-53 | `apiClient.test.js` | API client: an error envelope becomes an Error with the message, the fields and the status | — (API client, no SRS requirement) | — | integration |
| FI-54 | `apiClient.test.js` | API client: a failure with no JSON body still gives the status | — (API client, no SRS requirement) | — | integration |
| FI-55 | `apiClient.test.js` | API client: 204 No Content resolves to undefined | — (API client, no SRS requirement) | — | integration |
| FI-56 | `apiClient.test.js` | API client: a list endpoint with no data gives an empty list | — (API client, no SRS requirement) | — | integration |
| FI-57 | `apiClient.test.js` | API client: a users page normalises its items and keeps the paging fields | — (API client, no SRS requirement) | — | integration |
| FI-58 | `apiClient.test.js` | API client: statistics are fetched once, then served from the 30-minute browser cache | UI 3.1.1.3 | — | integration |
| FI-59 | `apiClient.test.js` | API client: two statistics requests at once share one network call | UI 3.1.1.3 | — | integration |
| FI-60 | `apiClient.test.js` | API client: an expired or malformed cache entry is dropped and fetched again | — (API client, no SRS requirement) | — | integration |
| FI-61 | `apiClient.test.js` | API client: statistics in the wrong shape are refused and not cached | UI 3.1.1.3 | — | integration |
| FI-62 | `apiClient.test.js` | API client: statistics still arrive when browser storage is full | UI 3.1.1.3 | — | integration |
| FI-63 | `apiClient.test.js` | API client: a reference video is sent as a form, with the poster image decoded in memory | FR13.11 | — | integration |
| FI-64 | `apiClient.test.js` | API client: an external video is sent by URL, with no file and defaults for the size | FR13.11 | — | integration |
| FI-65 | `apiClient.test.js` | API client: a poster that is neither a Blob nor a data URL is left out | FR13.11 | — | integration |
| FI-66 | `apiClient.test.js` | API client: the demo video is sent as a form | FR13.11 | — | integration |
| FI-67 | `apiClient.test.js` | API client: a recording is submitted with its trim and mirror values | FR13.8 | — | integration |
| FI-68 | `apiClient.test.js` | API client: the background upload sends the form with credentials and the device ID, reports progress and returns the submission | FR13.8 | — | integration |
| FI-69 | `apiClient.test.js` | API client: a refused background upload rejects with the API's message, fields and status | FR13.8 | — | integration |
| FI-70 | `apiClient.test.js` | API client: a background upload that fails without JSON still gives the status | FR13.8 | — | integration |
| FI-71 | `apiClient.test.js` | API client: a lost connection during a background upload gives a clear message | FR13.8 | — | integration |
| FI-72 | `apiClient.test.js` | API client: a background upload can be cancelled before or during the upload | FR13.8 | — | integration |
| FI-73 | `apiClient.test.js` | API client: a video from the API is downloaded with progress, credentials and the device ID | — (API client, no SRS requirement) | — | integration |
| FI-74 | `apiClient.test.js` | API client: a video larger than the limit is refused before or while it downloads | — (API client, no SRS requirement) | — | integration |
| FI-75 | `apiClient.test.js` | API client: a failed download names the status | — (API client, no SRS requirement) | — | integration |
| FI-76 | `apiClient.test.js` | API client: notifications are per user, newest first, and can be marked read one by one or all at once | — (API client, no SRS requirement) | — | integration |
| FI-77 | `apiClient.test.js` | API client: unreadable stored notifications read as none | — (API client, no SRS requirement) | — | integration |
| FI-78 | `apiClient.test.js` | API client: a reference video and the demo video report upload progress when asked | FR13.11 | — (Phase 13) | integration |
| FI-79 | `apiClient.test.js` | API client: an uploaded video file goes to /submissions/file with the declaration first and a generic file name | FR13.8 | — (Phase 14) | integration |
| FI-80 | `AdminSubmissions.test.jsx` | E3: Delete asks first, naming the submission, then sends DELETE with the id repeated and removes the row | FR13.12 | — (Phase 16) | integration |
| FI-81 | `AdminSubmissions.test.jsx` | E3: a failed delete keeps the row and says why | FR13.12 | — (Phase 16) | integration |

## 6. End-to-end tests — `e2e/tests/`

Playwright, in Chromium, Firefox and WebKit, against the production frontend build and a real
API with an in-memory database.

| ID | Spec | Test name | Requirement | Checklist | Level |
| --- | --- | --- | --- | --- | --- |
| E-01 | `landing.spec.js` | loads and shows the public sections without page errors | UI 3.1.1.3 | — | E2E |
| E-02 | `landing.spec.js` | the API the site talks to is healthy through the preview proxy | QA-3 | C1 (fixture) | E2E |
| E-03 | `signup.spec.js` | sign-up: form, emailed code, consent, then the library | FR13.1, OR-19 | — | E2E |
| E-04 | `cross-host-cookie.spec.js` | C4: login cookie set by api.localtest.me works on commons.localtest.me | FR13.1, SE-2 | C4 | E2E |
| E-05 | `contact.spec.js` | C2: a signed-in contributor sends a contact message from the landing page | FR13.13 | C2 | E2E |
| E-06 | `contact.spec.js` | D4: a signed-out deletion request is confirmed with the emailed code | FR13.13 | S4 | E2E |
| E-07 | `admin-deletion.spec.js` | C3: a deletion request ends with 0 recordings left for that contributor | FR13.13 | C3 | E2E |
| E-08 | `account-security.spec.js` | S2: five wrong passwords lock the account, and the right one is refused until the lock passes | SE-4 | S2 | E2E |
| E-09 | `account-security.spec.js` | S6: resetting the password on another device logs out the old session | SE-2, SE-9 | S6 | E2E |
| E-10 | `account-security.spec.js` | B4: reloading the consent page keeps the visitor on it, and accepting still works | FR13.1, OR-19 | B4 | E2E |
| E-11 | `admin-activity.spec.js` | S7: two admins each make a change, and Activity shows the right name for each | FR13.12, SE-1 | S7 | E2E |
| E-12 | `admin-export.spec.js` | B5: an admin downloads the CSV export, and its rows match the submissions made | FR13.6, FR13.8 | B5 | E2E |
| E-13 | `csp.spec.js` | S8: every page and file is served with the CSP and the other security headers | — (browser hardening, no SRS requirement) | S8 | E2E |
| E-14 | `csp.spec.js` | S8: an injected inline script is blocked, and the violation is reported | — (browser hardening, no SRS requirement) | S8 | E2E |
| E-15 | `csp.spec.js` | S8: the theme is still set before the app runs (public/theme-init.js under the CSP) | — (browser hardening, no SRS requirement) | S8 | E2E |
| E-16 | `csp.spec.js` | S8: the sign-in background photo comes from the site itself | — (browser hardening, no SRS requirement) | S8 | E2E |
| E-17 | `admin-video-tool.spec.js` | S8: the admin video tool processes a clip with ffmpeg from /ffmpeg, under the CSP | FR13.11 | S8 | E2E |
| E-18 | `accessibility.spec.js` | QA-20: the landing page, the library and the watch page have no serious problems | QA-20 | — | E2E |
| E-19 | `accessibility.spec.js` | QA-20: the recording editor has no serious problems | QA-20 | — | E2E |
| E-20 | `accessibility.spec.js` | QA-20: every admin tab has no serious problems | QA-20 | — | E2E |
| E-21 | `stale-chunks.spec.js` | Stale chunks: a page chunk that is gone after a deploy reloads the page once, and the page then opens | — (deploy updates, no SRS requirement) | — | E2E |
| E-22 | `stale-chunks.spec.js` | Stale chunks: a chunk that stays missing shows the error after one reload instead of reloading forever | — (deploy updates, no SRS requirement) | — | E2E |
| E-23 | `stale-chunks.spec.js` | Stale chunks: with sessionStorage blocked, a chunk that stays missing reloads once, then shows the error | — (deploy updates, no SRS requirement) | — | E2E |
| E-24 | `stale-chunks.spec.js` | Stale chunks: with sessionStorage blocked, a chunk missing once reloads once, then the page opens | — (deploy updates, no SRS requirement) | — | E2E |
| E-25 | `record-submit.spec.js` | FR13.8: record, trim, mirror and submit; the cooldown shows the time left, then the video can be recorded again | FR13.6, FR13.8, FR13.9 | — | E2E |
| E-26 | `account-controls.spec.js` | FR13.12: a suspended contributor can neither submit nor log in, and Reactivate restores access | FR13.12, SE-2 | — | E2E |
| E-27 | `account-controls.spec.js` | FR13.12: a restricted device is refused, and removing the restriction restores access | FR13.12 | — | E2E |
| E-28 | `upload-limit.spec.js` | FR13.8: a recording of about 90 MB is accepted and one over 100 MB is refused with a reason | FR13.8, SE-10 | — | E2E |
| E-29 | `smoke.spec.js` | Smoke: the landing page loads with the security headers | UI 3.1.1.3 | — | E2E |
| E-30 | `smoke.spec.js` | Smoke: a contributor logs in and sees the library | FR13.1 | — | E2E |
| E-31 | `smoke.spec.js` | Smoke: the profile shows the account, and logging out ends the session | FR13.1, SE-2 | — | E2E |
| E-32 | `admin-upload-ux.spec.js` | FR13.11: one click on “Apply changes and upload” removes the sound, uploads the video and gives it an auto-generated poster | FR13.11 | — (Phase 13) | E2E |
| E-33 | `admin-upload-ux.spec.js` | FR13.11: when the video cannot be processed, the form shows the error and keeps the chosen file | FR13.11 | — (Phase 13) | E2E |
| E-34 | `admin-upload-ux.spec.js` | QA-20: each disabled control in “Add a base video” says why, next to it, through aria-describedby, with no serious axe problems | QA-20 | — (Phase 13) | E2E |
| E-35 | `file-upload.spec.js` | FR13.8: choose a video file, trim it, tick the declaration and submit; it is accepted and stored as an upload | FR13.8 | — (Phase 14) | E2E |
| E-36 | `file-upload.spec.js` | FR13.7: a video file over 300 MB is refused in the browser with the limit, and nothing is uploaded | FR13.7 | — (Phase 14) | E2E |
| E-37 | `phone-recording.spec.js` | FR13.4: on a phone the camera fills the screen with the example in a corner; the take is portrait, the screen stays awake, and it is submitted | FR13.4 | — (Phase 15) | E2E |
| E-38 | `phone-recording.spec.js` | FR13.4/A2: a phone camera that answers in landscape is cropped to 3:4, so the recording is still portrait | FR13.4 | — (Phase 15) | E2E |
| E-39 | `phone-recording.spec.js` | FR13.4: Switch camera stops the old camera first, shows the back camera unmirrored, is off during a take, and is remembered for the session | FR13.4 | — (Phase 15) | E2E |
| E-40 | `phone-recording.spec.js` | FR13.4: a sideways phone cannot record: the message shows, Record is disabled and the countdown waits until it is upright | FR13.4 | — (Phase 15) | E2E |
| E-41 | `phone-recording.spec.js` | QA-20: the full-screen camera view has no serious accessibility problems | QA-20 | — (Phase 15) | E2E |
| E-42 | `phone-layout.spec.js` | FR13.4: every contributor page fits 360×800 and 412×915: no sideways scrolling, nothing cut off, and 44 px tap targets | FR13.4 | — (Phase 15) | E2E |
| E-43 | `phone-layout.spec.js` | QA-20: every contributor page has no serious accessibility problems at 360×800 and 412×915 | QA-20 | — (Phase 15) | E2E |
| E-44 | `phone-layout.spec.js` | FR13.4: the pages still fit a phone when the site fonts have not loaded and a wide fallback font is drawn | FR13.4 | — (Phase 15) | E2E |
| E-45 | `phone-recording.spec.js` | A1/A2: ?camdebug=1 shows what the camera sends; the phone asks for the camera's own picture (no aspect ratio, resizeMode none) | FR13.4 | — (Phase 16) | E2E |
| E-46 | `record-three.spec.js` | B7: three signs in a row on a desktop: 3 clicks each, no scrolling, no editor page | FR13.4, FR13.6 | — (Phase 16) | E2E |
| E-47 | `phone-record-three.spec.js` | B7: three signs in a row on a phone at 360×800 and 412×915: 3 taps each, no scrolling, no editor page, one camera request | FR13.4, FR13.6 | — (Phase 16) | E2E |
| E-48 | `phone-upload-three.spec.js` | B6/B7: three video files in a row on a phone: the declaration is ticked once, no scrolling, no editor page | FR13.8 | — (Phase 16) | E2E |
| E-49 | `landing-layout.spec.js` | C1: the landing page is under 3 screens tall at 360×800 and under 2 at 1440×900 | UI 3.1.1.3 | — (Phase 16) | E2E |
| E-50 | `landing-layout.spec.js` | C3: the cyan circle sits behind the hero photo, not on it | UI 3.1.1.3 | — (Phase 16) | E2E |
| E-51 | `landing-layout.spec.js` | C4: "Contribute for a purpose." keeps "for a" together and "purpose." on its own last line at 1280, 1440 and 1920 wide | UI 3.1.1.3 | — (Phase 16) | E2E |
| E-52 | `phone-layout.spec.js` | C6: on a phone every link, checkbox label and menu is 44 px to tap, no text is under 14 px, and fields are 16 px | FR13.4, QA-20 | — (Phase 16) | E2E |
| E-53 | `phone-layout.spec.js` | C7: every admin page fits 360×800 and 412×915: tables scroll inside their own box, the page never scrolls sideways | FR13.4 | — (Phase 16) | E2E |
| E-54 | `record-slow-uploads.spec.js` | Q5: with every upload hanging, four signs are still submitted in a row, and all four arrive once the connection is back | FR13.6, FR13.8 | — (Phase 16) | E2E |

## 7. Gaps to close in later phases

Phase 0 built the levels; the checklist items themselves are still open. Each phase adds at
least one regression test named with its ID (for example `C5: removes the temp file after a
Drive upload`) and a row here.

| Checklist | Planned coverage | Phase |
| --- | --- | --- |
| C1, C4, S3, S5 | **Covered in Phase 1** (U-38–U-61, I-46–I-49, S-06–S-10, FU-21–FU-23, E-04). The real-server checks are still pending: see `docs/phase-reports/PHASE-1.md`. | 1 |
| C5, B1, B6, B8 | **Covered in Phase 2** (U-62–U-89, I-50–I-56, S-11–S-13). Real-server check pending: a production upload leaves `uploads/tmp` empty. | 2 |
| S1 | **Covered in Phase 3** (U-90, U-91, FU-24; the whole suite re-run on the patched versions). The CI audit job is now required. | 3 |
| C2, S4 | **Covered in Phase 4** (U-92–U-123, I-39 adjusted, I-57–I-72, S-14–S-17, the two new access-matrix routes, FU-25–FU-28, FI-05–FI-16, E-05, E-06). | 4 |
| C3 | **Covered in Phase 5** (U-124–U-140, I-73–I-85, S-18, S-19, the four new access-matrix routes, FU-29–FU-34, FI-17–FI-21, E-07). | 5 |
| S2, S6, S9, B2, B3, B4 | **Covered in Phase 6** (U-141–U-161, I-86–I-110, S-20–S-25, the new access-matrix route, FU-35–FU-42, FI-22–FI-32, E-08–E-10). | 6 |
| S7 | **Covered in Phase 7** (U-162–U-182, U-133 changed for item 5, I-111–I-125, the new access-matrix route, FI-33–FI-37, E-11). | 7 |
| B5, B7 | **Covered in Phase 8** (U-183–U-202, U-180 and U-182 reordered for item 6, I-126–I-149, the two new access-matrix routes, FI-38–FI-45, E-12; after verification U-203–U-206 and I-150–I-159). The dataset script is run for real with ffmpeg on local files (I-156–I-159); Drive downloads are covered by unit tests only. | 8 |
| S8, S10 | **Covered in Phase 9** (U-207–U-209, I-160–I-162, FU-43–FU-63, E-13–E-20). Every E2E test also runs under the CSP and fails on any violation (`e2e/support/test.js`). | 9 |
| all | **Done in Phase 10.** `traceability.test.js` now fails if any FR13.1–FR13.13 or any checklist ID C1–C5, S1–S10, B1–B8 has no test (U-212). Also new: the docs-sync tests (U-210–U-211), the API client and utils tests (FU-79–FU-94, FI-46–FI-77), and E2E for every automatable line of the production checklist, plus the `@smoke` subset (E-25–E-31). | 10 |
| C1 (D1 changed) | **Phase 11: the API on Coolify.** U-213–U-222 and I-163–I-167 (the request timeout, the container warning, the Dockerfile, `.dockerignore`, the Coolify guide, the CI jobs, and after verification `/health/live`: the container's check fails only without the database, and a storage failure no longer stops the API). The access matrix gained `GET /api/v1/health/live` (public). The built image itself is checked in CI by `deploy/scripts/check-docker-image.sh` (job "Docker image": runs as `node`, no tests or `.env` files or dev dependencies, bcrypt works, healthy against a real MongoDB, `requestTimeoutMs` 900000, healthy with storage failing while `/health` answers 503, graceful `docker stop`); it is a CI script, not a row here. Coolify and Traefik themselves are checked on the server: see `docs/phase-reports/PHASE-11.md`. | 11 |
| FR13.13 (contact delivery) | **Phase 12: contact messages through Brevo.** U-223–U-235 and I-168–I-169: the email to the team inbox (escaped HTML, plain text, single-line subject capped at 200 characters, every `CONTACT_INBOX_EMAIL` address a recipient, reply-to the visitor), a Brevo failure as 502 `CONTACT_DELIVERY_FAILED` with a log line that holds neither the message nor the visitor's email, the capture driver's contact record, and the `CONTACT_INBOX_EMAIL` production guard. The existing contact suites now deliver through the capture driver too, so every contact test goes through `emailService.sendContact`. The Docker image check starts the image with `CONTACT_INBOX_EMAIL` set. | 12 |
| FR13.11, QA-20 (admin uploads) | **Phase 13: the admin upload forms.** FU-96–FU-106, FI-78 and E-32–E-34: "Apply changes and upload" processes and uploads in one click with one progress display, the auto-poster checkbox works as soon as a file is chosen (frame from the processed video), every disabled control says why next to it through `aria-describedby`, and a processing failure is shown in the form with the file kept; the same for the demo-video upload. `admin-video-tool.spec.js` (E-17) now finds the form by its name and clicks "Apply changes" by its exact name, since the main button's label changes; what it checks is unchanged. | 13 |
| FR13.7, FR13.8, SE-10 (uploaded video files) | **Phase 14: a contributor uploads a video file instead of recording.** U-236–U-255 (the ffmpeg arguments, the probe, the time limit, cancelling, the conversion queue, temporary files, the Dockerfile and the new settings; U-214 now expects the 30-minute default), I-170–I-179 (real ffprobe and ffmpeg on small fixtures: no sound, rotation applied, short side 720, no location metadata, 413, 422 without the declaration or for a non-video, the probed length, the `source` column, no original name), S-26–S-29 and the new access-matrix route (contributors only, consent, B6 disguises, the rate limit), FU-107–FU-124, FI-79 and E-35–E-36. The two backend export tests (I-126–I-159 range) and `admin-export.spec.js` expect the new `source` column, `camera` for recordings and older rows. | 14 |
| FR13.4, QA-20 (recording on a phone) | **Phase 15: recording on a phone.** FU-125–FU-153 (the portrait camera request, the desktop request unchanged, the 9:16 crop and its canvas, the remembered camera, the camera count, Wake Lock, the media queries; the full-screen camera view, Record and its countdown, the sideways phone, Switch camera, the mirrored front preview, hide/show example, Close camera, and the desktop flow unchanged), FU-154 (the editor's sound note off the black preview, found by the phone axe check), E-37–E-41 (Android phone, two fake cameras: the full-screen view and corner example, a portrait take submitted, a landscape camera cropped, Switch camera, the sideways phone, axe on the camera view) and E-42–E-44 (every contributor page at 360×800 and 412×915 on an Android phone and an iPhone: no sideways scroll, nothing cut off, 44 px targets, axe, and still fitting with a wide fallback font). Real phones are checked by hand (`docs/phase-reports/PHASE-15.md`). | 15 |

## 8. Running the suites

```sh
cd backend  && npm run test:unit && npm run test:integration && npm run test:security
cd backend  && npm run test:coverage     # c8 + the floors in coverage-thresholds.json
cd frontend && npm run lint && npm test && npm run test:coverage && npm run build
cd e2e      && npm run e2e               # one-off first: npx playwright install
```

See [setup.md](./setup.md) section 8 for the fixtures and environment each level uses, and
`docs/FIX-PLAN.md` section 4.6 for the full gate.

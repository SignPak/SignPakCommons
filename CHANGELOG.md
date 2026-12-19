# Changelog

The fixes from the project review (`docs/SignPakCommons review checklist.md`), done phase by phase
as `docs/FIX-PLAN.md` lays out. Each phase bumped the backend and/or frontend version once; the
IDs are the checklist's (C = critical, S = security, B = bug, D = decision). The full account of
each phase, with its tests and gate results, is in `docs/phase-reports/PHASE-N.md`.

Versions are `backend / frontend`. The e2e package stays at 1.0.0 (it is never released).

## Phase 16.1: privacy and operations follow-ups (1.0.22 / 1.0.25), 2026-12-19

- **A deleted account leaves no name on Drive:** the contributor folder becomes
  `Deleted contributor (<id6>)` and the stored archive paths (so the export) follow it; after a
  delete with recordings the emptied folder is removed. A failed rename never blocks the
  deletion: it is logged with the folder id and shown in Admin → Activity to fix by hand.
- **About** mentions linking GitHub or LinkedIn on your profile again.
- **The Drive layout migration runs in Coolify's Terminal:** it is the one script in the API
  image, with `--help` and `--limit <n>` (try one file first). No production secrets on a laptop.
- **Take file names carry the day in Pakistan** (`ARCHIVE_TIMEZONE`, default `Asia/Karachi`),
  not the UTC day.
- **No email in the logs:** the boot line about the env admin logs its email hash.
- **Policy and FAQ** say recordings are kept in the project's Google Drive in a folder named
  with your name, renamed "Deleted contributor" when you delete your account.
- **Tests:** the IP-restriction test restricts the address the app actually sees, so it passes on
  hosts without IPv6.

## Phase 16: fewer taps, a framed phone camera, a readable archive (1.0.21 / 1.0.24), 2026-12-18

- **Record, review, Submit & next:** after Stop the take loops where it was recorded, with
  **Submit & next**, Retake and Trim (a bottom sheet on a phone, under the take on a desktop,
  with Mirror in it). The trim applies when a handle is let go. There is no confirmation dialog:
  a "Submitted — Undo" toast waits 5 s before the upload starts, and a one-time "How submitting
  works" note explains it. The next unrecorded sign in the category opens by itself; after the
  last, "Category done" offers the next category or the library. Per sign that is 3 presses
  (Phase 15: 6 on a desktop, 7 on a phone), with no scrolling and no editor page. `/watch/edit`
  still works as a link.
- **Uploads never hold you up:** one take uploads while up to five more wait (300 MB of takes in
  all, in the tab's memory), so Submit & next goes on to the next sign on a slow connection too.
- **The camera stays on between signs** and goes off on Close camera, leaving the page, a tab
  hidden for over a minute, sign-out and "Category done". The screen stays awake while the
  camera view is open.
- **Start recording** on Home's Keep contributing card and on category pages opens the first
  unrecorded sign, ready to record. Recorded signs move to the end of category pages and Home.
- **Video files** are reviewed the same way; "I recorded it myself" is ticked once a session
  (it is still sent with every file).
- **Phone camera:** asks for the camera's own picture (1280×720 ideal, `resizeMode: none`, no
  aspect ratio) at its widest zoom; the fallback crop is 3:4 instead of 9:16 and runs only for a
  landscape picture on an upright phone; the preview is no longer cropped. `?camdebug=1` shows
  what the camera sends.
- **Landing page** cut to the hero, How it works, the live counts and one call to action (1996 px
  tall at 360×800, was 7576; 1484 px at 1440×900, was 4716). **About, Policy and Contact** are
  pages of their own; the old `/#about`, `/#policy`, `/#contact` links open them. The perks
  section (certificates, profile links, credits) is gone.
- **Phones:** every link, label and button is 44 px to tap, no text is under 14 px, fields are
  16 px, page titles are smaller, the upload corner never covers Record or Submit & next, and
  admin pages fit 360 px with their tables scrolling in place.
- **Drive archive:** `commons/<Name (id6)>/<Category>/<Sign>/<sign>__take-NN__<date>`, with take
  numbers; `scripts/migrateDriveLayout.js` moves older recordings (dry run by default; not run in
  production). Take numbers go up from the highest so far, so a deleted take's number is never
  reused. The export gains `takeNumber`, `contributorFolder` and a by-sign view.
- **Admin:** delete one submission (Drive file first, then the record, logged).
- **Hardening:** ffmpeg/ffprobe read local files only; Mongoose `returnDocument: 'after'`
  replaces `new: true`.
- **Dependencies:** Vite 8.3.8 (GHSA-p4f5-76q4-ffq7, critical); `semver` 7.8.6 in the API
  (GHSA-rfgr-cjwv-66j6, moderate).

## Phase 15: recording on a phone (1.0.19 / 1.0.22), 2026-12-13

- **Phone mode** (a touch screen up to about 900 px wide, or a sideways phone): Start recording
  opens a **full-screen camera** with the example video in a small corner window (Hide example /
  Show example), and Record, Switch camera and Close camera at the bottom, clear of the notch and
  the home bar. Record counts down 3, 2, 1 as before. The page behind doesn't scroll, and the
  screen is kept awake while recording (Wake Lock, where the browser has it).
- **Portrait recordings:** a phone asks for its camera at 720×1280 (9:16), without sound. A camera
  that still answers in landscape is centre-cropped to 9:16 through a canvas, so every phone
  recording is taller than it is wide.
- **Sideways phone:** "Turn your phone upright to record". Record is disabled (the message is
  its description) and a running countdown waits until the phone is upright again. The page
  does not lock the screen's orientation.
- **Switch camera** (front/back): shown before recording and between takes; disabled during a
  take, with "You can switch cameras before you record or between takes."; hidden on a phone
  with one camera. The old camera is stopped before the other is opened, and the choice is
  remembered for the session. The front camera's preview is mirrored, the back camera's is not;
  the saved recording is never mirrored.
- **Every contributor page fits a phone**, checked at 360×800 and 412×915: the header fits on one
  line at 360 px, round header buttons keep their 44 px, and on touch screens the password eye
  button and the library's sort menu are 44 px too. Below 640 px the header's sign-up button
  reads "Sign up" (it stays "Get started" on wider screens), and below 400 px the landing hero is
  smaller, so both fit even before the site's fonts load. The site uses `viewport-fit=cover`
  with safe-area padding.
- **Fixed:** the editor's "Sound is removed when you upload." (Phase 14) sat on the black
  preview, in muted text that failed contrast; it is now below the preview.
- **Desktops are unchanged:** the same camera request (1280×720, front), the same flow and the
  same layout.
- Tests: FU-125–FU-154 and E-37–E-44. Two new Playwright projects, `phone-chromium` (Pixel 7,
  two fake cameras) and `phone-webkit` (iPhone 13), run only the `phone-*.spec.js` files; the
  desktop projects run as before. Real phones are checked by hand with the checklist in
  `docs/phase-reports/PHASE-15.md`.

## Phase 14: upload a video file instead of recording (1.0.19 / 1.0.21), 2026-12-13

- On a video's page, contributors can choose **"Upload a video file"** next to recording (MP4,
  MOV or WebM). The browser checks the type, the size (up to 300 MB, `VITE_MAX_FILE_UPLOAD_MB`)
  and the length (up to 10 minutes) first, each with its own message.
- The file opens in the same editor as a recording: preview, trim, "Mirror video". The preview
  is muted, with "Sound is removed when you upload." Submit stays disabled, with the reason next
  to it, until **"This video shows me signing, and I recorded it myself."** is ticked. A file
  the browser cannot play is said to be so, and can be submitted whole, untrimmed.
- Progress goes through the existing upload queue: "Uploading… n%", the time left for large
  files, then "Processing on the server…". Above 50 MB the editor suggests Wi-Fi. The same
  cooldown, consent, quotas and "can't be watched, edited or deleted" rule apply. Camera
  recordings also show "Uploading… n%" now, and say why Submit is disabled when the trim is
  not confirmed.
- API: **`POST /api/v1/submissions/file`**, contributors only, with its own limit
  `MAX_FILE_UPLOAD_MB` (default 300; the camera route keeps 100). `selfRecorded=true` is required
  (422 otherwise) and stored as `selfDeclaredAt`. ffprobe must find a video stream; the length
  and the trim are taken from the file, not the client.
- **The server converts every uploaded file before storing it** (ffmpeg): all sound removed,
  the phone's rotation applied, short side scaled to 720 (never up, portrait stays portrait),
  H.264 yuv420p MP4 with faststart, and **all metadata stripped** (GPS location, device, dates).
  Only the converted file is stored; the original and its file name never are.
- On the shared server: no shell, two threads, killed after 10 minutes, one conversion at a time
  (`TRANSCODE_CONCURRENCY`, 1 to 4) with a waiting line of three, then 503 "busy, try again
  shortly"; cancelled when the client goes away; every temporary file deleted in every case.
  Measured: a 297 MB, 125 s, rotated 1080p file converted in 22 s with a peak of 274 MB under a
  1 GB container limit.
- The Docker image installs Debian's `ffmpeg` (and `ffprobe`); the CI image check runs both as
  `node` and converts a rotated phone-style video in the image. New settings `FFMPEG_PATH` and
  `FFPROBE_PATH` (default: from PATH).
- Submissions have a **`source`**: `camera` or `upload`. Existing ones are set to `camera` at
  startup. The export has a new last column, `source` (`docs/DATASET.md`).
- **`REQUEST_TIMEOUT_MS` now defaults to 30 minutes** (was 15), for 300 MB on mobile data.
  Coolify's Traefik needs `readTimeout=1800s` on both entry points (`deploy/README.md` §2.1).
- **mongoose 7.8.13 → 9.13.1** (MongoDB driver 5.9.2 → 7.9.1) for a new critical advisory,
  GHSA-qmhq-mh7j-xr7c (published 2026-12-08): a crafted SRV record could redirect
  `mongodb+srv://` traffic, as Atlas uses. Only driver 7.8.0+ fixes it, and only mongoose 9.12+
  uses that driver. 9.13.1 is the newest release at least two weeks old. Two code changes:
  the sign-up expiry backfill (a pipeline update) now passes `updatePipeline: true`, and the
  `Video` validation hook no longer takes `next()`. This also clears the moderate
  GHSA-25v4-hrwm-qj9f noted in Phase 12.

## Phase 13: admin upload forms say why "Upload" is disabled (1.0.18 / 1.0.20), 2026-12-06

- Found in the live check: on Admin → Videos, with a file chosen and "Remove sound" ticked (the
  default), "Upload video" and the auto-poster checkbox stayed disabled until "Apply changes"
  was clicked, and one line of small text under the button was the only hint.
- "Add a base video": while trim or remove sound is still to be applied, the main button reads
  **"Apply changes and upload"** and does both in one click, with one progress display
  ("Processing… n%", then "Uploading… n%"). "Apply changes" stays for anyone who wants to
  preview first; with nothing to apply the button reads "Upload video".
- The auto-generated-poster checkbox can be ticked as soon as a video file is chosen; the frame
  is taken from the processed video at upload time (the same frame as after "Apply changes").
- Every disabled control says why right next to it ("Choose a video file first.", "Choose a
  poster image, or tick …", "Untick … to choose your own image.", "Enter a direct HTTPS video
  URL first."), linked with `aria-describedby`; while an upload runs, the controls point at the
  progress display.
- A processing failure is shown in the form, next to the button, and the chosen file stays; the
  button is usable again. A frame that cannot be taken is reported the same way.
- The demo-video upload (same page) works the same way ("Give the demo video a title first.").
- The editor's own "Use the video as it is" button is no longer disabled while the video's
  length is unknown (it was, with no reason, and never came back for a clip whose length the
  browser cannot read).
- Frontend only: no backend, upload-limit or processing change. The two uploads report
  progress through XHR, as recordings already did.

## Phase 12: contact messages through Brevo (1.0.18 / 1.0.19), 2026-12-05

- Contact-form messages are now emailed through Brevo to the team inbox, `CONTACT_INBOX_EMAIL`
  (1 to 5 addresses, comma-separated, required in production), with replies going to the
  visitor. Web3Forms refuses server-side calls on its free plan, so in production every message
  would have been saved but never delivered. Web3Forms is gone, with `WEB3FORMS_ACCESS_KEY`; an
  old value left in the environment is ignored.
- The email: every value from the visitor is HTML-escaped, the message keeps its line breaks,
  a plain-text part goes with it, and the subject (same format as before) loses control
  characters and is capped at 200 characters.
- A Brevo failure answers 502 `CONTACT_DELIVERY_FAILED` as before (the message is not kept and
  the quota is given back) and is logged with the topic and Brevo's status and code only, never
  the message or the visitor's email.
- Delivery goes through the email driver seam (`emailService.sendContact`), so tests and the
  E2E server capture it like the codes. On Coolify: remove `WEB3FORMS_ACCESS_KEY` if present and
  add `CONTACT_INBOX_EMAIL`.
- Frontend: react-router-dom 7.18.4 → 7.18.6 (react-router with it), for two high advisories
  published during the phase (GHSA-2rq8-3rm6-2w8f, GHSA-qhgm-jj2j-75wj) that failed CI's audit.

## Phase 11: deployment on Coolify (1.0.17 / 1.0.18), 2026-11-24

- **D1 changed:** the API runs on the team's Hostinger KVM-8 as a Coolify application built
  from the new `backend/Dockerfile`, behind Coolify's Traefik (Let's Encrypt for
  `api.commons.signpak.tech`). Nginx + PM2 stays in `deploy/` as the alternative for a bare
  server. `deploy/README.md` now starts with the Coolify settings.
- The image: `node:22-bookworm-slim`, production dependencies only, runs as `node`, read-only
  app code, a health check on `/api/v1/health`. `.dockerignore` sends only the app.
- New `REQUEST_TIMEOUT_MS` (15 minutes): a 100 MB recording on a slow connection is no longer
  cut off at Node's 300 s. Traefik's entry points need `readTimeout=900s` to match (README).
- Under Coolify `HOST=0.0.0.0` (safe only with no host port published); the server warns if a
  container listens on loopback.
- CI: a "Docker image" job builds the image and checks it against a real MongoDB (non-root,
  contents, bcrypt, health, graceful stop), and "Deploy (Coolify)" calls the deploy webhook
  (POST) after every other job passes on `main`.
- After verification: the image's health check is the new `GET /api/v1/health/live`, which
  fails only without the database. A storage failure at startup (an expired Drive token, D3)
  no longer stops the API: login and browsing keep working, uploads fail, and `/api/v1/health`
  shows `"storage":false` and answers 503. The health checks retry storage.

## Phase 10: docs, SRS sync and final check (1.0.16 / 1.0.18), 2026-11-23

- `docs/SRS-CHANGES.md`: the SRS (v1.1) updates for the team, each quoting the current text.
  To change: the Figure 5 intro and figure, the §3.3.4 site bullet, Table 15 (hosting and
  storage), FR13.12 and FR13.13. No change needed (some with an optional sentence): Table 17,
  FR13.1, SE-1, SE-2, SE-4, SE-8, FR13.8, OR-10, FR12.1, QA-20 and §9.
- Docs: every env variable is now in both `.env` examples and the tables in `setup.md`; new
  tests keep the OpenAPI spec and the env docs in step with the code.
- Traceability: a test fails if any FR13.x or checklist ID has no test.
- E2E for every automatable line of the production checklist: record → trim → mirror → submit
  → cooldown, suspension, device restrictions, the 100 MB upload limit. A read-only `@smoke`
  subset runs against production with `npm run e2e:smoke -- --base-url=…`.
- Frontend coverage: `src/services` and `src/utils` above 98% lines; floors raised.

## Phase 9: frontend hardening (1.0.15 / 1.0.17), 2026-11-22

- **S8:** a CSP and security headers (Vercel and `vite preview`, from one module). No inline
  script, no eval. The ffmpeg core is served by the site, and the sign-in photo is self-hosted.
  Every E2E test runs under the CSP.
- **S10:** `X-Request-Id` is kept only if it is 1–64 letters, digits or dashes.
- The main chunk went from 560 kB to 269 kB (lazy pages, Zod with its schemas); CI fails above
  300 kB. A tab opened before a deploy reloads once for the new chunks.
- react-snap and `blobStore.js` removed; axe (WCAG 2.1 AA) checks on the main pages.

## Phase 8: ML export and admin scaling (1.0.14 / 1.0.16), 2026-11-22

- **B5:** CSV and JSON export of submissions (no names or emails), Admin → Submissions, and
  `scripts/prepare-dataset.js`, which applies trim and mirror with ffmpeg.
- **B7:** the dashboard uses server-side stats; admin lists page with a cursor.
- `deleteAccount()` removes the user before writing `DeletedAccount`.

## Phase 7: admins and activity log (1.0.13 / 1.0.15), 2026-11-22

- **S7 / D5:** separate admin accounts from `ADMIN_EMAIL` and `ADMIN_EMAILS`, synced at startup;
  every admin action goes into an activity log (Admin → Activity).
- Login attempts are logged with the email hash, the outcome and the IP.
- `DeletionLog.accountDeleted` is set only once the account is really gone.

## Phase 6: account security (1.0.12 / 1.0.14), 2026-11-21

- **S2:** 5 wrong passwords lock an account for 15 minutes.
- **S6:** logout and a password reset end every session; "Log out of all devices".
- **S9:** unfinished sign-ups are deleted after 24 hours.
- **B2, B3, B4:** contributor counts include only finished sign-ups; signing up again works safely;
  the consent page survives a reload.
- Password change while logged in. Email codes last 10 minutes.

## Phase 5: admin deletion tools (1.0.11 / 1.0.13), 2026-11-21

- **C3:** an admin can delete a contributor's recordings (files and records), alone or with the
  account; every deletion is logged. Admin → Messages for contact messages and deletion requests.

## Phase 4: contact form and deletion requests (1.0.10 / 1.0.12), 2026-11-21

- **C2:** the landing-page contact form sends through the API.
- **S4 / D4:** signed-out deletion requests are confirmed with an emailed 6-digit code and have
  their own per-IP and per-device limit; nothing in the contact flow blocks anyone.

## Phase 3: dependency updates (1.0.9 / 1.0.11), 2026-11-21

- **S1:** every production dependency with an advisory updated within its major version;
  `npm audit --omit=dev` finds nothing high. The CI audit job is required.

## Phase 2: storage reliability (1.0.8 / 1.0.10), 2026-11-21

- **C5:** temp upload files are always deleted; old ones are cleared at startup.
- **B1:** a failing clean-up step no longer hides the original error or keeps the cooldown.
- **B6:** 3GP, audio-only and image files are refused; only WebM, MP4 and MOV video is accepted.
- **B8:** concurrent uploads share one Drive folder lookup.
- **D3:** a clear log message when the Drive refresh token stops working.

## Phase 1: server, domain and sessions (1.0.7 / 1.0.10), 2026-11-20

- **C1:** `deploy/` for the team's server: Nginx, PM2, the deploy script and the server guide.
- **C4 / D2:** the site at `commons.signpak.tech` and the API at `api.commons.signpak.tech`, one
  site, so the host-only `SameSite=Lax` login cookie works in every browser.
- **S3:** `TRUST_PROXY` and real client IPs. **S5:** no error details in production.
- `SITE_URL` for the sitemap and robots file.

## Phase 0: baseline and test infrastructure (1.0.6 / 1.0.9), 2026-11-20

- Unit, integration, security and E2E test levels, coverage floors, and one CI workflow that
  runs backend, frontend, e2e and audit jobs on every push and pull request.

## Before the review fixes (1.0.5 / 1.0.8)

The versions the review (`docs/SignPakCommons review checklist.md`) looked at.

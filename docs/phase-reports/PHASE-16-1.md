# Phase 16.1 – privacy and operations follow-ups

## Phase and branch

| | |
| --- | --- |
| Phase | 16.1 – the owner's follow-ups after Phase 16 (items 1–7) |
| Branch | `feat/phase-16-1` (from `main` @ `b7411ef`, PR #46 merged) |
| Commits | one per item, 1 to 7; then a follow-up to item 1 (the stored archive paths); then the records (this report, versions, changelog) |
| Versions | backend `1.0.21 → 1.0.22`; frontend `1.0.24 → 1.0.25` |

No server check was weakened: consent, cooldown, size and length limits, contributor-only file
upload, the self-recorded declaration, auth and rate limits are as they were. No dependency was
added. The consent notice is unchanged (`CONSENT_VERSION` stays `2026-10-15`).

## Step 0 – Phase 16 merged and deployed

| Check | Result |
| --- | --- |
| CI on `feat/phase-16-ux` @ `9fd6e67` | green (push and pull_request) |
| `gh pr merge 46 --merge` | merged as `b7411ef`; the branch is kept |
| CI on `main` @ `b7411ef` | green, every job; **Deploy (Coolify)**: `Application signpakcommons-api deployment queued.` |
| `GET https://api.commons.signpak.tech/api/v1/health` | `{"status":"ok","database":"connected","storage":true}`; uptime went from 509 451 s to 39 s, so the new container is the one answering |
| `https://commons.signpak.tech` | serves a bundle with "Submit & next" (main chunk, `Player` and `Faq` chunks) |
| `/about`, `/policy`, `/contact` | 200 each |
| local `main` | pulled, at `b7411ef` |

## 1. A deleted account's name does not stay on Drive

**Before:** deleting an account (yourself, or by an admin) kept the recordings, as the policy says,
in a Drive folder still named `"<First Surname> (<id6>)"`. Each submission's stored
`archivePath`, which the export reads for `archivePath` and `contributorFolder`, kept the name too.

**After** (`userService.retireArchiveFolder`):
- The folder is renamed `Deleted contributor (<id6>)` (`storageService.renameArchiveFolder`). The
  user's stored archive paths follow it, so the export and the database name no one either
  (`submissionRepo.renameArchivePaths`, the follow-up commit).
- When an admin deletes the account **with its recordings**, the files are gone first; the
  folder is then removed if nothing is left in it (`removeFolderIfEmpty`), and is not renamed.
- A failed rename never blocks the deletion. It is logged as an error with the folder id only (no
  name), and written to the activity log as `archive.rename_failed` (`meta.folderId`,
  `meta.renameTo`; "Couldn't rename a deleted contributor's Drive folder" in Admin → Activity) for
  an admin to rename by hand. The stored paths are then left as they are, since they still match
  Drive.
- **Done differently:** the brief says "before the user document is removed". The rename runs
  right **after** `userRepo.remove` succeeds, with the user document still in hand. That way a
  deletion that fails can never leave a live account's folder named "Deleted contributor"
  (nothing would rename it back, because the stored name would still match).
- The migration still skips submissions of deleted accounts; their old `<userId>_<n>` folders
  carry no name.
- **Limit:** after a by-hand rename (the `archive.rename_failed` case), the stored paths still hold
  the old name until someone updates them; the activity entry is the reminder.

Tests (`api-deleted-contributor-folder.test.js`, fake Drive): X1 self-delete renames the folder,
keeps the file, and the stored path and the export say `Deleted contributor (<id6>)` with no name;
X2 admin delete renames it; X3 delete with recordings removes the emptied folder; X4 a failing
rename still deletes the account, logs the folder id without the name, adds the activity entry,
and leaves the paths matching Drive. All four fail with the change switched off.

## 2. "Link your GitHub or LinkedIn" is back

**Before:** Phase 16 C2 removed "Connect Profiles" with the cards for features that don't exist,
but the profile's connections are real (`PATCH /users/me` → `updateConnections`).

**After:** the About page says "You can link your GitHub or LinkedIn on your profile." The landing
page is unchanged, so its height limits hold (E2E `C1` passes in all three engines).
"Project Accomplishments", "Certificate of Appreciation" and "Get credited for your impact" stay
removed. Test: `PublicPages.test.jsx`.

## 3. The Drive layout migration runs from the server

**Before:** `scripts/` was left out of the image, so `deploy/README.md` §4a had the owner copy
`MONGODB_URI`, `JWT_SECRET` and the Google variables into a `.env` on a laptop and allow its IP in
Atlas.

**After:**
- The image carries exactly one script: `COPY scripts/migrateDriveLayout.js ./scripts/`, with
  `!scripts/migrateDriveLayout.js` in the `.dockerignore` allowlist. `e2e-server.js`,
  `check-coverage.js` and `prepare-dataset.js` stay out.
- `--help` prints the usage without a database or any environment. `--limit <n>` applies only
  the first n moves; the rest are listed `would move` with the note `left for a later run
  (--limit)`, so one file can be tried first.
- `deploy/README.md` §4a is rewritten around **Coolify → the API app → Terminal**; the laptop
  route is a short alternative.
- Tests: `deployConfig.test.js` (exactly that script is sent and copied); the image check runs
  `node scripts/migrateDriveLayout.js --help` as `node` from `/app`, checks `/tmp` is writable and
  that `scripts/` holds only the migration (passed locally on the built image);
  `migrateDriveLayoutCli.test.js` (options, `--help` with no environment); and `--limit 1`
  against the fake Drive.

**The dry run, once 16.1 is deployed** (Coolify → the API application → Terminal → the API
container → Connect):

```sh
cd /app && node scripts/migrateDriveLayout.js
```

It changes nothing and prints the CSV, then `Dry run: N to move, … Nothing was changed; run again
with --apply.` Then `--apply --limit 1 --csv /tmp/drive-layout-1.csv`, check that file in Drive,
then `--apply --csv /tmp/drive-layout-applied.csv` (deploy/README.md §4a).

## 4. Take file names carry the day in Pakistan

**Before:** `takeFileName` used the UTC calendar day, so a take recorded between 00:00 and 05:00 in
Pakistan carried the day before (a take at 01:30 on the 19th was `…__2026-12-18.webm`).

**After:** the day is `Intl.DateTimeFormat('en-CA', { timeZone })` in `ARCHIVE_TIMEZONE`
(default `Asia/Karachi`; an IANA zone or `UTC`, checked at startup with
`Intl.supportedValuesOf('timeZone')`). New takes and the migration use the same setting, so they
agree. `archiveNames.js` takes the zone as an argument rather than importing `env.js`, so the
migration's `--help` still needs no environment. Documented in `deploy/README.md` (2.5),
both `.env` examples and `setup.md`.

Tests: `2026-12-18T20:30Z` → `2026-12-19`, `2026-12-18T18:00Z` → `2026-12-18`, `UTC` gives the old
day; the env check (default, `Europe/London`, `UTC`; `Pakistan`, `Asia/Lahore` and `+05:00` stop
the server); the migration's plan (20:30 UTC on 30 November is `2026-12-01`).

## 5. The admin email is not logged

`ensureAdminFromEnv` logged `{ email: ADMIN_EMAIL }` when it created or promoted the env admin.
It now logs `{ emailHash }`, as `logLogin` does. Test (`adminBootLog.test.js`): neither boot line
holds an `@`.

## 6. The policy and the FAQ say where recordings are kept

The sentence "Recordings are kept in the project's Google Drive, in a folder named with your
name, which only the project team can open. If you delete your account, that folder's name is
replaced with 'Deleted contributor'." is on `/policy` (the retention card) and in the FAQ answer
"What happens to my recordings if I delete my account?". Not in the consent notice; no
`CONSENT_VERSION` bump. Test: `PublicPages.test.jsx`.

## 7. The IP-restriction test in a proxied container

**Cause:** the test restricted a hard-coded `::ffff:127.0.0.1`. That is what the app sees only
when the test server listens dual-stack. On a host without IPv6, `app.listen(0)` binds `0.0.0.0`
and `req.ip` is `127.0.0.1`, so the restriction never matched and `/videos` answered 200 instead
of 403. The proxy variables were a coincidence of such containers: Node's `fetch` ignores
`HTTP_PROXY` unless `NODE_USE_ENV_PROXY` is set, and the test talks to `127.0.0.1`.

**Reproduced** in a Linux container (`node:24-bookworm-slim` with a `mongo:7` container), on the
unchanged test:

| Environment | Result |
| --- | --- |
| dual-stack (default) | pass |
| `HTTP_PROXY`/`HTTPS_PROXY` set, `NO_PROXY` empty | pass |
| IPv4-only listen (a preload making host-less `listen()` bind `0.0.0.0`, as Node does without IPv6) | **fail: `200 !== 403`**, as reported |

Disabling IPv6 with `sysctl` alone did not reproduce it: Node can still bind `::` then.

**Fix (the test only):** the test context now exposes its HTTP server; the test reads `req.ip` of
one request from a fresh client and restricts that address. It passes dual-stack and IPv4-only,
with the proxy variables set. **The middleware is unchanged:** it matches `req.ip` as the app sees
it, which is correct; in production `req.ip` comes from Traefik's `X-Forwarded-For`.

## Existing tests changed because the owner changed the behaviour

| Test | Why |
| --- | --- |
| U-261 (`archiveNames.test.js`) | Item 4: the file name carries the day in Pakistan; 23:30 UTC on the 15th is the 16th (it expected the UTC day). Renamed "…and the date in Pakistan". |
| `api-drive-layout.test.js` `today()` | Item 4: the expected day is Pakistan's, so the test does not fail between 19:00 and 24:00 UTC. |
| `api-admin-user-controls.test.js` (IP restrictions) | Item 7: restricts the address the app sees instead of a hard-coded one; same assertions. |
| `tests/support/apiContext.js` | Item 7: also returns `server`. |

## Tests added

| Level | File | What |
| --- | --- | --- |
| Backend integration | `api-deleted-contributor-folder.test.js` (new) | X1–X4 (item 1) |
| Backend integration | `api-drive-layout.test.js` | M1 `--limit 1`; T3 the migration's day |
| Backend unit | `migrateDriveLayoutCli.test.js` (new) | M2 options, M3 `--help` without an environment |
| Backend unit | `deployConfig.test.js` | the image carries exactly one script, and the image check runs it |
| Backend unit | `archiveNames.test.js`, `env-guards.test.js` | T1 the Pakistan day, T2 `ARCHIVE_TIMEZONE` |
| Backend unit | `adminBootLog.test.js` (new) | L1 no `@` in the boot lines (two cases) |
| Frontend unit | `PublicPages.test.jsx` | About's profile line; the policy and FAQ sentence |
| System | `deploy/scripts/check-docker-image.sh` | `scripts/` holds only the migration; `--help` runs as `node` from `/app`; `/tmp` writable |

## Gate

| Check | Result |
| --- | --- |
| Backend `test:unit` / `test:integration` / `test:security` | 273 / 202 / 88 passed, 0 failed (traceability included) |
| Backend `test:coverage` | 563 passed; statements and lines 95.78%, branches 89.6%, functions 93.45%; every floor met |
| Frontend `lint` | clean |
| Frontend `npm test` | 40 files, 332 passed (unit 204, integration 128) |
| Frontend `test:coverage` | statements 74.4%, branches 65.94%, functions 67.97%, lines 78.14%; every floor met |
| Frontend `build` / `check:bundle` | main chunk 269.98 kB (limit 300 kB) |
| Docker image (`check-docker-image.sh`) | all checks passed, including the new migration checks; shellcheck clean |
| `npm audit --omit=dev --audit-level=high` | backend 0, frontend 0, e2e 0 |
| E2E full suite (three desktop browsers and both phones) | **143 cases: 132 passed, 11 skipped (Chromium-only specs in the other browsers), 0 failed.** Run before the item 1 follow-up (backend only, the deletion path); after it, the backend suites above and the deletion, account-control and export specs (Chromium, 4 passed) were rerun. |

# Phase 16 – Fewer taps, a framed phone camera, a responsive pass and a readable archive

## Phase and branch

| | |
| --- | --- |
| Phase | 16 – the owner's UX brief (Parts A–E) |
| Branch | `feat/phase-16-ux` (from `main` @ `4ebe032`, Phase 15 merged) |
| Commits | one per part: E, D, A, B, C, then the records (this report, versions, changelog), the CI fixes, and the owner's follow-ups (see "Follow-ups before merge") |
| Versions | backend `1.0.19 → 1.0.21` (export columns, delete one submission; then take numbers and `semver`); frontend `1.0.22 → 1.0.24` (then the upload queue) |
| Owner's decision | **Names in the ML export: allowed**, only in `contributorFolder` and `archivePath` (and so in the Drive folder names). No email address anywhere in the export. |

No server check was weakened: consent, the per-sign cooldown, the size and length limits,
contributor-only file upload, the self-recorded declaration (still sent and stored with every
file), auth and rate limits are as they were. No dependency was added.

## Part A – the phone camera "too zoomed" (release blocker)

### A1: what the camera sends (`?camdebug=1`)

Adding `?camdebug=1` to a watch page adds a readout to the camera view
(`components/CameraDebug.jsx`, `utils/cameraDebug.js`): the track's settings and capabilities
(width, height, aspect ratio, `resizeMode`, zoom and its range, facing mode), whether the canvas
crop is on and how much of the camera's width it keeps, the screen, the visual viewport and the
pixel ratio, and a **Copy** button so a tester can paste it to the team. Without the flag nothing
is shown.

### A2: what was wrong and what changed

Phase 15 asked the camera for `720×1280` with `aspectRatio: 9/16`. Most phone cameras deliver a
landscape picture (4:3 or 16:9). The browser then either cropped and rescaled the sensor picture
to the asked ratio, or (where it ignored the request) our 9:16 canvas crop cut the middle third
out of it. Either way the contributor saw a narrow, zoomed-in slice. And the preview used
`object-cover`, which crops a second time on the screen.

Now (`utils/camera.js`, `hooks/useRecorder.js`):

- **The request:** `{ facingMode, width: { ideal: 1280 }, height: { ideal: 720 }, resizeMode: { ideal: 'none' } }`,
  with no aspect ratio and no sound, so the browser hands over the camera's own picture rather
  than a cropped, rescaled one.
- **Zoom:** a camera that reports a `zoom` capability is set to its minimum (the widest view).
- **The crop** is a fallback, and only when the camera answers **landscape while the phone is
  upright**. It is **3:4** (was 9:16): it keeps **42%** of a 16:9 picture's width (9:16 kept 32%)
  and **56%** of a 4:3 one. The brief's "about 56%" is the 4:3 figure; a 16:9 camera keeps 42%.
  A portrait picture, or a sideways phone, is recorded as it comes.
- **The preview** is `object-contain` on black, so what is seen is what is recorded.

### The path each E2E profile takes

The E2E test A1/A2 opens the camera with `?camdebug=1` and records the readout as an annotation
(the evidence for this table):

| Profile | Camera answers | Path |
| --- | --- | --- |
| `phone-chromium` (Pixel 7, Chromium's fake camera) | 1280×720 (16:9), landscape on an upright phone; `resizeMode: none` honoured; no zoom capability | **3:4 crop on**, keeps 42% of the width |
| `phone-chromium`, camera forced to answer 1280×720 (E-38) | 1280×720, landscape on an upright phone | **3:4 crop on**; the recording is portrait, 3:4 |
| `phone-webkit` (iPhone 13) | — (WebKit has no fake camera) | not recorded in E2E; file uploads only. Real-phone checklist below |
| desktop projects | — | no phone path; desktops record as before |

What a real Realme 12+ 5G or Infinix Note 30 sends is only known on the phone itself: the
real-phone checklist starts with `?camdebug=1` and asks for the Copy output.

## Part B – fewer taps

| | |
| --- | --- |
| B1 | After Stop the take **loops in place** (the trim range), with **Submit & next** (primary), **Retake** and **Trim**. On a phone this is inside the full-screen view, under the thumb; Trim is a **bottom sheet** there, inline under the take on a desktop. `/watch/edit` still works as a deep link. |
| B2 | The trim applies when a handle is **let go** (native `change`), and while a handle moves the take shows that moment. "Confirm trim", "Confirm the trim above" and "Yes, submit" are gone. Submit & next shows a **"Submitted — Undo"** toast for 5 s (`UNDO_MS`); the upload starts when it closes, at once if the next take is submitted first, or when its × ("Upload now") is pressed. Undo brings the take back to its sign for review. The "can't be watched, edited or deleted" wording is in the toast, the one-time note (C9.6) and the FAQ. |
| B3 | The next sign is the **next unrecorded one** in the category after this one, then from the start; if all are recorded, simply the next. After the last: **"Category done"** with "Next category: … →" (opened ready to record) and "Back to library". On a phone the camera view stays open and the example shows and plays the new sign. The cooldown stays per sign. |
| B4 | The camera **stays on between signs**. It is released on Close camera, leaving the player page, a tab hidden for more than 60 s (`HIDDEN_RELEASE_MS`), sign-out and Category done. Wake Lock is held while the camera view is open. |
| B5 | A large **Start recording** on Home's Keep contributing card and on category pages opens the first unrecorded sign ready to record: on a phone the camera view is open; on a desktop the recorder is in view with Start recording focused. On a phone the recorder is right under the example, with no heading and one line of copy. |
| B6 | A chosen file is **reviewed the same way** (no editor page). The declaration checkbox is in the review; once ticked it stays ticked for the session (`sessionStorage`, per account), is still sent with every file, and the flow goes on to the next sign. |
| B7 | E2E per profile: three signs in a row with no `/watch/edit` and no scrolling, every control fully on screen and not covered where it is pressed. |

The upload queue holds **one take uploading and up to five waiting** (`MAX_QUEUED` 6, was 2), and
at most **300 MB** of takes in all (`MAX_QUEUED_BYTES`), since they wait in the tab's memory; an
empty queue always takes one take (its own size limit still applies). A held (Undo) or failed
take counts. Only when a take does not fit does Submit & next wait, with "Your upload queue is
full". See "Follow-ups before merge".

### Tap counts (per sign, after the first)

| | Before (Phase 15) | After |
| --- | --- | --- |
| Desktop | Start recording, Stop, Save and edit (page change), Submit recording, Yes submit, Next video = **6**, with a scroll on the editor page | Start recording, Stop recording, Submit & next = **3** |
| Phone | Start recording, Record, Stop, Save and edit (page change), Submit recording, Yes submit, Next video = **7**, with a scroll on the editor page | Record, Stop, Submit & next = **3** (the camera view stays open) |
| File (phone) | Upload a video file, pick, Submit video (after ticking), Yes submit, Next video = 5 + the tick each time | Upload a video file, pick, Submit & next = **3** (+ the tick once a session) |

Opening the first sign is one more tap ("Start recording" on Home or a category). The optional
trim adds one drag (Trim, drag, Done on a phone). Measured by the B7 tests: desktop 1366×768
**10 clicks for 3 signs**; phone 360×800 and 412×915 **10 taps for 3 signs**; no scrolling.

## Part C – responsive pass

| | |
| --- | --- |
| C1 | The landing page keeps the hero, a 3-step **How it works**, the live counts and **one** call to action. **`/about`, `/policy`, `/contact`** are real pages, in the header and the footer; `paths.about/policy/contact` point at them and the old `/#about`, `/#policy`, `/#contact` links redirect to them (Landing). |
| C2 | "Get credited for your impact" and its Connect Profiles, Project Accomplishments and Certificate of Appreciation cards are gone; the FAQ never mentioned them (a test checks both). The profile page's GitHub/LinkedIn fields are a built feature and stay. |
| C3 | The cyan circle sits **behind** the photo's corner (z-order), so it no longer covers the photo. |
| C4 | "for a" is a no-wrap span (a no-break space drew a wide gap in some fonts) and every display heading uses `text-wrap: balance`; on wide screens the hero title is `clamp(3.5rem, 5.6vw, 5rem)`, so in the site's font (Barlow Condensed) it is two lines, "Contribute for a / purpose.", at 1280, 1440 and 1920. The E2E test can't load that font (Google Fonts are stubbed), so it checks what holds in any font: "for a" together, "purpose." alone on the last line, nothing wider than the column (Windows' fallback gives two lines, Linux's DejaVu three). |
| C5 | The contact page's copy no longer mentions deletion; the deletion wording shows only for that topic, and on a phone it waits behind **"What happens next?"**. Signed-in contributors start on **General inquiry**. |
| C6 | On a phone: the logo, Back, breadcrumb, menu, footer and inline (FAQ) links, FAQ questions and checkbox labels are at least 44×44 px (inline links get a 15 px taller tap area above and below that does not move the text, 46 px or more in any font); no text under 14 px (eyebrows, footer titles, the status pill, the marquee were 12–13 px); the sort menu is 16 px. |
| C7 | Signed-in pages at 360 and 412: no sideways scrolling (tested); `display-xl` is `clamp(2.5rem, 11vw, 3.25rem)` on phones; the upload corner is at the top on narrow screens and in the camera view, bottom-left on wide ones, so it never covers Record or Submit & next (the B7 tests check nothing covers a control where it is pressed); bottom safe-area padding; admin buttons and fields are 44 px on phones and every admin table scrolls in its own box (tested on all seven admin pages). |
| C8 | `npm run screens` in `e2e/` (`playwright.screens.config.js`, not part of the gate) saves the screenshots below. |
| C9 | The owner's video feedback, item by item, below. |

### Landing page height

| Size | Before | After | Limit |
| --- | ---: | ---: | ---: |
| 360×800 | 7576 px (9.5 screens) | 1996 px (2.5 screens); 2161 px with a wide fallback font | < 3 screens (2400) |
| 1440×900 | 4716 px (5.2 screens) | 1484 px (1.6 screens); 1535 px with a wide fallback font | < 2 screens (1800) |

Measured by E2E `C1` with the E2E font stub (the site fonts are not downloaded in tests). The
first CI run, on Linux, measured 2425 px at 360×800 (DejaVu Sans is much wider than Windows'
fallback); the footer's two link columns now sit side by side on a phone, which leaves room in
any font.

### C9, the owner's video feedback

1. Under the example: **Start recording** (primary) and **Upload a video file**, with a compact
   title; the "Your turn / Record yourself" heading and paragraph are gone on phones; Next video
   is a small **"Skip →"**. *Done (B).*
2. The zoom problem. *Done in code (A); to be confirmed on the real phones with `?camdebug=1`.*
3. Review actions visible with no scroll. *Done; the B7 tests check it at 360×800, 412×915 and 1366×768.*
4. Trim on phones: the take stays visible above the slider (the example steps aside) and
   dragging a handle seeks it. *Done (B); the phone E2E checks the positions.*
5. Extra blocks removed: the editor page, the confirmation dialog, the "submitted" alert, the
   heading and paragraph on phones. *Done (B).*
6. The red "Submit this recording?" dialog is gone. A one-time **"How submitting works"** note
   (dismissed with Got it, remembered per account in `localStorage`) and the FAQ explain it.
   *Done.*
7. Recorded signs move to the end on category pages, in the next-sign order and in Home's tiles
   (unfinished first); the "✓ Submitted N" badges stay. *Done.*
8. Trim is under the review video. *Done.*
9. Auto-advance. *Done (B3).*
10. Mirror is a small toggle in the trim area. *Done.*

### Screenshots (C8)

In [`phase-16-screens/`](phase-16-screens/): `desktop-1440-landing.png` (full page),
`desktop-1280-landing.png`, `desktop-1920-landing.png`, `desktop-1440-{about,policy,contact,faq}.png`,
`desktop-1366-{home,category,watch-ready,recording,review,trim,next-sign-undo}.png`,
`desktop-1440-admin-users.png`, `phone-360-landing.png` and `phone-412-landing.png` (full page),
`phone-360-{about,policy,contact,faq,home,category,watch,camera-view,recording,review,trim-sheet,next-sign-undo,admin-users}.png`
and `phone-412-camera-view.png`. They come from the E2E servers, so the example videos show
"could not be loaded" (the test videos are not real clips) and the fonts are the fallback fonts.

## Part D – a readable Drive layout

Recordings are stored as
`commons/<Name (id6)>/<Category label>/<Sign title>/<sign_slug>__take-NN__<YYYY-MM-DD>.<ext>`
(`utils/archiveNames.js`). Folder names keep their letters (Urdu too) and drop only what Drive or
Windows refuse. The take number is the contributor's highest for that sign plus one (older takes without a
number count by how many there are), so a deleted take's number is never used again; the
per-sign cooldown is claimed first, so two uploads cannot get the same number. The contributor's folder id is kept
on the user (never sent to the browser); a changed name renames that one folder at the next
upload (lazily), and a failed rename is logged while the take is still stored.

The export gains `takeNumber` and `contributorFolder`, and `?view=by-sign` gives a CSV grouped by
sign with a Drive link per take.

### The migration (`backend/scripts/migrateDriveLayout.js`)

Dry run by default; `--apply` moves each file with one `files.update` (so Drive ids stay), updates
`archivePath` and the take number, records the contributor's folder, removes the old empty
`<userId>_<n>` folders and writes a CSV log. It is idempotent. **It was not run in production**;
the owner runs it after reviewing a dry run (`deploy/README.md`). A sample dry run, on stand-in
data in memory (made-up names and ids):

```
submissionId,action,oldPath,newPath,takeNumber,driveFileId,note
s1,would move,commons/a1b2c3d4e5f6a7b8c9d0e1f2_1/greetings/assalam-o-alaikum/assalam-o-alaikum.webm,commons/Ayesha Khan (d0e1f2)/Greetings/Assalam-o-Alaikum/assalam_o_alaikum__take-01__2026-11-02.webm,1,drive-s1,
s2,would move,commons/a1b2c3d4e5f6a7b8c9d0e1f2_2/greetings/assalam-o-alaikum/assalam-o-alaikum.webm,commons/Ayesha Khan (d0e1f2)/Greetings/Assalam-o-Alaikum/assalam_o_alaikum__take-02__2026-11-03.webm,2,drive-s2,
s3,would move,commons/a1b2c3d4e5f6a7b8c9d0e1f2_1/greetings/thank-you/thank-you.webm,commons/Ayesha Khan (d0e1f2)/Greetings/Thank you/thank_you__take-01__2026-11-03.webm,1,drive-s3,
s4,would move,commons/f0e1d2c3b4a5f6e7d8c9b0a1_1/greetings/thank-you/thank-you.webm,commons/محمد علی (c9b0a1)/Greetings/Thank you/thank_you__take-01__2026-11-05.webm,1,drive-s4,
s5,skip,commons/deadbeefdeadbeefdeadbeef_1/greetings/assalam-o-alaikum/assalam-o-alaikum.webm,,1,drive-s5,account deleted
Dry run: 4 to move, 0 already in place, 1 skipped. Nothing was changed; run again with --apply.
```

## Part E

- **E1:** ffmpeg and ffprobe get `-protocol_whitelist file` before the input, so they read local
  files only.
- **E2:** every `findOneAndUpdate`/`findOneAndReplace` uses `returnDocument: 'after'`; a unit test
  keeps `new: true` out.
- **E3:** `DELETE /admin/submissions/:id?confirm=<id>` removes the Drive file, then the submission,
  and logs `submission.delete`. A Drive failure keeps the submission (502). Admin → Submissions has
  a Delete button with a confirm step naming the sign, contributor, date and id.

## Not done, or done differently, and why

- **C5, a signed-out visitor's default topic.** The server only takes deletion requests from
  signed-out visitors (general and partnership messages need an account, one a day). Making
  "General inquiry" their default would offer them something they cannot send, so a signed-out
  visitor still sees only the deletion request; a signed-in contributor starts on General
  inquiry. The deletion wording itself now appears only with that topic (and behind "What happens
  next?" on phones).
- **Recording on the iPhone profile in E2E.** WebKit has no fake camera, so `phone-webkit` runs
  the three-files-in-a-row test and the layout checks; recording on an iPhone is in the real-phone
  checklist.
- **The real phones.** I could not run the Realme 12+ 5G or Infinix Note 30 checks; they are the
  checklist below, for the owner.
- **The migration** was only dry-run on stand-in data, as the brief asks; it is not run against
  production.
- **Landing height at 360×800** is under the limit by 58 px with the fallback fonts (14 px in
  Firefox). With the real fonts it may differ slightly; the E2E test fails if it ever reaches 3
  screens.

## Follow-ups before merge (the owner's review of PR #46)

| # | Change | Tests |
| --- | --- | --- |
| 1 | **Upload queue:** Submit & next no longer waits on a slow connection. `MAX_QUEUED` 2 → 6 (one uploading, five waiting) with a 300 MB cap on the queued takes' total size (`queueHasRoom`). The review screens ask whether *this* take fits (`hasRoomFor(size)`), so a big file waits while big takes are queued. The message is now "Your upload queue is full". | FU-197 – FU-200; E-54 `record-slow-uploads.spec.js`: every upload request is held unanswered, four signs are still recorded and submitted in a row (Submit & next enabled each time, the fifth sign opens, one uploading, two waiting, one held), then all four reach the server. With the old limit of 2 the same test fails at sign 3 (checked). |
| 2 | **Take numbers never repeat:** the highest `takeNumber` for (user, video) plus one, or the count for older takes without one, whichever is larger (`submissionRepo.nextTakeNumber`). The migration now keeps a take's existing number and numbers only unnumbered (pre-Phase 16) takes, after the highest so far; otherwise a run after a delete would renumber takes 1, 3 to 1, 2. | I-194: takes 1 and 2, take 1 deleted, the next is 3 (the count would give 2); I-195: older unnumbered takes; I-196: the migration keeps a numbered take's 3. |
| 3 | **`semver` 7.8.5 → 7.8.6** (GHSA-rfgr-cjwv-66j6, moderate, through `jsonwebtoken`) with `npx npm@10 audit fix --before=2026-12-04`; it also moved dev-only `semver` 6.3.2, `cross-spawn` 7.1.2 and one other dev package. `npm audit --omit=dev` in `backend/`: **0 vulnerabilities**. Both npm 10 and 11 accept the lock. | The dependency floor test (U-91) now pins `semver` ≥ 7.8.6. |
| 4 | **C8:** `phone-360-home.png` is taken once the Keep contributing card and its Start recording are on screen (it showed the loading state before). | `npm run screens`. |

## Existing tests changed because the owner changed the behaviour

No test was deleted, skipped or weakened beyond what the owner's change requires; each change is
commented in place.

| Test | Why |
| --- | --- |
| I-132 (`api-admin-submissions.test.js`), the export stream CSV expectations, E2E `admin-export.spec.js` B5 | Names are allowed in `contributorFolder` and `archivePath` (the owner's decision); the export gained `takeNumber` and `contributorFolder` columns. Still no email, and no name in any other column. |
| FU-126, FU-128 – FU-132 (`camera.test.js`), FU-141 (`phoneCamera.test.jsx`), E-38 (`phone-recording.spec.js`) | A2: the phone asks for the camera's own picture, and the fallback crop is 3:4, not 9:16. |
| `phoneCamera.test.jsx` (3:4 test), E-38 | B4: the camera stays on after a take; `closeCamera`/Category done stop it. |
| FU-151 (`PhoneRecorder.test.jsx`) | B4: the screen is kept awake while the camera view is open, recording or not. |
| FU-11 (`RecorderPanel.test.jsx`) and its stop test | B1: the take is reviewed in place (Submit & next, Retake, Trim) instead of Delete / Save and edit. |
| FU-109 and two editor tests (`FileUpload.test.jsx`) | B6: a file is reviewed in place; B2: no "Yes, submit", the take is held 5 s for Undo. |
| E2E `record-submit.spec.js`, `file-upload.spec.js`, `accessibility.spec.js` (QA-20 editor), `phone-recording.spec.js` | B1–B4: review in place, Trim button and sheet, Submit & next, Category done, Upload now. |
| E-01 (`landing.spec.js`) | C1: the landing page no longer holds `#contact` and `#policy`; the test checks the header links and that the old anchors open the new pages. |
| FI-05 (`Contact.test.jsx`) | C1: the contact form is on `/contact`. |
| `phone-layout.spec.js` (E-42, E-43) editor step | B6: a chosen file is reviewed in place; the editor page is now opened as a deep link (and both are checked). |
| FU-15 (`UploadQueueProvider.test.jsx`) | Follow-up 1: a third take now waits instead of being refused, so the test follows it through to the server too (four uploads, four notifications). |
| FU-180 (`TakeReview.test.jsx`) | Follow-up 1: the message is "Your upload queue is full", not "Two recordings are already queued". |
| `FileUpload.test.jsx` (its queue mock) | Follow-up 1: the mock gains `hasRoomFor: () => true`, the new question the editor asks; same meaning as its `isFull: false`. |
| U-83, U-84 (`cleanupOrder.test.js`) | Follow-up 2: they stub `nextTakeNumber` (returning 1) instead of `countForPair` (returning 0), which no longer exists. |

## Tests added

| Level | File | What |
| --- | --- | --- |
| Frontend unit | `signOrder.test.js` | next-sign order, first unrecorded sign, recorded last, unfinished categories first |
| Frontend unit | `TakeReview.test.jsx` | Submit & next / Retake / Trim, trim on release, Mirror in the trim area, the declaration, the one-time note, queue full |
| Frontend unit | `SubmitFlow.test.jsx` | real providers: hold for Undo and open the next sign with the camera on; Undo; Category done; leaving the page and a hidden tab turn the camera off |
| Frontend unit | `UploadQueueProvider.test.jsx` (Phase 16 block) | held items, Undo, release on the next submit or the × |
| Frontend unit | `PhoneRecorder.test.jsx` (Phase 16 block) | phone review in the view, the view stays open for the next sign, B5 on phone and desktop, C9.1 |
| Frontend unit | `PublicPages.test.jsx` | C1, C2, C5 |
| Frontend unit | `CameraDebug.test.jsx`, `camera.test.js` additions | A1, A2 |
| Backend | unit and integration tests for D and E | layout, names, take numbers, rename, migration, by-sign export, delete one submission, `-protocol_whitelist`, `returnDocument` |
| E2E | `record-three.spec.js` (desktop), `phone-record-three.spec.js` (360×800, 412×915), `phone-upload-three.spec.js` (Android, iPhone) | B7 |
| E2E | `landing-layout.spec.js` | C1 height, C3 circle, C4 wrap |
| E2E | `phone-layout.spec.js` C6 and C7 | tap targets, text and field sizes; admin pages at phone size |
| Frontend unit | `UploadQueueProvider.test.jsx` (follow-up block) | Q1–Q4: six takes fit, a seventh waits; the 300 MB cap; hanging uploads; a big take waits |
| Backend integration | `api-drive-layout.test.js` | take numbers never repeat after a delete; older unnumbered takes; the migration keeps existing numbers |
| E2E | `record-slow-uploads.spec.js` (desktop Chromium) | Q5: four signs in a row with every upload hanging |

## Real-phone checklist (Realme 12+ 5G and Infinix Note 30, Chrome)

Sign in as a contributor on each phone, with a category that has at least three published signs.

1. **Camera framing:** open a sign with `?camdebug=1` added to the address, tap Start recording.
   Is the picture as wide as the phone's own camera app (not zoomed in)? Tap **Copy** in the
   readout and send it to the team (it says the camera's size, zoom and whether the crop is on).
2. **Three signs in a row:** from the category page tap **Start recording**; for each sign tap
   Record, Stop, Submit & next. No scrolling, no editor page, the camera stays open and the
   example shows each new sign. After the last: "Category done".
3. **Undo:** submit a take and tap **Undo** within 5 seconds: the take comes back on its sign and
   nothing is uploaded (Admin → Submissions).
4. **Switch camera** in the camera view, before recording and between takes; the back camera's
   preview is not mirrored.
5. **A sideways phone:** turn the phone in the camera view; "Turn your phone upright to record"
   and Record disabled; upright again, recording works.
6. **A file upload:** Upload a video file, pick a clip from the gallery, tick "I recorded it
   myself", Submit & next. On the next sign the tick is already set.
7. **The upload queue on mobile data:** with Wi-Fi off, submit two takes; the corner shows both
   at the top of the screen without covering Record or Submit & next; both reach Admin →
   Submissions.
8. **Screen:** the screen does not dim while the camera view is open; Close camera, or leaving
   the tab for over a minute, turns the camera light off.

## Gate

| Check | Result |
| --- | --- |
| Backend `test:unit` / `test:integration` / `test:security` | 266 / 196 / 88 passed, 0 failed (traceability check included) |
| Backend `test:coverage` | 550 passed; statements and lines 95.48%, branches 89.57%, functions 93.12%; every floor met |
| Frontend `lint` | clean |
| Frontend `npm test` | 40 files, 330 passed (unit 202, integration 128) |
| Frontend `test:coverage` | statements 74.4%, branches 65.94%, functions 67.97%, lines 78.14%; every floor met, none lowered |
| Frontend `build` / `check:bundle` | main chunk 269.98 kB (limit 300 kB) |
| Docker image (`check-docker-image.sh`) | all checks passed |
| `npm audit --omit=dev --audit-level=high` | backend 0, frontend 0, e2e 0 (no moderate left either: `semver` 7.8.6) |
| E2E full suite (`npm run e2e`): three desktop browsers and both phones | **143 cases: 132 passed, 11 skipped (Chromium-only specs in the other browsers), 0 failed** locally, after the follow-ups (before them: 140 cases, 131 passed, 9 skipped, 0 failed). The first CI run (Linux) failed 6 font-dependent checks: the landing height (2425 px with DejaVu), the hero's line count and inline links at 42 px; fixed as described under C1, C4 and C6, and checked locally with a wide font forced. Earlier full runs: 123 passed / 8 failed (an export test still expecting no names, the player title with a wide font, admin buttons and a long test label on phones; all fixed), then 130 passed / 1 failed (WebKit measured Admin → Activity's Next button half-faded: buttons no longer transition opacity, so an enabled button never shows below 4.5:1) |

**Vite security update (found by the gate):** GHSA-p4f5-76q4-ffq7 (critical, Vite 8.3.0–8.3.6). Updated to **8.3.8** with npm 10 and `--before=2026-12-04` (`~8.3.8`), and the floor test raised to 8.3.7. Vite 8.4.1 was tried first but grew the main chunk to 321 kB (over the limit), so the patched 8.3 line is used.

Locally, E2E used `E2E_API_PORT=5299` (Windows reserves 5041–5140); CI uses the default.

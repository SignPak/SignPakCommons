# Phase 13 – Admin upload forms: say why "Upload" is disabled

## Phase and branch

| | |
| --- | --- |
| Phase | 13 – Admin upload forms: say why "Upload" is disabled, and make "Apply changes" part of the upload |
| Branch | `fix/phase-13-upload-ux` (from `main` @ `3e6b719`, Phase 12 merged) |
| Commits / PR | listed in the PR; a commit cannot contain its own hash |
| Versions | frontend `1.0.19 → 1.0.20`; backend unchanged at `1.0.18` |

## Why

Found in the live check. On Admin → Videos ("Add a base video"), with a file chosen and
"Remove sound" ticked (the default), the "Upload video" button and the "Use an auto-generated
frame from this video as its poster" checkbox stayed disabled until the admin clicked "Apply
changes". The only hint was one line of small text under the Upload button, so an admin
reported "auto-generated poster not working / unable to upload". After "Apply changes"
everything worked: ffmpeg.wasm processing, the upload to Drive, and the auto poster.

## What changed (frontend only)

### "Add a base video" (`src/pages/admin/AdminVideos.jsx`)

- **One click.** While trim or remove sound is still to be applied, the main button reads
  **"Apply changes and upload"**. On click it runs the same processing as "Apply changes"
  (through `VideoPrep`), then uploads the result. With nothing to apply (sound kept, full
  length) it reads "Upload video" and uploads the original. After "Apply changes" it reads
  "Upload video" and does not process again.
- **One progress display** next to the button: "Processing… n%" while ffmpeg runs, then
  "Uploading… n%" (real upload progress through XHR, as recordings already had). The
  editor's own progress bar is hidden when the form started the processing.
- **The auto-poster checkbox** is enabled as soon as a video file is chosen. If ticked, the
  frame is taken from the processed video at upload time, the same frame "Apply changes" gives
  (`inspectVideoFile` on the processed file). If no frame can be taken, the form says
  so ("A frame could not be generated. Choose a poster image instead."), unticks it, disables
  it with that reason, and keeps the file and the processed result. Choosing a poster image then
  uploads without processing again.
- **Every disabled control says why, right next to it**, linked with `aria-describedby`:

  | Control | Disabled when | Reason shown |
  | --- | --- | --- |
  | Main button | no file chosen | "Choose a video file first." |
  | Main button | file chosen, no poster choice | "Choose a poster image, or tick “Use an auto-generated frame from this video as its poster”." |
  | Main button | the frame failed and no image is chosen | "Choose a poster image first." |
  | Main button (URL source) | no URL / no poster | "Enter a direct HTTPS video URL first." / "Choose a poster image first." |
  | Auto-poster checkbox | no file chosen | "Choose a video file first." |
  | Auto-poster checkbox | no frame could be taken | "A frame could not be generated from this video; choose a poster image instead." |
  | Poster image input | the auto frame is ticked | "Untick “Use an auto-generated frame” to choose your own image." |
  | Any of them, "Change" file, "Video source" | an upload is running | they point at the progress display |

  The old hint under the button ("…choose “Apply changes” to enable the upload") is gone.
- **A processing failure** shows the editor's message in the form (role `alert`, above the
  button), keeps the chosen file and its settings, and leaves the button usable, so the admin
  can try again or untick "Remove sound" to upload the original. The form is never left
  disabled with no reason.

### Demo-video upload (`src/pages/admin/AdminDemoVideo.jsx`)

It had the same gate (`!prepared` disabled the button), so it works the same way: "Apply changes
and upload", one progress display, reasons "Choose a video file first." and "Give the demo video
a title first.", and a processing failure shown in the form with the file kept.

### Shared pieces

- `src/components/VideoPrep.jsx`:
  - `ref.current.prepare({ onProgress })` runs the editor's own step for the form. It resolves
    with `{ file, durationSec, width, height, poster }`, or rejects with the editor's message.
  - `onPendingChange(pending)` tells the form whether changes are waiting.
  - `progressId` names the form's progress display, so "Remove sound" points at it while it is
    disabled.
  - The processing itself (`processVideo`) is unchanged.
  - The editor's own button ("Use the video as it is") is no longer disabled while the video's
    length is unknown. It was disabled with no reason, and for a clip whose length the browser
    cannot read (`Infinity`) it never came back.
  - When the browser cannot preview the file, `prepare` uses the original unchanged, as the
    editor's message already said.
- `src/components/UploadProgress.jsx` (new) is the "Processing… / Uploading… n%" display.
- `src/services/api.js`: `videos.create` and `demoVideo.upload` take an optional `onProgress`
  and then send through XHR (`uploadWithProgress`, already used for recordings). Without it,
  they still use `fetch`, as before. The requests are otherwise identical.
- The two forms have accessible names, "Add a base video" and "Demo page video" (`aria-label`).

### Not changed

The backend, the upload limits and the processing (ffmpeg arguments, trim, remove sound, the frame
grab) are unchanged. The backend stays at 1.0.18.

## Tests

The tests were written first: all 11 new Vitest cases and FI-78 failed before the change.

| ID | File | Test |
| --- | --- | --- |
| FU-96 | `AdminUploadUx.test.jsx` | with "Remove sound" ticked, one click on "Apply changes and upload" processes (`removeAudio: true`), then uploads the processed file; one progress display, "Processing… 40%" then "Uploading… 25%" |
| FU-97 | `AdminUploadUx.test.jsx` | the auto-poster checkbox is enabled right after choosing a file; ticked, the poster is the frame from the processed video |
| FU-98 | `AdminUploadUx.test.jsx` | no frame from the processed video: the form says so, keeps the file, disables the checkbox with its reason; a poster image then uploads without processing again |
| FU-99 | `AdminUploadUx.test.jsx` | a processing failure shows the error in the form, keeps the file, and the button works again |
| FU-100 | `AdminUploadUx.test.jsx` | "Apply changes" on its own still works; the button then reads "Upload video" and nothing is processed twice |
| FU-101 | `AdminUploadUx.test.jsx` | with nothing to process, the button reads "Upload video" and the original file is uploaded |
| FU-102 | `AdminUploadUx.test.jsx` | each disabled control says why, next to it, through `aria-describedby` (no file, no poster choice, auto frame ticked, URL source) |
| FU-103 | `AdminUploadUx.test.jsx` | while an upload runs, the disabled controls point at the progress display |
| FU-104 | `AdminUploadUx.test.jsx` | the demo video is processed and uploaded in one click, with one progress display |
| FU-105 | `AdminUploadUx.test.jsx` | the demo upload's disabled button says why (no file; no title) |
| FU-106 | `AdminUploadUx.test.jsx` | a demo processing failure shows the error and keeps the file |
| FI-78 | `apiClient.test.js` | a reference video and the demo video report upload progress when asked (XHR, same form fields, errors as before) |
| E-32 | `admin-upload-ux.spec.js` | real ffmpeg.wasm, all three browsers: one click removes the sound, uploads, and the stored poster is a JPEG frame; the stored file has no audio track |
| E-33 | `admin-upload-ux.spec.js` | ffmpeg's core cannot be loaded (requests aborted): the error is in the form, the file stays, the button is usable |
| E-34 | `admin-upload-ux.spec.js` | the disabled reasons in a real browser, with `aria-describedby`, plus axe (WCAG 2.1 A/AA) on the form with a file chosen: no serious or critical problem |

Existing tests:

- None was deleted, skipped or weakened.
- The existing `AdminVideos.test.jsx` cases pass unchanged.
- `admin-video-tool.spec.js` (E-17) found the form through its "Upload video" button. That label
  now changes after a file is chosen, so the spec finds the form by its new name and clicks
  "Apply changes" with `exact: true`, because "Apply changes and upload" also contains those
  words. It still checks the same things.

On Windows, Playwright's WebKit plays no video (see `admin-video-tool.spec.js`), so locally:
- E-32 checks the fallback there: an unchanged upload, the frame-failure message, then a poster
  image. It says so in an annotation.
- E-33 is skipped.

CI's Linux WebKit runs both in full.

## Gate

| Check | Result |
| --- | --- |
| Backend `npm run test:unit` | 235 tests, 235 passed, 0 failed (includes the TEST-CASES traceability check with the new rows) |
| Backend `npm run test:integration` | 169 tests, 169 passed, 0 failed |
| Backend `npm run test:security` | 82 tests, 82 passed, 0 failed |
| Backend `npm run test:coverage` | 486 passed; lines 95.27%, branches 90.24%; every group above its floor |
| Frontend `npm run lint` | clean, 0 problems |
| Frontend `npm test` | 29 files, 231 tests, 231 passed (unit 106, integration 125) |
| Frontend `npm run test:coverage` | 231 passed; statements 57.22%, branches 53.71%, functions 53.51%, lines 59.98%; every floor met (none lowered) |
| Frontend `npm run build` / `npm run check:bundle` | built; main chunk 269.07 kB (limit 300 kB) |
| E2E `admin-upload-ux.spec.js` + `admin-video-tool.spec.js`, Chromium, Firefox, WebKit | 11 passed, 1 skipped (E-33 in Windows WebKit, which plays no video) |
| Axe checks (`accessibility.spec.js`, and E-34 on the form with a file chosen) | no serious or critical problem in any browser; the editor's axe check runs in Chromium only, as before |
| E2E full suite (`npm run e2e`), all three browsers | 95 passed, 7 skipped (the 6 known Chromium-only/Windows-WebKit skips, plus E-33 in Windows WebKit), 0 failed, 9.7 min |
| `npm audit --omit=dev --audit-level=high` | backend exit 0 (only the known moderate mongoose `sanitizeFilter` advisory, GHSA-25v4-hrwm-qj9f, see Phase 12); frontend 0; e2e 0 |

Locally, the E2E runs used `E2E_API_PORT=5299`. Windows had reserved TCP ports 5041–5140
(Hyper-V/WinNAT, `netsh interface ipv4 show excludedportrange protocol=tcp`), so the default
5099 failed with `EACCES`. CI uses the default.

## Deploying

Nothing to do on Coolify: the backend is unchanged. The frontend deploys through Vercel when this
is merged to `main`.

# Phase 15 – Recording on a phone

## Phase and branch

| | |
| --- | --- |
| Phase | 15 – Contributors can record on a phone, in portrait, with either camera |
| Branch | `feat/phase-15-mobile-recording` (from `main` @ `251d8c2`, Phase 14 merged) |
| Commits / PR | listed in the PR; a commit cannot contain its own hash |
| Versions | frontend `1.0.21 → 1.0.22`; backend unchanged (`1.0.19`, no API change) |
| Targets | Android Chrome (Realme 12+ 5G, Infinix Note 30); iPhone Safari kept working |

## What the contributor sees on a phone

**Phone mode** is `(pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height:
500px)` (`src/utils/camera.js`, `PHONE_QUERY`). The second half keeps a large phone in phone mode
when it is turned sideways (412×915 becomes 915×412). Tablets and laptops are not phones. On a
desktop nothing changes (see "Desktops").

- **Start recording** (or Record again) asks for the camera and opens a **full-screen camera
  view**. Nothing records yet. In the view:
  - the live preview fills the screen;
  - the example video moves to a small window in the top-right corner (`BasePlayer`, moved there
    with CSS `:has()`), with **Hide example / Show example** (`aria-pressed`);
  - the status ("Your turn", "Starting in 2…", "Recording 00:05 / 10:00 max") is top-left;
  - at the bottom: **Record** (a round red button, focused when the view opens), **Switch camera**
    and **Close camera**. Every button is at least 44×44 px. The bar and the corner window are
    kept clear of the notch and the home bar with `env(safe-area-inset-*)` (the page now uses
    `viewport-fit=cover`);
  - the page behind does not scroll.
- **Record** counts down 3, 2, 1 as on a desktop, then records. **Stop recording** saves the take
  and closes the view; the take is shown in the panel with Delete recording and Save and edit
  video, as before.
- **The screen stays on while recording** (`navigator.wakeLock`, asked for again if the tab is
  hidden and shown again). Where the browser has no Wake Lock, or refuses it, recording goes on.
- **Close camera** turns the camera off and leaves the view without recording.

### Portrait only

- The phone camera is asked for `{ facingMode, width: { ideal: 720 }, height: { ideal: 1280 },
  aspectRatio: { ideal: 9/16 } }` with `audio: false`.
- If the camera still answers in landscape (the track's settings are wider than tall), the stream
  that is previewed and recorded is a **canvas 9:16 centre crop** of it (`createPortraitStream`,
  `canvas.captureStream(30)`), at most 1280 px tall and never larger than the camera picture.
  The crop follows each frame, so a phone turned during a take still gives a 9:16 recording.
  Stopping the crop stops the camera too.
- So every phone recording is taller than it is wide. The E2E test checks this for both paths:
  a camera that honours the portrait request, and one forced to answer 1280×720.

### A sideways phone

- "**Turn your phone upright to record**" is shown (`role="status"`), above Start recording and
  inside the camera view. Start recording and Record are disabled, with the message as their
  description (`aria-describedby`).
- A countdown that is running when the phone turns waits where it is; once the phone is upright
  again, a full second passes before it goes on.
- The page does not call `screen.orientation.lock`. A take that is already recording goes on.

### Switch camera

- Shown in the camera view when the device has more than one camera (counted with
  `enumerateDevices` once the camera is allowed, when the list is complete); hidden on a phone
  with one camera.
- Usable before recording and between takes. During the countdown and while recording it is
  disabled, described by "You can switch cameras before you record or between takes."
- The old camera's tracks are stopped **before** the other camera is asked for (many phones can't
  open two at once). The choice is remembered for the session (`sessionStorage`,
  `signpak:camera-facing`), so the next video starts on the same camera.
- The **front** camera's preview is mirrored, like a mirror (as on desktops); the **back**
  camera's is not. What is saved is never mirrored: MediaRecorder records the stream, and the
  canvas crop draws it unflipped. (The editor's "Mirror video" option is unchanged.)

## Desktops

Desktops keep today's behaviour exactly: the same camera request (`{ width: { ideal: 1280 },
height: { ideal: 720 }, facingMode: 'user' }`, no sound, from `DESKTOP_VIDEO`), Start recording
counting down straight away, the same layout, no Switch camera, no Wake Lock and no upright
message. A unit test (FU-153) and the unchanged desktop E2E runs check this. The existing
`RecorderPanel` tests pass unchanged.

## Every contributor page at phone size

E-42–E-44 open every page a contributor uses (landing, log in, sign up, forgot password,
FAQ, how it works, library, a category, a video, the editor and My space) at 360×800 and
412×915, on an Android phone (Chromium) and an iPhone (WebKit), and check:

- no sideways scrolling, and no visible content past the right edge (the page clips it);
- buttons and fields at least 44×44 px;
- no serious axe problem (WCAG 2.1 A and AA).

They found, and this phase fixes:

| Found | Fix |
| --- | --- |
| At 360 px the header's buttons ran 14–44 px past the edge | Below 400 px the header's gaps, logo and button padding are smaller (`layout.css`) |
| The theme and menu buttons were squeezed to 37–38 px wide | `shrink-0` on the header's round buttons |
| The password "Show password" button was 36×36 px | 44×44 px on touch screens (`pointer: coarse`), still inside the field's padding |
| The library's sort menu was 43 px tall | 44 px on touch screens |
| The editor's "Sound is removed when you upload." (Phase 14) failed colour contrast: muted text on the black preview | Moved below the preview (FU-154); not shown when there is no preview |
| On CI (Linux), signed-out pages: "Get started ↗" pushed the menu button 11–44 px past the edge at 360 and 412 px, and the landing hero's "Contribute." was wider than a 360 px screen | Below 640 px (where "Log in" is already in the menu) the header button reads **"Sign up"**; below 400 px the hero heading is 48 px; display headings break a word rather than overflow. E-44 keeps this checked |

**Why only CI saw the last row.** The E2E runs stub Google Fonts (`e2e/support/test.js`), so
pages are drawn in the machine's fallback font. Windows' fallbacks are narrow; Linux's (DejaVu
Sans) is wide, as a slow or blocked font download can be on a real device. The first CI run
failed E-42 in both phone projects on exactly this. Rather than wait for fonts in the test, the
header and hero now fit with a wide font, and **E-44** forces one (Verdana, or DejaVu Sans on
Linux, the same design) so the check no longer depends on the machine.

The size changes are limited to touch screens or narrow windows, so desktops look the same.

## How it is built

- `src/utils/camera.js`: `PHONE_QUERY`, `LANDSCAPE_QUERY`, `DESKTOP_VIDEO`,
  `cameraConstraints`, `portraitCrop`, `createPortraitStream`, `countCameras`, and the
  remembered camera (`readFacing`, `saveFacing`, `otherFacing`).
- `src/hooks/useMediaQuery.js` (`useSyncExternalStore` over `matchMedia`; false without it) and
  `src/hooks/useWakeLock.js`.
- `RecordingProvider`: `requestCamera({ phone, facingMode })` (no options: the desktop request),
  the crop, and `cameraFacing`, `setCameraFacing`, `cameraCount`. Stopping a cropped stream stops
  its canvas and the camera.
- `useRecorder`: `prepare({ phone: true })`, `switchCamera()`, `closeCamera()`, `facingMode`,
  `cameraCount`.
- `RecorderPanel`: phone mode, the camera view, the sideways rules and Wake Lock.
- `player.css`: the camera view, the corner example and the bottom bar.
- `index.html`: `viewport-fit=cover`; `.app` and the upload toaster keep clear of the safe areas.

Main chunk: 274.29 kB (was 271.87 kB; limit 300 kB).

## Tests

- **Frontend unit:** FU-125–FU-154. `camera.test.js` (12, including five crop sizes),
  `phoneHooks.test.jsx` (3), `phoneCamera.test.jsx` (5: the provider and `useRecorder` with a fake
  camera and MediaRecorder, including the order "stop the old camera, then ask for the other"),
  `PhoneRecorder.test.jsx` (9: the camera view, the countdown held while sideways, Switch camera,
  mirroring, hide/show example, Wake Lock, Close camera, and the desktop flow unchanged), and one
  new case in `FileUpload.test.jsx` (the sound note), which fails without its fix.
- **E2E:** two new Playwright projects. The desktop projects ignore `phone-*.spec.js`, so they
  run exactly as before.
  - `phone-chromium`: Pixel 7 (touch, 412×915) with `--use-fake-device-for-media-stream=device-count=2`.
    `phone-recording.spec.js` (E-37–E-41): the full-screen view, the corner example, the bottom
    bar and its 44 px buttons, the mirrored front preview, a portrait take submitted (stored as
    `camera`, not mirrored), Wake Lock requested; a landscape camera cropped to a portrait take;
    Switch camera (the order of stop and request, the unmirrored back preview, disabled with its
    reason during a take, remembered after leaving the page); the sideways message, the disabled
    Record and the held countdown; axe on the camera view.
  - `phone-webkit`: iPhone 13. Runs `phone-layout.spec.js` only (no fake camera in WebKit).
  - `phone-layout.spec.js` (E-42–E-44) runs in both phone projects.
- The fake cameras don't report a facing, so the E2E test checks which facing was **asked for**
  and that the old camera was stopped first; the real phones below check that the back camera is
  the one that opens.

## Real-device checklist

To be done by hand on each phone, on the deployed site, before telling contributors that phones
are supported. Tick each cell, or write what happened.

| # | Check | Realme 12+ 5G (Chrome) | Infinix Note 30 (Chrome) | iPhone (Safari) |
| --- | --- | --- | --- | --- |
| 1 | Log in, open a video: the page fits, no sideways scrolling | | | |
| 2 | Start recording: the camera permission prompt appears once; the full-screen camera opens with the example top-right | | | |
| 3 | The front preview is mirrored (raise your right hand: it appears on the right) | | | |
| 4 | Hide example / Show example work; the example keeps playing | | | |
| 5 | Switch camera opens the back camera (not mirrored); switching back opens the front camera | | | |
| 6 | Turn the phone sideways: "Turn your phone upright to record" shows and Record is disabled; upright again: it is enabled | | | |
| 7 | Tap Record, turn the phone sideways during 3-2-1: the count stops; upright: it continues | | | |
| 8 | Record 20 s without touching the screen: the screen does not dim or lock | | | |
| 9 | Switch camera is disabled while recording, with its reason under it | | | |
| 10 | Stop: the take plays in the panel, **portrait**, **not mirrored** (your right hand on the left, as others see you) | | | |
| 11 | Save and edit, trim, submit: "Recording queued", then the cooldown | | | |
| 12 | In Admin → Submissions, the take plays portrait and the download is taller than wide | | | |
| 13 | Go to the next video, Start recording: the camera chosen last (back or front) opens | | | |
| 14 | Upload a video file from the gallery (Phase 14) at phone size: the editor fits, the tick box and Submit can be tapped | | | |
| 15 | Notch / home bar: the bottom buttons and the corner window are not covered | | | |
| 16 | Lock the phone during a take, unlock: no crash; recording stopped or still running, and the page still works | | | |

## Known limits

- `screen.orientation.lock` is not used (the brief), so the browser may still rotate the page;
  the camera view and the sideways rules handle it.
- Wake Lock needs Chrome 84+ or Safari 16.4+; older browsers record without it (the screen may
  dim on a long take).
- Firefox on Android uses the same code; it was not in the brief and is not checked by hand.

## Gate

| Check | Result |
| --- | --- |
| Backend `npm run test:unit` | 255 passed, 0 failed (includes the TEST-CASES traceability check with the new rows) |
| Backend `npm run test:integration` | 179 passed, 0 failed |
| Backend `npm run test:security` | 87 passed, 0 failed |
| Backend `npm run test:coverage` | 521 passed; lines 95.56%, branches 90.24%, functions 92.96%; every floor met |
| Frontend `npm run lint` | clean, 0 problems |
| Frontend `npm test` | 35 files, 280 tests, 280 passed (unit 154, integration 126) |
| Frontend `npm run test:coverage` | 280 passed; statements 66.65%, branches 60.48%, functions 59.6%, lines 70.29% (were 60.69 / 57.02 / 55.5 / 63.83); every floor met, none lowered |
| Frontend `npm run build` / `npm run check:bundle` | main chunk 274.29 kB (limit 300 kB) |
| E2E full suite (`npm run e2e`): three desktop browsers and both phones | 119 cases: 112 passed, 7 skipped (the same Chromium-only and Windows-WebKit skips as before), 0 failed (after the header fix; the first run, before E-44, was 110 passed, 7 skipped) |
| Docker image (`docker build` + `deploy/scripts/check-docker-image.sh`) | all checks passed (backend unchanged) |
| `npm audit --omit=dev --audit-level=high` | backend 0, frontend 0, e2e 0 vulnerabilities |

Locally, E2E used `E2E_API_PORT=5299` (Windows reserves 5041–5140); CI uses the default.

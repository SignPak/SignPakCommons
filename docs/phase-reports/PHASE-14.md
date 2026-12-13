# Phase 14 – Upload a video file instead of recording

## Phase and branch

| | |
| --- | --- |
| Phase | 14 – Contributors can upload a video file instead of recording it in the browser |
| Branch | `feat/phase-14-file-upload` (from `main` @ `5e51c6f`, Phase 13 merged) |
| Commits / PR | listed in the PR; a commit cannot contain its own hash |
| Versions | backend `1.0.18 → 1.0.19`; frontend `1.0.20 → 1.0.21` |

## What the contributor sees

- **Entry point.** On a video's page, under "Save and edit video": "or", then **"Upload a video
  file"** with the hint "Already filmed yourself signing? Choose an MP4, MOV or WebM video, up to
  300 MB and 10 minutes. Sound is removed." (linked with `aria-describedby`). The picker accepts
  `video/mp4,video/quicktime,video/webm,video/*`. Not shown to admins (the route is for
  contributors) and disabled while recording.
- **Browser checks first**, each with its own message: the type (MP4, MOV or WebM, by type or,
  for phones that label `.mov` files oddly, by extension), the size (up to `VITE_MAX_FILE_UPLOAD_MB`,
  300; sizes are rounded up, so 300 MB + 1 byte reads "301 MB"), and the length (up to 10
  minutes, read from the file's metadata).
- **The same editor as a camera recording** (`RecordingEditor`): preview, trim, "Mirror video".
  For a file:
  - the preview is muted, with "Sound is removed when you upload.";
  - a required tick box, **"This video shows me signing, and I recorded it myself."** Submit
    stays disabled until it is ticked, with the reason next to the button
    (`aria-describedby="editor-submit-reason"`). Camera recordings have no tick box;
  - if the browser cannot play the file (an iPhone HEVC `.mov` in Firefox or on Windows, for
    example), the editor says so and allows submitting it whole, untrimmed: the server reads it;
  - above 50 MB: "This file is N MB. Wi-Fi is best: on mobile data it can take a while and use
    that much data."
- **Progress** through the existing upload queue: "Uploading… n%" with the time left for large
  files ("About 3 minutes left"), then **"Processing on the server…"** while ffmpeg converts it,
  then "✓ Video submitted". Cooldown, consent, the two-item queue and "can't be watched, edited
  or deleted once submitted" are unchanged.
- Small changes for camera recordings too: the status reads "Uploading… n%" (was "Uploading
  n%"), and an unconfirmed trim says "Confirm the trim above before submitting." next to the
  disabled Submit button.

## API

`POST /api/v1/submissions/file` (`multipart/form-data`): `selfRecorded`, `videoId`, optional
`trimStart`, `trimEnd`, `mirrored`, then the file as `video`.

1. `authenticate`, then **contributors only** (`requireRole('user')`, before the file is read:
   an admin gets 403), the upload rate limit (60 per 15 minutes), multer with its own limit
   `MAX_FILE_UPLOAD_MB` (default 300; validated in `env.js`; 413 over it), then zod:
   `selfRecorded` must be exactly `"true"` (422 otherwise).
2. Consent (403 `CONSENT_REQUIRED`), the bytes (B6 `sniffVideo`: MP4, MOV, WebM).
3. **ffprobe**: there must be a video stream that is not cover art (422 otherwise; a sound-only
   MP4 passes the byte check and is refused here), and a readable length. Over 600 s (plus the
   usual 0.5 s tolerance) is 422. The trim is checked against the **probed** length; without
   `trimEnd` the whole video is kept. A `duration` sent by the client is ignored.
4. The per-video cooldown is claimed, then **ffmpeg** converts the file in the conversion queue:

   ```text
   ffmpeg -hide_banner -nostdin -loglevel error -y -threads 2 -i <in>
     -map 0:v:0 -an -sn -dn
     -map_metadata -1 -map_metadata:s:v -1 -map_chapters -1
     -vf "scale=w='if(lte(iw,ih),trunc(min(720,iw)/2)*2,-2)':h='if(lte(iw,ih),-2,trunc(min(720,ih)/2)*2)',format=yuv420p"
     -filter_threads 2 -c:v libx264 -preset veryfast -crf 23 -threads 2
     -movflags +faststart -f mp4 <out>
   ```

   ffmpeg's autorotate applies the phone's rotation before the scale, so a 1920×1080 file
   flagged 90° becomes 720×1280. The short side is 720 at most, never upscaled, both sides even.
5. The converted MP4 is archived (`originalName: ''`, `video/mp4`, `.mp4`) and the submission is
   stored with `source: 'upload'`, `selfDeclaredAt` and the probed `duration`. On any failure the
   stored file is removed and the cooldown released (as for recordings).
6. **Temporary files:** the upload and the converted file are deleted in a `finally`, in every
   case: success, a refused file, a failed or timed-out conversion, a storage failure, and the
   client going away (the controller aborts on `res 'close'`, which kills ffmpeg). A request
   abandoned mid-upload is cleaned up by multer and the error handler.

### Safety on the shared server (`src/services/media/videoProcessing.js`)

- `child_process.spawn` with an argument array, `stdio: ['ignore','pipe','pipe']`, never a
  shell: a file name is one argument, never code.
- Two threads for decoding, filtering and encoding.
- A hard limit: ffmpeg is killed (SIGKILL) after 10 minutes (422 `PROCESSING_TIMEOUT`); ffprobe
  after 60 s.
- **One conversion at a time** by default (`TRANSCODE_CONCURRENCY`, 1–4). Up to three more wait;
  one more gets **503 `SERVER_BUSY`** "The server is busy processing other videos. Try again in a
  few minutes." A waiting request that is cancelled leaves the line and never runs.
- A missing binary is 503 `PROCESSING_UNAVAILABLE`, not a crash. At startup the API logs `Video
  tools available` with both versions, or an error naming the missing one.

**Memory, measured** in the production image under `docker run --memory 1g --memory-swap 1g`:
a 297 MB, 125 s, 1920×1080 H.264 file at 19 Mbps, flagged 90°, with AAC sound. The probe and the
conversion (to a 21 MB, 720×1280 file) took **22 s**, and the container's cgroup
`memory.peak` was **274 MB** (Node, ffprobe, ffmpeg and the page cache for the 297 MB input
together), a quarter of the limit. x264's memory depends on the resolution and the lookahead,
not the content, so real phone footage behaves the same; it only takes longer to encode.

### Model, export, settings

- `Submission.source`: `'camera' | 'upload'`, default `'camera'`. `initServices` backfills
  `source: 'camera'` on older submissions (`updateMany({ source: { $exists: false } })`), and
  `toJSON` and the export also read a missing value as `camera`.
- `Submission.selfDeclaredAt`: when the declaration was made.
- The export has a new last column, **`source`** (`EXPORT_COLUMNS`, `docs/DATASET.md`). The two
  export tests that pin the exact columns and bytes now expect it, with `camera` for their
  inserted rows.
- New settings, in `env.js`, both `.env` examples and `setup.md`: `MAX_FILE_UPLOAD_MB` (300),
  `TRANSCODE_CONCURRENCY` (1), `FFMPEG_PATH` and `FFPROBE_PATH` (from PATH). Frontend:
  `VITE_MAX_FILE_UPLOAD_MB` (300).
- **`REQUEST_TIMEOUT_MS` now defaults to 1800000 (30 minutes)**, for 300 MB at about 1.4 Mbps.
  The conversion happens after the body has arrived, so this limit does not cover it.
- OpenAPI (`FileSubmissionInput`, `Submission.source`, `selfDeclaredAt`) and `docs/API.md`.

### Docker image

The runtime stage installs Debian bookworm's `ffmpeg` (5.1, with `ffprobe`) with
`--no-install-recommends` and removes the apt lists in the same layer. The npm `ffmpeg-static`
and `@ffprobe-installer/ffprobe` binaries stay dev dependencies (tests and the E2E server).
`deploy/scripts/check-docker-image.sh` now:

- runs `ffmpeg -version` and `ffprobe -version` as `node`;
- makes a 1080p video with sound and a location tag, flags it 90° (`-metadata:s:v rotate=90`,
  the way bookworm's ffmpeg writes it), converts it **with the API's own `transcodeArgs`**, and
  requires no audio stream, 720×1280 and no location;
- expects `"requestTimeoutMs":1800000` and `Video tools available` in the startup log.

### mongoose 7 → 9 (a new critical advisory)

The audit gate found **GHSA-qmhq-mh7j-xr7c** (critical, published 2026-12-08): a crafted SRV
record can redirect `mongodb+srv://` traffic, the kind of connection string Atlas uses. It is
fixed only in MongoDB driver 7.8.0; every mongoose 7.x release pins driver 5.9.2, and only
mongoose 9.12+ uses 7.8. Following the project's rule (the newest release at least two weeks
old, npm 10, `--before=2026-11-29`): **mongoose 9.13.1** with driver 7.9.1. Two code changes were
needed:

- `userRepo.backfillSignupExpiry` is an aggregation-pipeline update; mongoose 9 requires
  `{ updatePipeline: true }` for those, and refused it at startup (every request got 503).
- The `Video` pre-validate hook no longer takes `next()` (mongoose 9 does not pass it).

`dependencyFloors.test.js` now also pins mongoose ≥ 9.12.0 with this advisory. mongoose 9 logs a
deprecation warning for `findOneAndUpdate(..., { new: true })` (it prefers `returnDocument:
'after'`); it still works, and is left for a later clean-up because unit tests pin that option. The production
audit went from 2 critical (and the moderate GHSA-25v4-hrwm-qj9f carried since Phase 12) to 0.
The dev-only tree still reports the test database's own driver inside `mongodb-memory-server`
and `glob`; CI's gate is `--omit=dev`.

## Tests (written first; IDs in `backend/docs/TEST-CASES.md`)

- **Backend unit** (U-236–U-255): `videoProcessing.test.js` with fake child processes: the
  ffmpeg arguments (only the first video stream, no audio/subtitles/data, all metadata dropped,
  H.264 yuv420p, faststart, two threads, stdin closed, no `-noautorotate`), the scale rule
  evaluated for portrait, landscape, small and odd sizes, the ffprobe arguments; reading the
  probe (a rotated phone video reads as portrait; no video stream, cover art only, or no length
  is 422; ffprobe failing is 422); no shell; the time limit (SIGKILL, 422) and the 10-minute
  constant; cancelling kills the tool; a missing binary is 503; the queue (one at a time, the
  next waits, a full line is 503 `SERVER_BUSY`, two at once when configured, a failed task frees
  its slot, a cancelled waiter never runs); temporary files deleted after success, after a
  storage failure, after an ffmpeg failure and after a cancel mid-conversion. Plus the
  Dockerfile (Debian ffmpeg, no recommends, apt lists removed, the npm binaries stay dev
  dependencies) and the new settings (`MAX_FILE_UPLOAD_MB` default 300 with the camera limit
  still 100; `TRANSCODE_CONCURRENCY` 1–4; the binary paths). U-214 now expects the 30-minute
  default.
- **Backend integration** (I-170–I-179), `api-submission-file.test.js`, with the **real** ffprobe
  and ffmpeg on the two fixtures in `tests/fixtures/media/` (see its README): a rotated phone MP4
  with sound and GPS, title and device tags comes out as a 720×1280 H.264 yuv420p MP4 with no
  audio stream, rotation 0, moov before mdat, and none of the tags; a 640×360 WebM is not
  upscaled and becomes MP4; the original name is never stored and the duration is the probed
  one; without `trimEnd` the whole length is kept, and a client claiming 600 s for a 2 s file
  gets 422 on `trimEnd`; `source` is `upload` for files, `camera` for recordings and for a
  pre-Phase-14 document in both export formats; 422 without (or with a wrong) declaration, for
  text and for a sound-only MP4, and for a 605 s video; 413 over the limit; an upload abandoned
  half-way leaves no temporary file.
- **Security** (S-26–S-29 and the access matrix's new row `POST /api/v1/submissions/file`:
  401 / allowed / 401 / 403): an admin gets 403; no consent gets `CONSENT_REQUIRED`; HEIC, M4A and
  text disguised as `video/mp4` are refused; past the upload limit the route answers 429 (this
  file loads `env.js` with rate limiting on).
- **Frontend unit** (FU-107–FU-124) and **integration** (FI-79): the entry point and its hint,
  hidden without `allowFileUpload` and disabled while recording; a good file is read and opens
  the editor; the type, size and length messages; `.mov` with an odd type; the editor for a file
  (muted, the note, trim and mirror there, "Edit your video"); the tick box gating with its
  reason; a camera recording unchanged; the can't-preview fallback, also after a playback error;
  the Wi-Fi hint; "Uploading… n%", "Processing on the server…" and the time left;
  `readVideoFile`; the queue sends files to the file route with the declaration and the trim and
  shows processing; a file over 300 MB is refused by the queue; the API client sends the
  declaration first and the file as `video.<ext>`, never its own name.
- **E2E** (E-35, E-36, all three browsers): choose `clip-with-sound.mp4` → trim to 0.5 s → tick →
  submit → the cooldown starts and the admin API shows `source: upload` with the trim; a sparse
  301 MB file is refused in the browser with "This file is 301 MB. Video files can be at most
  300 MB." and no request to `/submissions/file` is made.

## Gate

| Check | Result |
| --- | --- |
| Backend `npm run test:unit` | 255 tests, 255 passed, 0 failed (includes the TEST-CASES traceability check with the new rows) |
| Backend `npm run test:integration` | 179 tests, 179 passed, 0 failed (real ffprobe/ffmpeg) |
| Backend `npm run test:security` | 87 tests, 87 passed, 0 failed |
| Backend `npm run test:coverage` | 521 passed; lines 95.56%, branches 90.24%, functions 92.96%; every group above its floor |
| Frontend `npm run lint` | clean, 0 problems |
| Frontend `npm test` | 31 files, 250 tests, 250 passed (unit 124, integration 126) |
| Frontend `npm run test:coverage` | 250 passed; statements 60.69%, branches 57.02%, functions 55.5%, lines 63.83%; every floor met (none lowered) |
| Frontend `npm run build` / `npm run check:bundle` | built; main chunk 271.87 kB (limit 300 kB) |
| Docker image (`docker build` + `deploy/scripts/check-docker-image.sh`, after the mongoose upgrade) | all checks passed, including ffmpeg/ffprobe as `node`, the rotated-video conversion and the 30-minute timeout; shellcheck clean |
| Memory (300 MB 1080p input, `--memory 1g`) | peak 274 MB, 22 s |
| E2E full suite (`npm run e2e`), all three browsers | first run: 98 passed, 7 skipped (the known Chromium-only and Windows-WebKit skips), 3 failed: `admin-export.spec.js` pinned the old export columns. That spec now expects `source` (and `camera` for its recordings), like the two backend export tests; rerun: 3 passed. E-35 and E-36 passed in all three browsers |
| `npm audit --omit=dev --audit-level=high` | backend 0 vulnerabilities (after mongoose 9.13.1; was 2 critical); frontend 0; e2e 0 |

Locally, the E2E runs used `E2E_API_PORT=5299` (Windows reserves 5041–5140); CI uses the default.

### CI: a race in an existing test

The first CI run failed one case in the backend coverage step (the integration step passed it):
"B5: the client leaving part-way closes the MongoDB cursor within 2 s". The cursor had closed;
the "export cancelled" log line had not been written yet. mongod drops the cursor as soon as it
handles `killCursors`, while the API logs the cancel only after the driver's reply, and the test
checked the log the instant the cursor count dropped. With driver 7 that window became easy to hit.
The test now waits, within the same 2 s, for both; its assertions are unchanged (no retry, no
longer timeout).

## Deploying (to do on the server)

1. **Traefik:** Coolify → Servers → the server → Proxy → Configuration. Change the two lines
   added in Phase 11 from `900s` to `1800s`, then Save and Restart Proxy:

   ```yaml
         - '--entrypoints.http.transport.respondingTimeouts.readTimeout=1800s'
         - '--entrypoints.https.transport.respondingTimeouts.readTimeout=1800s'
   ```

2. Coolify environment variables: nothing required. If `REQUEST_TIMEOUT_MS=900000` was set by
   hand, change it to `1800000` or remove it. `MAX_FILE_UPLOAD_MB` and `TRANSCODE_CONCURRENCY`
   can be left unset (300 and 1).
3. Vercel: nothing required (`VITE_MAX_FILE_UPLOAD_MB` defaults to 300).
4. After the deploy, the application's logs should show `Video tools available` and
   `"requestTimeoutMs":1800000`.

The merge deploys the API to Coolify and the site to Vercel. The image is larger by Debian's
ffmpeg and its libraries.

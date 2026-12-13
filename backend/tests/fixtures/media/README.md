# Media fixtures (Phase 14)

Small real videos for `tests/integration/api-submission-file.test.js` and the security tests.
Both were made with the npm `ffmpeg-static` binary (ffmpeg 6.1.1) from synthetic test sources:
no real person or place is in them.

| File | What it is | Why |
| --- | --- | --- |
| `rotated-sound-gps.mp4` (2 s) | 1920×1080 H.264 stored with a 90° display rotation (a phone held upright), AAC sound, and phone-style metadata: a title with a name, `location` / `location-eng` and `com.apple.quicktime.location.ISO6709` GPS tags, `com.android.manufacturer=realme`. | The conversion must remove the sound, apply the rotation (720×1280 out) and strip every tag. |
| `landscape-small.webm` (2 s) | 640×360 VP8 with Opus sound. | A small landscape file must not be upscaled, and WebM must become MP4. |

To make them again:

```sh
FF=$(node -p "require('ffmpeg-static')")
# rotated-sound-gps.mp4
$FF -y -f lavfi -i testsrc2=size=1920x1080:rate=30:duration=2 -f lavfi -i sine=frequency=440:duration=2 \
  -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest -movflags +use_metadata_tags \
  -metadata title="Sara Ahmed at home" -metadata location="+24.8607+067.0011/" \
  -metadata location-eng="+24.8607+067.0011/" -metadata com.apple.quicktime.location.ISO6709="+24.8607+067.0011+010.000/" \
  -metadata com.android.manufacturer=realme tmp.mp4
$FF -y -display_rotation 90 -i tmp.mp4 -map 0 -c copy -movflags +use_metadata_tags rotated-sound-gps.mp4
# landscape-small.webm
$FF -y -f lavfi -i testsrc2=size=640x360:rate=30:duration=2 -f lavfi -i sine=frequency=660:duration=2 \
  -c:v libvpx -b:v 300k -c:a libopus -shortest landscape-small.webm
```

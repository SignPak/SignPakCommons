import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { filesIn, mp4, recordingForm, uploadDir, videoForm } from '../support/helpers.js'
import { useApiContext } from '../support/apiContext.js'

/**
 * Phase 14: a contributor uploads a video file (POST /api/v1/submissions/file) instead of
 * recording one. These run the real ffprobe and ffmpeg on small real files
 * (tests/fixtures/media, see its README): the stored file must be the converted one, with no
 * sound, the phone's rotation applied, the short side at most 720, and no location or device
 * metadata; and the original file name is never stored.
 */

const FIXTURES = path.resolve(import.meta.dirname, '..', 'fixtures', 'media')
const fixture = (name) => fs.readFileSync(path.join(FIXTURES, name))
const ffmpeg = process.env.FFMPEG_PATH
const ffprobe = process.env.FFPROBE_PATH

const getContext = useApiContext({ after })
let admin, contributor, other, base, mongoose
let category, video, secondVideo, thirdVideo

/** The multipart body of a file upload; the file comes last, as the site sends it. */
function fileForm(fields, { file = fixture('rotated-sound-gps.mp4'), type = 'video/mp4', name = 'Sara Ahmed at Clifton beach.mp4' } = {}) {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, value)
  if (file) form.append('video', new Blob([file], { type }), name)
  return form
}

/** ffprobe's JSON for a file on disk. */
const probe = (file) => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]).toString('utf8'))

/** The stored file of a submission (local archive driver), by its id. */
async function storedFile(submissionId) {
  const doc = await mongoose.models.Submission.findById(submissionId).lean()
  const candidates = filesIn('commons').map((relative) => path.join(uploadDir, relative))
  const match = candidates.find((file) => file.replaceAll('\\', '/').endsWith(doc.recording.key.replaceAll('\\', '/'))) ?? candidates.find((file) => file.includes(path.basename(doc.recording.key)))
  assert.ok(match, `stored file for ${submissionId}`)
  return { file: match, doc }
}

const tempFiles = () => filesIn('tmp')

before(async () => {
  const context = await getContext()
  ;({ admin, contributor, other, base, mongoose } = context)
  category = (await admin.post('/categories', { label: 'Uploads', tone: 'green' })).body.data
  const make = async (title) => {
    const res = await admin.upload('/videos', videoForm({ title, categoryId: category.id, durationSec: '3', status: 'published' }))
    assert.equal(res.status, 201, JSON.stringify(res.body))
    return res.body.data
  }
  video = await make('Thank you')
  secondVideo = await make('Good morning')
  thirdVideo = await make('Good night')
})

describe('uploading a video file: what is stored', () => {
  test('FR13.8: a phone video is converted: no audio, rotation applied (portrait 720×1280), H.264 yuv420p MP4, no location or device metadata', async () => {
    const original = probe(path.join(FIXTURES, 'rotated-sound-gps.mp4'))
    assert.ok(original.streams.some((stream) => stream.codec_type === 'audio'), 'the fixture has sound')
    assert.ok(JSON.stringify(original.format.tags).includes('ISO6709'), 'the fixture has a GPS tag')

    const res = await contributor.upload('/submissions/file', fileForm({ videoId: video.id, trimStart: '0.5', trimEnd: '1.5', mirrored: 'false', selfRecorded: 'true' }))
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.data.source, 'upload')
    assert.equal(res.body.data.mimeType, 'video/mp4')

    const { file } = await storedFile(res.body.data.id)
    assert.match(file, /\.mp4$/)
    const converted = probe(file)
    const streams = converted.streams
    assert.deepEqual(streams.map((stream) => stream.codec_type), ['video'], 'no audio stream left')
    const [stream] = streams
    assert.equal(stream.codec_name, 'h264')
    assert.equal(stream.pix_fmt, 'yuv420p')
    assert.deepEqual([stream.width, stream.height], [720, 1280], 'portrait, short side 720')
    const rotation = stream.side_data_list?.find((data) => 'rotation' in data)?.rotation ?? Number(stream.tags?.rotate ?? 0)
    assert.equal(rotation, 0, 'the rotation is applied to the pixels, not left as a flag')
    const metadata = JSON.stringify({ format: converted.format.tags ?? {}, stream: stream.tags ?? {} })
    assert.doesNotMatch(metadata, /location|ISO6709|xyz|realme|manufacturer|Sara/i, 'no location, device or title metadata')
    // faststart: the moov box comes before mdat.
    const bytes = fs.readFileSync(file)
    assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'), 'moov before mdat')
  })

  test('FR13.8: a small landscape WebM is not upscaled and becomes an MP4', async () => {
    const res = await contributor.upload('/submissions/file', fileForm({ videoId: secondVideo.id, selfRecorded: 'true' }, { file: fixture('landscape-small.webm'), type: 'video/webm', name: 'clip.webm' }))
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const { file } = await storedFile(res.body.data.id)
    const [stream, ...rest] = probe(file).streams
    assert.deepEqual(rest, [], 'no audio stream')
    assert.deepEqual([stream.codec_name, stream.width, stream.height], ['h264', 640, 360])
  })

  test('FR13.8: the original file name is never stored, and the stored length is the probed one', async () => {
    const { rows } = await latestUpload()
    const json = JSON.stringify(rows)
    assert.doesNotMatch(json, /Sara Ahmed at Clifton|clifton|clip\.webm/i)
    for (const doc of rows) {
      assert.equal(doc.recording.originalName, '')
      assert.equal(doc.source, 'upload')
      assert.ok(doc.selfDeclaredAt instanceof Date, 'the self-recorded declaration is stored with its time')
      assert.ok(Math.abs(doc.duration - 2) < 0.2, `probed duration, got ${doc.duration}`)
    }
    // The archive path names the video, not the uploaded file. Phase 16 (D1, owner's decision): the
    // contributor's own folder is "Name (id6)", so their name may appear there, and only there.
    assert.ok(filesIn('commons').every((file) => !/clifton|beach|clip\.webm/i.test(file)))
    assert.ok(filesIn('commons').every((file) => !/sara/i.test(file.split(/[\\/]/).slice(2).join('/'))), 'no name below the contributor folder')
  })

  test('FR13.8: without a trim end the whole probed length is kept; trims are checked against the probed length, not the client\'s', async () => {
    const { rows } = await latestUpload()
    const webmUpload = rows.find((doc) => String(doc.video) === secondVideo.id)
    assert.equal(webmUpload.trimStart, 0)
    assert.ok(Math.abs(webmUpload.trimEnd - webmUpload.duration) < 0.001)

    // The client claims a 10-minute video; the file is 2 s long, so trimEnd 300 is refused.
    const lying = await other.upload('/submissions/file', fileForm({ videoId: thirdVideo.id, trimStart: '0', trimEnd: '300', duration: '600', selfRecorded: 'true' }))
    assert.equal(lying.status, 422, JSON.stringify(lying.body))
    assert.ok(lying.body.error.fields.trimEnd)
    assert.deepEqual(tempFiles(), [])
  })

  test('B5: the export has a source column: upload for files, camera for recordings (old ones included)', async () => {
    const camera = await other.upload('/submissions', recordingForm({ videoId: video.id, trimStart: '0', trimEnd: '2', duration: '3', mirrored: 'false' }))
    assert.equal(camera.status, 201, JSON.stringify(camera.body))
    assert.equal(camera.body.data.source, 'camera')
    // A submission stored before Phase 14 has no source field at all.
    const legacy = await mongoose.models.Submission.collection.insertOne({
      user: new mongoose.Types.ObjectId(), video: new mongoose.Types.ObjectId(video.id), trimStart: 0, trimEnd: 1, mirrored: false, duration: 1,
      recording: { driver: 'local', key: 'recordings/legacy.webm', mimeType: 'video/webm', size: 10, originalName: 'take.webm', archivePath: null },
      createdAt: new Date(), updatedAt: new Date(),
    })

    const exported = await admin.get('/admin/submissions/export?format=json', { raw: true })
    assert.equal(exported.status, 200)
    const list = JSON.parse(exported.body.toString('utf8'))
    const byId = new Map(list.map((row) => [row.submissionId, row]))
    assert.equal(byId.get(camera.body.data.id).source, 'camera')
    assert.equal(byId.get(String(legacy.insertedId)).source, 'camera')
    assert.ok(list.filter((row) => row.source === 'upload').length >= 2)
    const csv = await admin.get('/admin/submissions/export?format=csv', { raw: true })
    assert.match(csv.body.toString('utf8').split('\r\n')[0], /,source$/)
  })
})

describe('uploading a video file: what is refused', () => {
  test('FR13.8: without the self-recorded declaration the upload is refused with 422 and nothing is kept', async () => {
    const before = filesIn('commons').length
    for (const selfRecorded of [undefined, 'false', 'yes']) {
      const fields = { videoId: thirdVideo.id, ...(selfRecorded === undefined ? {} : { selfRecorded }) }
      const res = await other.upload('/submissions/file', fileForm(fields))
      assert.equal(res.status, 422, `${selfRecorded}: ${JSON.stringify(res.body)}`)
      assert.ok(res.body.error.fields.selfRecorded)
    }
    assert.equal(filesIn('commons').length, before)
    assert.deepEqual(tempFiles(), [])
  })

  test('SE-10: a file that is not a video (text, or sound only) is refused with 422', async () => {
    const text = await other.upload('/submissions/file', fileForm({ videoId: thirdVideo.id, selfRecorded: 'true' }, { file: Buffer.from('just some text pretending'), name: 'notes.mp4' }))
    assert.equal(text.status, 422, JSON.stringify(text.body))

    // A real MP4 with only a sound track: the container passes the byte check, ffprobe finds no video.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signpak-audio-'))
    const audioOnly = path.join(dir, 'sound.mp4')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'aac', '-f', 'mp4', audioOnly])
    const sound = await other.upload('/submissions/file', fileForm({ videoId: thirdVideo.id, selfRecorded: 'true' }, { file: fs.readFileSync(audioOnly) }))
    fs.rmSync(dir, { recursive: true, force: true })
    assert.equal(sound.status, 422, JSON.stringify(sound.body))
    assert.ok(sound.body.error.fields.video)
    assert.deepEqual(tempFiles(), [])
  })

  test('FR13.7: a video longer than 10 minutes is refused with 422', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signpak-long-'))
    const long = path.join(dir, 'long.mp4')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=16x16:r=1:d=605', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', long])
    const res = await other.upload('/submissions/file', fileForm({ videoId: thirdVideo.id, selfRecorded: 'true' }, { file: fs.readFileSync(long) }))
    fs.rmSync(dir, { recursive: true, force: true })
    assert.equal(res.status, 422, JSON.stringify(res.body))
    assert.match(res.body.error.fields.video, /10 minutes/)
    assert.deepEqual(tempFiles(), [])
  })

  test('FR13.7: a file over MAX_FILE_UPLOAD_MB is refused with 413 and leaves no temporary file', async () => {
    const res = await other.upload('/submissions/file', fileForm({ videoId: thirdVideo.id, selfRecorded: 'true' }, { file: mp4(6 * 1024 * 1024) }))
    assert.equal(res.status, 413, JSON.stringify(res.body))
    assert.equal(res.body.error.code, 'PAYLOAD_TOO_LARGE')
    assert.deepEqual(tempFiles(), [])
  })

  test('FR13.8: an upload the client abandons half-way leaves no temporary file', async () => {
    const boundary = 'signpakboundary'
    const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="selfRecorded"\r\n\r\ntrue\r\n--${boundary}\r\nContent-Disposition: form-data; name="video"; filename="a.mp4"\r\nContent-Type: video/mp4\r\n\r\n`)
    const url = new URL(`${base}/submissions/file`)
    const request = http.request({
      host: url.hostname, port: url.port, path: url.pathname, method: 'POST',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': String(head.length + 4 * 1024 * 1024), cookie: [...other.cookies].map(([key, value]) => `${key}=${value}`).join('; ') },
    })
    request.on('error', () => {})
    request.write(head)
    request.write(mp4(512 * 1024))
    await delay(300)
    request.destroy()
    for (let attempt = 0; attempt < 40 && tempFiles().length; attempt += 1) await delay(50)
    assert.deepEqual(tempFiles(), [])
  })
})

async function latestUpload() {
  const rows = await mongoose.models.Submission.find({ source: 'upload' }).lean()
  return { rows }
}

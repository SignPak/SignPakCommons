import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, mock, test } from 'node:test'
import { uploadDir } from '../support/helpers.js' // test environment before env.js loads

/**
 * Phase 14: a contributor's uploaded video file is probed and converted on the server before it
 * is stored. Here ffmpeg and ffprobe are replaced by fake child processes, so each case checks
 * what would run (the argument array, never a shell) and what happens when it fails, hangs or
 * is cancelled. The real binaries run in tests/integration/api-submission-file.test.js.
 */

const {
  SCALE_FILTER, TRANSCODE_TIMEOUT_MS, createTranscodeQueue, mediaTools, probeArgs, probeVideo, readProbe,
  runTool, transcodeArgs, withConvertedVideo,
} = await import('../../src/services/media/videoProcessing.js')

afterEach(() => mock.restoreAll())

/** A stand-in child process: emits 'close' when told to, records kill(). */
function fakeChild({ stdout = '', code = 0, autoClose = true, onSpawn } = {}) {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.killed = false
  child.kill = mock.fn((signal) => {
    child.killed = true
    setImmediate(() => child.emit('close', null, signal))
    return true
  })
  child.finish = (exitCode = code) => {
    child.stdout.end(stdout)
    child.stderr.end()
    child.emit('close', exitCode, null)
  }
  setImmediate(() => {
    onSpawn?.(child)
    if (autoClose) child.finish()
  })
  return child
}

const spawned = (spawnMock) => spawnMock.mock.calls.map((call) => ({ command: call.arguments[0], args: call.arguments[1], options: call.arguments[2] }))

describe('the ffmpeg command', () => {
  test('FR13.8: the conversion drops all audio, strips all metadata and encodes H.264 yuv420p with faststart', () => {
    const args = transcodeArgs('/tmp/in.mov', '/tmp/out.mp4')
    assert.ok(Array.isArray(args) && args.every((arg) => typeof arg === 'string'), 'an argument array of strings')
    const after = (flag) => args[args.indexOf(flag) + 1]
    // Only the first video stream; no audio, subtitles or data.
    assert.equal(after('-map'), '0:v:0')
    for (const flag of ['-an', '-sn', '-dn']) assert.ok(args.includes(flag), flag)
    // Phones store GPS location and device details in the file.
    assert.equal(after('-map_metadata'), '-1')
    assert.ok(args.join(' ').includes('-map_metadata:s:v -1'), 'stream metadata dropped too')
    assert.equal(after('-map_chapters'), '-1')
    assert.equal(after('-c:v'), 'libx264')
    assert.equal(after('-preset'), 'veryfast')
    assert.equal(after('-crf'), '23')
    assert.equal(after('-movflags'), '+faststart')
    assert.match(after('-vf'), /,format=yuv420p$/)
    assert.ok(after('-vf').startsWith(SCALE_FILTER))
    assert.equal(args.at(-1), '/tmp/out.mp4')
    assert.equal(after('-i'), '/tmp/in.mov')
    // The input is never rotated by hand: ffmpeg's autorotate applies the phone's rotation.
    assert.ok(!args.includes('-noautorotate'))
  })

  test('FR13.8: ffmpeg is limited to two threads and runs with stdin closed', () => {
    const args = transcodeArgs('in.mp4', 'out.mp4')
    const threads = args.flatMap((arg, index) => (arg === '-threads' ? [args[index + 1]] : []))
    assert.deepEqual(threads, ['2', '2'], 'two decoder and two encoder threads')
    assert.equal(args[args.indexOf('-filter_threads') + 1], '2')
    assert.ok(args.includes('-nostdin'))
    assert.ok(args.indexOf('-threads') < args.indexOf('-i'), 'the first -threads applies to the input')
  })

  test('FR13.8: the short side becomes 720 (portrait stays portrait), never upscaled, with even sides', () => {
    // The scale expressions, evaluated for the display size after rotation.
    const evenFloor = (value) => Math.trunc(value / 2) * 2
    const scaled = (iw, ih) => {
      const portraitOrSquare = iw <= ih
      const width = portraitOrSquare ? evenFloor(Math.min(720, iw)) : null
      const height = portraitOrSquare ? null : evenFloor(Math.min(720, ih))
      // -2: the other side keeps the aspect ratio, rounded to an even number.
      return width !== null ? [width, evenFloor(Math.round((ih * width) / iw) + 1)] : [evenFloor(Math.round((iw * height) / ih) + 1), height]
    }
    assert.match(SCALE_FILTER, /^scale=w='if\(lte\(iw,ih\),trunc\(min\(720,iw\)\/2\)\*2,-2\)':h='if\(lte\(iw,ih\),-2,trunc\(min\(720,ih\)\/2\)\*2\)'$/)
    assert.deepEqual(scaled(1080, 1920), [720, 1280], 'portrait 1080p')
    assert.deepEqual(scaled(1920, 1080), [1280, 720], 'landscape 1080p')
    assert.deepEqual(scaled(640, 360), [640, 360], 'small landscape is not upscaled')
    assert.deepEqual(scaled(481, 855).map((side) => side % 2), [0, 0], 'odd sizes become even')
  })

  test('FR13.8: ffprobe is asked for JSON streams and format only', () => {
    assert.deepEqual(probeArgs('in.mp4'), ['-v', 'error', '-protocol_whitelist', 'file', '-print_format', 'json', '-show_streams', '-show_format', 'in.mp4'])
  })

  test('E1: ffprobe and ffmpeg may open local files only (-protocol_whitelist file, before the input)', () => {
    for (const args of [probeArgs('in.mp4'), transcodeArgs('in.mp4', 'out.mp4')]) {
      const at = args.indexOf('-protocol_whitelist')
      assert.ok(at >= 0, 'the whitelist is set')
      assert.equal(args[at + 1], 'file', 'only the file protocol')
      const input = args.includes('-i') ? args.indexOf('-i') : args.length - 1
      assert.ok(at < input, 'it comes before the input it applies to')
      assert.equal(args.filter((arg) => arg === '-protocol_whitelist').length, 1)
    }
  })
})

describe('reading the probe', () => {
  const stream = (fields) => ({ codec_type: 'video', width: 1920, height: 1080, ...fields })

  test('FR13.8: a phone video rotated 90° reads as portrait, with its probed duration and audio', () => {
    const probe = readProbe({
      streams: [stream({ side_data_list: [{ side_data_type: 'Display Matrix', rotation: -90 }] }), { codec_type: 'audio' }],
      format: { duration: '12.480000' },
    })
    assert.deepEqual(probe, { duration: 12.48, width: 1080, height: 1920, rotation: 270, hasAudio: true })
    // Older files carry a rotate tag instead of a display matrix.
    assert.deepEqual(readProbe({ streams: [stream({ tags: { rotate: '90' } })], format: { duration: '3' } }), { duration: 3, width: 1080, height: 1920, rotation: 90, hasAudio: false })
  })

  test('SE-10: a file without a video stream, or without a readable length, is refused with 422', () => {
    const refused = (json) => assert.throws(() => readProbe(json), (error) => error.status === 422 && error.code === 'VALIDATION_ERROR' && Boolean(error.fields?.video))
    refused({ streams: [{ codec_type: 'audio' }], format: { duration: '3' } })
    refused({ streams: [stream({ disposition: { attached_pic: 1 } }), { codec_type: 'audio' }], format: { duration: '3' } })
    refused({ streams: [], format: {} })
    refused({ streams: [stream()], format: { duration: 'N/A' } })
    refused({ streams: [stream()], format: {} })
  })

  test('SE-10: ffprobe failing on the file (not a video at all) is a 422, not a server error', async () => {
    mock.method(mediaTools, 'spawn', () => fakeChild({ code: 1 }))
    await assert.rejects(probeVideo('not-a-video.mp4'), (error) => error.status === 422 && Boolean(error.fields?.video))
  })
})

describe('running the tools', () => {
  test('FR13.8: the tools run from an argument array, never through a shell', async () => {
    const spawn = mock.method(mediaTools, 'spawn', () => fakeChild({ stdout: '{"streams":[{"codec_type":"video","width":4,"height":2}],"format":{"duration":"1"}}' }))
    await probeVideo('clip; rm -rf /.mp4')
    const [call] = spawned(spawn)
    assert.ok(Array.isArray(call.args))
    assert.equal(call.args.at(-1), 'clip; rm -rf /.mp4', 'the name is one argument, not shell text')
    assert.notEqual(call.options?.shell, true)
    assert.deepEqual(call.options?.stdio, ['ignore', 'pipe', 'pipe'])
  })

  test('FR13.8: a tool that runs past its time limit is killed (SIGKILL) and the request gets a clear 422', async () => {
    let child
    mock.method(mediaTools, 'spawn', () => (child = fakeChild({ autoClose: false })))
    await assert.rejects(runTool('ffmpeg', ['-i', 'x'], { timeoutMs: 20 }), (error) => error.status === 422 && error.code === 'PROCESSING_TIMEOUT')
    assert.equal(child.kill.mock.callCount(), 1)
    assert.equal(child.kill.mock.calls[0].arguments[0], 'SIGKILL')
    assert.equal(TRANSCODE_TIMEOUT_MS, 10 * 60 * 1000, 'the conversion limit is 10 minutes')
  })

  test('FR13.8: cancelling (the client went away) kills the tool', async () => {
    let child
    mock.method(mediaTools, 'spawn', () => (child = fakeChild({ autoClose: false })))
    const controller = new AbortController()
    const running = runTool('ffmpeg', ['-i', 'x'], { timeoutMs: 60_000, signal: controller.signal })
    await new Promise((resolve) => setImmediate(resolve))
    controller.abort()
    await assert.rejects(running, (error) => error.code === 'REQUEST_ABORTED')
    assert.equal(child.kill.mock.callCount(), 1)
  })

  test('FR13.8: a missing ffmpeg binary is a 503 that says uploads are unavailable, not a crash', async () => {
    mock.method(mediaTools, 'spawn', () => {
      const child = fakeChild({ autoClose: false })
      setImmediate(() => child.emit('error', Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' })))
      return child
    })
    await assert.rejects(runTool('ffmpeg', [], { timeoutMs: 1000 }), (error) => error.status === 503 && error.code === 'PROCESSING_UNAVAILABLE')
  })
})

describe('the conversion queue', () => {
  const deferred = () => {
    let resolve
    const promise = new Promise((done) => { resolve = done })
    return { promise, resolve }
  }

  test('FR13.8: one conversion at a time by default; the next waits, and a long queue answers 503', async () => {
    const queue = createTranscodeQueue({ concurrency: 1, maxWaiting: 1 })
    const first = deferred()
    const order = []
    const a = queue.run(async () => { order.push('a starts'); await first.promise; order.push('a ends') })
    const b = queue.run(async () => { order.push('b starts') })
    assert.equal(queue.active, 1)
    assert.equal(queue.waiting, 1)
    await assert.rejects(queue.run(async () => order.push('c starts')), (error) => error.status === 503 && error.code === 'SERVER_BUSY')

    first.resolve()
    await Promise.all([a, b])
    assert.deepEqual(order, ['a starts', 'a ends', 'b starts'])
    assert.equal(queue.active, 0)
    assert.equal(queue.waiting, 0)
  })

  test('FR13.8: two may run at once when configured, and a failed task frees its slot', async () => {
    const queue = createTranscodeQueue({ concurrency: 2, maxWaiting: 0 })
    const hold = deferred()
    const a = queue.run(() => hold.promise)
    const b = queue.run(() => Promise.reject(new Error('ffmpeg failed')))
    await assert.rejects(b, /ffmpeg failed/)
    const c = queue.run(async () => 'c ran')
    hold.resolve()
    assert.equal(await c, 'c ran')
    await a
  })

  test('FR13.8: a request cancelled while it waits leaves the queue and never runs', async () => {
    const queue = createTranscodeQueue({ concurrency: 1, maxWaiting: 2 })
    const hold = deferred()
    const a = queue.run(() => hold.promise)
    const controller = new AbortController()
    let ran = false
    const b = queue.run(async () => { ran = true }, { signal: controller.signal })
    controller.abort()
    await assert.rejects(b, (error) => error.code === 'REQUEST_ABORTED')
    assert.equal(queue.waiting, 0)
    hold.resolve()
    await a
    assert.equal(ran, false)
  })
})

describe('temporary files', () => {
  const tmp = () => path.join(uploadDir, 'tmp')
  const tempFiles = () => (fs.existsSync(tmp()) ? fs.readdirSync(tmp()) : [])
  // A fake ffmpeg that writes its output file (the last argument), then exits with `code`.
  const writingFfmpeg = ({ code = 0, autoClose = true } = {}) => mock.method(mediaTools, 'spawn', (command, args) => fakeChild({
    code,
    autoClose,
    onSpawn: () => fs.writeFileSync(args.at(-1), 'converted'),
  }))

  test('FR13.8: after a successful conversion the converted file is handed over, then deleted', async () => {
    fs.mkdirSync(tmp(), { recursive: true })
    writingFfmpeg()
    let seen
    const result = await withConvertedVideo('input.mp4', async (output) => {
      seen = output
      assert.equal(fs.readFileSync(output, 'utf8'), 'converted')
      assert.ok(output.startsWith(tmp()), 'written to the temp folder')
      assert.match(output, /\.mp4$/)
      return 'stored'
    })
    assert.equal(result, 'stored')
    assert.equal(fs.existsSync(seen), false)
    assert.deepEqual(tempFiles(), [])
  })

  test('FR13.8: when storing fails, or ffmpeg fails, no temporary file is left', async () => {
    writingFfmpeg()
    await assert.rejects(withConvertedVideo('input.mp4', async () => { throw new Error('Drive unavailable') }), /Drive unavailable/)
    assert.deepEqual(tempFiles(), [])

    mock.restoreAll()
    writingFfmpeg({ code: 1 })
    await assert.rejects(withConvertedVideo('input.mp4', async () => assert.fail('not called')), (error) => error.status === 422 && error.code === 'PROCESSING_FAILED')
    assert.deepEqual(tempFiles(), [])
  })

  test('FR13.8: when the request is cancelled mid-conversion, ffmpeg is killed and no temporary file is left', async () => {
    const children = []
    mock.method(mediaTools, 'spawn', (command, args) => {
      const child = fakeChild({ autoClose: false, onSpawn: () => fs.writeFileSync(args.at(-1), 'half written') })
      children.push(child)
      return child
    })
    const controller = new AbortController()
    const running = withConvertedVideo('input.mp4', async () => assert.fail('not called'), { signal: controller.signal })
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal(tempFiles().length, 1, 'the half-written output exists while ffmpeg runs')
    controller.abort()
    await assert.rejects(running, (error) => error.code === 'REQUEST_ABORTED')
    assert.equal(children[0].kill.mock.callCount(), 1)
    assert.deepEqual(tempFiles(), [])
  })
})

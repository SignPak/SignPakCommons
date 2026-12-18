import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { env } from '../../config/env.js'
import { AppError, validationError } from '../../utils/AppError.js'
import { removeQuietly } from '../../utils/files.js'
import { logger } from '../../utils/logger.js'
import { storageService } from '../storage/index.js'

/**
 * Phase 14: a contributor's uploaded video file is probed (ffprobe) and converted (ffmpeg) before
 * it is stored, so every stored file is a small, silent, upright H.264 MP4 with no metadata.
 *
 * The server is shared (the KVM also runs other apps), so the tools run:
 *   - from an argument array, never through a shell (a file name is one argument, never code);
 *   - with two threads each (decoding, filtering, encoding);
 *   - with a hard time limit, after which they are killed (SIGKILL);
 *   - one conversion at a time by default (TRANSCODE_CONCURRENCY), with a short waiting line;
 *     past it the request gets 503 "busy, try again shortly";
 *   - killed when the client goes away, with every temporary file deleted.
 */

export const TRANSCODE_TIMEOUT_MS = 10 * 60 * 1000
export const PROBE_TIMEOUT_MS = 60 * 1000
export const TRANSCODE_THREADS = '2'
/** Conversions that may wait for a free slot; one more request gets 503. */
export const TRANSCODE_MAX_WAITING = 3
export const SHORT_SIDE = 720
const STDERR_TAIL = 4000

/**
 * The short side becomes 720 (a portrait video stays portrait: 1080×1920 → 720×1280), never
 * upscaled, and both sides even (H.264 4:2:0 needs it). `iw`/`ih` are the size after ffmpeg's
 * autorotate has applied the phone's rotation. -2 keeps the aspect ratio with an even result.
 */
export const SCALE_FILTER = `scale=w='if(lte(iw,ih),trunc(min(${SHORT_SIDE},iw)/2)*2,-2)':h='if(lte(iw,ih),-2,trunc(min(${SHORT_SIDE},ih)/2)*2)'`

/** Test seam: the tests replace spawn with fake child processes. */
export const mediaTools = { spawn }

// Phase 16 (E1): both tools may open local files only, never a URL or another protocol named
// inside an uploaded file (an HLS playlist or concat list pointing elsewhere, for example).
export const PROTOCOL_WHITELIST = ['-protocol_whitelist', 'file']

export const probeArgs = (input) => ['-v', 'error', ...PROTOCOL_WHITELIST, '-print_format', 'json', '-show_streams', '-show_format', input]

export const transcodeArgs = (input, output) => [
  '-hide_banner', '-nostdin', '-loglevel', 'error', '-y',
  '-threads', TRANSCODE_THREADS, // decoding
  ...PROTOCOL_WHITELIST, // an input option: it applies to the file that follows
  '-i', input,
  '-map', '0:v:0', // the first video stream only...
  '-an', '-sn', '-dn', // ...so no audio, subtitles or data streams
  // Phones store GPS location, device make and model and creation times in the file: drop all of it.
  '-map_metadata', '-1', '-map_metadata:s:v', '-1', '-map_chapters', '-1',
  '-vf', `${SCALE_FILTER},format=yuv420p`,
  '-filter_threads', TRANSCODE_THREADS,
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
  '-threads', TRANSCODE_THREADS, // encoding
  '-movflags', '+faststart',
  '-f', 'mp4', output,
]

const aborted = () => new AppError(400, 'REQUEST_ABORTED', 'The upload was cancelled.')
const notAVideo = (message = 'That file is not a video we can read. Choose an MP4, MOV or WebM video.') => validationError({ video: message })

/**
 * Runs a tool with an argument array and no shell. Resolves with its stdout; rejects with an
 * AppError when it fails (`failure`), runs past `timeoutMs` (killed, 422 PROCESSING_TIMEOUT),
 * is cancelled through `signal` (killed, REQUEST_ABORTED) or cannot be started (503).
 */
export function runTool(command, args, { timeoutMs, signal, failure = () => new AppError(422, 'PROCESSING_FAILED', 'This video could not be converted.') } = {}) {
  if (signal?.aborted) return Promise.reject(aborted())
  return new Promise((resolve, reject) => {
    const child = mediaTools.spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const stdout = []
    let stderr = ''
    let settled = false
    let reason = null // why we killed it
    child.stdout?.on('data', (chunk) => stdout.push(chunk))
    child.stderr?.on('data', (chunk) => { stderr = (stderr + chunk).slice(-STDERR_TAIL) })

    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (error) reject(error)
      else resolve(value)
    }
    const kill = (why) => {
      reason = why
      child.kill('SIGKILL')
    }
    const onAbort = () => kill('aborted')
    const timer = setTimeout(() => kill('timeout'), timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })

    child.on('error', (error) => {
      logger.error({ err: error, command: path.basename(command) }, 'A video tool could not be started (is ffmpeg installed?)')
      finish(new AppError(503, 'PROCESSING_UNAVAILABLE', 'Video files cannot be processed right now. Try again later, or record in the browser instead.'))
    })
    child.on('close', (code) => {
      if (reason === 'timeout') return finish(new AppError(422, 'PROCESSING_TIMEOUT', 'This video took too long to process. Try a shorter video.', { video: 'This video took too long to process. Try a shorter video.' }))
      if (reason === 'aborted') return finish(aborted())
      if (code !== 0) {
        logger.warn({ command: path.basename(command), code, stderr: stderr.trim().slice(-1000) }, 'A video tool failed')
        return finish(failure())
      }
      return finish(null, Buffer.concat(stdout).toString('utf8'))
    })
  })
}

/** A rotation in degrees from a display matrix or a rotate tag, as 0, 90, 180 or 270. */
function rotationOf(stream) {
  const matrix = stream.side_data_list?.find((data) => typeof data.rotation === 'number')
  const raw = matrix ? matrix.rotation : Number(stream.tags?.rotate ?? 0)
  const degrees = Math.round(Number.isFinite(raw) ? raw : 0)
  return (((degrees % 360) + 360) % 360)
}

/**
 * What ffprobe found: the length in seconds, the displayed size (after rotation), the rotation
 * and whether there is sound. A file without a video stream, or whose length cannot be read,
 * is refused with 422.
 */
export function readProbe(json) {
  const streams = Array.isArray(json?.streams) ? json.streams : []
  const video = streams.find((stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic)
  if (!video) throw notAVideo('That file has no video in it. Choose a video of you signing.')
  const duration = Number(json.format?.duration ?? video.duration)
  if (!Number.isFinite(duration) || duration <= 0) throw notAVideo('We could not read how long this video is. Try an MP4 or MOV file.')
  const rotation = rotationOf(video)
  const sideways = rotation === 90 || rotation === 270
  return {
    duration: Math.round(duration * 1000) / 1000,
    width: sideways ? video.height : video.width,
    height: sideways ? video.width : video.height,
    rotation,
    hasAudio: streams.some((stream) => stream.codec_type === 'audio'),
  }
}

export async function probeVideo(input, { signal } = {}) {
  const stdout = await runTool(env.FFPROBE_PATH, probeArgs(input), { timeoutMs: PROBE_TIMEOUT_MS, signal, failure: () => notAVideo() })
  let json
  try { json = JSON.parse(stdout) } catch { throw notAVideo() }
  return readProbe(json)
}

export const transcode = (input, output, { signal } = {}) => runTool(env.FFMPEG_PATH, transcodeArgs(input, output), {
  timeoutMs: TRANSCODE_TIMEOUT_MS,
  signal,
  failure: () => new AppError(422, 'PROCESSING_FAILED', 'This video could not be converted. Try another file, or record in the browser instead.', { video: 'This video could not be converted. Try another file, or record in the browser instead.' }),
})

/**
 * A counting semaphore with a bounded waiting line. `run(task)` starts the task when a slot is
 * free, waits for one otherwise, and answers 503 SERVER_BUSY when the line is full. A waiting
 * request cancelled through `signal` leaves the line and never runs.
 */
export function createTranscodeQueue({ concurrency, maxWaiting }) {
  let active = 0
  const waiting = []

  const startNext = () => {
    while (active < concurrency && waiting.length) {
      const next = waiting.shift()
      next.start()
    }
  }

  return {
    get active() { return active },
    get waiting() { return waiting.length },
    run(task, { signal } = {}) {
      if (signal?.aborted) return Promise.reject(aborted())
      return new Promise((resolve, reject) => {
        const entry = {
          start: () => {
            signal?.removeEventListener('abort', entry.cancel)
            active += 1
            Promise.resolve().then(task).then(resolve, reject).finally(() => {
              active -= 1
              startNext()
            })
          },
          cancel: () => {
            const index = waiting.indexOf(entry)
            if (index !== -1) waiting.splice(index, 1)
            reject(aborted())
          },
        }
        if (active < concurrency) return entry.start()
        if (waiting.length >= maxWaiting) {
          return reject(new AppError(503, 'SERVER_BUSY', 'The server is busy processing other videos. Try again in a few minutes.'))
        }
        signal?.addEventListener('abort', entry.cancel, { once: true })
        waiting.push(entry)
        return undefined
      })
    },
  }
}

export const transcodeQueue = createTranscodeQueue({ concurrency: env.TRANSCODE_CONCURRENCY, maxWaiting: TRANSCODE_MAX_WAITING })

/**
 * Converts `input` into a new temporary MP4 (in its turn in the conversion queue), hands its path
 * to `use`, and deletes it afterwards, whatever happened: success, a failed conversion, a failure
 * in `use`, or the client going away. The caller deletes `input`.
 */
export async function withConvertedVideo(input, use, { signal, queue = transcodeQueue } = {}) {
  const output = path.join(storageService.tempDir, `${randomUUID()}.mp4`)
  try {
    await queue.run(() => transcode(input, output, { signal }), { signal })
    if (signal?.aborted) throw aborted()
    return await use(output)
  } finally {
    await removeQuietly(output)
  }
}

/**
 * Startup check: can ffmpeg and ffprobe run? Never throws. When either cannot, it logs an error,
 * and uploaded files get 503 PROCESSING_UNAVAILABLE until they can; recording still works.
 */
export async function checkMediaTools() {
  const results = await Promise.all([env.FFMPEG_PATH, env.FFPROBE_PATH].map(async (command) => {
    try {
      const version = (await runTool(command, ['-version'], { timeoutMs: 15_000 })).split('\n')[0].trim()
      return { command: path.basename(command), ok: true, version }
    } catch {
      return { command: path.basename(command), ok: false }
    }
  }))
  const missing = results.filter((result) => !result.ok).map((result) => result.command)
  if (missing.length) logger.error({ missing }, 'ffmpeg or ffprobe cannot run: uploaded video files will be refused (503) until they can. Recording in the browser still works.')
  else logger.info({ tools: results.map((result) => result.version) }, 'Video tools available')
  return missing.length === 0
}

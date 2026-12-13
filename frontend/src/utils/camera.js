/**
 * Phase 15: the camera on phones. Recordings made on a phone are portrait (9:16): the camera is
 * asked for 720×1280, and a camera that still answers in landscape is centre-cropped through a
 * canvas. Desktops ask for the camera exactly as before (DESKTOP_VIDEO).
 */

// A touch screen up to ~900 px wide (a phone held upright), or one at most 500 px tall (the same
// phone turned sideways, which is wider than 900 px on large phones). Tablets and laptops are not.
export const PHONE_QUERY = '(pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 500px)'
export const LANDSCAPE_QUERY = '(orientation: landscape)'
export const DESKTOP_VIDEO = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }

const RATIO = 9 / 16
const MAX_HEIGHT = 1280
const FACING_KEY = 'signpak:camera-facing'
const FACINGS = ['user', 'environment']

/** getUserMedia constraints: the desktop request as before, or portrait 9:16 on a phone. Never sound. */
export function cameraConstraints({ phone = false, facingMode = 'user' } = {}) {
  if (!phone) return { video: DESKTOP_VIDEO, audio: false }
  return { video: { facingMode, width: { ideal: 720 }, height: { ideal: 1280 }, aspectRatio: { ideal: RATIO } }, audio: false }
}

export const otherFacing = (facingMode) => (facingMode === 'environment' ? 'user' : 'environment')

/** The camera chosen earlier in this tab (front by default). */
export function readFacing() {
  try {
    const saved = sessionStorage.getItem(FACING_KEY)
    return FACINGS.includes(saved) ? saved : 'user'
  } catch {
    return 'user'
  }
}

export function saveFacing(facingMode) {
  try { sessionStorage.setItem(FACING_KEY, facingMode) } catch { /* private mode: not remembered */ }
}

/** How many cameras the device has (0 when the list can't be read). */
export async function countCameras(mediaDevices) {
  try {
    const devices = await mediaDevices.enumerateDevices()
    return devices.filter((device) => device.kind === 'videoinput').length
  } catch {
    return 0
  }
}

const even = (value) => Math.max(2, Math.floor(value / 2) * 2)

/**
 * The centred 9:16 part of a width × height picture (sx, sy, sw, sh) and the size to draw it at:
 * at most 1280 high, never larger than the source, with even sides (H.264 needs them).
 */
export function portraitCrop(width, height) {
  const tooWide = width / height > RATIO
  const sw = tooWide ? Math.round(height * RATIO) : width
  const sh = tooWide ? height : Math.round(width / RATIO)
  const outHeight = even(Math.min(MAX_HEIGHT, sh))
  return { sx: Math.round((width - sw) / 2), sy: Math.round((height - sh) / 2), sw, sh, width: even(outHeight * RATIO), height: outHeight }
}

/**
 * Draws a landscape camera stream onto a portrait canvas and returns the canvas's stream. The crop
 * follows the camera picture frame by frame (a phone turned mid-take still gives a 9:16 recording).
 * Nothing is mirrored: the saved recording shows what the camera saw. stop() ends the canvas and
 * the camera.
 */
export async function createPortraitStream(source, {
  createElement = (tag) => document.createElement(tag),
  fps = 30,
  schedule = (draw) => setTimeout(draw, 1000 / fps),
  cancel = clearTimeout,
} = {}) {
  const video = createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = source
  await new Promise((resolve) => {
    video.addEventListener('loadedmetadata', resolve, { once: true })
    setTimeout(resolve, 5000)
  })
  try { await video.play() } catch { /* autoplay refused: the size is still known once loaded */ }
  if (!video.videoWidth || !video.videoHeight) throw new Error('The camera picture could not be read.')

  const size = portraitCrop(video.videoWidth, video.videoHeight)
  const canvas = createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  let stopped = false
  let timer = null
  const draw = () => {
    if (stopped) return
    if (video.videoWidth && video.videoHeight) {
      const crop = portraitCrop(video.videoWidth, video.videoHeight)
      context.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height)
    }
    timer = schedule(draw)
  }
  const stream = canvas.captureStream(fps)
  timer = schedule(draw)
  return {
    stream,
    stop() {
      stopped = true
      cancel(timer)
      stream.getTracks().forEach((track) => track.stop())
      source.getTracks().forEach((track) => track.stop())
      video.pause?.()
      video.srcObject = null
    },
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CROP_RATIO, DESKTOP_VIDEO, PHONE_QUERY, applyMinimumZoom, cameraConstraints, countCameras, createPortraitStream, keptWidthPercent, needsPortraitCrop,
  otherFacing, portraitCrop, readFacing, saveFacing,
} from '../../src/utils/camera'

/** Phase 15: phone recording helpers (src/utils/camera.js). */
describe('camera helpers', () => {
  afterEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('FR13.4: on a desktop the camera request is exactly the one used before phone recording', () => {
    expect(cameraConstraints({ phone: false })).toEqual({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    })
    expect(cameraConstraints()).toEqual({ video: DESKTOP_VIDEO, audio: false })
  })

  // Phase 16 (A2, the owner's change): no forced portrait shape, so Chrome can't crop the sensor.
  it('A2: on a phone the camera is asked for its own picture (1280×720 ideal, resizeMode none, no aspect ratio), the chosen camera, and no sound', () => {
    expect(cameraConstraints({ phone: true, facingMode: 'environment' })).toEqual({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, resizeMode: { ideal: 'none' } },
      audio: false,
    })
    expect(cameraConstraints({ phone: true }).video.facingMode).toBe('user')
    expect('aspectRatio' in cameraConstraints({ phone: true }).video).toBe(false)
  })

  it('FR13.4: phone mode means a touch screen at most about 900 px wide, or a sideways phone', () => {
    expect(PHONE_QUERY).toBe('(pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 500px)')
  })

  // Phase 16 (A2, the owner's change): the fallback crop is 3:4 portrait, not 9:16.
  it.each([
    [1280, 720, { sx: 370, sy: 0, sw: 540, sh: 720, width: 540, height: 720 }],
    [640, 480, { sx: 140, sy: 0, sw: 360, sh: 480, width: 360, height: 480 }],
    [1920, 1080, { sx: 555, sy: 0, sw: 810, sh: 1080, width: 810, height: 1080 }],
    [2560, 1440, { sx: 740, sy: 0, sw: 1080, sh: 1440, width: 960, height: 1280 }],
    [720, 1600, { sx: 0, sy: 320, sw: 720, sh: 960, width: 720, height: 960 }],
  ])('A2: a %d×%d camera picture is centre-cropped to a portrait 3:4 recording', (width, height, expected) => {
    const crop = portraitCrop(width, height)
    expect(crop).toEqual(expected)
    expect(crop.height).toBeGreaterThan(crop.width)
    expect(crop.width % 2 + crop.height % 2).toBe(0)
    expect(crop.sw / crop.sh).toBeCloseTo(CROP_RATIO, 2)
  })

  it('A2: the 3:4 crop keeps 42% of a 16:9 picture\'s width (9:16 kept 32%) and 56% of a 4:3 one', () => {
    expect(keptWidthPercent(1280, 720)).toBe(42)
    expect(keptWidthPercent(1920, 1080)).toBe(42)
    expect(keptWidthPercent(640, 480)).toBe(56)
    expect(Math.round((720 * 9 / 16 / 1280) * 100)).toBe(32)
    expect(keptWidthPercent(0, 0)).toBe(100)
  })

  it('A2: only a picture that is landscape while the phone is upright is cropped', () => {
    expect(needsPortraitCrop({ width: 1280, height: 720 }, false)).toBe(true)
    expect(needsPortraitCrop({ width: 1280, height: 720 }, true)).toBe(false)
    expect(needsPortraitCrop({ width: 720, height: 1280 }, false)).toBe(false)
    expect(needsPortraitCrop({}, false)).toBe(false)
  })

  it('A2: a zoomed-in camera is set to its minimum zoom; one at its minimum, or without zoom, is left alone', async () => {
    const zoomed = { getCapabilities: () => ({ zoom: { min: 1, max: 8 } }), getSettings: () => ({ zoom: 2 }), applyConstraints: vi.fn(async () => {}) }
    expect(await applyMinimumZoom(zoomed)).toBe(1)
    expect(zoomed.applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 1 }] })
    const atMin = { getCapabilities: () => ({ zoom: { min: 1, max: 8 } }), getSettings: () => ({ zoom: 1 }), applyConstraints: vi.fn() }
    expect(await applyMinimumZoom(atMin)).toBe(null)
    expect(atMin.applyConstraints).not.toHaveBeenCalled()
    expect(await applyMinimumZoom({ getSettings: () => ({}) })).toBe(null)
    expect(await applyMinimumZoom(undefined)).toBe(null)
    const refuses = { getCapabilities: () => ({ zoom: { min: 0.5 } }), getSettings: () => ({ zoom: 1 }), applyConstraints: async () => { throw new Error('OverconstrainedError') } }
    expect(await applyMinimumZoom(refuses)).toBe(null)
  })

  it('FR13.4: the chosen camera is remembered for the session, and anything else reads as the front camera', () => {
    expect(readFacing()).toBe('user')
    saveFacing('environment')
    expect(sessionStorage.getItem('signpak:camera-facing')).toBe('environment')
    expect(readFacing()).toBe('environment')
    sessionStorage.setItem('signpak:camera-facing', 'sideways')
    expect(readFacing()).toBe('user')
    expect(otherFacing('user')).toBe('environment')
    expect(otherFacing('environment')).toBe('user')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(readFacing()).toBe('user')
    expect(() => saveFacing('user')).not.toThrow()
  })

  it('FR13.4: cameras are counted from the device list, and an unreadable list counts none', async () => {
    const devices = [{ kind: 'videoinput' }, { kind: 'audioinput' }, { kind: 'videoinput' }]
    expect(await countCameras({ enumerateDevices: async () => devices })).toBe(2)
    expect(await countCameras({ enumerateDevices: async () => { throw new Error('denied') } })).toBe(0)
    expect(await countCameras(undefined)).toBe(0)
  })

  it('FR13.4: a landscape camera is drawn through a canvas into a portrait stream, and stopping it stops the camera', async () => {
    const cameraTrack = { stop: vi.fn() }
    const source = { getVideoTracks: () => [cameraTrack], getTracks: () => [cameraTrack] }
    const outputTrack = { stop: vi.fn() }
    const output = { getVideoTracks: () => [outputTrack], getTracks: () => [outputTrack] }
    const drawImage = vi.fn()
    const canvas = { getContext: () => ({ drawImage }), captureStream: vi.fn(() => output), width: 0, height: 0 }
    const video = {
      videoWidth: 1280, videoHeight: 720, muted: false, playsInline: false, srcObject: null,
      play: vi.fn(async () => {}), pause: vi.fn(),
      addEventListener: (type, listener) => { if (type === 'loadedmetadata') queueMicrotask(listener) },
    }
    const timers = []
    const make = (tag) => (tag === 'canvas' ? canvas : video)
    const portrait = await createPortraitStream(source, {
      createElement: make, fps: 30, schedule: (fn) => { timers.push(fn); return timers.length }, cancel: vi.fn(),
    })

    expect(portrait.stream).toBe(output)
    expect(canvas.captureStream).toHaveBeenCalledWith(30)
    expect([canvas.width, canvas.height]).toEqual([540, 720])
    expect(video.muted && video.playsInline).toBe(true)
    expect(video.srcObject).toBe(source)
    timers.shift()()
    expect(drawImage).toHaveBeenCalledWith(video, 370, 0, 540, 720, 0, 0, 540, 720)
    // The picture is never mirrored: no negative width or scale.
    expect(drawImage.mock.calls[0].slice(1).every((value) => value >= 0)).toBe(true)

    portrait.stop()
    expect(outputTrack.stop).toHaveBeenCalled()
    expect(cameraTrack.stop).toHaveBeenCalled()
    expect(video.srcObject).toBe(null)
    const drawn = drawImage.mock.calls.length
    timers.forEach((fn) => fn())
    expect(drawImage.mock.calls.length).toBe(drawn)
  })

  it('FR13.4: by default the crop is redrawn about 30 times a second, and a camera picture that never arrives is refused', async () => {
    vi.useFakeTimers()
    try {
      const track = { stop: vi.fn() }
      const source = { getTracks: () => [track] }
      // A real <video> in jsdom never loads: after 5 s the crop gives up, so the caller records the camera as it is.
      const refused = createPortraitStream(source).then(() => 'made', (error) => error.message)
      await vi.advanceTimersByTimeAsync(5000)
      expect(await refused).toBe('The camera picture could not be read.')

      const drawImage = vi.fn()
      const output = { getTracks: () => [] }
      const canvas = { getContext: () => ({ drawImage }), captureStream: () => output }
      const video = { videoWidth: 640, videoHeight: 480, play: async () => {}, addEventListener: (type, listener) => queueMicrotask(listener) }
      const made = await createPortraitStream(source, { createElement: (tag) => (tag === 'canvas' ? canvas : video) })
      await vi.advanceTimersByTimeAsync(1000)
      expect(drawImage.mock.calls.length).toBeGreaterThanOrEqual(29)
      expect(drawImage.mock.calls.length).toBeLessThanOrEqual(31)
      made.stop()
      const drawn = drawImage.mock.calls.length
      await vi.advanceTimersByTimeAsync(1000)
      expect(drawImage.mock.calls.length).toBe(drawn)
      expect(track.stop).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

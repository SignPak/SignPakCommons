import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RecordingProvider from '../../src/context/RecordingProvider'
import { useRecorder } from '../../src/hooks/useRecorder'
import { createPortraitStream } from '../../src/utils/camera'

vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }))
vi.mock('../../src/utils/camera', async (importOriginal) => ({ ...(await importOriginal()), createPortraitStream: vi.fn() }))

/** Phase 15: the camera on phones (RecordingProvider + useRecorder). */
const events = []
function cameraStream(name, { width = 720, height = 1280 } = {}) {
  const track = {
    readyState: 'live',
    getSettings: () => ({ width, height }),
    stop: vi.fn(() => { track.readyState = 'ended'; events.push(`stop ${name}`) }),
    addEventListener: vi.fn(),
  }
  return { name, track, getVideoTracks: () => [track], getTracks: () => [track] }
}

class FakeRecorder {
  static isTypeSupported = () => true
  constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'video/webm' }
  start() { this.state = 'recording' }
  stop() { this.ondataavailable?.({ data: new Blob(['take']) }); this.state = 'inactive'; this.onstop?.() }
}

const wrapper = ({ children }) => <RecordingProvider>{children}</RecordingProvider>

describe('phone camera', () => {
  let getUserMedia
  let enumerateDevices
  let queue

  beforeEach(() => {
    events.length = 0
    queue = []
    getUserMedia = vi.fn(async (constraints) => {
      events.push(`request ${constraints.video.facingMode}`)
      return queue.shift()
    })
    enumerateDevices = vi.fn(async () => [{ kind: 'videoinput' }, { kind: 'audioinput' }])
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia, enumerateDevices }, configurable: true })
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    URL.createObjectURL = vi.fn(() => 'blob:take')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('FR13.4: a desktop asks for the camera exactly as before and records its stream as it comes', async () => {
    const stream = cameraStream('front', { width: 1280, height: 720 })
    queue.push(stream)
    const { result } = renderHook(() => useRecorder('video-1'), { wrapper })
    await act(async () => { await result.current.prepare() })
    expect(getUserMedia).toHaveBeenCalledWith({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false })
    expect(createPortraitStream).not.toHaveBeenCalled()
    expect(result.current.stream).toBe(stream)
  })

  it('FR13.4/A2: on a phone a portrait camera is recorded as it comes, and a landscape one through the 3:4 crop', async () => {
    const upright = cameraStream('upright')
    queue.push(upright)
    const { result } = renderHook(() => useRecorder('video-1'), { wrapper })
    await act(async () => { await result.current.prepare({ phone: true }) })
    expect(getUserMedia).toHaveBeenLastCalledWith({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, resizeMode: { ideal: 'none' } },
      audio: false,
    })
    expect(result.current.stream).toBe(upright)
    expect(createPortraitStream).not.toHaveBeenCalled()
    act(() => result.current.closeCamera())
    expect(upright.track.stop).toHaveBeenCalled()
    expect(result.current.stream).toBe(null)

    const wide = cameraStream('wide', { width: 1280, height: 720 })
    const cropped = { getVideoTracks: () => [{ readyState: 'live' }], getTracks: () => [] }
    const stopCrop = vi.fn(() => wide.track.stop())
    createPortraitStream.mockResolvedValueOnce({ stream: cropped, stop: stopCrop })
    queue.push(wide)
    await act(async () => { await result.current.prepare({ phone: true }) })
    expect(createPortraitStream).toHaveBeenCalledWith(wide)
    expect(result.current.stream).toBe(cropped)

    // What is recorded is the cropped stream, never the landscape camera.
    await act(async () => { await result.current.start() })
    expect(result.current.status).toBe('recording')
    act(() => result.current.stop())
    expect(result.current.recording?.blob).toBeTruthy()
    // Phase 16 (B4, the owner's change): the camera stays on after a take, for the next sign;
    // closing the camera stops the crop and the camera itself.
    expect(stopCrop).not.toHaveBeenCalled()
    expect(result.current.stream).toBe(cropped)
    act(() => result.current.closeCamera())
    expect(stopCrop).toHaveBeenCalled()
    expect(wide.track.stop).toHaveBeenCalled()
  })

  it('FR13.4: switching camera stops the old camera before asking for the other one, and the choice lasts the session', async () => {
    const front = cameraStream('front')
    const back = cameraStream('back')
    queue.push(front, back)
    const { result } = renderHook(() => useRecorder('video-1'), { wrapper })
    expect(result.current.facingMode).toBe('user')
    await act(async () => { await result.current.prepare({ phone: true }) })
    await act(async () => { expect(await result.current.switchCamera()).toBe(true) })

    expect(events).toEqual(['request user', 'stop front', 'request environment'])
    expect(result.current.facingMode).toBe('environment')
    expect(result.current.stream).toBe(back)
    expect(sessionStorage.getItem('signpak:camera-facing')).toBe('environment')

    // The recording uses the camera switched to.
    await act(async () => { await result.current.start() })
    expect(result.current.status).toBe('recording')
    // No switching mid-take.
    await act(async () => { expect(await result.current.switchCamera()).toBe(false) })
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    act(() => result.current.stop())
  })

  it('FR13.4: a remembered back camera is the one asked for next time in this session', async () => {
    sessionStorage.setItem('signpak:camera-facing', 'environment')
    queue.push(cameraStream('back'))
    const { result } = renderHook(() => useRecorder('video-1'), { wrapper })
    expect(result.current.facingMode).toBe('environment')
    await act(async () => { await result.current.prepare({ phone: true }) })
    expect(getUserMedia.mock.calls[0][0].video.facingMode).toBe('environment')
  })

  it('FR13.4: the cameras are counted once the camera is allowed, and a failed switch says why', async () => {
    enumerateDevices.mockResolvedValue([{ kind: 'videoinput' }, { kind: 'videoinput' }])
    queue.push(cameraStream('front'))
    const { result } = renderHook(() => useRecorder('video-1'), { wrapper })
    expect(result.current.cameraCount).toBe(0)
    await act(async () => { await result.current.prepare({ phone: true }) })
    expect(result.current.cameraCount).toBe(2)

    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('busy'), { name: 'NotReadableError' }))
    await act(async () => { expect(await result.current.switchCamera()).toBe(false) })
    expect(result.current.error).toMatch(/being used by another app/)
    expect(result.current.status).toBe('idle')
  })
})

describe('Phase 16 (A2): framing on a phone', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks() })

  it('A2: a zoomed camera is set to its widest before it is used, and a sideways phone is not cropped', async () => {
    const applyConstraints = vi.fn(async () => {})
    const track = {
      readyState: 'live', stop: vi.fn(), addEventListener: vi.fn(), applyConstraints,
      getSettings: () => ({ width: 1280, height: 720, zoom: 2 }), getCapabilities: () => ({ zoom: { min: 1, max: 5 } }),
    }
    const stream = { getVideoTracks: () => [track], getTracks: () => [track] }
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn(async () => stream), enumerateDevices: async () => [] }, configurable: true })
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(orientation: landscape)', addEventListener() {}, removeEventListener() {} }))
    const { result } = renderHook(() => useRecorder('video-1'), { wrapper })
    await act(async () => { await result.current.prepare({ phone: true }) })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 1 }] })
    expect(createPortraitStream).not.toHaveBeenCalled()
    expect(result.current.stream).toBe(stream)
    expect(result.current.cameraInfo).toEqual({ track, cropped: false, keptWidth: 100 })
  })
})

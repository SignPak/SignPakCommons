import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RecorderPanel from '../../src/components/RecorderPanel'
import { useRecorder } from '../../src/hooks/useRecorder'
import { PHONE_QUERY } from '../../src/utils/camera'
import { fakeMatchMedia } from '../support/media'

vi.mock('../../src/hooks/useRecorder', () => ({ useRecorder: vi.fn() }))

/** Phase 15: recording on a phone (RecorderPanel in phone mode). */
const LANDSCAPE = '(orientation: landscape)'
const recorder = {
  recording: null, status: 'idle', error: '', notice: '', elapsed: 0, stream: null,
  facingMode: 'user', cameraCount: 1,
  prepare: vi.fn(), start: vi.fn(), stop: vi.fn(), discard: vi.fn(), switchCamera: vi.fn(), closeCamera: vi.fn(),
}
let media

function renderPanel(overrides = {}) {
  useRecorder.mockReturnValue({ ...recorder, ...overrides })
  const view = render(<RecorderPanel video={{ id: 'video-1' }} baseRef={{ current: null }} onSaveAndEdit={vi.fn()} allowFileUpload />)
  return { ...view, update: (next) => { useRecorder.mockReturnValue({ ...recorder, ...overrides, ...next }); view.rerender(<RecorderPanel video={{ id: 'video-1' }} baseRef={{ current: null }} onSaveAndEdit={vi.fn()} allowFileUpload />) } }
}

const panel = () => document.querySelector('.recorder')
const live = () => screen.getByLabelText('Live camera preview')

async function openCamera(overrides = {}) {
  const view = renderPanel({ stream: { id: 'camera' }, ...overrides })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /start recording/i })) })
  return view
}

describe('RecorderPanel on a phone', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    media = fakeMatchMedia({ [PHONE_QUERY]: true, [LANDSCAPE]: false })
    vi.stubGlobal('matchMedia', media.matchMedia)
    recorder.prepare.mockResolvedValue(true)
    recorder.start.mockResolvedValue(true)
    recorder.switchCamera.mockResolvedValue(true)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete navigator.wakeLock
  })

  it('FR13.4: Start recording opens the full-screen camera first; Record then counts down and starts', async () => {
    vi.useFakeTimers()
    await openCamera()
    expect(recorder.prepare).toHaveBeenCalledWith({ phone: true })
    expect(panel().classList.contains('is-camera-view')).toBe(true)
    expect(document.documentElement.classList.contains('camera-view-open')).toBe(true)
    expect(recorder.start).not.toHaveBeenCalled()
    expect(screen.queryByText('Get ready')).toBe(null)
    // The rest of the panel is not under the full-screen camera, so each control is there once.
    expect(screen.queryByRole('button', { name: /upload a video file/i })).toBe(null)

    fireEvent.click(screen.getByRole('button', { name: 'Record' }))
    expect(screen.getByText('Get ready')).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(recorder.start).toHaveBeenCalledTimes(1)
  })

  it('FR13.4: a sideways phone shows "Turn your phone upright to record", disables Record and pauses the countdown', async () => {
    vi.useFakeTimers()
    await openCamera()
    fireEvent.click(screen.getByRole('button', { name: 'Record' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(screen.getByText('2')).toBeTruthy()

    act(() => media.set(LANDSCAPE, true))
    const message = screen.getByText('Turn your phone upright to record')
    expect(message.getAttribute('role')).toBe('status')
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(recorder.start).not.toHaveBeenCalled()
    expect(screen.getByText('2')).toBeTruthy()

    act(() => media.set(LANDSCAPE, false))
    expect(screen.queryByText('Turn your phone upright to record')).toBe(null)
    // A full second again before the count goes on.
    await act(async () => { await vi.advanceTimersByTimeAsync(1100) })
    expect(screen.getByText('2')).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(recorder.start).toHaveBeenCalledTimes(1)
  })

  it('FR13.4: sideways, the Record button is disabled and says why, before and inside the camera view', async () => {
    media.set(LANDSCAPE, true)
    const view = renderPanel({ stream: { id: 'camera' } })
    const start = screen.getByRole('button', { name: /start recording/i })
    expect(start.disabled).toBe(true)
    expect(document.getElementById(start.getAttribute('aria-describedby')).textContent).toBe('Turn your phone upright to record')

    act(() => media.set(LANDSCAPE, false))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /start recording/i })) })
    act(() => media.set(LANDSCAPE, true))
    view.update({})
    const record = screen.getByRole('button', { name: 'Record' })
    expect(record.disabled).toBe(true)
    expect(document.getElementById(record.getAttribute('aria-describedby')).textContent).toBe('Turn your phone upright to record')
  })

  it('FR13.4: Switch camera is hidden with one camera, and with two it switches before recording and between takes', async () => {
    const one = await openCamera({ cameraCount: 1 })
    expect(screen.queryByRole('button', { name: 'Switch camera' })).toBe(null)
    one.unmount()

    const two = await openCamera({ cameraCount: 2 })
    const button = screen.getByRole('button', { name: 'Switch camera' })
    expect(button.disabled).toBe(false)
    await act(async () => { fireEvent.click(button) })
    expect(recorder.switchCamera).toHaveBeenCalledTimes(1)

    two.update({ status: 'recording' })
    const during = screen.getByRole('button', { name: 'Switch camera' })
    expect(during.disabled).toBe(true)
    expect(document.getElementById(during.getAttribute('aria-describedby')).textContent).toBe('You can switch cameras before you record or between takes.')
  })

  it('FR13.4: the front camera preview is mirrored and the back camera preview is not', async () => {
    const view = await openCamera({ facingMode: 'user' })
    expect(live().classList.contains('is-rear')).toBe(false)
    view.update({ facingMode: 'environment' })
    expect(live().classList.contains('is-rear')).toBe(true)
  })

  it('FR13.4: the example video in the corner can be hidden and shown again', async () => {
    await openCamera()
    const toggle = screen.getByRole('button', { name: 'Hide example' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toggle)
    expect(panel().classList.contains('is-example-hidden')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Show example' }))
    expect(panel().classList.contains('is-example-hidden')).toBe(false)
  })

  // Phase 16 (B4, the owner's change): the lock is held while the camera view is open, not only while recording.
  it('FR13.4/B4: the screen is kept awake while the camera view is open, recording or not', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ released: false, release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    const view = await openCamera()
    expect(request).toHaveBeenCalledWith('screen')
    expect(release).not.toHaveBeenCalled()
    await act(async () => view.update({ status: 'recording' }))
    expect(release).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Stop recording' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }))
    expect(recorder.stop).toHaveBeenCalled()
  })

  it('FR13.4: closing the camera releases it and leaves the full-screen view', async () => {
    await openCamera()
    fireEvent.click(screen.getByRole('button', { name: 'Close camera' }))
    expect(recorder.closeCamera).toHaveBeenCalled()
    expect(panel().classList.contains('is-camera-view')).toBe(false)
    expect(document.documentElement.classList.contains('camera-view-open')).toBe(false)
  })

  it('FR13.4: a desktop keeps the old flow: no full-screen view, no Switch camera and no upright message', async () => {
    vi.useFakeTimers()
    media.set(PHONE_QUERY, false)
    media.set(LANDSCAPE, true)
    renderPanel({ stream: { id: 'camera' }, cameraCount: 2 })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /start recording/i })) })
    expect(recorder.prepare).toHaveBeenCalledWith()
    expect(panel().classList.contains('is-camera-view')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Switch camera' })).toBe(null)
    expect(screen.queryByText('Turn your phone upright to record')).toBe(null)
    expect(live().classList.contains('is-rear')).toBe(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(recorder.start).toHaveBeenCalledTimes(1)
  })

  describe('Phase 16', () => {
    const take = { url: 'blob:take', duration: 4, blob: new Blob(['t']), edit: { start: 0, end: 4, mirrored: false } }
    const show = (overrides = {}, props = {}) => {
      useRecorder.mockReturnValue({ ...recorder, ...overrides })
      return render(<RecorderPanel video={{ id: 'video-1' }} baseRef={{ current: null }} allowFileUpload {...props} />)
    }

    it('B1: on a phone the take is reviewed inside the full-screen view, with Submit & next under the thumb', async () => {
      vi.useFakeTimers()
      const onSubmit = vi.fn()
      show({ stream: { id: 'camera' }, recording: take, cameraViewOpen: true, setCameraViewOpen: vi.fn() }, { onSubmit })
      expect(panel().classList.contains('is-camera-view')).toBe(true)
      expect(panel().classList.contains('is-reviewing')).toBe(true)
      const bar = document.querySelector('.phone-camera-bar')
      expect(screen.getByLabelText('Your recording')).toBeTruthy()
      expect(bar.contains(screen.getByRole('button', { name: /Submit & next/ }))).toBe(true)
      expect(bar.contains(screen.getByRole('button', { name: 'Trim' }))).toBe(true)
      expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /Submit & next/ }))
      expect(onSubmit).toHaveBeenCalledOnce()

      // Retake records again straight away: the countdown starts in the same view.
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retake' })) })
      expect(recorder.discard).toHaveBeenCalledOnce()
      expect(screen.getByText('Get ready')).toBeTruthy()
    })

    it('B3: the next sign opens with the full-screen view still open and Record ready', () => {
      show({ stream: { id: 'camera' }, cameraViewOpen: true, setCameraViewOpen: vi.fn() })
      expect(panel().classList.contains('is-camera-view')).toBe(true)
      expect(screen.getByRole('button', { name: 'Record' })).toBe(document.activeElement)
      expect(recorder.prepare).not.toHaveBeenCalled()
    })

    it('B5: opened from "Start recording", a phone opens the camera view by itself', async () => {
      const setCameraViewOpen = vi.fn()
      await act(async () => { show({ cameraViewOpen: false, setCameraViewOpen }, { autoOpen: true }) })
      expect(recorder.prepare).toHaveBeenCalledWith({ phone: true })
      expect(setCameraViewOpen).toHaveBeenCalledWith(true)
    })

    it('B5: opened from "Start recording", a desktop shows the recorder with Start recording focused', async () => {
      media.set(PHONE_QUERY, false)
      const scrollIntoView = vi.fn()
      Element.prototype.scrollIntoView = scrollIntoView
      await act(async () => { show({}, { autoOpen: true }) })
      expect(recorder.prepare).not.toHaveBeenCalled()
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
      expect(screen.getByRole('button', { name: /Start recording/ })).toBe(document.activeElement)
      delete Element.prototype.scrollIntoView
    })

    it('C9.1: on a phone, under the example: Start recording and Upload a video file, without the old heading and paragraph', () => {
      show()
      expect(screen.getByRole('button', { name: /Start recording/ }).classList.contains('btn-dark')).toBe(true)
      expect(screen.getByRole('button', { name: 'Upload a video file' })).toBeTruthy()
      expect(screen.queryByText(/Record\s*yourself/)).toBeNull()
      expect(screen.queryByText(/Watch the example/)).toBeNull()
    })
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_FILE_UPLOAD_BYTES, MAX_RECORDING_BYTES, formatMegabytes, submissionLimitProblem } from '../../src/utils/limits'
import { readVideoFile } from '../../src/utils/videoFile'

/**
 * Phase 14: what the browser reads from a chosen video file before uploading it. jsdom cannot
 * decode video, so the <video> element is a stand-in that fires the event each case needs.
 */

let element
const realCreate = document.createElement.bind(document)

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:chosen')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(document, 'createElement').mockImplementation((tag) => {
    if (tag !== 'video') return realCreate(tag)
    element = realCreate('video')
    Object.defineProperty(element, 'src', { set(value) { element.dataset.src = value }, get() { return element.dataset.src }, configurable: true })
    element.load = vi.fn()
    return element
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const loaded = ({ duration, videoWidth }) => {
  Object.defineProperty(element, 'duration', { value: duration, configurable: true })
  Object.defineProperty(element, 'videoWidth', { value: videoWidth, configurable: true })
  element.onloadedmetadata()
}

describe('reading a chosen video file', () => {
  const file = new File(['v'], 'clip.mp4', { type: 'video/mp4' })

  it('FR13.8: a playable file gives its length; the object URL is released afterwards', async () => {
    const reading = readVideoFile(file)
    expect(element.dataset.src).toBe('blob:chosen')
    expect(element.preload).toBe('metadata')
    loaded({ duration: 42.5, videoWidth: 1080 })
    await expect(reading).resolves.toEqual({ duration: 42.5, previewable: true })
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:chosen')
  })

  it('FR13.8: a file the browser cannot play, or plays without a picture, is not previewable', async () => {
    const failing = readVideoFile(file)
    element.onerror()
    await expect(failing).resolves.toEqual({ duration: null, previewable: false })

    const soundOnly = readVideoFile(file)
    loaded({ duration: 3, videoWidth: 0 })
    await expect(soundOnly).resolves.toEqual({ duration: 3, previewable: false })

    const unknownLength = readVideoFile(file)
    loaded({ duration: Infinity, videoWidth: 640 })
    await expect(unknownLength).resolves.toEqual({ duration: null, previewable: true })
  })

  it('FR13.8: a file that never loads gives up after the time limit, as not previewable', async () => {
    vi.useFakeTimers()
    const reading = readVideoFile(file, { timeoutMs: 500 })
    vi.advanceTimersByTime(500)
    await expect(reading).resolves.toEqual({ duration: null, previewable: false })
    expect(URL.revokeObjectURL).toHaveBeenCalled()
  })
})

describe('submission limits for a take', () => {
  it('FR13.7: a recording keeps the recording limits; an uploaded file has its own size limit and the 10-minute length', () => {
    expect(submissionLimitProblem({ blob: { size: MAX_RECORDING_BYTES + 1 }, duration: 5 })).toMatch(/Record this video again/)
    expect(submissionLimitProblem({ source: 'upload', blob: { size: MAX_RECORDING_BYTES + 1 }, duration: 5 })).toBe('')
    expect(submissionLimitProblem({ source: 'upload', blob: { size: MAX_FILE_UPLOAD_BYTES + 1 }, duration: 5 })).toMatch(/300 MB limit/)
    expect(submissionLimitProblem({ source: 'upload', blob: { size: 10 }, duration: 700 })).toMatch(/at most 10 minutes/)
    expect(submissionLimitProblem({ source: 'upload', blob: { size: 10 }, duration: null })).toBe('')
    expect(formatMegabytes(1)).toBe('1 MB')
  })
})

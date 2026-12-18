import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RecorderPanel from '../../src/components/RecorderPanel'
import RecordingEditor from '../../src/pages/RecordingEditor'
import { useRecorder } from '../../src/hooks/useRecorder'
import { LARGE_FILE_BYTES, MAX_FILE_UPLOAD_BYTES, MAX_RECORDING_SECONDS, videoFileProblem, videoLengthProblem } from '../../src/utils/limits'
import { timeLeftText, uploadStatusText } from '../../src/utils/uploadStatus'
import { readVideoFile } from '../../src/utils/videoFile'

/**
 * Phase 14: a contributor uploads a video file instead of recording. The file is checked in the
 * browser (type, size, length), then opens in the same editor as a camera recording: muted, with
 * the note that sound is removed, and Submit waits for the "I recorded it myself" tick box.
 */

const { recordings, saveUpload, updateEdit, removeRecording, enqueue, navigate } = vi.hoisted(() => ({
  recordings: {},
  saveUpload: vi.fn(),
  updateEdit: vi.fn(),
  removeRecording: vi.fn(),
  enqueue: vi.fn(),
  navigate: vi.fn(),
}))

vi.mock('../../src/hooks/useRecorder', () => ({ useRecorder: vi.fn() }))
vi.mock('../../src/utils/videoFile', () => ({ readVideoFile: vi.fn() }))
vi.mock('../../src/context/RecordingContext', () => ({ useRecordings: () => ({ recordings, saveUpload, updateEdit, removeRecording }) }))
vi.mock('../../src/context/UploadQueueContext', () => ({ useUploadQueue: () => ({ isFull: false, hasRoomFor: () => true, enqueue }) }))
vi.mock('../../src/context/LibraryContext', () => ({
  useLibrary: () => ({ publishedVideos: [{ id: '0123456789abcdef01234567', title: 'Thank you', width: 1280, height: 720 }] }),
}))
vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => navigate }))

const VIDEO_ID = '0123456789abcdef01234567'
const recorder = { recording: null, status: 'idle', error: '', notice: '', elapsed: 0, stream: null, prepare: vi.fn(), start: vi.fn(), stop: vi.fn(), discard: vi.fn(), saveUpload }
const file = (name, type, size = 1000) => {
  const value = new File(['x'], name, { type })
  Object.defineProperty(value, 'size', { value: size })
  return value
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const key of Object.keys(recordings)) delete recordings[key]
  useRecorder.mockReturnValue(recorder)
  readVideoFile.mockResolvedValue({ duration: 12.34, previewable: true })
  enqueue.mockReturnValue({ ok: true })
  globalThis.URL.createObjectURL ??= () => 'blob:test'
  globalThis.URL.revokeObjectURL ??= () => {}
})
afterEach(() => cleanup())

function renderPanel(props = {}) {
  const onSaveAndEdit = vi.fn()
  render(<RecorderPanel video={{ id: VIDEO_ID }} baseRef={{ current: null }} onSaveAndEdit={onSaveAndEdit} allowFileUpload {...props} />)
  return { onSaveAndEdit }
}
const choose = async (chosen) => {
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Video file to upload'), { target: { files: [chosen] } })
  })
}

describe('choosing a video file on the player page', () => {
  it('FR13.8: next to recording there is “Upload a video file”, which opens a picker for MP4, MOV and WebM', () => {
    renderPanel()
    const button = screen.getByRole('button', { name: 'Upload a video file' })
    expect(button.disabled).toBe(false)
    const input = screen.getByLabelText('Video file to upload')
    expect(input.getAttribute('type')).toBe('file')
    expect(input.getAttribute('accept')).toBe('video/mp4,video/quicktime,video/webm,video/*')
    expect(document.getElementById(button.getAttribute('aria-describedby')).textContent).toMatch(/MP4, MOV or WebM video, up to 300 MB and 10 minutes\. Sound is removed\./)
    const click = vi.spyOn(input, 'click')
    fireEvent.click(button)
    expect(click).toHaveBeenCalledOnce()
  })

  it('FR13.8: the upload entry is not offered without allowFileUpload (admins), and is disabled while recording', () => {
    renderPanel({ allowFileUpload: false })
    expect(screen.queryByRole('button', { name: 'Upload a video file' })).toBeNull()
    cleanup()
    useRecorder.mockReturnValue({ ...recorder, status: 'recording' })
    renderPanel()
    expect(screen.getByRole('button', { name: 'Upload a video file' }).disabled).toBe(true)
  })

  // Phase 16 (B6, the owner's change): reviewed in place instead of opening the editor page.
  it('FR13.8/B6: a good file is read and kept, and reviewed in place without opening the editor page', async () => {
    renderPanel()
    const chosen = file('IMG_0042.MOV', 'video/quicktime', 40 * 1024 * 1024)
    await choose(chosen)
    expect(readVideoFile).toHaveBeenCalledWith(chosen)
    expect(saveUpload).toHaveBeenCalledWith(VIDEO_ID, { file: chosen, duration: 12.34, previewable: true })
    expect(navigate).not.toHaveBeenCalled()
  })

  it('FR13.7: a file of the wrong type, over the size limit or longer than 10 minutes is refused with a clear message', async () => {
    const { onSaveAndEdit } = renderPanel()
    await choose(file('photo.heic', 'image/heic'))
    expect(screen.getByText('Choose an MP4, MOV or WebM video file.')).toBeTruthy()

    await choose(file('long.mp4', 'video/mp4', MAX_FILE_UPLOAD_BYTES + 1))
    expect(screen.getByText(/This file is 301 MB\. Video files can be at most 300 MB\./)).toBeTruthy()

    readVideoFile.mockResolvedValue({ duration: MAX_RECORDING_SECONDS + 60, previewable: true })
    await choose(file('lecture.mp4', 'video/mp4'))
    expect(screen.getByText(/This video is 11 minutes long\. Videos can be at most 10 minutes\./)).toBeTruthy()

    expect(saveUpload).not.toHaveBeenCalled()
    expect(onSaveAndEdit).not.toHaveBeenCalled()
  })

  it('FR13.7: the browser checks accept .mov files with an unusual type, and refuse empty files', () => {
    expect(videoFileProblem(file('clip.mov', ''))).toBe('')
    expect(videoFileProblem(file('clip.MOV', 'application/octet-stream'))).toBe('')
    expect(videoFileProblem(file('clip.webm', 'video/webm'))).toBe('')
    expect(videoFileProblem(file('song.mp3', 'audio/mpeg'))).toMatch(/MP4, MOV or WebM/)
    expect(videoFileProblem(file('clip.mp4', 'video/mp4', 0))).toMatch(/empty/)
    expect(videoLengthProblem(null)).toBe('')
    expect(videoLengthProblem(600.4)).toBe('')
    expect(videoLengthProblem(601)).toMatch(/at most 10 minutes/)
  })
})

describe('the editor for an uploaded file', () => {
  const upload = (overrides = {}) => ({
    blob: file('clip.mp4', 'video/mp4', 2_000_000), duration: 8, mimeType: 'video/mp4', url: 'blob:clip', source: 'upload', previewable: true,
    edit: { start: 0, end: 8, mirrored: false }, ...overrides,
  })
  const renderEditor = (take) => {
    recordings[VIDEO_ID] = take
    return render(<MemoryRouter initialEntries={[`/watch/edit?v=${VIDEO_ID}`]}><RecordingEditor /></MemoryRouter>)
  }

  it('FR13.8: the same editor (trim, mirror) opens for a file; the preview is muted and says sound is removed', () => {
    renderEditor(upload())
    const preview = screen.getByLabelText('Preview of your video')
    expect(preview.muted).toBe(true)
    expect(screen.getByText('Sound is removed when you upload.')).toBeTruthy()
    expect(screen.getByLabelText('Trim start')).toBeTruthy()
    expect(screen.getByLabelText('Mirror video')).toBeTruthy()
    expect(screen.getByText('Edit your video')).toBeTruthy()
  })

  it('QA-20: the sound note is below the black preview, not on it, and is not shown when there is no preview', () => {
    const { unmount } = renderEditor(upload())
    const note = screen.getByText('Sound is removed when you upload.')
    expect(note.closest('.editor-stage')).toBeNull()
    expect(document.querySelector('.editor-stage').compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    unmount()
    renderEditor(upload({ previewable: false, duration: null, edit: { start: 0, end: null, mirrored: false } }))
    expect(screen.queryByText('Sound is removed when you upload.')).toBeNull()
  })

  it('FR13.8: Submit stays disabled until “I recorded it myself” is ticked, and says why next to it', () => {
    renderEditor(upload())
    const submit = screen.getByRole('button', { name: /Submit video/ })
    expect(submit.disabled).toBe(true)
    const reason = document.getElementById(submit.getAttribute('aria-describedby'))
    expect(reason.textContent).toBe('Tick the box above to confirm this video shows you signing and that you recorded it yourself.')

    fireEvent.click(screen.getByLabelText('This video shows me signing, and I recorded it myself.'))
    expect(submit.disabled).toBe(false)
    expect(submit.getAttribute('aria-describedby')).toBeNull()

    // Phase 16 (B2): no "Yes, submit" step; the take is held for Undo instead.
    fireEvent.click(submit)
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ id: VIDEO_ID }), expect.objectContaining({ source: 'upload', selfRecorded: true }), { holdMs: 5000 })
    expect(removeRecording).toHaveBeenCalledWith(VIDEO_ID)
  })

  it('FR13.8: a camera recording has no tick box, plays with its sound, and is submitted as before', () => {
    renderEditor(upload({ source: undefined, previewable: undefined, blob: new Blob(['r'], { type: 'video/webm' }) }))
    expect(screen.queryByLabelText('This video shows me signing, and I recorded it myself.')).toBeNull()
    expect(screen.queryByText('Sound is removed when you upload.')).toBeNull()
    expect(screen.getByLabelText('Preview of your recording').muted).toBe(false)
    const submit = screen.getByRole('button', { name: /Submit recording/ })
    expect(submit.disabled).toBe(false)
    fireEvent.click(submit)
    expect(enqueue).toHaveBeenCalledWith(expect.anything(), expect.not.objectContaining({ selfRecorded: expect.anything() }), { holdMs: 5000 })
  })

  it('FR13.8: when the browser cannot preview the file, the editor says so and allows submitting it untrimmed', () => {
    renderEditor(upload({ previewable: false, duration: null, edit: { start: 0, end: null, mirrored: false } }))
    expect(screen.getByText(/Your browser can't play this file, so it can't be previewed or trimmed here\. You can still submit it whole/)).toBeTruthy()
    expect(screen.queryByLabelText('Trim start')).toBeNull()
    fireEvent.click(screen.getByLabelText('This video shows me signing, and I recorded it myself.'))
    expect(screen.getByRole('button', { name: /Submit video/ }).disabled).toBe(false)
  })

  it('FR13.8: a file that fails to play after loading switches to the same untrimmed fallback', () => {
    renderEditor(upload())
    fireEvent.error(screen.getByLabelText('Preview of your video'))
    expect(screen.getByText(/can't be previewed or trimmed here/)).toBeTruthy()
  })

  it('FR13.8: a large file suggests Wi-Fi before it is submitted', () => {
    renderEditor(upload({ blob: file('big.mp4', 'video/mp4', 120 * 1024 * 1024) }))
    expect(screen.getByText(/This file is 120 MB\. Wi-Fi is best/)).toBeTruthy()
    cleanup()
    renderEditor(upload())
    expect(screen.queryByText(/Wi-Fi is best/)).toBeNull()
  })
})

describe('upload progress wording', () => {
  it('FR13.8: “Uploading… n%”, then “Processing on the server…”, with the time left for large files', () => {
    expect(uploadStatusText({ status: 'waiting' })).toBe('Waiting to upload')
    expect(uploadStatusText({ status: 'uploading', progress: 0.42 })).toBe('Uploading… 42%')
    expect(uploadStatusText({ status: 'processing', progress: 1 })).toBe('Processing on the server…')
    expect(uploadStatusText({ status: 'failed' })).toBe('Upload failed')

    const startedAt = 1_000_000
    const large = { status: 'uploading', size: LARGE_FILE_BYTES * 2, startedAt }
    expect(timeLeftText({ ...large, progress: 0.01 }, startedAt + 10_000)).toBe('Working out the time left…')
    expect(timeLeftText({ ...large, progress: 0.25 }, startedAt + 60_000)).toBe('About 3 minutes left')
    expect(timeLeftText({ ...large, progress: 0.9 }, startedAt + 60_000)).toBe('Less than a minute left')
    expect(timeLeftText({ ...large, size: 1000, progress: 0.25 }, startedAt + 60_000)).toBe('')
    expect(timeLeftText({ ...large, status: 'processing', progress: 1 }, startedAt + 60_000)).toBe('')
  })
})

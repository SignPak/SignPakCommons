import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminVideos from '../../src/pages/admin/AdminVideos'

/**
 * Phase 13: the admin upload forms. An admin chose a file, kept "Remove sound" ticked (the
 * default) and found "Upload video" and the auto-poster checkbox disabled, with one line of small
 * text under the button as the only hint that "Apply changes" had to be clicked first. Here the
 * real VideoPrep runs; only ffmpeg (processVideo), the frame grab (inspectVideoFile), the library
 * and the API are replaced.
 */

const { addVideo, useLibrary, processVideo, inspectVideoFile, demoApi } = vi.hoisted(() => ({
  addVideo: vi.fn(),
  useLibrary: vi.fn(),
  processVideo: vi.fn(),
  inspectVideoFile: vi.fn(),
  demoApi: { get: vi.fn(), upload: vi.fn(), remove: vi.fn() },
}))

vi.mock('../../src/context/LibraryContext', () => ({ useLibrary }))
vi.mock('../../src/utils/processVideo', () => ({ processVideo }))
vi.mock('../../src/utils/media', async (importOriginal) => ({ ...(await importOriginal()), inspectVideoFile }))
vi.mock('../../src/services/api', () => ({ api: { demoVideo: demoApi } }))

const ORIGINAL = new File(['original video'], 'hello-there.mp4', { type: 'video/mp4' })
const PROCESSED = new File(['processed video'], 'hello-there.mp4', { type: 'video/mp4' })
const PROCESSED_FRAME = 'data:image/jpeg;base64,processed-frame'
const ORIGINAL_FRAME = 'data:image/jpeg;base64,original-frame'
const PROCESSING_FAILED = /could not process the video/
const POSTER_IMAGE = () => new File(['p'], 'poster.png', { type: 'image/png' })

const baseForm = () => screen.getByRole('form', { name: 'Add a base video' })
const demoForm = () => screen.getByRole('form', { name: 'Demo page video' })
const autoFrameIn = (form) => within(form).getByRole('checkbox', { name: /auto-generated frame/i })
/** The text of every element a control's aria-describedby points at. */
const reasonOf = (element) => (element.getAttribute('aria-describedby') || '')
  .split(/\s+/).filter(Boolean)
  .map((id) => document.getElementById(id)?.textContent || '')
  .join(' ')

function chooseFile(form, file = ORIGINAL) {
  const input = within(form).getByText('Choose a video').closest('label').querySelector('input')
  fireEvent.change(input, { target: { files: [file] } })
}

async function renderPage() {
  useLibrary.mockReturnValue({ videos: [], categories: [{ id: 'c1', label: 'Greetings', tone: 'blue' }], addVideo, editVideo: vi.fn() })
  render(<AdminVideos />)
  await screen.findByText(/No demo video is set/)
}

beforeEach(() => {
  vi.clearAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:local/video')
  URL.revokeObjectURL = vi.fn()
  demoApi.get.mockResolvedValue(null)
  processVideo.mockResolvedValue(PROCESSED)
  inspectVideoFile.mockImplementation(async (file) => ({ durationSec: 3, width: 640, height: 360, poster: file === PROCESSED ? PROCESSED_FRAME : ORIGINAL_FRAME }))
  addVideo.mockResolvedValue({})
  demoApi.upload.mockResolvedValue({ id: 'd1', title: 'hello there', videoUrl: '/api/v1/demo-video/file', durationSec: 3, size: 15 })
})

afterEach(cleanup)

describe('Add a base video: one click', () => {
  it('FR13.11: with “Remove sound” ticked, one click on “Apply changes and upload” processes the video, then uploads it', async () => {
    await renderPage()
    const form = baseForm()
    chooseFile(form)
    expect(within(form).getByLabelText('Remove sound').checked).toBe(true)

    let finishProcessing
    processVideo.mockImplementation((file, options, onProgress) => new Promise((resolve) => {
      onProgress(0.4)
      finishProcessing = () => resolve(PROCESSED)
    }))
    let finishUpload
    addVideo.mockImplementation(({ onProgress }) => new Promise((resolve) => {
      onProgress(0.25)
      finishUpload = () => resolve({})
    }))

    fireEvent.change(within(form).getByLabelText(/^Poster image/), { target: { files: [POSTER_IMAGE()] } })
    const primary = within(form).getByRole('button', { name: 'Apply changes and upload' })
    expect(primary.disabled).toBe(false)
    fireEvent.click(primary)

    // One progress display: processing first...
    expect(await within(form).findByText('Processing… 40%')).toBeTruthy()
    expect(processVideo).toHaveBeenCalledOnce()
    expect(processVideo.mock.calls[0][0]).toBe(ORIGINAL)
    expect(processVideo.mock.calls[0][1]).toEqual({ removeAudio: true, trim: null })
    expect(addVideo).not.toHaveBeenCalled()
    // ...and only one: the editor's own progress bar stays hidden.
    expect(within(form).queryByText(/Processing in your browser/)).toBeNull()

    // ...then the upload, of the processed file.
    await act(async () => finishProcessing())
    expect(await within(form).findByText('Uploading… 25%')).toBeTruthy()
    expect(within(form).queryByText(/Processing…/)).toBeNull()
    expect(addVideo).toHaveBeenCalledOnce()
    expect(addVideo.mock.calls[0][0]).toMatchObject({ file: PROCESSED, title: 'hello there', durationSec: 3, width: 640, height: 360 })

    await act(async () => finishUpload())
    expect(await within(form).findByText(/“hello there” added/)).toBeTruthy()
    expect(processVideo).toHaveBeenCalledOnce()
  })

  it('FR13.11: the auto-generated poster can be ticked as soon as a file is chosen, and the frame comes from the processed video', async () => {
    await renderPage()
    const form = baseForm()
    chooseFile(form)

    const autoFrame = autoFrameIn(form)
    expect(autoFrame.disabled).toBe(false)
    fireEvent.click(autoFrame)
    expect(autoFrame.checked).toBe(true)

    fireEvent.click(within(form).getByRole('button', { name: 'Apply changes and upload' }))
    await waitFor(() => expect(addVideo).toHaveBeenCalledOnce())
    expect(inspectVideoFile).toHaveBeenCalledWith(PROCESSED)
    expect(addVideo.mock.calls[0][0]).toMatchObject({ file: PROCESSED, poster: PROCESSED_FRAME })
  })

  it('FR13.11: when no frame can be taken from the processed video, the form says so and keeps the file', async () => {
    inspectVideoFile.mockResolvedValue({ durationSec: 3, width: 640, height: 360, poster: '' })
    await renderPage()
    const form = baseForm()
    chooseFile(form)
    fireEvent.click(autoFrameIn(form))
    fireEvent.click(within(form).getByRole('button', { name: 'Apply changes and upload' }))

    expect((await within(form).findByRole('alert')).textContent).toContain('A frame could not be generated. Choose a poster image instead.')
    expect(addVideo).not.toHaveBeenCalled()
    expect(within(form).getByText('hello-there.mp4')).toBeTruthy()
    const autoFrame = autoFrameIn(form)
    expect(autoFrame.disabled).toBe(true)
    expect(reasonOf(autoFrame)).toBe('A frame could not be generated from this video; choose a poster image instead.')

    // Choosing a poster image then uploads the already-processed file, without processing again.
    fireEvent.change(within(form).getByLabelText(/^Poster image/), { target: { files: [POSTER_IMAGE()] } })
    fireEvent.click(within(form).getByRole('button', { name: 'Upload video' }))
    await waitFor(() => expect(addVideo).toHaveBeenCalledOnce())
    expect(addVideo.mock.calls[0][0].file).toBe(PROCESSED)
    expect(processVideo).toHaveBeenCalledOnce()
  })

  it('FR13.11: a processing failure shows the error in the form and keeps the chosen file', async () => {
    processVideo.mockRejectedValue(new Error('wasm failed to load'))
    await renderPage()
    const form = baseForm()
    chooseFile(form)
    fireEvent.click(autoFrameIn(form))
    fireEvent.click(within(form).getByRole('button', { name: 'Apply changes and upload' }))

    expect((await within(form).findByRole('alert')).textContent).toMatch(PROCESSING_FAILED)
    expect(addVideo).not.toHaveBeenCalled()
    expect(within(form).getByText('hello-there.mp4')).toBeTruthy()
    expect(within(form).queryByText(/Processing…/)).toBeNull()
    // Not stuck: the admin can try again (or untick "Remove sound" to upload the original).
    const primary = within(form).getByRole('button', { name: 'Apply changes and upload' })
    expect(primary.disabled).toBe(false)
    expect(within(form).getByLabelText('Remove sound').disabled).toBe(false)

    processVideo.mockResolvedValue(PROCESSED)
    fireEvent.click(primary)
    await waitFor(() => expect(addVideo).toHaveBeenCalledOnce())
    expect(within(form).queryByText(PROCESSING_FAILED)).toBeNull()
  })

  it('FR13.11: “Apply changes” on its own still lets the admin preview first, then the button reads “Upload video”', async () => {
    await renderPage()
    const form = baseForm()
    chooseFile(form)
    fireEvent.click(within(form).getByRole('button', { name: 'Apply changes', exact: true }))
    expect(await within(form).findByText('Ready to upload.')).toBeTruthy()
    expect(within(form).queryByRole('button', { name: 'Apply changes and upload' })).toBeNull()

    fireEvent.click(autoFrameIn(form))
    fireEvent.click(within(form).getByRole('button', { name: 'Upload video' }))
    await waitFor(() => expect(addVideo).toHaveBeenCalledOnce())
    expect(addVideo.mock.calls[0][0]).toMatchObject({ file: PROCESSED, poster: PROCESSED_FRAME })
    expect(processVideo).toHaveBeenCalledOnce()
  })

  it('FR13.11: with nothing to process, the button reads “Upload video” and the original file is uploaded', async () => {
    await renderPage()
    const form = baseForm()
    chooseFile(form)
    fireEvent.click(within(form).getByLabelText('Remove sound'))
    // The editor's own button is not disabled without a reason: with nothing to do it is usable.
    expect(within(form).getByRole('button', { name: 'Use the video as it is' }).disabled).toBe(false)

    fireEvent.click(autoFrameIn(form))
    fireEvent.click(within(form).getByRole('button', { name: 'Upload video' }))
    await waitFor(() => expect(addVideo).toHaveBeenCalledOnce())
    expect(processVideo).not.toHaveBeenCalled()
    expect(addVideo.mock.calls[0][0]).toMatchObject({ file: ORIGINAL, poster: ORIGINAL_FRAME })
  })
})

describe('Add a base video: why a control is disabled', () => {
  it('QA-20: each disabled control in “Add a base video” says why, next to it, through aria-describedby', async () => {
    await renderPage()
    const form = baseForm()

    // No file yet.
    let primary = within(form).getByRole('button', { name: 'Upload video' })
    let autoFrame = autoFrameIn(form)
    expect(primary.disabled).toBe(true)
    expect(reasonOf(primary)).toBe('Choose a video file first.')
    expect(autoFrame.disabled).toBe(true)
    expect(reasonOf(autoFrame)).toBe('Choose a video file first.')
    // The reason sits right after the control, not only at the bottom of the form.
    expect(primary.nextElementSibling.textContent).toBe('Choose a video file first.')

    // A file, but no poster choice yet.
    chooseFile(form)
    primary = within(form).getByRole('button', { name: 'Apply changes and upload' })
    autoFrame = autoFrameIn(form)
    expect(autoFrame.disabled).toBe(false)
    expect(autoFrame.hasAttribute('aria-describedby')).toBe(false)
    expect(primary.disabled).toBe(true)
    expect(reasonOf(primary)).toBe('Choose a poster image, or tick “Use an auto-generated frame from this video as its poster”.')

    // The auto frame is ticked: the poster image input is disabled, with its reason.
    fireEvent.click(autoFrame)
    const posterInput = within(form).getByLabelText(/^Poster image/)
    expect(posterInput.disabled).toBe(true)
    expect(reasonOf(posterInput)).toBe('Untick “Use an auto-generated frame” to choose your own image.')
    expect(primary.disabled).toBe(false)
    expect(primary.hasAttribute('aria-describedby')).toBe(false)

    // An external URL: no URL yet, then no poster yet.
    fireEvent.change(within(form).getByLabelText('Video source'), { target: { value: 'url' } })
    primary = within(form).getByRole('button', { name: 'Add video URL' })
    expect(primary.disabled).toBe(true)
    expect(reasonOf(primary)).toBe('Enter a direct HTTPS video URL first.')
    fireEvent.change(within(form).getByLabelText('Direct HTTPS video URL'), { target: { value: 'https://media.example.test/sign.mp4' } })
    expect(primary.disabled).toBe(true)
    expect(reasonOf(primary)).toBe('Choose a poster image first.')
  })

  it('QA-20: while an upload runs, the disabled controls point at the progress display', async () => {
    await renderPage()
    const form = baseForm()
    chooseFile(form)
    addVideo.mockImplementation(() => new Promise(() => {}))
    fireEvent.click(autoFrameIn(form))
    fireEvent.click(within(form).getByRole('button', { name: 'Apply changes and upload' }))

    const status = await within(form).findByText(/Uploading…/)
    const primary = within(form).getByRole('button', { name: 'Upload video' })
    expect(primary.disabled).toBe(true)
    expect(reasonOf(primary)).toBe(status.textContent)
    const autoFrame = autoFrameIn(form)
    expect(autoFrame.disabled).toBe(true)
    expect(reasonOf(autoFrame)).toBe(status.textContent)
  })
})

describe('Demo page video', () => {
  it('FR13.11: the demo video is processed and uploaded in one click, with one progress display', async () => {
    await renderPage()
    const form = demoForm()
    chooseFile(form)
    let finishUpload
    demoApi.upload.mockImplementation(({ onProgress }) => new Promise((resolve) => {
      onProgress(0.5)
      finishUpload = () => resolve({ id: 'd1', title: 'hello there', videoUrl: '/api/v1/demo-video/file', durationSec: 3, size: 15 })
    }))

    fireEvent.click(within(form).getByRole('button', { name: 'Apply changes and upload' }))
    expect(await within(form).findByText('Uploading… 50%')).toBeTruthy()
    expect(processVideo).toHaveBeenCalledOnce()
    expect(demoApi.upload.mock.calls[0][0]).toMatchObject({ file: PROCESSED, title: 'hello there', durationSec: 3, width: 640, height: 360 })

    await act(async () => finishUpload())
    expect(await within(form).findByText('Demo video uploaded and live on the public demo page.')).toBeTruthy()
  })

  it('QA-20: each disabled control in the demo upload says why, next to it, through aria-describedby', async () => {
    await renderPage()
    const form = demoForm()
    let primary = within(form).getByRole('button', { name: 'Upload demo video' })
    expect(primary.disabled).toBe(true)
    expect(reasonOf(primary)).toBe('Choose a video file first.')
    expect(primary.nextElementSibling.textContent).toBe('Choose a video file first.')

    chooseFile(form)
    primary = within(form).getByRole('button', { name: 'Apply changes and upload' })
    expect(primary.disabled).toBe(false)
    expect(primary.hasAttribute('aria-describedby')).toBe(false)

    fireEvent.change(within(form).getByLabelText('Demo title'), { target: { value: '  ' } })
    expect(primary.disabled).toBe(true)
    expect(reasonOf(primary)).toBe('Give the demo video a title first.')
  })

  it('FR13.11: a demo processing failure shows the error in the form and keeps the chosen file', async () => {
    processVideo.mockRejectedValue(new Error('wasm failed to load'))
    await renderPage()
    const form = demoForm()
    chooseFile(form)
    fireEvent.click(within(form).getByRole('button', { name: 'Apply changes and upload' }))

    expect((await within(form).findByRole('alert')).textContent).toMatch(PROCESSING_FAILED)
    expect(demoApi.upload).not.toHaveBeenCalled()
    expect(within(form).getByText('hello-there.mp4')).toBeTruthy()
    expect(within(form).getByRole('button', { name: 'Apply changes and upload' }).disabled).toBe(false)
  })
})

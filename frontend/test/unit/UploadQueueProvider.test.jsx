import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UploadQueueProvider from '../../src/context/UploadQueueProvider'
import { MAX_QUEUED, MAX_QUEUED_BYTES, queueHasRoom } from '../../src/utils/uploadQueue'
import { useUploadQueue } from '../../src/context/UploadQueueContext'
import { MAX_FILE_UPLOAD_BYTES, MAX_RECORDING_BYTES, MAX_RECORDING_SECONDS } from '../../src/utils/limits'

const { api, notify } = vi.hoisted(() => ({
  api: { submissions: { upload: vi.fn(), uploadFile: vi.fn() } },
  notify: vi.fn(),
}))

vi.mock('../../src/services/api', () => ({ api }))
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }))
vi.mock('../../src/context/NotificationContext', () => ({ useNotifications: () => ({ notify }) }))

function QueueHarness() {
  const queue = useUploadQueue()
  const [enqueueResult, setEnqueueResult] = useState('')
  const recording = { blob: new Blob(['video']), edit: { start: 0, end: 2, mirrored: false }, duration: 2 }
  const queueOverLimit = (overLimitRecording) => {
    const result = queue.enqueue({ id: 'over-limit', title: 'Over-limit video' }, overLimitRecording)
    setEnqueueResult(result.reason || 'queued')
  }
  return (
    <>
      <button onClick={() => queue.enqueue({ id: 'video-1', title: 'First video' }, recording)}>Queue first</button>
      <button onClick={() => queue.enqueue({ id: 'video-2', title: 'Second video' }, recording)}>Queue second</button>
      <button onClick={() => queue.enqueue({ id: 'video-3', title: 'Third video' }, recording)}>Queue third</button>
      <button onClick={() => queueOverLimit({ ...recording, blob: { size: MAX_RECORDING_BYTES + 1 } })}>Queue oversized</button>
      <button onClick={() => queueOverLimit({ ...recording, duration: MAX_RECORDING_SECONDS + 1 })}>Queue too long</button>
      <output aria-label="enqueue result">{enqueueResult}</output>
      <output aria-label="queued uploads">{queue.items.map(({ title, status }) => `${title}: ${status}`).join('; ')}</output>
    </>
  )
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

describe('UploadQueueProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    notify.mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it.each([
    ['oversized recordings', 'Queue oversized', /larger than the .* upload limit/],
    ['recordings longer than ten minutes', 'Queue too long', /at most 10 minutes/],
  ])('refuses %s before uploading', (_, buttonName, expectedMessage) => {
    render(
      <UploadQueueProvider>
        <QueueHarness />
      </UploadQueueProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: buttonName }))

    expect(screen.getByLabelText('enqueue result').textContent).toMatch(expectedMessage)
    expect(api.submissions.upload).not.toHaveBeenCalled()
    expect(screen.getByLabelText('queued uploads').textContent).toBe('')
  })

  it('serializes queued uploads and retries a failure', async () => {
    const firstAttempt = deferred()
    const firstRetry = deferred()
    const secondUpload = deferred()
    const thirdUpload = deferred()
    api.submissions.upload
      .mockReturnValueOnce(firstAttempt.promise)
      .mockReturnValueOnce(firstRetry.promise)
      .mockReturnValueOnce(secondUpload.promise)
      .mockReturnValueOnce(thirdUpload.promise)

    render(
      <UploadQueueProvider>
        <QueueHarness />
      </UploadQueueProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Queue first' }))
    await waitFor(() => expect(api.submissions.upload).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: 'Queue second' }))
    fireEvent.click(screen.getByRole('button', { name: 'Queue third' }))

    // Phase 16 follow-up: a third take waits too (the queue holds up to MAX_QUEUED, not two).
    expect(screen.getByLabelText('queued uploads').textContent).toBe('First video: uploading; Second video: waiting; Third video: waiting')
    expect(api.submissions.upload).toHaveBeenCalledTimes(1)

    firstAttempt.reject(new Error('Network unavailable'))
    await screen.findByText(/First video: failed/)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(api.submissions.upload).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('queued uploads').textContent).toBe('First video: waiting; Second video: uploading; Third video: waiting')

    firstRetry.resolve({ id: 'submission-1' })
    await waitFor(() => expect(api.submissions.upload).toHaveBeenCalledTimes(3))
    expect(screen.getByLabelText('queued uploads').textContent).toBe('First video: uploading; Third video: waiting')

    secondUpload.resolve({ id: 'submission-2' })
    await waitFor(() => expect(api.submissions.upload).toHaveBeenCalledTimes(4))
    expect(screen.getByLabelText('queued uploads').textContent).toBe('Third video: uploading')

    thirdUpload.resolve({ id: 'submission-3' })
    await waitFor(() => expect(screen.getByLabelText('queued uploads').textContent).toBe(''))
    expect(notify).toHaveBeenCalledTimes(4)
  })

  describe('Phase 16 follow-up: the queue holds five waiting takes, up to 300 MB in all', () => {
    const MB = 1024 * 1024
    const queued = (sizes) => sizes.map((size, index) => ({ id: `upload-${index}`, size }))

    it('Q1: one take uploading and five waiting fit; a seventh waits', () => {
      expect(MAX_QUEUED).toBeGreaterThanOrEqual(6)
      for (let count = 0; count < 6; count += 1) expect(queueHasRoom(queued(Array(count).fill(MB)), MB), `${count} queued`).toBe(true)
      expect(queueHasRoom(queued(Array(MAX_QUEUED).fill(MB)), MB)).toBe(false)
    })

    it('Q2: the queued takes are capped at 300 MB in all; an empty queue always takes one', () => {
      expect(MAX_QUEUED_BYTES).toBe(300 * MB)
      expect(queueHasRoom(queued([100 * MB, 100 * MB]), 100 * MB)).toBe(true)
      expect(queueHasRoom(queued([100 * MB, 100 * MB]), 100 * MB + 1)).toBe(false)
      expect(queueHasRoom(queued([150 * MB, 150 * MB]), 0)).toBe(true) // exactly at the cap: nothing more
      expect(queueHasRoom(queued([150 * MB, 150 * MB]), 1)).toBe(false)
      expect(queueHasRoom([], 300 * MB)).toBe(true) // a file at its own 300 MB limit
    })

    it('Q3: with uploads hanging, five more takes are queued and a take over the size cap is refused with a reason', async () => {
      api.submissions.upload.mockReturnValue(new Promise(() => {}))
      function ManyHarness() {
        const queue = useUploadQueue()
        const [reason, setReason] = useState('')
        const take = (size) => ({ blob: { size }, edit: { start: 0, end: 2, mirrored: false }, duration: 2 })
        return (
          <>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button key={n} onClick={() => setReason(queue.enqueue({ id: `video-${n}`, title: `Video ${n}` }, take(40 * MB)).reason || 'queued')}>Queue {n}</button>
            ))}
            <output aria-label="enqueue result">{reason}</output>
            <output aria-label="full">{String(queue.isFull)}</output>
            <output aria-label="queued uploads">{queue.items.map(({ status }) => status).join(' ')}</output>
          </>
        )
      }
      render(<UploadQueueProvider><ManyHarness /></UploadQueueProvider>)
      for (let n = 1; n <= 6; n += 1) {
        fireEvent.click(screen.getByRole('button', { name: `Queue ${n}` }))
        expect(screen.getByLabelText('enqueue result').textContent, `take ${n}`).toBe('queued')
      }
      await waitFor(() => expect(screen.getByLabelText('queued uploads').textContent).toBe('uploading waiting waiting waiting waiting waiting'))
      expect(screen.getByLabelText('full').textContent).toBe('true')
      fireEvent.click(screen.getByRole('button', { name: 'Queue 7' }))
      expect(screen.getByLabelText('enqueue result').textContent).toMatch(/upload queue is full/)
      expect(api.submissions.upload).toHaveBeenCalledOnce()
    })

    it('Q4: a large take waits while big ones are queued, even with fewer than six takes', () => {
      api.submissions.upload.mockReturnValue(new Promise(() => {}))
      function SizeHarness() {
        const queue = useUploadQueue()
        const [reason, setReason] = useState('')
        const take = (size) => ({ blob: { size }, edit: { start: 0, end: 2, mirrored: false }, duration: 2 })
        return (
          <>
            <button onClick={() => setReason(queue.enqueue({ id: 'a', title: 'A' }, take(90 * MB)).reason || 'queued')}>Queue A</button>
            <button onClick={() => setReason(queue.enqueue({ id: 'b', title: 'B' }, take(90 * MB)).reason || 'queued')}>Queue B</button>
            <button onClick={() => setReason(queue.enqueue({ id: 'c', title: 'C' }, take(90 * MB)).reason || 'queued')}>Queue C</button>
            <button onClick={() => setReason(queue.enqueue({ id: 'd', title: 'D' }, take(90 * MB)).reason || 'queued')}>Queue D</button>
            <output aria-label="enqueue result">{reason}</output>
            <output aria-label="room for 20 MB">{String(queue.hasRoomFor(20 * MB))}</output>
          </>
        )
      }
      render(<UploadQueueProvider><SizeHarness /></UploadQueueProvider>)
      for (const name of ['A', 'B', 'C']) fireEvent.click(screen.getByRole('button', { name: `Queue ${name}` }))
      expect(screen.getByLabelText('enqueue result').textContent).toBe('queued')
      expect(screen.getByLabelText('room for 20 MB').textContent).toBe('true') // 270 + 20 ≤ 300
      fireEvent.click(screen.getByRole('button', { name: 'Queue D' })) // 270 + 90 > 300
      expect(screen.getByLabelText('enqueue result').textContent).toMatch(/upload queue is full/)
    })
  })

  it('shows the remaining cooldown time from a rejected upload in the toast', async () => {
    api.submissions.upload.mockRejectedValueOnce(
      Object.assign(new Error('Wait 17s before recording this video again.'), { status: 409 }),
    )

    render(
      <UploadQueueProvider>
        <QueueHarness />
      </UploadQueueProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Queue first' }))

    expect(await screen.findByText(/Wait 17s before recording this video again\./)).toBeTruthy()
    expect(screen.getByText('Upload failed')).toBeTruthy()
  })

  it('FR13.8: an uploaded video file goes to the file route with the declaration and trim, then shows “Processing on the server…” until it is accepted', async () => {
    const accepted = deferred()
    let report
    api.submissions.uploadFile.mockImplementation(({ onProgress }) => { report = onProgress; return accepted.promise })
    const file = new File(['video'], 'IMG_0042.MOV', { type: 'video/quicktime' })
    function FileHarness() {
      const queue = useUploadQueue()
      const take = { blob: file, duration: 8, source: 'upload', previewable: true, selfRecorded: true, edit: { start: 1, end: 6.5, mirrored: true } }
      return (
        <>
          <button onClick={() => queue.enqueue({ id: 'video-9', title: 'Good night' }, take)}>Queue file</button>
          <output aria-label="queued uploads">{queue.items.map(({ title, status }) => `${title}: ${status}`).join('; ')}</output>
        </>
      )
    }
    render(<UploadQueueProvider><FileHarness /></UploadQueueProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Queue file' }))
    await waitFor(() => expect(api.submissions.uploadFile).toHaveBeenCalledOnce())
    expect(api.submissions.upload).not.toHaveBeenCalled()
    expect(api.submissions.uploadFile.mock.calls[0][0]).toMatchObject({ videoId: 'video-9', file, trimStart: 1, trimEnd: 6.5, mirrored: true, selfRecorded: true })

    act(() => report(0.5))
    expect(screen.getByText('Uploading… 50%')).toBeTruthy()
    act(() => report(1))
    expect(screen.getByLabelText('queued uploads').textContent).toBe('Good night: processing')
    expect(screen.getByText('Processing on the server…')).toBeTruthy()
    expect(screen.getByText(/The server is removing the sound and converting it/)).toBeTruthy()

    accepted.resolve({ id: 'submission-9' })
    await waitFor(() => expect(screen.getByLabelText('queued uploads').textContent).toBe(''))
    expect(screen.getByText('✓ Video submitted')).toBeTruthy()
  })

  it('FR13.7: an uploaded file over the file size limit is refused before uploading', () => {
    function FileHarness() {
      const queue = useUploadQueue()
      const [reason, setReason] = useState('')
      const take = { blob: { size: MAX_FILE_UPLOAD_BYTES + 1 }, duration: 8, source: 'upload', edit: { start: 0, end: 8, mirrored: false } }
      return (
        <>
          <button onClick={() => setReason(queue.enqueue({ id: 'video-9', title: 'Big' }, take).reason)}>Queue big file</button>
          <output aria-label="enqueue result">{reason}</output>
        </>
      )
    }
    render(<UploadQueueProvider><FileHarness /></UploadQueueProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Queue big file' }))
    expect(screen.getByLabelText('enqueue result').textContent).toMatch(/larger than the 300 MB limit/)
    expect(api.submissions.uploadFile).not.toHaveBeenCalled()
  })

  describe('Phase 16 (B2): "Submitted — Undo"', () => {
    function HoldHarness({ holdMs = 60_000 }) {
      const queue = useUploadQueue()
      const recording = { blob: new Blob(['video']), edit: { start: 0.5, end: 2, mirrored: true }, duration: 2 }
      return (
        <>
          <button onClick={() => queue.enqueue({ id: 'video-1', title: 'First video' }, recording, { holdMs })}>Hold first</button>
          <button onClick={() => queue.enqueue({ id: 'video-2', title: 'Second video' }, recording, { holdMs: 60_000 })}>Hold second</button>
          <output aria-label="queued uploads">{queue.items.map(({ title, status }) => `${title}: ${status}`).join('; ')}</output>
          <output aria-label="restored">{queue.restored ? `${queue.restored.videoId} ${queue.restored.recording.edit.start}-${queue.restored.recording.edit.end} mirrored:${queue.restored.recording.edit.mirrored}` : ''}</output>
        </>
      )
    }

    it('B2: a submitted take waits with Undo before it uploads, then uploads on its own', async () => {
      api.submissions.upload.mockResolvedValue({ id: 'submission-1' })
      render(<UploadQueueProvider><HoldHarness holdMs={150} /></UploadQueueProvider>)
      fireEvent.click(screen.getByRole('button', { name: 'Hold first' }))
      expect(screen.getByLabelText('queued uploads').textContent).toBe('First video: held')
      expect(screen.getByText('Submitted')).toBeTruthy()
      expect(screen.getByText(/can't be watched, edited or deleted/)).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
      expect(api.submissions.upload).not.toHaveBeenCalled()
      await waitFor(() => expect(api.submissions.upload).toHaveBeenCalledOnce())
      expect(api.submissions.upload.mock.calls[0][0]).toMatchObject({ videoId: 'video-1', trimStart: 0.5, trimEnd: 2, mirrored: true })
    })

    it('B2: Undo takes the take back, with its trim, and nothing is uploaded', async () => {
      render(<UploadQueueProvider><HoldHarness /></UploadQueueProvider>)
      fireEvent.click(screen.getByRole('button', { name: 'Hold first' }))
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(screen.getByLabelText('queued uploads').textContent).toBe('')
      expect(screen.getByLabelText('restored').textContent).toBe('video-1 0.5-2 mirrored:true')
      await new Promise((resolve) => { setTimeout(resolve, 50) })
      expect(api.submissions.upload).not.toHaveBeenCalled()
    })

    it('B2: submitting the next take uploads the held one at once, and closing the toast does too', async () => {
      api.submissions.upload.mockReturnValue(new Promise(() => {}))
      render(<UploadQueueProvider><HoldHarness /></UploadQueueProvider>)
      fireEvent.click(screen.getByRole('button', { name: 'Hold first' }))
      fireEvent.click(screen.getByRole('button', { name: 'Hold second' }))
      await waitFor(() => expect(api.submissions.upload).toHaveBeenCalledOnce())
      expect(screen.getByLabelText('queued uploads').textContent).toBe('First video: uploading; Second video: held')

      fireEvent.click(screen.getByRole('button', { name: 'Upload now' }))
      expect(screen.getByLabelText('queued uploads').textContent).toBe('First video: uploading; Second video: waiting')
    })
  })
})

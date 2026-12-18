import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../src/context/AuthContext'
import LibraryProvider from '../../src/context/LibraryProvider'
import { NotificationContext } from '../../src/context/NotificationContext'
import { useRecordings } from '../../src/context/RecordingContext'
import RecordingProvider, { HIDDEN_RELEASE_MS } from '../../src/context/RecordingProvider'
import UploadQueueProvider from '../../src/context/UploadQueueProvider'
import Player from '../../src/pages/Player'

/**
 * Phase 16 (B1-B4): the player page with the real upload queue, library and recordings. A take is
 * reviewed in place; Submit & next holds it for Undo and opens the next unrecorded sign of the
 * category; after the last one, "Category done". The camera stays on from sign to sign and goes
 * off when the page is left or the tab stays hidden for a minute.
 */

const { api } = vi.hoisted(() => ({
  api: { categories: { list: vi.fn() }, videos: { list: vi.fn() }, submissions: { list: vi.fn(), upload: vi.fn() } },
}))
vi.mock('../../src/services/api', () => ({ api }))
vi.mock('../../src/hooks/useCachedVideo', () => ({ useCachedVideo: () => ({ status: 'ready', progress: 1, src: 'blob:example' }) }))
vi.mock('../../src/utils/videoCache', () => ({ prefetchVideo: vi.fn() }))

const id = (letter) => letter.repeat(24)
const FOOD = id('f')
const GREET = id('e')
const [A, B, C, D] = [id('a'), id('b'), id('c'), id('d')]
const sign = (videoId, title, categoryId, order) => ({ id: videoId, title, categoryId, order, status: 'published', width: 1280, height: 720, durationSec: 3, videoUrl: `/v/${title}` })
const library = {
  categories: [{ id: FOOD, label: 'Food', tone: 'yellow' }, { id: GREET, label: 'Greetings', tone: 'blue' }],
  videos: [sign(A, 'Bread', FOOD, 1), sign(B, 'Rice', FOOD, 2), sign(C, 'Tea', FOOD, 3), sign(D, 'Hello', GREET, 1)],
}
const submitted = (videoId) => ({ id: `s-${videoId}`, userId: 'user-1', videoId, submittedAt: 1, cooldownStartedAt: 1 })

let track
function Helpers() {
  const { saveRecording, requestCamera } = useRecordings()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  return (
    <>
      <button type="button" onClick={() => saveRecording(params.get('v'), { blob: new Blob(['take']), duration: 3, mimeType: 'video/webm' })}>Make a take</button>
      <button type="button" onClick={() => requestCamera()}>Turn the camera on</button>
      <button type="button" onClick={() => navigate('/home')}>Leave</button>
      <output aria-label="address">{location.pathname}{location.search}</output>
    </>
  )
}

function renderFlow(start = A) {
  return render(
    <MemoryRouter initialEntries={[`/watch?v=${start}`]}>
      <AuthContext.Provider value={{ user: { id: 'user-1', firstName: 'Ayesha' }, isAdmin: false }}>
        <NotificationContext.Provider value={{ notify: vi.fn(async () => {}) }}>
          <UploadQueueProvider>
            <LibraryProvider>
              <RecordingProvider>
                <Helpers />
                <Routes>
                  <Route path="/watch" element={<Player />} />
                  <Route path="/home" element={<p>Library home</p>} />
                </Routes>
              </RecordingProvider>
            </LibraryProvider>
          </UploadQueueProvider>
        </NotificationContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

const address = () => screen.getByLabelText('address').textContent
async function makeTake() {
  await screen.findByRole('heading', { level: 1 })
  fireEvent.click(screen.getByRole('button', { name: 'Make a take' }))
  return screen.findByRole('button', { name: /Submit & next/ })
}

describe('record, submit and move on', () => {
  beforeEach(() => {
    localStorage.setItem('signpak.submitNoteSeen.user-1', '1')
    api.categories.list.mockResolvedValue(library.categories)
    api.videos.list.mockResolvedValue(library.videos)
    api.submissions.list.mockResolvedValue([submitted(B)])
    api.submissions.upload.mockReturnValue(new Promise(() => {}))
    URL.createObjectURL = vi.fn(() => 'blob:take')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve())
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    track = { readyState: 'live', stop: vi.fn(() => { track.readyState = 'ended' }), addEventListener: vi.fn(), getSettings: () => ({}) }
    const stream = { getVideoTracks: () => [track], getTracks: () => [track] }
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn(async () => stream) }, configurable: true })
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('B1-B3: Submit & next holds the take for Undo and opens the next unrecorded sign, with the camera still on', async () => {
    renderFlow(A)
    await screen.findByRole('heading', { level: 1, name: 'Bread' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn the camera on' })) })
    fireEvent.click(await makeTake())

    // "Rice" is already recorded, so "Tea" is next.
    await waitFor(() => expect(address()).toBe(`/watch?v=${C}`))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tea' })).toBeTruthy()
    expect(screen.getByText('Submitted')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
    expect(api.submissions.upload).not.toHaveBeenCalled()
    // B4: the next sign starts with the camera still on.
    expect(track.stop).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Start recording/ })).toBeTruthy()
  })

  it('B2: Undo brings the take back to its sign for review', async () => {
    renderFlow(A)
    fireEvent.click(await makeTake())
    await waitFor(() => expect(address()).toBe(`/watch?v=${C}`))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(address()).toBe(`/watch?v=${A}`))
    expect(await screen.findByLabelText('Your recording')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Submit & next/ })).toBeTruthy()
    expect(screen.queryByText('Submitted')).toBeNull()
  })

  it('B3: after the last sign of a category, "Category done" offers the next category, opened ready to record, or the library', async () => {
    api.submissions.list.mockResolvedValue([submitted(A), submitted(B)])
    renderFlow(C)
    fireEvent.click(await makeTake())
    expect(await screen.findByText("You've recorded every sign in Food.")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to library' }).getAttribute('href')).toBe('/home')
    fireEvent.click(screen.getByRole('button', { name: 'Next category: Greetings →' }))
    await waitFor(() => expect(address()).toBe(`/watch?v=${D}`))
    expect(await screen.findByRole('heading', { level: 1, name: 'Hello' })).toBeTruthy()
  })

  it('B4: leaving the player page turns the camera off', async () => {
    renderFlow(A)
    await screen.findByRole('heading', { level: 1, name: 'Bread' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn the camera on' })) })
    expect(track.stop).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    await screen.findByText('Library home')
    expect(track.stop).toHaveBeenCalled()
  })

  it('B4: a tab hidden for over a minute turns the camera off; back sooner, it stays on', async () => {
    renderFlow(A)
    await screen.findByRole('heading', { level: 1, name: 'Bread' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn the camera on' })) })
    vi.useFakeTimers()
    try {
      const visibility = vi.spyOn(document, 'visibilityState', 'get')
      visibility.mockReturnValue('hidden')
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      act(() => { vi.advanceTimersByTime(HIDDEN_RELEASE_MS - 1000) })
      visibility.mockReturnValue('visible')
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      act(() => { vi.advanceTimersByTime(HIDDEN_RELEASE_MS) })
      expect(track.stop).not.toHaveBeenCalled()

      visibility.mockReturnValue('hidden')
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      act(() => { vi.advanceTimersByTime(HIDDEN_RELEASE_MS) })
      expect(track.stop).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

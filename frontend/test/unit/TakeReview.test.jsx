import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TakeReview from '../../src/components/TakeReview'
import { AuthContext } from '../../src/context/AuthContext'

/** Phase 16 (B1, B2, B6, C9): the review of a take where it was recorded. */
const take = (overrides = {}) => ({ url: 'blob:take', duration: 6, blob: new Blob(['take']), edit: { start: 0, end: 6, mirrored: false }, ...overrides })
const upload = (overrides = {}) => take({ source: 'upload', previewable: true, ...overrides })

function renderReview(props = {}, userId = 'user-1') {
  const handlers = { onEdit: vi.fn(), onScrub: vi.fn(), onScrubEnd: vi.fn(), onSubmit: vi.fn(), onRetake: vi.fn(), onSelfRecorded: vi.fn() }
  const view = render(
    <AuthContext.Provider value={{ user: { id: userId } }}>
      <TakeReview recording={take()} {...handlers} {...props} />
    </AuthContext.Provider>,
  )
  return { ...view, ...handlers }
}

describe('TakeReview', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { cleanup(); localStorage.clear() })

  it('B1: Submit & next, Retake and Trim; Submit & next and Retake do what they say', () => {
    const { onSubmit, onRetake } = renderReview({ selfRecorded: false })
    expect(screen.getByRole('button', { name: /Submit & next/ }).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /Submit & next/ }))
    expect(onSubmit).toHaveBeenCalledWith({ selfRecorded: false })
    fireEvent.click(screen.getByRole('button', { name: 'Retake' }))
    expect(onRetake).toHaveBeenCalledOnce()
    // Nothing else asks to be confirmed (B2: no "Confirm trim", no "Yes, submit").
    expect(screen.queryByRole('button', { name: /Confirm trim|Yes, submit/ })).toBeNull()
  })

  it('B2: the trim applies when a handle is let go, not while it moves; while it moves the take shows that moment', () => {
    const { onEdit, onScrub, onScrubEnd } = renderReview()
    fireEvent.click(screen.getByRole('button', { name: 'Trim' }))
    const start = screen.getByLabelText('Trim start')
    fireEvent.input(start, { target: { value: '1.5' } })
    expect(onScrub).toHaveBeenLastCalledWith(1.5)
    expect(onEdit).not.toHaveBeenCalled()
    fireEvent.change(start, { target: { value: '1.5' } })
    expect(onEdit).toHaveBeenCalledWith({ start: 1.5, end: 6 })
    expect(onScrubEnd).toHaveBeenCalledWith(1.5)
    expect(screen.getByText('Keeping 00:04')).toBeTruthy()
  })

  it('C9.10: Mirror is a small toggle inside the trim area; on a phone the trim is a sheet with Done', () => {
    const { onEdit } = renderReview({ phone: true })
    expect(screen.queryByLabelText('Mirror video')).toBeNull()
    const trim = screen.getByRole('button', { name: 'Trim' })
    fireEvent.click(trim)
    expect(trim.getAttribute('aria-expanded')).toBe('true')
    const area = screen.getByRole('group', { name: 'Trim and mirror' })
    expect(area.classList.contains('is-sheet')).toBe(true)
    fireEvent.click(screen.getByLabelText('Mirror video'))
    expect(onEdit).toHaveBeenCalledWith({ mirrored: true })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('group', { name: 'Trim and mirror' })).toBeNull()
  })

  it('B6: a file waits for "I recorded it myself", says why, and the tick is reported to be kept for the session', () => {
    const { onSelfRecorded, unmount } = renderReview({ recording: upload(), selfRecorded: false })
    const submit = screen.getByRole('button', { name: /Submit & next/ })
    expect(submit.disabled).toBe(true)
    expect(document.getElementById(submit.getAttribute('aria-describedby')).textContent).toMatch(/Tick the box above/)
    expect(screen.getByRole('button', { name: 'Choose another' })).toBeTruthy()
    fireEvent.click(screen.getByLabelText('This video shows me signing, and I recorded it myself.'))
    expect(onSelfRecorded).toHaveBeenCalledWith(true)
    unmount()

    const { onSubmit } = renderReview({ recording: upload(), selfRecorded: true })
    expect(screen.getByLabelText('This video shows me signing, and I recorded it myself.').checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Submit & next/ }))
    expect(onSubmit).toHaveBeenCalledWith({ selfRecorded: true })
  })

  it('C9.6: "How submitting works" shows once per account; after Got it it stays away for that account only', () => {
    const { unmount } = renderReview()
    expect(screen.getByRole('note', { name: 'How submitting works' }).textContent).toMatch(/undo for 5 seconds.*can't be watched, edited or deleted/)
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('note', { name: 'How submitting works' })).toBeNull()
    unmount()

    const again = renderReview()
    expect(screen.queryByRole('note', { name: 'How submitting works' })).toBeNull()
    again.unmount()
    renderReview({}, 'user-2')
    expect(screen.getByRole('note', { name: 'How submitting works' })).toBeTruthy()
    // There is no red "Submit this recording?" dialog any more.
    expect(screen.queryByText(/Submit this recording\?/)).toBeNull()
  })

  it('B1: a take that cannot be queued says why and stays', () => {
    renderReview({ onSubmit: () => { throw new Error('Two recordings are already queued. Submit this one when an upload finishes.') } })
    fireEvent.click(screen.getByRole('button', { name: /Submit & next/ }))
    expect(screen.getByRole('alert').textContent).toMatch(/already queued/)
    expect(screen.getByRole('button', { name: /Submit & next/ }).disabled).toBe(false)
  })

  it('B1: with two uploads queued, Submit & next waits and says so', () => {
    renderReview({ queueFull: true })
    expect(screen.getByRole('button', { name: /Submit & next/ }).disabled).toBe(true)
    expect(screen.getByText(/Two recordings are already queued/)).toBeTruthy()
  })
})

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useMediaQuery } from '../../src/hooks/useMediaQuery'
import { useWakeLock } from '../../src/hooks/useWakeLock'
import { fakeMatchMedia } from '../support/media'

describe('phone hooks', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('FR13.4: useMediaQuery follows the browser, and is false where matchMedia is missing', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(renderHook(() => useMediaQuery('(orientation: landscape)')).result.current).toBe(false)
    cleanup()

    const media = fakeMatchMedia({ '(orientation: landscape)': false })
    vi.stubGlobal('matchMedia', media.matchMedia)
    const { result, unmount } = renderHook(() => useMediaQuery('(orientation: landscape)'))
    expect(result.current).toBe(false)
    act(() => media.set('(orientation: landscape)', true))
    expect(result.current).toBe(true)
    unmount()
    expect(media.listenerCount()).toBe(0)
  })

  it('FR13.4: the screen is kept awake while recording, released afterwards, and asked again when the tab comes back', async () => {
    const sentinel = () => {
      const lock = { released: false, release: vi.fn(async () => { lock.released = true }) }
      return lock
    }
    const locks = []
    const request = vi.fn(async () => { const lock = sentinel(); locks.push(lock); return lock })
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })

    const { rerender } = renderHook(({ active }) => useWakeLock(active), { initialProps: { active: false } })
    expect(request).not.toHaveBeenCalled()
    await act(async () => rerender({ active: true }))
    expect(request).toHaveBeenCalledWith('screen')

    // The browser drops a wake lock when the tab is hidden; it is requested again on return.
    locks[0].released = true
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(request).toHaveBeenCalledTimes(2)

    await act(async () => rerender({ active: false }))
    expect(locks[1].release).toHaveBeenCalled()
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(request).toHaveBeenCalledTimes(2)
    delete navigator.wakeLock
  })

  it('FR13.4: without the Wake Lock API, or when it is refused, recording goes on', async () => {
    delete navigator.wakeLock
    const { rerender } = renderHook(({ active }) => useWakeLock(active), { initialProps: { active: true } })
    await act(async () => rerender({ active: false }))
    cleanup()

    Object.defineProperty(navigator, 'wakeLock', { value: { request: vi.fn(async () => { throw new Error('NotAllowedError') }) }, configurable: true })
    const refused = renderHook(({ active }) => useWakeLock(active), { initialProps: { active: true } })
    await act(async () => refused.rerender({ active: false }))
    delete navigator.wakeLock
  })
})

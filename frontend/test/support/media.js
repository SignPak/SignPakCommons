import { vi } from 'vitest'

/** A matchMedia stand-in whose answers the test can change, with change events like a browser's. */
export function fakeMatchMedia(initial = {}) {
  const state = { ...initial }
  const listeners = new Map()
  const matchMedia = vi.fn((query) => ({
    get matches() { return Boolean(state[query]) },
    media: query,
    addEventListener: (type, listener) => { listeners.set(listener, query) },
    removeEventListener: (type, listener) => { listeners.delete(listener) },
  }))
  const set = (query, value) => {
    state[query] = value
    ;[...listeners].filter(([, q]) => q === query).forEach(([listener]) => listener({ matches: value, media: query }))
  }
  return { matchMedia, set, listenerCount: () => listeners.size }
}

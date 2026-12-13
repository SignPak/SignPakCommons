import { useCallback, useSyncExternalStore } from 'react'

const media = (query) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query) : null)

/** Whether a CSS media query matches, kept up to date (false where matchMedia is missing). */
export function useMediaQuery(query) {
  const subscribe = useCallback((onChange) => {
    const list = media(query)
    list?.addEventListener('change', onChange)
    return () => list?.removeEventListener('change', onChange)
  }, [query])
  return useSyncExternalStore(subscribe, () => Boolean(media(query)?.matches), () => false)
}

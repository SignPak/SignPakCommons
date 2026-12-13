import { useEffect } from 'react'

/**
 * Phase 15: keeps a phone's screen on while `active` (recording). The browser drops the lock when
 * the tab is hidden, so it is asked for again when the tab is visible. Where the Wake Lock API is
 * missing or refused, nothing happens: recording goes on.
 */
export function useWakeLock(active) {
  useEffect(() => {
    const wakeLock = navigator.wakeLock
    if (!active || !wakeLock?.request) return undefined
    let lock = null
    let done = false
    const acquire = async () => {
      if (done || (lock && !lock.released)) return
      try {
        const next = await wakeLock.request('screen')
        if (done) next.release().catch(() => {})
        else lock = next
      } catch {
        // Refused (battery saver, not visible): the recording does not depend on it.
      }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') acquire() }
    acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {})
    }
  }, [active])
}

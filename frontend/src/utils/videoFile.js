/**
 * Phase 14: what the browser can tell about a chosen video file before it is uploaded: its
 * length, and whether it can play it at all (an iPhone HEVC .mov often cannot be previewed in
 * Firefox or on Windows). A file that cannot be previewed can still be uploaded whole: the
 * server reads and converts it.
 *
 * Resolves with { duration: seconds | null, previewable: boolean }. Never rejects.
 */
export function readVideoFile(file, { timeoutMs = 10_000 } = {}) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const element = document.createElement('video')
    let timer
    const finish = (result) => {
      clearTimeout(timer)
      element.removeAttribute('src')
      element.load?.()
      URL.revokeObjectURL(url)
      resolve(result)
    }
    element.preload = 'metadata'
    element.muted = true
    element.onloadedmetadata = () => {
      const { duration, videoWidth } = element
      // Sound-only files load too, but have no picture.
      if (!videoWidth) return finish({ duration: Number.isFinite(duration) ? duration : null, previewable: false })
      return finish({ duration: Number.isFinite(duration) ? duration : null, previewable: true })
    }
    element.onerror = () => finish({ duration: null, previewable: false })
    timer = setTimeout(() => finish({ duration: null, previewable: false }), timeoutMs)
    element.src = url
  })
}

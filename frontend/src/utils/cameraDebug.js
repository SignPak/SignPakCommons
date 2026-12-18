/** Phase 16 (A1): the readout appears only with ?camdebug=1 in the address. */
export const cameraDebugOn = (search = window.location.search) => new URLSearchParams(search).get('camdebug') === '1'

const pick = (source, keys) => Object.fromEntries(keys.filter((key) => source?.[key] !== undefined).map((key) => [key, source[key]]))
const round = (value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value)
const show = (value) => {
  if (value === undefined || value === null) return '—'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') return Object.entries(value).map(([key, item]) => `${key} ${round(item)}`).join(' / ')
  return String(round(value))
}

/**
 * What the camera is really sending: the track's settings and capabilities, whether the 3:4 crop
 * is on and how much of the picture's width it keeps, and the screen. Plain text, so the owner can
 * copy it from a phone and paste it to the developers.
 */
export function cameraReadout({ track, cropped = false, keptWidth = 100 } = {}, win = window) {
  const settings = pick(track?.getSettings?.() ?? {}, ['width', 'height', 'aspectRatio', 'facingMode', 'resizeMode', 'zoom'])
  let capabilities = null
  try {
    capabilities = track?.getCapabilities ? pick(track.getCapabilities(), ['width', 'height', 'aspectRatio', 'zoom', 'resizeMode']) : null
  } catch {
    capabilities = null
  }
  const viewport = win.visualViewport
  const lines = [
    'Camera settings',
    ...['width', 'height', 'aspectRatio', 'facingMode', 'resizeMode', 'zoom'].map((key) => `  ${key}: ${show(settings[key])}`),
    'Camera capabilities',
    ...(capabilities
      ? ['width', 'height', 'aspectRatio', 'zoom', 'resizeMode'].map((key) => `  ${key}: ${show(capabilities[key])}`)
      : ['  not supported by this browser']),
    `Canvas crop: ${cropped ? `on (3:4), keeps ${keptWidth}% of the width` : 'off'}`,
    `Screen: ${win.screen?.width}×${win.screen?.height}`,
    `Visual viewport: ${viewport ? `${Math.round(viewport.width)}×${Math.round(viewport.height)} (scale ${round(viewport.scale)})` : '—'}`,
    `Device pixel ratio: ${round(win.devicePixelRatio)}`,
    `Browser: ${win.navigator?.userAgent ?? '—'}`,
  ]
  return lines.join('\n')
}

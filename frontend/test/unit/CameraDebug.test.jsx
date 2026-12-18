import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CameraDebug from '../../src/components/CameraDebug'
import { cameraDebugOn, cameraReadout } from '../../src/utils/cameraDebug'

/** Phase 16 (A1): the ?camdebug=1 camera readout. */
const track = {
  getSettings: () => ({ width: 720, height: 1280, aspectRatio: 0.5625, facingMode: 'user', resizeMode: 'none', zoom: 1 }),
  getCapabilities: () => ({ width: { min: 1, max: 4000 }, height: { min: 1, max: 3000 }, aspectRatio: { min: 0.0003, max: 4000 }, zoom: { min: 1, max: 8 }, resizeMode: ['none', 'crop-and-scale'] }),
}
const win = { screen: { width: 412, height: 915 }, visualViewport: { width: 412, height: 839.5, scale: 1 }, devicePixelRatio: 2.625, navigator: { userAgent: 'Test phone' } }

describe('camera readout', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('A1: it appears only with ?camdebug=1', () => {
    expect(cameraDebugOn('?v=abc&camdebug=1')).toBe(true)
    expect(cameraDebugOn('?v=abc')).toBe(false)
    expect(cameraDebugOn('?camdebug=true')).toBe(false)
    expect(cameraDebugOn('')).toBe(false)
  })

  it('A1: it lists the settings, the capabilities, the crop and the screen', () => {
    const text = cameraReadout({ track, cropped: true, keptWidth: 42 }, win)
    for (const line of [
      '  width: 720', '  height: 1280', '  aspectRatio: 0.563', '  facingMode: user', '  resizeMode: none', '  zoom: 1',
      '  zoom: min 1 / max 8', '  resizeMode: none, crop-and-scale', '  width: min 1 / max 4000',
      'Canvas crop: on (3:4), keeps 42% of the width', 'Screen: 412×915', 'Visual viewport: 412×840 (scale 1)', 'Device pixel ratio: 2.625',
    ]) expect(text).toContain(line)
  })

  it('A1: a browser without getCapabilities says so, and no crop reads "off"', () => {
    const text = cameraReadout({ track: { getSettings: () => ({ width: 1280, height: 720 }) } }, { ...win, visualViewport: undefined })
    expect(text).toContain('  not supported by this browser')
    expect(text).toContain('Canvas crop: off')
    expect(text).toContain('Visual viewport: —')
    expect(text).toContain('  zoom: —')
  })

  it('A1: Copy puts the whole readout on the clipboard', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<CameraDebug info={{ track, cropped: false, keptWidth: 100 }} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(writeText).toHaveBeenCalledWith(screen.getByTestId('camera-debug-text').textContent)
    expect(screen.getByRole('status').textContent).toBe('Copied.')
  })

  it('A1: a refused clipboard says how to copy by hand', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied') } }, configurable: true })
    const stream = { getVideoTracks: () => [track] }
    render(<CameraDebug stream={stream} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(screen.getByRole('status').textContent).toMatch(/select the text/)
  })
})

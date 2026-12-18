import { useEffect, useState } from 'react'
import { cameraReadout } from '../utils/cameraDebug'

export default function CameraDebug({ info, stream }) {
  const track = info?.track ?? stream?.getVideoTracks?.()[0]
  const [text, setText] = useState(() => cameraReadout({ ...info, track }))
  const [copied, setCopied] = useState('')

  // Settings change when the phone turns or the camera is switched: read them again every second.
  useEffect(() => {
    const read = () => setText(cameraReadout({ ...info, track }))
    read()
    const timer = setInterval(read, 1000)
    return () => clearInterval(timer)
  }, [info, track])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('Copied.')
    } catch {
      setCopied('Copy failed: select the text and copy it.')
    }
  }

  return (
    <section className="camera-debug" aria-label="Camera diagnostics">
      <pre data-testid="camera-debug-text">{text}</pre>
      <button type="button" className="camera-debug-copy" onClick={copy}>Copy</button>
      {copied && <span role="status">{copied}</span>}
    </section>
  )
}

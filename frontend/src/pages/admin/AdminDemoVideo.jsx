import { useEffect, useId, useRef, useState } from 'react'
import Field from '../../components/Field'
import ResponsiveVideo from '../../components/ResponsiveVideo'
import UploadProgress from '../../components/UploadProgress'
import VideoPrep from '../../components/VideoPrep'
import { Alert, Button } from '../../components/ui'
import { api } from '../../services/api'
import { formatBytes, formatTime } from '../../utils/format'
import { aspectOf } from '../../utils/media'

const titleFromFile = (name) => name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()

export default function AdminDemoVideo() {
  const [current, setCurrent] = useState(null)
  const [file, setFile] = useState(null)
  const prep = useRef(null)
  const [prepared, setPrepared] = useState(null) // { file, durationSec, width, height } once muted/trimmed
  const [changesPending, setChangesPending] = useState(true) // trim or remove sound still to apply
  const [phase, setPhase] = useState(null) // null | { step: 'processing' | 'uploading', progress: 0-1 }
  const [title, setTitle] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [message, setMessage] = useState(null)
  const statusId = useId()
  const reasonId = useId()
  const uploading = phase !== null
  // Phase 13: why the upload button is disabled, shown right after it (empty when it is enabled).
  const reason = !file ? 'Choose a video file first.' : !title.trim() ? 'Give the demo video a title first.' : ''

  useEffect(() => {
    let active = true
    api.demoVideo.get()
      .then((video) => { if (active) setCurrent(video) })
      .catch((error) => { if (active) setMessage({ tone: 'error', text: error.message || 'Could not load the demo video.' }) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const pick = (event) => {
    const selected = event.target.files?.[0]
    event.target.value = ''
    setMessage(null)
    setPrepared(null)
    if (!selected) {
      setFile(null)
      return
    }
    if (!selected.type.startsWith('video/')) {
      setFile(null)
      setMessage({ tone: 'error', text: 'Choose a video file (MP4, WebM or MOV).' })
      return
    }
    setFile(selected)
    setTitle(titleFromFile(selected.name))
  }

  const upload = async (event) => {
    event.preventDefault()
    if (!file || !title.trim() || uploading) return
    setMessage(null)
    // Phase 13: changes not applied yet are applied now, with the same processing as "Apply changes".
    let ready = prepared
    if (!ready) {
      if (!prep.current) { setMessage({ tone: 'error', text: 'Review the video and choose “Apply changes” first.' }); return }
      setPhase({ step: 'processing', progress: 0 })
      try {
        ready = await prep.current.prepare({ onProgress: (progress) => setPhase({ step: 'processing', progress }) })
      } catch (error) {
        setPhase(null)
        setMessage({ tone: 'error', text: error.message }) // the file stays chosen
        return
      }
    }
    setPhase({ step: 'uploading', progress: 0 })
    try {
      const saved = await api.demoVideo.upload({
        file: ready.file,
        title: title.trim(),
        durationSec: ready.durationSec,
        width: ready.width,
        height: ready.height,
        onProgress: (progress) => setPhase({ step: 'uploading', progress }),
      })
      setCurrent(saved)
      setFile(null)
      setPrepared(null)
      setMessage({ tone: 'success', text: 'Demo video uploaded and live on the public demo page.' })
    } catch (error) {
      setMessage({ tone: 'error', text: error.message || 'The demo video could not be uploaded.' })
    } finally {
      setPhase(null)
    }
  }

  const remove = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await api.demoVideo.remove()
      setCurrent(null)
      setConfirmDelete(false)
      setMessage({ tone: 'success', text: 'Demo video deleted from the public demo page.' })
    } catch (error) {
      setMessage({ tone: 'error', text: error.message || 'The demo video could not be deleted.' })
    } finally {
      setBusy(false)
    }
  }

  return <section className="panel">
    <div className="section-heading">
      <div><p className="eyebrow">Public walkthrough</p><h2 className="display display-md">Demo page video.</h2></div>
      {current && !confirmDelete && <Button variant="danger" onClick={() => setConfirmDelete(true)}>Delete demo video</Button>}
    </div>

    {loading
      ? <p className="empty-note" role="status">Loading demo video…</p>
      : current
        ? <div className="demo-admin-current">
          <ResponsiveVideo src={current.videoUrl} aspect={aspectOf(current)} frameClassName="upload-preview" controls muted playsInline preload="metadata" aria-label="Current public demo video" />
          <p className="upload-file"><b>{current.title}</b> · {formatTime(current.durationSec)} · {formatBytes(current.size)}</p>
        </div>
        : <p className="empty-note">No demo video is set. Upload one to show it on the public demo page.</p>}

    <form className="upload" onSubmit={upload} noValidate aria-label="Demo page video">
      <div className="upload-drop">
        {file
          ? <>
            <VideoPrep ref={prep} key={`${file.name}-${file.size}-${file.lastModified}`} file={file} label="the selected demo video" onReady={setPrepared} onReset={() => setPrepared(null)} onPendingChange={setChangesPending} progressId={statusId} />
            <p className="upload-file"><b>{file.name}</b> · {formatBytes(file.size)} <label className="link-accent">Change<input type="file" accept="video/*" className="sr-only" onChange={pick} disabled={uploading} aria-describedby={uploading ? statusId : undefined} /></label></p>
          </>
          : <label className="upload-pick"><span className="display display-sm">Choose a video</span><span>MP4, WebM or MOV, in any shape: phone portrait or landscape.</span><input type="file" accept="video/*" className="sr-only" onChange={pick} /></label>}
      </div>
      <div className="upload-fields">
        <Field label="Demo title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="How to contribute" />
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        {confirmDelete && <div className="confirm">
          <p>Delete the current demo video? The public demo page will show an empty state until another is uploaded.</p>
          <div className="confirm-actions"><Button variant="danger" onClick={remove} disabled={busy}>Yes, delete</Button><Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>Keep video</Button></div>
        </div>}
        <Button
          type="submit"
          block
          disabled={busy || uploading || Boolean(reason)}
          aria-describedby={uploading ? statusId : reason ? reasonId : undefined}
        >{!prepared && file && changesPending ? 'Apply changes and upload' : current ? 'Replace demo video' : 'Upload demo video'}</Button>
        {uploading
          ? <UploadProgress id={statusId} phase={phase} />
          : reason && <p id={reasonId} className="field-hint field-wide">{reason}</p>}
      </div>
    </form>
  </section>
}

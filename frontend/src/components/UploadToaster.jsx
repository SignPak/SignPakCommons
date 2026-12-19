import { timeLeftText, uploadStatusText } from '../utils/uploadStatus'
import { Button } from './ui'


/**
 * Upload status in the corner of every page. Uploads that are waiting or running cannot be closed:
 * they stay until they finish. A failed one offers Retry or Discard, and a finished one fades after a few seconds.
 * Phase 16 (B2): a take just submitted shows "Submitted" with Undo for a few seconds before it
 * uploads; closing that toast starts the upload at once.
 */
export default function UploadToaster({ items, toasts, onRetry, onDiscard, onDismiss, onUndo, onRelease }) {
  if (!items.length && !toasts.length) return null
  return (
    <div className="toaster" role="region" aria-label="Recording uploads" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`toast ${item.status === 'failed' ? 'is-error' : ''} ${item.status === 'held' ? 'is-held' : ''}`}>
          {item.status === 'held' ? (
            <>
              <p className="toast-title">Submitted</p>
              <p className="toast-body">“{item.title}” uploads in a moment. Once it is uploaded it can't be watched, edited or deleted.</p>
              <div className="toast-actions">
                <Button variant="outline" onClick={() => onUndo(item.id)}>Undo</Button>
              </div>
              <button type="button" className="toast-close" onClick={() => onRelease(item.id)} aria-label="Upload now">×</button>
            </>
          ) : item.status === 'failed' ? (
            <>
              <p className="toast-title">Upload failed</p>
              <p className="toast-body">“{item.title}”: {item.error}</p>
              <div className="toast-actions">
                <Button onClick={() => onRetry(item.id)}>Try again</Button>
                <Button variant="outline" onClick={() => onDiscard(item.id)}>Discard recording</Button>
              </div>
            </>
          ) : (
            <>
              <p className="toast-title">{uploadStatusText(item)}</p>
              <p className="toast-body">
                “{item.title}”
                {item.status === 'waiting' ? ' starts when the previous upload finishes.'
                  : item.status === 'processing' ? ' is uploaded. The server is removing the sound and converting it; this can take a few minutes.'
                    : ' — you can keep browsing.'}
              </p>
              {item.status === 'uploading' && <progress className="toast-progress" max="1" value={item.progress} aria-label={`Uploading ${item.title}`} />}
              {timeLeftText(item) && <p className="toast-body toast-eta">{timeLeftText(item)}</p>}
            </>
          )}
        </div>
      ))}
      {toasts.map((toast) => (
        <div key={toast.id} className="toast is-success">
          <p className="toast-title">✓ {toast.title}</p>
          <p className="toast-body">“{toast.body}” is saved. Thank you for contributing.</p>
          <button type="button" className="toast-close" onClick={() => onDismiss(toast.id)} aria-label="Dismiss">×</button>
        </div>
      ))}
    </div>
  )
}

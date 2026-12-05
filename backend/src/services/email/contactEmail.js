// Phase 12 (FR13.13): the email a contact-form message becomes, built once for both drivers.
// Every value here comes from the visitor, so the HTML part escapes all of it and the subject
// and reply-to name lose control characters (no header injection through CR/LF).

const SUBJECT_MAX = 200
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])

/** Control characters (CR and LF included) become one space; the result is trimmed. */
export const singleLine = (value) => String(value ?? '')
  .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
  .replace(/ {2,}/g, ' ')
  .trim()

/** `SignPak Commons: <topic>[ (<verification>)] — <name>`, on one line, at most 200 characters. */
export function contactSubject({ name, topic, verification }) {
  const subject = singleLine(`SignPak Commons: ${topic}${verification ? ` (${verification})` : ''} — ${name}`)
  return Array.from(subject).slice(0, SUBJECT_MAX).join('')
}

const verificationText = (verification) => verification ?? 'Not needed (not a deletion request)'
const normaliseLineBreaks = (value) => String(value ?? '').replace(/\r\n?/g, '\n')

/** What goes to Brevo, minus the sender: recipients, reply-to, subject, HTML and plain text. */
export function buildContactEmail({ name, email, topic, message, verification = null }, inbox) {
  const rows = [
    ['Topic', topic],
    ['Verification', verificationText(verification)],
    ['Name', name],
    ['Email', email],
  ]
  // Escape first, then turn line breaks into <br>, so the visitor's text never becomes markup.
  const messageHtml = escapeHtml(normaliseLineBreaks(message)).replace(/\n/g, '<br>')
  const htmlContent = `<div style="font-family: sans-serif; max-width: 640px; margin: auto; padding: 24px;">
  <h2>New contact-form message</h2>
  <table style="border-collapse: collapse;">
${rows.map(([label, value]) => `    <tr><th style="text-align: left; padding: 4px 12px 4px 0;">${label}</th><td style="padding: 4px 0;">${escapeHtml(value)}</td></tr>`).join('\n')}
  </table>
  <h3>Message</h3>
  <p>${messageHtml}</p>
  <p style="color: #666;">Reply to this email to answer the sender.</p>
</div>`
  const textContent = [
    'New contact-form message',
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    'Message:',
    normaliseLineBreaks(message),
    '',
    'Reply to this email to answer the sender.',
  ].join('\n')

  return {
    to: inbox.map((address) => ({ email: address })),
    replyTo: { email, name: singleLine(name) },
    subject: contactSubject({ name, topic, verification }),
    htmlContent,
    textContent,
  }
}

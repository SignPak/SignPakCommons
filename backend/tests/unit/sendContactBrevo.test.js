import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import '../support/helpers.js' // test environment before env.js loads

/**
 * Phase 12 (FR13.13): contact messages go to the team inbox through Brevo (Web3Forms refused
 * server-side calls on its free plan). The Brevo client is replaced, so nothing leaves the
 * process; each case checks what would have been sent.
 */

// Set before env.js loads (the imports below are dynamic for that reason).
Object.assign(process.env, {
  BREVO_API_KEY: 'brevo-test-key',
  BREVO_SENDER_EMAIL: 'no-reply@signpak.test',
  BREVO_SENDER_NAME: 'SignPak Commons',
  CONTACT_INBOX_EMAIL: ' Team@SignPak.test, second@signpak.test ,team@signpak.test',
})
const { brevoContactClient, sendContactBrevo } = await import('../../src/services/external/sendContactBrevo.js')
const { logger } = await import('../../src/utils/logger.js')

/** Replaces the Brevo client; returns the payloads it was asked to send. */
function fakeBrevo({ fail } = {}) {
  const sent = []
  mock.method(brevoContactClient, 'create', () => ({
    transactionalEmails: {
      async sendTransacEmail(payload) {
        if (fail) throw fail
        sent.push(payload)
        return { messageId: '<fake@brevo>' }
      },
    },
  }))
  return sent
}

afterEach(() => mock.restoreAll())

const visitor = {
  name: 'Sara <script>alert("x")</script> & \'co\'',
  email: 'sara@example.com',
  topic: 'General inquiry',
  message: 'Line one <b>bold</b> & "quoted"\nLine two\r\nLine three',
  verification: null,
}

test('FR13.13: every visitor value is HTML-escaped in htmlContent, and the message keeps its line breaks', async () => {
  const [email] = await sendAndCapture(visitor)
  const html = email.htmlContent

  assert.doesNotMatch(html, /<script>/, 'no raw script tag')
  assert.doesNotMatch(html, /<b>bold<\/b>/, 'no raw markup from the message')
  assert.match(html, /Sara &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &#39;co&#39;/)
  assert.match(html, /Line one &lt;b&gt;bold&lt;\/b&gt; &amp; &quot;quoted&quot;<br>Line two<br>Line three/)
  assert.match(html, /sara@example\.com/)
  assert.match(html, /General inquiry/)

  // The plain-text part carries the same content, unescaped.
  assert.match(email.textContent, /Line one <b>bold<\/b> & "quoted"\nLine two\nLine three/)
  assert.match(email.textContent, /sara@example\.com/)
  assert.match(email.textContent, /General inquiry/)
})

test('FR13.13: the verification status is in the subject and the body; topic and verification are escaped too', async () => {
  const [email] = await sendAndCapture({ ...visitor, topic: 'Request <recording>/data deletion', verification: 'verification pending' })
  assert.match(email.subject, /\(verification pending\)/)
  assert.match(email.htmlContent, /verification pending/)
  assert.match(email.htmlContent, /Request &lt;recording&gt;\/data deletion/)
  assert.match(email.textContent, /verification pending/)
})

test('FR13.13: the subject keeps its format, loses CR/LF and control characters, and is capped at 200 characters', async () => {
  const [plain] = await sendAndCapture({ ...visitor, name: 'Sara Ahmed', verification: 'verified', topic: 'Request recording/data deletion' })
  assert.equal(plain.subject, 'SignPak Commons: Request recording/data deletion (verified) — Sara Ahmed')

  const [general] = await sendAndCapture({ ...visitor, name: 'Sara Ahmed' })
  assert.equal(general.subject, 'SignPak Commons: General inquiry — Sara Ahmed')

  const [injected] = await sendAndCapture({ ...visitor, name: 'Sara\r\nBcc: victim@example.com\u0000\u0007\u007f' })
  assert.doesNotMatch(injected.subject, /[\u0000-\u001f\u007f]/)
  assert.match(injected.subject, /Sara Bcc: victim@example\.com$/)

  const [long] = await sendAndCapture({ ...visitor, name: 'N'.repeat(500) })
  assert.equal(long.subject.length, 200)
  assert.ok(long.subject.startsWith('SignPak Commons: General inquiry — NNN'))
})

test('FR13.13: every CONTACT_INBOX_EMAIL address is a recipient, the sender is the Brevo sender, and replies go to the visitor', async () => {
  const [email] = await sendAndCapture({ ...visitor, name: 'Sara Ahmed' })
  assert.deepEqual(email.to, [{ email: 'team@signpak.test' }, { email: 'second@signpak.test' }])
  assert.deepEqual(email.sender, { name: 'SignPak Commons', email: 'no-reply@signpak.test' })
  assert.deepEqual(email.replyTo, { email: 'sara@example.com', name: 'Sara Ahmed' })
})

test('FR13.13: a Brevo failure gives 502 CONTACT_DELIVERY_FAILED and logs only the topic and Brevo\'s status and code', async () => {
  const brevoError = Object.assign(new Error(`Status code: 401\nBody: {"code":"unauthorized"} sara@example.com ${visitor.message}`), {
    statusCode: 401,
    body: { code: 'unauthorized', message: 'Key not found' },
  })
  fakeBrevo({ fail: brevoError })
  const errorLog = mock.method(logger, 'error', () => {})

  await assert.rejects(sendContactBrevo(visitor), (error) => {
    assert.equal(error.status, 502)
    assert.equal(error.code, 'CONTACT_DELIVERY_FAILED')
    assert.equal(error.message, 'We could not deliver your message right now. Please try again later.')
    return true
  })

  assert.equal(errorLog.mock.callCount(), 1)
  const [fields, text] = errorLog.mock.calls[0].arguments
  assert.deepEqual(fields, { topic: 'General inquiry', status: 401, code: 'unauthorized' })
  const logged = JSON.stringify(errorLog.mock.calls[0].arguments)
  assert.doesNotMatch(logged, /sara@example\.com/, 'the visitor email is never logged')
  assert.doesNotMatch(logged, /Line one|Line two/, 'the message body is never logged')
  assert.match(text, /Brevo/)
})

test('FR13.13: a network failure (no status from Brevo) is also a 502 with a log line that has no message or email', async () => {
  fakeBrevo({ fail: Object.assign(new Error('getaddrinfo ENOTFOUND api.brevo.com'), { code: 'ENOTFOUND' }) })
  const errorLog = mock.method(logger, 'error', () => {})
  await assert.rejects(sendContactBrevo(visitor), { status: 502, code: 'CONTACT_DELIVERY_FAILED' })
  assert.deepEqual(errorLog.mock.calls[0].arguments[0], { topic: 'General inquiry', status: null, code: 'ENOTFOUND' })
})

async function sendAndCapture(args) {
  const sent = fakeBrevo()
  await sendContactBrevo(args)
  mock.restoreAll()
  return sent
}

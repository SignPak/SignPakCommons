// Test-only email driver: nothing leaves the process. The E2E suite reads the codes back
// through the /__test/emails route so a browser test can finish a sign-up without a mailbox.
// env.js refuses to start with EMAIL_DRIVER=capture in production. Contact-form messages
// (Phase 12) go in the same capped list, marked kind: 'contact', without their body.

import { env } from '../../config/env.js'
import { buildContactEmail } from './contactEmail.js'

const MAX_CAPTURED = 100

const captured = []

export const captureEmailDriver = {
  name: 'capture',

  async sendOtp(email, code, purpose) {
    keep({ to: String(email).toLowerCase(), purpose, code, at: new Date().toISOString() })
  },

  async sendContact({ name, email, topic, message, verification = null }) {
    const { to, replyTo, subject } = buildContactEmail({ name, email, topic, message, verification }, env.CONTACT_INBOX_EMAIL)
    keep({ kind: 'contact', to: to.map((recipient) => recipient.email), replyTo, topic, verification, subject, at: new Date().toISOString() })
  },
}

function keep(item) {
  captured.push(item)
  if (captured.length > MAX_CAPTURED) captured.splice(0, captured.length - MAX_CAPTURED)
}

const isContact = (item) => item.kind === 'contact'

/** Code emails only, newest first. Pass `to` to filter by recipient, `purpose` by code kind. */
export function listCapturedEmails({ to, purpose } = {}) {
  const wanted = to ? String(to).toLowerCase() : null
  return captured
    .filter((item) => !isContact(item) && (!wanted || item.to === wanted) && (!purpose || item.purpose === purpose))
    .slice()
    .reverse()
}

/** The most recent code for a recipient, or undefined. */
export function latestCapturedEmail(to, purpose) {
  return listCapturedEmails({ to, purpose })[0]
}

/** Contact-form messages only, newest first. */
export function listCapturedContacts() {
  return captured.filter(isContact).reverse()
}

export function clearCapturedEmails() {
  captured.length = 0
}

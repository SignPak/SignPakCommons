import { BrevoClient } from '@getbrevo/brevo'
import { env } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { logger } from '../../utils/logger.js'
import { buildContactEmail } from '../email/contactEmail.js'

const deliveryFailed = () => new AppError(502, 'CONTACT_DELIVERY_FAILED', 'We could not deliver your message right now. Please try again later.')

/** The Brevo client, behind a property so tests can replace it. */
export const brevoContactClient = {
  create: (apiKey) => new BrevoClient({ apiKey }),
}

/**
 * Phase 12 (FR13.13): sends a contact-form message to every CONTACT_INBOX_EMAIL address through
 * Brevo, with replies going to the visitor. A failure is logged with the topic and Brevo's
 * status and code only: never the message or the visitor's email.
 */
export async function sendContactBrevo({ name, email, topic, message, verification = null }) {
  const missing = [
    !env.BREVO_API_KEY && 'BREVO_API_KEY',
    !env.BREVO_SENDER_EMAIL && 'BREVO_SENDER_EMAIL',
    env.CONTACT_INBOX_EMAIL.length === 0 && 'CONTACT_INBOX_EMAIL',
  ].filter(Boolean)
  if (missing.length > 0) {
    logger.error({ topic, missing }, 'Contact message not delivered: Brevo or the team inbox is not configured')
    throw deliveryFailed()
  }

  const content = buildContactEmail({ name, email, topic, message, verification }, env.CONTACT_INBOX_EMAIL)
  try {
    await brevoContactClient.create(env.BREVO_API_KEY).transactionalEmails.sendTransacEmail({
      sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL },
      ...content,
    })
  } catch (error) {
    // Not the error itself: Brevo's message can quote the request, which holds the visitor's
    // email and message.
    logger.error({ topic, status: error?.statusCode ?? null, code: error?.body?.code ?? error?.code ?? null }, 'Contact message could not be delivered through Brevo')
    throw deliveryFailed()
  }
}

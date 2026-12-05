import { sendContactBrevo } from '../external/sendContactBrevo.js'
import { sendOTPEmailBrevo } from '../external/sendOTPBrevo.js'

/** The real transactional sender; the provider calls stay in external/. */
export const brevoEmailDriver = {
  name: 'brevo',
  sendOtp: (email, code, purpose) => sendOTPEmailBrevo(email, code, purpose),
  // Phase 12: contact-form messages to the team inbox (FR13.13).
  sendContact: sendContactBrevo,
}

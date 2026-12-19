import { Client } from './helpers.js'
import { CONSENT_VERSION } from '../../src/config/constants.js'

process.env.NODE_ENV = 'test'
process.env.MONGODB_URI = process.env.MONGODB_URI_TEST || 'mongodb://placeholder/unused'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456'
process.env.ADMIN_EMAIL = 'admin@signpak.test'
process.env.ADMIN_PASSWORD = 'Admin@12345'
process.env.BCRYPT_ROUNDS = '4'
process.env.RATE_LIMIT_ENABLED = 'false'
process.env.CLIENT_ORIGIN = 'http://localhost:5173'
// Authentication mail goes through the in-memory capture driver instead of Brevo.
process.env.EMAIL_DRIVER = 'capture'

const contactDeliveries = []

const dependencies = Promise.all([
  import('../../src/app.js'),
  import('../../src/config/db.js'),
  import('../../src/services/authService.js'),
  import('../../src/services/contactService.js'),
  import('../../src/services/storage/index.js'),
  import('../../src/services/email/index.js'),
  import('../../src/models/ContactDailyQuota.js'),
  import('../../src/models/Submission.js'),
  import('../../src/models/SubmissionCooldown.js'),
  import('../../src/repositories/submissionRepo.js'),
  import('mongoose'),
])

export function useApiContext({ after }) {
  let contextPromise
  const getContext = () => {
    if (!contextPromise) contextPromise = createApiContext()
    return contextPromise
  }
  after(async () => {
    if (contextPromise) await (await contextPromise).close()
  })
  return getContext
}

async function createApiContext() {
    const [
      { default: app },
      { connectDb, disconnectDb },
      { authService },
      { contactService },
      { storageService },
      { clearCapturedEmails, latestCapturedEmail },
      { ContactDailyQuota },
      { Submission },
      { SubmissionCooldown },
      { submissionRepo },
      { default: mongoose },
    ] = await dependencies

    // Same `deliveredCodes.get('email:purpose')` interface the suites already use, now
    // reading the capture email driver rather than stubbing authService.
    clearCapturedEmails()
    const deliveredCodes = {
      get(key) {
        const separator = key.lastIndexOf(':')
        const email = key.slice(0, separator)
        const purpose = key.slice(separator + 1)
        return latestCapturedEmail(email, purpose)?.code
      },
    }
    // Records what the contact service hands over, then delivers it the real way: through
    // emailService.sendContact to the capture driver (Phase 12), so nothing leaves the process.
    const deliverForReal = contactService.deliver
    contactService.deliver = async (payload) => {
      if (payload.message === 'Provider failure') throw new Error('provider unavailable')
      contactDeliveries.push(payload)
      await deliverForReal(payload)
    }

    let memory
    let uri = process.env.MONGODB_URI_TEST
    if (!uri) {
      const { MongoMemoryServer } = await import('mongodb-memory-server')
      memory = await MongoMemoryServer.create()
      uri = memory.getUri('signpak_test')
    }
    await connectDb(uri)
    await mongoose.connection.dropDatabase()
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
    await storageService.init()
    await authService.ensureAdminFromEnv()

    const server = app.listen(0)
    await new Promise((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
    })
    const base = `http://127.0.0.1:${server.address().port}/api/v1`
    const admin = new Client(base)
    const login = await admin.post('/auth/login', {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    })
    if (login.status !== 200) throw new Error(`Test admin login failed: ${login.status}`)

    const createVerifiedUser = async ({ firstName, surname, email, password = 'password1', consent = true }) => {
      const user = new Client(base)
      const signup = await user.post('/auth/signup', { firstName, surname, email, password })
      if (signup.status !== 201) throw new Error(`Test user signup failed: ${signup.status}`)
      const normalizedEmail = email.toLowerCase()
      const verified = await user.post('/auth/verify-email', {
        email: normalizedEmail,
        code: deliveredCodes.get(`${normalizedEmail}:email-verification`),
        password,
      })
      if (verified.status !== 200) throw new Error(`Test user verification failed: ${verified.status}`)
      const accepted = await user.post('/auth/consent', {
        consentToken: verified.body.data.consentToken,
        accepted: true,
        version: CONSENT_VERSION,
      })
      if (accepted.status !== 200) throw new Error(`Test consent failed: ${accepted.status}`)
      if (!consent) {
        await mongoose.models.User.updateOne(
          { email: normalizedEmail },
          { $set: { 'consent.acceptedAt': null, 'consent.version': null } },
        )
      }
      return user
    }

    const contributor = await createVerifiedUser({
      firstName: 'Sara',
      surname: 'Ahmed',
      email: 'Sara@Example.com',
    })
    const other = await createVerifiedUser({
      firstName: 'Omar',
      surname: 'Khan',
      email: 'omar@example.com',
    })

    return {
      app,
      // Phase 16.1: the HTTP server itself, so a test can see a request as the app does.
      server,
      base,
      admin,
      contributor,
      other,
      createVerifiedUser,
      deliveredCodes,
      contactDeliveries,
      ContactDailyQuota,
      Submission,
      SubmissionCooldown,
      submissionRepo,
      storageService,
      authService,
      mongoose,
      close: async () => {
        await new Promise((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve())
        })
        await mongoose.connection.dropDatabase()
        await disconnectDb()
        await memory?.stop()
      },
    }
}

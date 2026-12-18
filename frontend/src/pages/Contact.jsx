import { Link } from 'react-router-dom'
import ContactForm from '../components/ContactForm'
import Footer from '../components/Footer'
import { Eyebrow } from '../components/ui'
import { usePublicSession } from '../hooks/usePublicSession'
import { paths } from '../routes/appRoutes'

/** Phase 16 (C1): the contact form on its own page (it was the landing page's last section). */
export default function Contact() {
  // C2: a signed-in contributor who opens this page directly gets the signed-in form.
  const { user } = usePublicSession()
  return (
    <main>
      <section className="shell landing-section contact public-page">
        <div>
          <Eyebrow>Contact us</Eyebrow>
          <h1 className="display display-lg">
            Let us<br />
            <em>talk.</em>
          </h1>
          <p className="contact-copy">
            Questions about contributing, recording or partnering with us? Send the team a message.
          </p>
          <p className="contact-copy">
            Looking for a quick answer? Visit our <Link className="link-accent" to={paths.faq}>FAQ page</Link>.
          </p>
        </div>
        <ContactForm key={user?.id || 'guest'} />
      </section>
      <Footer />
    </main>
  )
}

import { Link } from 'react-router-dom'
import Footer from '../components/Footer'
import { Eyebrow } from '../components/ui'
import { policyItems } from '../content/policy'
import { paths } from '../routes/appRoutes'

/** Phase 16 (C1): the data and privacy guidelines, moved off the landing page. */
export default function Policy() {
  return (
    <main>
      <section className="shell landing-section public-page">
        <Eyebrow>Policy & Terms</Eyebrow>
        <h1 className="display display-lg">
          Data & privacy <em>guidelines.</em>
        </h1>
        <div className="policy-grid">
          {policyItems.map((item) => (
            <article key={item.id} className="policy-card">
              <h2 className="display display-sm">{item.title}</h2>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
        <p className="contact-copy">
          To ask for a recording or your data to be deleted, use the <Link className="link-accent" to={paths.contact}>contact form</Link>.
        </p>
      </section>
      <Footer />
    </main>
  )
}

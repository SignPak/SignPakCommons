import Footer from '../components/Footer'
import { Arrow, ButtonLink, Eyebrow } from '../components/ui'
import { usePublicSession } from '../hooks/usePublicSession'
import { paths } from '../routes/appRoutes'

/** Phase 16 (C1): who builds Signpak Commons and why, moved off the landing page. */
export default function About() {
  const { user } = usePublicSession()
  return (
    <main>
      <section className="shell landing-section landing-about public-page">
        <div>
          <Eyebrow>About us</Eyebrow>
          <h1 className="display display-lg">
            Building AI for<br />
            <em>inclusion.</em>
          </h1>
        </div>
        <div className="about-body">
          <p>
            Developed as a Final Year Project by Software Engineering students at the National University of Sciences & Technology (NUST), this initiative addresses a crucial gap in accessibility. While existing Pakistan Sign Language (PSL) models are mostly restricted to basic alphabets, our goal is to build a high-accuracy recognition model for complete everyday phrases and gestures.
          </p>
          <p>
            By contributing short video clips of signs, you directly help train and fine-tune machine learning models, moving PSL technology beyond isolated letters toward real-world communication.
          </p>
          {/* Phase 16.1: the profile's connections (PATCH /users/me) are a real feature; C2 had dropped the mention. */}
          <p className="about-connect">
            You can link your GitHub or LinkedIn on your profile.
          </p>
          <ButtonLink to={user ? paths.library : paths.signup}>
            {user ? 'Open library' : 'Get started'} <Arrow />
          </ButtonLink>
        </div>
      </section>
      <Footer />
    </main>
  )
}

import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import Footer from '../components/Footer'
import { Arrow, ButtonLink, Eyebrow } from '../components/ui'
import { usePublicSession } from '../hooks/usePublicSession'
import { api } from '../services/api'
import { paths } from '../routes/appRoutes'

/*
 * Phase 16 (C1): the landing page keeps the hero, a 3-step "How it works", the live counts and
 * one call to action. About, Policy and Contact are pages of their own; the old #about,
 * #policy and #contact links still work and open them.
 */
const LEGACY_ANCHORS = { '#about': paths.about, '#policy': paths.policy, '#contact': paths.contact }

const steps = [
  { title: 'Watch', body: 'Pick a sign and watch the example clip.' },
  { title: 'Record', body: 'Sign it yourself, hands and upper body in view.' },
  { title: 'Submit & next', body: 'Your take uploads and the next sign opens.' },
]

export default function Landing() {
  const { hash } = useLocation()
  const page = LEGACY_ANCHORS[hash]
  if (page) return <Navigate to={page} replace />
  return <LandingPage />
}

function LandingPage() {
  const { user } = usePublicSession()
  const [stats, setStats] = useState(null)
  const [statsError, setStatsError] = useState(false)

  useEffect(() => {
    let active = true
    api.public.stats()
      .then((result) => {
        if (!active) return
        setStats(result)
        setStatsError(false)
      })
      .catch(() => {
        if (active) setStatsError(true)
      })
    return () => { active = false }
  }, [])

  return (
    <main>
      <section className="hero feature">
        <div className="shell hero-inner">
          <div>
            <Eyebrow>Empowering Pakistan Sign Language Through AI ✦</Eyebrow>
            {/* C4: "for a" never breaks, so no line is a lone "a" (a no-break space drew a wide gap in some fonts). */}
            <h1 className="display display-xl">
              Contribute <span className="nowrap">for a</span><br />
              <em>purpose.</em>
            </h1>
            <p className="hero-copy">
              Help us build the first open-source model for PSL. Your video contributions make communication accessible for millions across Pakistan.
            </p>
            <div className="hero-actions">
              <ButtonLink to={user ? paths.library : paths.signup}>
                {user ? 'Open library' : 'Get started'} <Arrow />
              </ButtonLink>
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-photo" role="img" aria-label="NUST H-12 Islamabad." />
            <blockquote className="hero-quote">
              “Every sign contributed brings the distance to an end.”
              <small>signpak</small>
            </blockquote>
          </div>
        </div>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[0, 1].map((copy) => (
            <div className="marquee-content" key={copy}>
              <span>Record signs</span>
              <span className="marquee-star">✦</span>
              <span>Train AI</span>
              <span className="marquee-star">✦</span>
              <span>Help community</span>
              <span className="marquee-star">✦</span>
              <span>Make a difference</span>
              <span className="marquee-star">✦</span>
            </div>
          ))}
        </div>
      </div>

      <section className="shell landing-how" aria-labelledby="how-title">
        <div className="landing-how-head">
          <Eyebrow>How it works</Eyebrow>
          <h2 id="how-title" className="display display-md">Three steps, about a minute a sign.</h2>
          <Link className="link-accent" to={paths.demo}>Watch a reference clip <Arrow /></Link>
        </div>
        <ol className="landing-steps">
          {steps.map((step) => (
            <li key={step.title}>
              <b>{step.title}</b>
              <span>{step.body}</span>
            </li>
          ))}
        </ol>
        <dl className="stats" aria-live="polite">
          <div>
            <dt>registered contributors</dt>
            <dd>{stats?.contributors ?? '—'}</dd>
          </div>
          <div>
            <dt>published videos</dt>
            <dd>{stats?.publishedVideos ?? '—'}</dd>
          </div>
          <div>
            <dt>categories</dt>
            <dd>{stats?.categories ?? '—'}</dd>
          </div>
        </dl>
        {statsError && <p className="contact-copy" role="status">Community counts are temporarily unavailable.</p>}
      </section>

      <Footer />
    </main>
  )
}

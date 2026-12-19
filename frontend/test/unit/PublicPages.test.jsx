import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthContext } from '../../src/context/AuthContext'
import ThemeProvider from '../../src/context/ThemeProvider'
import ContactForm from '../../src/components/ContactForm'
import Footer from '../../src/components/Footer'
import Header from '../../src/components/Header'
import About from '../../src/pages/About'
import Contact from '../../src/pages/Contact'
import Faq from '../../src/pages/Faq'
import Landing from '../../src/pages/Landing'
import Policy from '../../src/pages/Policy'
import { PHONE_QUERY } from '../../src/utils/camera'
import { fakeMatchMedia } from '../support/media'
import { CONSENT_VERSION } from '../../src/utils/consent'

/** Phase 16, Part C: the shorter landing page and the About, Policy and Contact pages. */

const stats = vi.fn()
vi.mock('../../src/services/api', () => ({ api: { public: { stats: (...args) => stats(...args) }, contact: { send: vi.fn() } } }))

const GUEST = { user: null, sessionChecked: true, ensureSession: vi.fn(), logout: vi.fn() }

function Where() {
  const location = useLocation()
  return <p data-testid="where">{location.pathname}</p>
}

const renderAt = (entry, auth = GUEST) => render(
  <MemoryRouter initialEntries={[entry]}>
    <AuthContext.Provider value={auth}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/about" element={<About />} />
        <Route path="/policy" element={<Policy />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/faq" element={<Faq />} />
      </Routes>
      <Where />
    </AuthContext.Provider>
  </MemoryRouter>,
)

const REMOVED = /Connect Profiles|Project Accomplishments|Certificate of Appreciation|Get credited|hall of fame/i

beforeEach(() => {
  stats.mockReset()
  stats.mockResolvedValue({ contributors: 12, publishedVideos: 340, categories: 9 })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Phase 16 (C1, C2): the landing page', () => {
  it('C1: keeps the hero, a 3-step How it works, the live counts and one call to action', async () => {
    renderAt('/')
    const main = screen.getByRole('main')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Contribute for a\s*purpose\.$/)
    expect(screen.getByText('for a').className).toBe('nowrap')
    const how = screen.getByRole('heading', { name: /Three steps/ }).closest('section')
    expect(within(how).getAllByRole('listitem').map((step) => step.querySelector('b').textContent)).toEqual(['Watch', 'Record', 'Submit & next'])
    await waitFor(() => expect(within(how).getByText('340')).toBeTruthy())
    expect(within(how).getByText('12')).toBeTruthy()
    // One call to action: a single button-styled link outside the footer.
    const footer = main.querySelector('footer')
    const buttons = [...main.querySelectorAll('.btn')].filter((button) => !footer.contains(button))
    expect(buttons).toHaveLength(1)
    expect(buttons[0].textContent).toMatch(/^Get started/)
    // About, Policy and Contact moved to their own pages.
    expect(main.querySelector('#about, #policy, #contact, form')).toBeNull()
  })

  it('C2: the perks and unbuilt-feature cards are gone from the landing page and the FAQ', async () => {
    const { unmount } = renderAt('/')
    await waitFor(() => expect(stats).toHaveBeenCalled())
    expect(document.body.textContent).not.toMatch(REMOVED)
    unmount()
    renderAt('/faq')
    expect(document.body.textContent).not.toMatch(REMOVED)
  })

  it.each([
    ['/#about', '/about', /Building AI for/],
    ['/#policy', '/policy', /Data & privacy/],
    ['/#contact', '/contact', /Let us/],
  ])('C1: the old landing anchor %s opens the page %s', async (from, to, heading) => {
    renderAt(from)
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe(to))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(heading)
  })
})

describe('Phase 16 (C1, C5): About, Policy and Contact', () => {
  it('C1: About, Policy and Contact are real pages, linked from the header and the footer', () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <AuthContext.Provider value={GUEST}>
            <Header />
            <Footer />
          </AuthContext.Provider>
        </ThemeProvider>
      </MemoryRouter>,
    )
    const header = within(screen.getByRole('navigation', { name: 'Main' }))
    const footer = within(screen.getByRole('contentinfo'))
    for (const [name, href] of [['About', '/about'], ['Policy', '/policy'], ['Contact', '/contact']]) {
      expect(header.getByRole('link', { name }).getAttribute('href')).toBe(href)
    }
    expect(footer.getByRole('link', { name: 'About' }).getAttribute('href')).toBe('/about')
    expect(footer.getByRole('link', { name: 'Policy' }).getAttribute('href')).toBe('/policy')
    expect(footer.getByRole('link', { name: 'Contact us' }).getAttribute('href')).toBe('/contact')
  })

  it('C1: the policy page lists the data and privacy guidelines and points to the contact form', () => {
    renderAt('/policy')
    expect(screen.getAllByRole('article').map((card) => card.querySelector('h2').textContent)).toEqual([
      'Recording retention and deletion requests', '100% Open-Source & Non-Commercial', 'Open-Source Disclaimer',
    ])
    expect(screen.getByRole('link', { name: 'contact form' }).getAttribute('href')).toBe('/contact')
  })

  it('C5: the contact page copy does not talk about deletion; that wording belongs to the deletion topic', () => {
    renderAt('/contact', { ...GUEST, user: { id: 'u1', firstName: 'Sara', surname: 'Ahmed', email: 'sara@example.com' } })
    expect(screen.getByLabelText('Contact topic').value).toBe('general')
    const copy = [...document.querySelectorAll('.contact-copy')].map((paragraph) => paragraph.textContent).join(' ')
    expect(copy).toMatch(/Send the team a message/)
    expect(copy).not.toMatch(/delet/i)
    expect(screen.queryByTestId('deletion-explainer')).toBeNull()
  })

  it('C5: on a phone the deletion explanation waits behind "What happens next?"', () => {
    vi.stubGlobal('matchMedia', fakeMatchMedia({ [PHONE_QUERY]: true }).matchMedia)
    render(<MemoryRouter><AuthContext.Provider value={GUEST}><ContactForm /></AuthContext.Provider></MemoryRouter>)
    const details = screen.getByText('What happens next?').closest('details')
    expect(details.open).toBe(false)
    expect(details.contains(screen.getByTestId('deletion-explainer'))).toBe(true)
  })

  it('Phase 16.1: About says you can link your GitHub or LinkedIn on your profile; the removed sections stay removed', () => {
    renderAt('/about')
    const main = screen.getByRole('main')
    expect(main.textContent).toMatch(/You can link your GitHub or LinkedIn on your profile\./)
    expect(main.textContent).not.toMatch(REMOVED)
  })

  it('Phase 16.1: the policy and the FAQ say where recordings are kept and what deleting the account does to the folder name; the consent notice is unchanged', () => {
    const sentence = "Recordings are kept in the project's Google Drive, in a folder named with your name, which only the project team can open. If you delete your account, that folder's name is replaced with 'Deleted contributor'."
    renderAt('/policy')
    expect(screen.getByRole('main').textContent).toContain(sentence)
    cleanup()
    renderAt('/faq')
    const answer = screen.getByText(/What happens to my recordings if I delete my account\?/).closest('details, li, article, div')
    expect(answer.textContent).toContain(sentence)
    // A wording note on /policy and the FAQ, not a change to the consent notice (no version bump).
    expect(CONSENT_VERSION).toBe('2026-10-15')
  })

  it('C5: on a desktop the deletion explanation is shown as it is', () => {
    vi.stubGlobal('matchMedia', fakeMatchMedia({ [PHONE_QUERY]: false }).matchMedia)
    render(<MemoryRouter><AuthContext.Provider value={GUEST}><ContactForm /></AuthContext.Provider></MemoryRouter>)
    expect(screen.queryByText('What happens next?')).toBeNull()
    expect(screen.getByTestId('deletion-explainer').closest('details')).toBeNull()
  })
})

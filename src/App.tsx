import { useLayoutEffect, useState } from 'react'
import { matchPath, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import BottomBar from './components/BottomBar'
import Layout from './components/Layout'
import LoadingScreen from './components/LoadingScreen'
import { useAuth } from './lib/auth'
import { FamilyProvider, useFamily } from './lib/family'
import { isActive } from './lib/members'
import { logout as signOut, supabaseConfigured } from './lib/supabase'
import ActivitiesPage from './pages/ActivitiesPage'
import AdminPage from './pages/AdminPage'
import ClaimPage from './pages/ClaimPage'
import LinksPage, { LinkPage } from './pages/LinksPage'
import HouseholdsPage from './pages/HouseholdsPage'
import JoinPage from './pages/JoinPage'
import LoginPage from './pages/LoginPage'
import NewPasswordPage from './pages/NewPasswordPage'
import NotFoundPage from './pages/NotFoundPage'
import OfflinePage from './pages/OfflinePage'
import QuizPage from './pages/QuizPage'
import TripPage from './pages/TripPage'
import RecapPage from './pages/RecapPage'
import TripsPage from './pages/TripsPage'
import WishesPage from './pages/WishesPage'

const PATHS = ['/', '/reis/:id', '/reis/:id/terugblik', '/wensen', '/uitjes', '/gezinnen', '/fotoquiz', '/links', '/links/:id', '/beheer']
// Per route instelbaar: zet een pagina op false om de eekhoorn daar te verbergen.
const SQUIRREL_PAGES: Record<string, boolean> = {
  '/': true,
  '/reis/:id': true,
  '/reis/:id/terugblik': true,
  '/wensen': true,
  '/uitjes': true,
  '/gezinnen': true,
  '/fotoquiz': true,
  '/links': true,
  '/links/:id': true,
  '/beheer': true,
}

function Message({ title, text, logout }: { title: string; text: string; logout?: boolean }) {
  return (
    <div className="center-screen">
      <div className="card">
        <h1>{title}</h1>
        <p>{text}</p>
        {logout && <button className="btn" onClick={() => void signOut()}>Uitloggen</button>}
      </div>
    </div>
  )
}

// Startpagina: wie nog geen gezin heeft, kiest eerst zijn naam (als er nog namen vrij zijn)
function Home() {
  const { me, persons, profiles } = useFamily()
  const { hash, search } = useLocation()
  const [skipped, setSkipped] = useState(() => sessionStorage.getItem('claim-skipped') === '1')
  const navigate = useNavigate()
  // Gedeelde links gaan via de startpagina: alleen daarvan kan WhatsApp een voorbeeld laten zien
  const trip = new URLSearchParams(search).get('reis')
  const claimed = new Set(profiles.map((p) => p.person_id))
  const canClaim = !me.household_id && persons.some((p) => isActive(p) && !p.is_child && !claimed.has(p.id))
  if (trip && (!canClaim || skipped)) return <Navigate to={`/reis/${encodeURIComponent(trip)}${hash}`} replace />
  if (!canClaim || skipped) return <TripsPage />
  return (
    <ClaimPage
      onSkip={() => {
        sessionStorage.setItem('claim-skipped', '1')
        setSkipped(true)
        navigate('/gezinnen')
      }}
    />
  )
}

export default function App() {
  const { session, profile, loading, offline } = useAuth()
  const { pathname, key } = useLocation()
  const tripId = matchPath('/reis/:id/*', pathname)?.params.id
  const navigation = useNavigationType()
  const showSquirrel = Object.entries(SQUIRREL_PAGES).some(([path, visible]) => visible && matchPath(path, pathname))

  // De browser herlaadt niet bij een andere pagina en onthoudt dus de scrollstand: begin zelf bovenaan.
  // Niet bij de terugknop (POP): dan kom je terug waar je was.
  useLayoutEffect(() => {
    if (navigation !== 'POP') window.scrollTo(0, 0)
  }, [key, navigation])

  // Voor het inloggen al: een verkeerde link is ook zonder account verkeerd
  if (!PATHS.some((p) => matchPath(p, pathname))) return <NotFoundPage />

  if (!supabaseConfigured) {
    return <Message title="Ardennen App" text="Bijna klaar! De app is nog niet aan de database gekoppeld." />
  }
  const saved = profile && (loading || !navigator.onLine) // vast laten zien, het inloggen gaat intussen door
  if (loading && !saved) return <LoadingScreen />
  // Zonder internet lijkt iemand soms uitgelogd; inloggen kan dan toch niet
  if (!session && !saved) return navigator.onLine ? <LoginPage /> : <OfflinePage />
  if (profile === undefined) return offline ? <OfflinePage /> : <LoadingScreen />
  if (profile === null) return <Message title="Profiel niet gevonden" text="Vraag de beheerder om hulp." logout />
  if (profile.blocked) return <Message title="Account geblokkeerd" text="Neem contact op met de beheerder." logout />
  if (profile.must_change_password) return <NewPasswordPage />
  if (profile.role === 'gast') return <JoinPage />

  return (
    <Layout showSquirrel={showSquirrel}>
      <FamilyProvider me={profile}>
        <Routes>
          <Route path="/" element={<Home />} />
          {/* key: naar een andere reis is opnieuw beginnen. Anders blijft een open formulier staan en sla je het bij de verkeerde reis op */}
          <Route path="/reis/:id" element={<TripPage key={tripId} />} />
          <Route path="/reis/:id/terugblik" element={<RecapPage key={tripId} />} />
          <Route path="/wensen" element={<WishesPage />} />
          <Route path="/uitjes" element={<ActivitiesPage />} />
          <Route path="/fotoquiz" element={<QuizPage />} />
          <Route path="/links" element={<LinksPage />} />
          <Route path="/links/:id" element={<LinkPage />} />
          <Route path="/gezinnen" element={<HouseholdsPage />} />
          {/* Alleen weergave; de echte rechtencontrole zit in de database */}
          {profile.role === 'beheerder' && <Route path="/beheer" element={<AdminPage />} />}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        <BottomBar />
      </FamilyProvider>
    </Layout>
  )
}

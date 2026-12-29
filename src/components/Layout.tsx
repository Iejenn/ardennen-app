import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { isStandalone, openInstall } from '../lib/install'
import { logout } from '../lib/supabase'
import ForestBackdrop from './ForestBackdrop'
import Squirrel from './Squirrel'

export default function Layout({ children, showSquirrel }: { children: ReactNode; showSquirrel: boolean }) {
  const { profile } = useAuth()
  return (
    <>
      <ForestBackdrop />
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand" aria-label="Ardennen, naar het begin">
            <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
            <span>Ardennen</span>
          </NavLink>
          <nav className="nav">
            <NavLink to="/wensen">Wensen</NavLink>
            <NavLink to="/uitjes">Uitjes</NavLink>
            <NavLink to="/gezinnen">Gezinnen</NavLink>
            {profile?.role === 'beheerder' && (
              <NavLink to="/beheer" className="nav-icon" aria-label="Beheer" title="Beheer">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" aria-hidden="true">
                  {/* Tandwiel: een ring met acht tanden (streepjeslijn) eromheen */}
                  <circle cx="12" cy="12" r="5.5" strokeWidth="3" />
                  <circle cx="12" cy="12" r="8.6" strokeWidth="3.4" strokeDasharray="3.4 3.354" transform="rotate(-11.3 12 12)" />
                </svg>
              </NavLink>
            )}
          </nav>
        </div>
      </header>
      <main className="content">{children}</main>
      <footer className="footer">
        <span>Ingelogd als {profile?.display_name}</span>
        {!isStandalone() && <button className="btn btn-link btn-small" onClick={openInstall}>Zet op startscherm</button>}
        <button className="btn btn-link btn-small" onClick={() => void logout()}>Uitloggen</button>
      </footer>
      {showSquirrel && <Squirrel />}
    </>
  )
}

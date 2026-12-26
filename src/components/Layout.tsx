import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { isStandalone, openInstall } from '../lib/install'
import { supabase } from '../lib/supabase'

export default function Layout({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand" aria-label="Ardennen, naar het begin">
            <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
            <span>Ardennen</span>
          </NavLink>
          <nav className="nav">
            <NavLink to="/" end>Reizen</NavLink>
            <NavLink to="/wensen">Wensen</NavLink>
            <NavLink to="/uitjes">Uitjes</NavLink>
            <NavLink to="/gezinnen">Gezinnen</NavLink>
            {profile?.role === 'beheerder' && <NavLink to="/beheer">Beheer</NavLink>}
          </nav>
        </div>
      </header>
      <main className="content">{children}</main>
      <footer className="footer">
        <span>Ingelogd als {profile?.display_name}</span>
        {!isStandalone() && <button className="btn btn-link btn-small" onClick={openInstall}>Zet op startscherm</button>}
        <button className="btn btn-link btn-small" onClick={() => void supabase.auth.signOut()}>Uitloggen</button>
      </footer>
    </>
  )
}

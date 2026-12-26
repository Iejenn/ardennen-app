import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

export default function Layout({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
            Ardennen
          </NavLink>
          <button className="btn btn-ghost btn-small" onClick={() => void supabase.auth.signOut()}>Uitloggen</button>
          <nav className="nav">
            <NavLink to="/" end>Reizen</NavLink>
            <NavLink to="/wensen">Wensen</NavLink>
            <NavLink to="/gezinnen">Gezinnen</NavLink>
            {profile?.role === 'beheerder' && <NavLink to="/beheer">Beheer</NavLink>}
          </nav>
        </div>
      </header>
      <main className="content">{children}</main>
    </>
  )
}

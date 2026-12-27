import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useFamily } from '../lib/family'
import { today } from '../lib/format'

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)
const MAP = icon('M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Zm0 0v13.5m6-11V20')
const TREE = icon('M12 3 7 10h2.5L5 16.5h14L14.5 10H17L12 3Zm0 13.5V21')
const PHOTO = icon('M4 7.5h3.5L9 5h6l1.5 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Zm8 2.25a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z')
const CHAIN = icon('M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2')

// Vaste balk onderaan: waar je het vaakst heen gaat, met je duim bereikbaar
export default function BottomBar() {
  const { trips, links } = useFamily()
  const { pathname } = useLocation()
  const next = trips.find((t) => t.ends_on >= today())
  const nextPath = next && `/reis/${next.id}`

  const item = (to: string, label: string, image: ReactNode, active: boolean) => (
    <Link to={to} aria-current={active ? 'page' : undefined}>{image}<span>{label}</span></Link>
  )
  return (
    <nav className="bottombar" aria-label="Hoofdmenu">
      <div>
        {/* Een oude reis hoort bij Reizen */}
        {item('/', 'Reizen', MAP, pathname === '/' || (pathname.startsWith('/reis/') && pathname !== nextPath))}
        {nextPath && item(nextPath, next.starts_on <= today() ? 'Deze reis' : 'Volgende reis', TREE, pathname === nextPath)}
        {item('/fotoquiz', 'Fotoquiz', PHOTO, pathname === '/fotoquiz')}
        {links && item('/links', 'Links', CHAIN, pathname.startsWith('/links'))}
      </div>
    </nav>
  )
}

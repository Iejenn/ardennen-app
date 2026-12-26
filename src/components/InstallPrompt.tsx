import { useEffect, useState } from 'react'
import { isStandalone, OPEN_INSTALL } from '../lib/install'

// Pop-up om de site als app op het beginscherm te zetten.
// * Android/Chrome: de browser geeft een "beforeinstallprompt"-event; wij tonen
//   een eigen knop die de echte installatie start.
// * iPhone/iPad: Safari heeft geen installatieknop, dus we tonen uitleg
//   (Deel-knop → "Zet op beginscherm").
// Niet vanzelf tonen als de app al geïnstalleerd is, of als iemand "Later" koos (14 dagen).
// Zelf openen kan altijd met "Zet op startscherm" onderaan de app.

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const KEY = 'ardennen-install-dismissed'
const SNOOZE_DAYS = 14

function isIos(): boolean {
  const ua = navigator.userAgent
  // iPadOS doet zich voor als Mac, maar heeft wel een touchscreen
  return /iphone|ipad|ipod/i.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

function snoozed(): boolean {
  try {
    const t = Number(localStorage.getItem(KEY) ?? 0)
    return Date.now() - t < SNOOZE_DAYS * 24 * 3600_000
  } catch {
    return false
  }
}

export default function InstallPrompt() {
  const [androidEvent, setAndroidEvent] = useState<InstallEvent | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (isStandalone()) return
    const onPrompt = (e: Event) => {
      e.preventDefault() // eigen pop-up i.p.v. de standaard browserbalk
      // Altijd bewaren: de knop onderaan de app heeft hem ook na "Later" nodig
      setAndroidEvent(e as InstallEvent)
      if (!snoozed()) setOpen(true)
    }
    const onInstalled = () => setOpen(false)
    const onOpen = () => setOpen(true)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    window.addEventListener(OPEN_INSTALL, onOpen)
    // iPhone: even wachten zodat de pop-up niet meteen over het inloggen valt
    const t = isIos() && !snoozed() ? window.setTimeout(() => setOpen(true), 1500) : undefined
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
      window.removeEventListener(OPEN_INSTALL, onOpen)
      if (t) window.clearTimeout(t)
    }
  }, [])

  function later() {
    try {
      localStorage.setItem(KEY, String(Date.now()))
    } catch {
      /* privémodus: dan gewoon alleen voor nu verbergen */
    }
    setOpen(false)
  }

  async function install() {
    if (!androidEvent) return
    await androidEvent.prompt()
    const { outcome } = await androidEvent.userChoice
    setAndroidEvent(null) // de browser laat zo'n vraag maar één keer gebruiken
    if (outcome === 'accepted') setOpen(false)
    else later()
  }

  if (!open) return null

  return (
    <div className="install-sheet" role="dialog" aria-labelledby="install-title">
      <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" className="install-icon" />
      <div className="install-body">
        <h2 id="install-title">Zet Ardennen App op je telefoon</h2>
        {androidEvent ? (
          <p>Installeer de app op je beginscherm: sneller openen, net als een gewone app.</p>
        ) : !isIos() ? (
          <ol className="install-steps">
            <li>Open deze pagina in <b>Chrome</b> (dus niet binnen WhatsApp)</li>
            <li>Tik rechtsboven op <b>⋮</b></li>
            <li>Kies <b>Toevoegen aan startscherm</b> of <b>App installeren</b></li>
          </ol>
        ) : (
          <ol className="install-steps">
            <li>
              Tik in Safari op <b>Deel</b> <ShareIcon /> (soms eerst op <b>⋯</b>)
            </li>
            <li>
              Kies <b>Zet op beginscherm</b> <span aria-hidden="true">➕</span>
            </li>
            <li>
              Tik rechtsboven op <b>Voeg toe</b>
            </li>
          </ol>
        )}
        <div className="install-actions">
          {androidEvent && (
            <button className="btn btn-primary btn-small" onClick={() => void install()}>
              Installeren
            </button>
          )}
          <button className="btn btn-small" onClick={later}>
            {androidEvent ? 'Later' : 'Begrepen'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Het "Deel"-icoon van Safari (vierkant met pijl omhoog)
function ShareIcon() {
  return (
    <svg className="share-icon" viewBox="0 0 24 24" width="18" height="18" aria-label="Deel-icoon">
      <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 11v9h12v-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

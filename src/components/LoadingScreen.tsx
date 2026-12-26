import { useEffect, useState } from 'react'

const LINES = [
  'Koffers inladen…', 'Zijn we er al?', 'Nog even langs de friettent…', 'Discussiëren over de route…',
  'Iemand moet nog plassen…', 'De sauna alvast opwarmen…', 'Zoeken naar de kaasfondueset…', 'Kamers verdelen…',
]
// Buiten het component: tussen inloggen en gegevens laden verspringt de tekst zo niet
let line = Math.floor(Math.random() * LINES.length)

export default function LoadingScreen() {
  const [text, setText] = useState(LINES[line])
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const next = window.setInterval(() => { line = (line + 1) % LINES.length; setText(LINES[line]) }, 2500)
    const wait = window.setTimeout(() => setSlow(true), 12_000)
    return () => { window.clearInterval(next); window.clearTimeout(wait) }
  }, [])

  return (
    <div className="loading-screen" role="status">
      <img src={`${import.meta.env.BASE_URL}icons/loading.svg`} alt="" width="240" height="130" />
      <p aria-hidden="true">{text}</p>
      <span className="sr-only">Laden…</span>
      {slow && <button className="btn btn-small" onClick={() => location.reload()}>Duurt lang, probeer opnieuw</button>}
    </div>
  )
}

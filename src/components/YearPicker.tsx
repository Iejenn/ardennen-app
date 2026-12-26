import { useEffect, useRef, useState } from 'react'
import { rollPath } from '../lib/quiz'

const WIDTH = 88 // breedte van één jaartal, gelijk aan .year in styles.css
const ROLL_MS = 1700

type Props = {
  years: number[]
  value: number
  onChange: (year: number) => void
  disabled?: boolean
  rollTo?: number // rol naar dit jaar en meld je met onRolled
  onRolled: () => void
}

// Tijdlijn om opzij te vegen: het jaar in het midden is gekozen. Tikken kan ook.
export default function YearPicker({ years, value, onChange, disabled, rollTo, onRolled }: Props) {
  const strip = useRef<HTMLDivElement>(null)
  const index = years.indexOf(value)
  const [passing, setPassing] = useState<number | null>(null) // jaar dat tijdens het rollen langskomt

  // Van buitenaf veranderd (het goede antwoord): zet de tijdlijn goed. Tijdens het vegen klopt hij al.
  // Bewust zonder animatie: tik je tijdens het schuiven door, dan blijft hij anders tussen twee jaren hangen.
  useEffect(() => {
    const el = strip.current
    if (el && Math.round(el.scrollLeft / WIDTH) !== index) el.scrollLeft = index * WIDTH
  }, [index])

  useEffect(() => {
    if (rollTo === undefined) return
    const el = strip.current
    const to = years.indexOf(rollTo)
    if (!el || to < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return onRolled()
    const path = rollPath(index, to, years.length - 1)
    const begin = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(1, Math.max(0, now - begin) / ROLL_MS)
      const place = path(progress)
      el.scrollLeft = place * WIDTH
      setPassing(years[Math.round(place)])
      if (progress < 1) frame = requestAnimationFrame(step)
      else onRolled()
    })
    return () => { cancelAnimationFrame(frame); setPassing(null) }
    // Alleen op rollTo: anders begint hij bij elke hertekening opnieuw
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [rollTo])

  return (
    <div className={`timeline ${disabled ? 'is-locked' : ''} ${rollTo === undefined ? '' : 'is-rolling'}`}>
      <div
        ref={strip}
        className="timeline-strip"
        role="group"
        aria-label="Kies het jaar"
        onScroll={(e) => {
          const year = years[Math.max(0, Math.min(years.length - 1, Math.round(e.currentTarget.scrollLeft / WIDTH)))]
          if (!disabled && year !== value) onChange(year)
        }}
      >
        {years.map((year) => (
          <button key={year} type="button" className="year" aria-pressed={year === (passing ?? value)} disabled={disabled} onClick={() => onChange(year)}>{year}</button>
        ))}
      </div>
    </div>
  )
}

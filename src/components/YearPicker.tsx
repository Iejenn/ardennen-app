import { useEffect, useRef } from 'react'

const WIDTH = 88 // breedte van één jaartal, gelijk aan .year in styles.css

// Tijdlijn om opzij te vegen: het jaar in het midden is gekozen. Tikken kan ook.
export default function YearPicker({ years, value, onChange, disabled }: { years: number[]; value: number; onChange: (year: number) => void; disabled?: boolean }) {
  const strip = useRef<HTMLDivElement>(null)
  const index = years.indexOf(value)

  // Van buitenaf veranderd (het goede antwoord): zet de tijdlijn goed. Tijdens het vegen klopt hij al.
  // Bewust zonder animatie: tik je tijdens het schuiven door, dan blijft hij anders tussen twee jaren hangen.
  useEffect(() => {
    const el = strip.current
    if (el && Math.round(el.scrollLeft / WIDTH) !== index) el.scrollLeft = index * WIDTH
  }, [index])

  return (
    <div className={`timeline ${disabled ? 'is-locked' : ''}`}>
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
          <button key={year} type="button" className="year" aria-pressed={year === value} disabled={disabled} onClick={() => onChange(year)}>{year}</button>
        ))}
      </div>
    </div>
  )
}

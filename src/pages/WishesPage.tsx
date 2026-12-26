import { useState, type FormEvent } from 'react'
import { useFamily } from '../lib/family'
import { facilityScores } from '../lib/rating'
import type { Facility, VoteLevel } from '../lib/types'

const LEVELS: { level: VoteLevel; label: string }[] = [
  { level: 'nice', label: 'Leuk' },
  { level: 'must', label: 'Moet' },
]

export default function WishesPage() {
  const { me, facilities, votes, isAdmin, save } = useFamily()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null) // wens die de beheerder aanpast
  const ranked = facilityScores(facilities, votes)
  const scores = new Map(ranked.map((s) => [s.facility.id, s]))
  // Belangrijkste bovenaan, vastgezet bij het openen: anders verspringt de lijst terwijl je stemt
  const [order] = useState(() => new Map(ranked.map((s, i) => [s.facility.id, i])))
  const sorted = [...facilities].sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || 0) // nieuw: onderaan

  async function add(e: FormEvent) {
    e.preventDefault()
    if ((await save('add_facility', { p_name: name })).ok) setName('')
  }

  return (
    <>
      <h1>Wensen</h1>
      <p className="muted">
        Tik aan wat jij belangrijk vindt; nog een keer tikken haalt je stem weg. “Moet” telt drie keer zo zwaar als “leuk”.
      </p>
      <ul className="tiles">
        {sorted.map((f) => {
          const { must, nice } = scores.get(f.id)!
          const mine = votes.find((v) => v.facility_id === f.id && v.profile_id === me.id)?.level
          const total = [must && `${must}× moet`, nice && `${nice}× leuk`].filter(Boolean).join(', ')
          if (editing === f.id) return <li key={f.id} className="tile-panel"><FacilityForm facility={f} onDone={() => setEditing(null)} /></li>
          return (
            <li key={f.id} className={`tile ${mine ? 'is-on' : ''}`}>
              <strong>{f.name}</strong>
              <span className="muted small">{total || 'Nog geen stemmen'}</span>
              <div className="tile-end">
                <div className="segmented" role="group" aria-label={`Jouw stem voor ${f.name}`}>
                  {LEVELS.map(({ level, label }) => (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={mine === level}
                      // Nog een keer tikken haalt je stem weg
                      onClick={() => void save('set_vote', { p_facility_id: f.id, p_level: mine === level ? null : level })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {isAdmin && <button className="tile-link" aria-label={`${f.name} aanpassen`} onClick={() => setEditing(f.id)}>Aanpassen</button>}
              </div>
            </li>
          )
        })}
      </ul>
      <form className="card form" onSubmit={add}>
        <h2>Mis je iets?</h2>
        <div className="inline-form">
          <input aria-label="Nieuwe faciliteit" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="bijv. Tafeltennistafel" required />
          <button className="btn btn-primary">Toevoegen</button>
        </div>
      </form>
    </>
  )
}

// Alleen voor de beheerder
function FacilityForm({ facility, onDone }: { facility: Facility; onDone: () => void }) {
  const { save } = useFamily()
  const [name, setName] = useState(facility.name)
  const [busy, setBusy] = useState(false)

  async function run(rpcName: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(rpcName, { p_id: facility.id, ...args })
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void run('rename_facility', { p_name: name }) }}>
      <label>Naam van de wens<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus /></label>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
        <button
          type="button"
          className="btn btn-small btn-danger"
          disabled={busy}
          onClick={() => confirm(`"${facility.name}" en alle stemmen erop verwijderen?`) && void run('delete_facility', {})}
        >
          Verwijderen
        </button>
      </div>
    </form>
  )
}

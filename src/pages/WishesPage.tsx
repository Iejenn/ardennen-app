import { useState, type FormEvent } from 'react'
import { useFamily } from '../lib/family'
import { facilityScores } from '../lib/rating'
import type { VoteLevel } from '../lib/types'

const LEVELS: { level: VoteLevel; label: string }[] = [
  { level: 'nice', label: 'Leuk' },
  { level: 'must', label: 'Moet' },
]

export default function WishesPage() {
  const { me, facilities, votes, isAdmin, save } = useFamily()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(false) // beheerder: verwijderknoppen tonen
  const scores = new Map(facilityScores(facilities, votes).map((s) => [s.facility.id, s]))

  async function add(e: FormEvent) {
    e.preventDefault()
    if ((await save('add_facility', { p_name: name })).ok) setName('')
  }

  return (
    <>
      <div className="page-head">
        <h1>Wensen</h1>
        {isAdmin && <button className="btn btn-small" onClick={() => setEditing(!editing)}>{editing ? 'Klaar' : 'Lijst aanpassen'}</button>}
      </div>
      <p className="muted">
        Tik aan wat jij belangrijk vindt; nog een keer tikken haalt je stem weg. “Moet” telt drie keer zo zwaar als “leuk”.
      </p>
      <ul className="tiles">
        {/* Vaste volgorde: anders verspringt de lijst terwijl je stemt */}
        {facilities.map((f) => {
          const { must, nice } = scores.get(f.id)!
          const mine = votes.find((v) => v.facility_id === f.id && v.profile_id === me.id)?.level
          const total = [must && `${must}× moet`, nice && `${nice}× leuk`].filter(Boolean).join(', ')
          return (
            <li key={f.id} className={`tile ${mine ? 'is-on' : ''}`}>
              <strong>{f.name}</strong>
              <span className="muted small">{total || 'Nog geen stemmen'}</span>
              {editing ? (
                <button
                  className="btn btn-small btn-danger tile-end"
                  aria-label={`${f.name} verwijderen`}
                  onClick={() => confirm(`"${f.name}" en alle stemmen erop verwijderen?`) && void save('delete_facility', { p_id: f.id })}
                >
                  Verwijderen
                </button>
              ) : (
                <div className="segmented tile-end" role="group" aria-label={`Jouw stem voor ${f.name}`}>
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
              )}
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

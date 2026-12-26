import { useState, type FormEvent } from 'react'
import Segmented from '../components/Segmented'
import { useFamily } from '../lib/family'
import { facilityScores } from '../lib/rating'
import type { VoteLevel } from '../lib/types'

export default function WishesPage() {
  const { me, facilities, votes, isAdmin, save } = useFamily()
  const [name, setName] = useState('')
  const scores = new Map(facilityScores(facilities, votes).map((s) => [s.facility.id, s]))

  async function add(e: FormEvent) {
    e.preventDefault()
    if ((await save('add_facility', { p_name: name })).ok) setName('')
  }

  return (
    <>
      <h1>Wensen</h1>
      <p className="muted">
        Stem op wat jij belangrijk vindt. Huizen krijgen een score op basis van alle stemmen; “moet” telt drie keer zo
        zwaar als “leuk”.
      </p>
      <section className="card">
        <ul className="rows">
          {/* Vaste volgorde: anders verspringt de lijst terwijl je stemt */}
          {facilities.map((f) => {
            const s = scores.get(f.id)!
            const mine = votes.find((v) => v.facility_id === f.id && v.profile_id === me.id)?.level ?? null
            return (
              <li key={f.id}>
                <div>
                  <strong>{f.name}</strong>
                  <div className="muted small">{s.must} × moet, {s.nice} × leuk</div>
                </div>
                <div className="row-controls">
                  <Segmented<VoteLevel | null>
                    label={`Jouw stem voor ${f.name}`}
                    value={mine}
                    options={[{ value: 'must', label: 'Moet' }, { value: 'nice', label: 'Leuk' }, { value: null, label: 'Maakt niet uit' }]}
                    onChange={(level) => void save('set_vote', { p_facility_id: f.id, p_level: level })}
                  />
                  {isAdmin && (
                    <button
                      className="btn btn-small btn-danger"
                      aria-label={`${f.name} verwijderen`}
                      onClick={() => confirm(`"${f.name}" en alle stemmen erop verwijderen?`) && void save('delete_facility', { p_id: f.id })}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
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

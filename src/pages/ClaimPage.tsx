import { useState } from 'react'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { isActive } from '../lib/members'
import type { Person } from '../lib/types'

// Eerste scherm na de familiecode: tik op je naam en je zit in het goede gezin
export default function ClaimPage({ onSkip }: { onSkip: () => void }) {
  const { me, households: all, persons, profiles, save } = useFamily()
  const [busy, setBusy] = useState(false)
  // Wie al bij een gezin hoort, kan alleen iemand uit dat gezin zijn
  const households = all.filter((h) => !me.household_id || h.id === me.household_id)
  const claimed = new Set(profiles.map((p) => p.person_id))

  async function claim(person: Person, household: string) {
    if (!await ask(`Ben jij ${person.name} van ${household}?`)) return
    setBusy(true)
    await save('claim_person', { p_person_id: person.id })
    setBusy(false)
  }

  return (
    <>
      <h1>Wie ben jij?</h1>
      <p className="muted">Tik op je naam. Daarna kun je jezelf en je gezin aanmelden.</p>
      {households.map((h) => {
        const free = persons.filter((p) => isActive(p) && p.household_id === h.id && !p.is_child && !claimed.has(p.id))
        if (!free.length) return null
        return (
          <section className="card" key={h.id}>
            <h2>{h.name}</h2>
            <div className="actions">
              {free.map((p) => (
                <button key={p.id} className="btn" disabled={busy} onClick={() => void claim(p, h.name)}>{p.name}</button>
              ))}
            </div>
          </section>
        )
      })}
      <button className="btn btn-link" onClick={onSkip}>Mijn naam staat er niet bij</button>
    </>
  )
}

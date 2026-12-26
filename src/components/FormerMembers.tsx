import { useState } from 'react'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { isActive } from '../lib/members'
import type { Person } from '../lib/types'

// Bevestiging bij "Gaat niet meer mee", voor één persoon of een heel gezin
export function StopForm({ people, name, onDone }: { people: Person[]; name: string; onDone: () => void }) {
  const { me, isAdmin, profiles, save } = useFamily()
  const [block, setBlock] = useState(false)
  const [busy, setBusy] = useState(false)
  const ids = people.map((p) => p.id)
  // Jezelf buitensluiten kan niet
  const hasAccount = profiles.some((x) => x.id !== me.id && !x.blocked
    && (x.person_id ? ids.includes(x.person_id) : x.household_id === people[0]?.household_id && people.length > 1))

  async function stop() {
    setBusy(true)
    const result = await save('set_persons_active', { p_person_ids: ids, p_active: false, ...(block && { p_access: false }) })
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <div className="form subform">
      <p><strong>{name} gaat niet meer mee?</strong></p>
      <p className="small">Oude reizen, kosten en foto's blijven zoals ze zijn. Bij nieuwe reizen {people.length > 1 ? 'staan ze' : `staat ${name}`} niet meer in de lijst. Terugzetten kan altijd.</p>
      {isAdmin && hasAccount && (
        <label className="check"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} />Ook de toegang tot de app stoppen</label>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => void stop()}>Gaat niet meer mee</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
      </div>
    </div>
  )
}

// Ingeklapte lijst onderaan bij Gezinnen
export function FormerMembers() {
  const { me, isAdmin, households, persons, profiles, save } = useFamily()
  const former = persons.filter((p) => !isActive(p))
  if (!former.length) return null

  async function restore(p: Person) {
    const blocked = isAdmin && profiles.some((x) => x.person_id === p.id && x.blocked)
    if (!await ask(`${p.name} gaat weer mee${blocked ? ' en krijgt weer toegang tot de app' : ''}?`)) return
    void save('set_persons_active', { p_person_ids: [p.id], p_active: true, ...(blocked && { p_access: true }) })
  }

  return (
    <details className="card">
      <summary>Gingen vroeger mee ({former.length})</summary>
      <ul className="rows">
        {former.map((p) => (
          <li key={p.id}>
            <div>
              <strong>{p.name}</strong>
              <div className="muted small">
                {households.find((h) => h.id === p.household_id)?.name}
                {isAdmin && profiles.some((x) => x.person_id === p.id && !x.blocked) && ' · kan nog in de app'}
              </div>
            </div>
            {(isAdmin || p.household_id === me.household_id) && (
              <div className="row-controls">
                <button className="btn btn-small" aria-label={`${p.name} gaat weer mee`} onClick={() => void restore(p)}>Gaat weer mee</button>
                <button
                  className="btn btn-small btn-danger"
                  aria-label={`${p.name} verwijderen`}
                  onClick={async () => await ask(removeText(p.name), 'Verwijderen') && void save('delete_person', { p_id: p.id })}
                >
                  Verwijderen
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}

export const removeText = (name: string) =>
  `${name} helemaal verwijderen? Diegene verdwijnt dan ook uit alle oude reizen en uit de ranglijst. Dit kan niet terug.`

import { useState, type FormEvent } from 'react'
import { useFamily } from '../lib/family'
import { isActive, isFormer } from '../lib/members'
import type { Person } from '../lib/types'

// "Naar een ander gezin": oude reizen, foto's en punten blijven aan de persoon hangen
export default function MoveForm({ person, onDone }: { person: Person; onDone: () => void }) {
  const { households, persons, save } = useFamily()
  const [to, setTo] = useState('new')
  const [name, setName] = useState('')
  const [along, setAlong] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const from = households.find((h) => h.id === person.household_id)
  const others = persons.filter((p) => p.household_id === person.household_id && p.id !== person.id && isActive(p))
  const targets = households.filter((h) => h.id !== person.household_id && !isFormer(h, persons))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const result = await save('move_persons', {
      p_person_ids: [person.id, ...along],
      ...(to === 'new' ? { p_new_name: name } : { p_household_id: to }),
    })
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <form className="form subform" onSubmit={submit}>
      <p><strong>{person.name} naar een ander gezin</strong></p>
      {others.length > 0 && (
        <fieldset className="plain">
          <legend>Wie verhuist er mee?</legend>
          {others.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={along.includes(p.id)} onChange={(e) => setAlong(e.target.checked ? [...along, p.id] : along.filter((id) => id !== p.id))} />
              {p.name}
            </label>
          ))}
        </fieldset>
      )}
      <label>
        Naar
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="new">Een nieuw gezin</option>
          {targets.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </label>
      {to === 'new' && (
        <label>Naam van het nieuwe gezin<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="bijv. de namen van het stel" /></label>
      )}
      <p className="muted small">
        {to === 'new' && `Het nieuwe gezin komt onder ${from?.name} te staan. `}Oude reizen blijven bewaard. Kosten die al zijn ingevuld, blijven bij {from?.name}.
      </p>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Verplaatsen</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
      </div>
    </form>
  )
}

import { useState, type FormEvent } from 'react'
import { useFamily } from '../lib/family'
import type { House } from '../lib/types'

// Hoe de familie het huis noemt. Iedereen mag hem bedenken of veranderen.
export default function HouseNickname({ house }: { house: House }) {
  const { save } = useFamily()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const result = await save('set_house_nickname', { p_house_id: house.id, p_nickname: name })
    setBusy(false)
    if (result.ok) setEditing(false)
  }

  if (!editing) {
    return (
      <p className="nickname">
        {house.nickname && <span>“{house.nickname}”</span>}
        <button type="button" className="tile-link" aria-label={house.nickname ? 'Bijnaam aanpassen' : undefined} onClick={() => { setName(house.nickname ?? ''); setEditing(true) }}>
          {house.nickname ? 'Aanpassen' : 'Bijnaam geven'}
        </button>
      </p>
    )
  }
  return (
    <form className="form subform" onSubmit={submit}>
      <label>Bijnaam<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Hoe noemen jullie dit huis?" autoComplete="off" autoFocus /></label>
      {house.nickname && <p className="muted small">Leeg opslaan haalt de bijnaam weg.</p>}
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={() => setEditing(false)}>Annuleren</button>
      </div>
    </form>
  )
}

import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useFamily } from '../lib/family'
import { today } from '../lib/format'
import type { Activity } from '../lib/types'

// Vaste lijst met ideeën voor alle reizen; stemmen doe je per reis, bij de agenda
export default function ActivitiesPage() {
  const { me, isAdmin, activities, trips } = useFamily()
  const [editing, setEditing] = useState<string | null>(null) // 'new' of een id
  const next = trips.find((t) => t.ends_on >= today())
  const close = () => setEditing(null)

  if (!activities) return <p className="card">Dit onderdeel komt eraan. De beheerder moet de database nog bijwerken.</p>
  return (
    <>
      <div className="page-head">
        <h1>Uitjes</h1>
        {editing !== 'new' && <button className="btn btn-primary btn-small" onClick={() => setEditing('new')}>Uitje toevoegen</button>}
      </div>
      <p className="muted">
        Activiteiten die leuk zijn om te doen. Stemmen en inplannen doe je per reis{next ? <>, bij <Link to={`/reis/${next.id}#agenda`}>{next.name}</Link></> : ''}.
      </p>
      {editing === 'new' && <div className="card"><ActivityForm onDone={close} /></div>}
      {!activities.length && editing !== 'new' && <p className="card muted">Nog geen uitjes. Voeg de eerste toe, bijvoorbeeld kajakken of een grot bezoeken.</p>}
      <ul className="tiles">
        {activities.map((a) => editing === a.id ? (
          <li key={a.id} className="tile-panel"><ActivityForm activity={a} onDone={close} /></li>
        ) : (
          <li key={a.id} className="tile">
            <strong>{a.name}</strong>
            {a.notes && <span className="muted small">{a.notes}</span>}
            <div className="tile-end tile-links">
              {a.url && <a className="tile-link" href={a.url} target="_blank" rel="noopener noreferrer">Bekijk</a>}
              {(isAdmin || a.added_by === me.id) && <button className="tile-link" aria-label={`${a.name} aanpassen`} onClick={() => setEditing(a.id)}>Aanpassen</button>}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

function ActivityForm({ activity, onDone }: { activity?: Activity; onDone: () => void }) {
  const { save } = useFamily()
  const [name, setName] = useState(activity?.name ?? '')
  const [url, setUrl] = useState(activity?.url ?? '')
  const [notes, setNotes] = useState(activity?.notes ?? '')
  const [busy, setBusy] = useState(false)

  async function run(rpcName: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(rpcName, args)
    setBusy(false)
    if (result.ok) onDone()
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    void run('save_activity', { p_id: activity?.id ?? null, p_name: name, p_url: url, p_notes: notes })
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>Wat?<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="bijv. Kajakken op de Ourthe" required autoFocus /></label>
      <label>Link (mag leeg)<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={1000} placeholder="https://" pattern="[hH][tT][tT][pP][sS]?://.*" /></label>
      <label>Opmerking (mag leeg)<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="bijv. vanaf 6 jaar, € 20 p.p." /></label>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
        {activity && <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => confirm(`"${activity.name}" en alle stemmen erop verwijderen?`) && void run('delete_activity', { p_id: activity.id })}>Verwijderen</button>}
      </div>
    </form>
  )
}

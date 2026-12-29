import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import WhatsAppShare from '../components/WhatsAppShare'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { byVotes } from '../lib/activities'
import { count, formatDay, today } from '../lib/format'
import type { Activity, Trip } from '../lib/types'

// Vaste lijst met ideeën voor alle reizen. Stemmen telt voor de eerstvolgende reis; inplannen doe je in de agenda.
export default function ActivitiesPage() {
  const { activities, activityVotes, trips } = useFamily()
  const [open, setOpen] = useState<string | null>(null) // 'new' of een id
  const next = trips.find((t) => t.ends_on >= today())
  // Volgorde vastzetten bij openen: anders springt de lijst onder je duim weg als je stemt
  const [order] = useState(() => byVotes(activities ?? [], activityVotes, next?.id).map((x) => x.activity.id))
  const place = (a: Activity) => (order.includes(a.id) ? order.indexOf(a.id) : order.length)

  if (!activities) return <p className="card">Dit onderdeel komt eraan. De beheerder moet de database nog bijwerken.</p>
  return (
    <>
      <div className="page-head">
        <h1>Uitjes</h1>
        {open !== 'new' && <button className="btn btn-primary btn-small" onClick={() => setOpen('new')}>Uitje toevoegen</button>}
      </div>
      {next && activities.length > 0 && (
        <>
          <p className="muted small">Tik op het hartje als je er zin in hebt. Stemmen tellen voor <Link to={`/reis/${next.id}#agenda`}>{next.name}</Link>; daar plan je ze ook in.</p>
          <p><WhatsAppShare path="uitjes" text={`Hoi familie! Kunnen jullie in de app nog een hartje geven aan de uitjes waar je zin in hebt? Het is voor ${next.name}.`} /></p>
        </>
      )}
      {open === 'new' && <div className="card"><ActivityForm onDone={() => setOpen(null)} /></div>}
      {!activities.length && open !== 'new' && <p className="card muted">Nog geen uitjes. Voeg de eerste toe, bijvoorbeeld kajakken of een grot bezoeken.</p>}
      {activities.length > 0 && (
        <ul className="card ideas">
          {[...activities].sort((a, b) => place(a) - place(b)).map((a) => (
            <ActivityRow key={a.id} activity={a} trip={next} open={open === a.id} onToggle={() => setOpen(open === a.id ? null : a.id)} />
          ))}
        </ul>
      )}
    </>
  )
}

// Eén regel per uitje: naam en hartje. Tik op de naam voor de rest.
function ActivityRow({ activity: a, trip, open, onToggle }: { activity: Activity; trip?: Trip; open: boolean; onToggle: () => void }) {
  const { me, isAdmin, profiles, plans, activityVotes, save } = useFamily()
  const [editing, setEditing] = useState(false)
  // Dichtgeklapt (ook door een andere te openen): volgende keer niet meteen weer het formulier
  useEffect(() => { if (!open) setEditing(false) }, [open])
  const votes = activityVotes.filter((v) => v.trip_id === trip?.id && v.activity_id === a.id)
  const serverMine = votes.some((v) => v.profile_id === me.id)
  const [optimisticMine, setOptimisticMine] = useState<{ value: boolean; serverValue: boolean } | null>(null)
  const [voteBusy, setVoteBusy] = useState(false)
  const mine = optimisticMine?.serverValue === serverMine ? optimisticMine.value : serverMine
  const visibleCount = votes.length + Number(mine) - Number(serverMine)
  const names = votes.map((v) => profiles.find((p) => p.id === v.profile_id)?.display_name ?? '?')
  const planned = (plans ?? []).filter((p) => p.trip_id === trip?.id && p.activity_id === a.id)
  // Zin in of niet. De database kent ook 'want' en 'join' (oude stemmen); die tellen gewoon als hartje.
  async function vote() {
    if (!trip) return
    const next = !mine
    setOptimisticMine({ value: next, serverValue: serverMine })
    setVoteBusy(true)
    const result = await save('set_activity_vote', { p_trip_id: trip.id, p_activity_id: a.id, p_level: next ? 'nice' : null })
    if (!result.ok) setOptimisticMine(null)
    setVoteBusy(false)
  }

  if (open && editing) return <li><ActivityForm activity={a} onDone={() => setEditing(false)} /></li>
  return (
    <li>
      <div className="idea-head">
        <button className="idea-name" aria-expanded={open} onClick={onToggle}>
          <strong>{a.name}</strong>
          {planned.length > 0 && <span className="small tile-planned">Gepland op {planned.map((p) => formatDay(p.day)).join(', ')}</span>}
        </button>
        {trip && (
          <button className="heart heart-like" aria-pressed={mine} aria-label={`${a.name}: zin in, ${count(visibleCount, 'stem', 'stemmen')}`} disabled={voteBusy} onClick={() => void vote()}>
            {mine ? '♥' : '♡'}{visibleCount > 0 && <span>{visibleCount}</span>}
          </button>
        )}
      </div>
      {open && (
        <div className="idea-more">
          {a.notes && <p className="small">{a.notes}</p>}
          {trip && <p className="muted small">{names.length ? `Zin in: ${names.join(', ')}` : 'Nog geen hartjes'}</p>}
          <div className="tile-links">
            {a.url && <a className="tile-link" href={a.url} target="_blank" rel="noopener noreferrer">Bekijk</a>}
            {(isAdmin || a.added_by === me.id) && <button className="tile-link" aria-label={`${a.name} aanpassen`} onClick={() => setEditing(true)}>Aanpassen</button>}
          </div>
        </div>
      )}
    </li>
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
      <h2>{activity ? 'Uitje aanpassen' : 'Nieuw uitje'}</h2>
      <label>Wat?<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="bijv. Kajakken op de Ourthe" required autoFocus /></label>
      <label>Link (mag leeg)<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={1000} placeholder="https://" pattern="[hH][tT][tT][pP][sS]?://.*" /></label>
      <label>Opmerking (mag leeg)<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="bijv. vanaf 6 jaar, € 20 p.p." /></label>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
        {activity && <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={async () => await ask(`"${activity.name}" en alle stemmen erop verwijderen?`, 'Verwijderen') && void run('delete_activity', { p_id: activity.id })}>Verwijderen</button>}
      </div>
    </form>
  )
}

import { useState, type FormEvent } from 'react'
import { useFamily } from '../lib/family'
import type { Trip } from '../lib/types'

export default function TripForm({ trip, onDone }: { trip?: Trip; onDone: () => void }) {
  const { save } = useFamily()
  const [name, setName] = useState(trip?.name ?? '')
  const [destination, setDestination] = useState(trip?.destination ?? '')
  const [from, setFrom] = useState(trip?.starts_on ?? '')
  const [to, setTo] = useState(trip?.ends_on ?? '')
  const [replyBy, setReplyBy] = useState(trip?.reply_by ?? '')
  const [notes, setNotes] = useState(trip?.notes ?? '')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const result = await save('save_trip', {
      p_id: trip?.id ?? null, p_name: name, p_starts_on: from, p_ends_on: to, p_destination: destination, p_notes: notes,
      p_reply_by: replyBy || null,
    })
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{trip ? 'Reis aanpassen' : 'Nieuwe reis'}</h2>
      <label>Naam<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="bijv. Ardennen voorjaar" required /></label>
      <label>Plaats of streek<input value={destination} onChange={(e) => setDestination(e.target.value)} maxLength={100} /></label>
      <div className="grid-2">
        <label>Aankomst<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
        <label>Vertrek<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} required /></label>
      </div>
      <label>Uiterlijk reageren (mag leeg)<input type="date" value={replyBy} max={from} onChange={(e) => setReplyBy(e.target.value)} /></label>
      <label>Opmerkingen<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={3} /></label>
      <div className="actions">
        <button className="btn btn-primary" disabled={busy}>Opslaan</button>
        <button type="button" className="btn" onClick={onDone}>Annuleren</button>
      </div>
    </form>
  )
}

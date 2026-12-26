import { useState } from 'react'
import { useFamily } from '../lib/family'
import { roommates } from '../lib/rooms'
import type { Person, Trip } from '../lib/types'
import Segmented from './Segmented'

type Bed = 'double' | 'single'
const BEDS: { value: Bed; label: string }[] = [
  { value: 'double', label: '2-persoonsbed' },
  { value: 'single', label: 'Losse bedden' },
]

// "Deelt kamer met": per reis, ook met iemand uit een ander gezin
export default function RoomShare({ trip, person }: { trip: Trip; person: Person }) {
  const { households, persons, participation, rooms, roomMembers, save } = useFamily()
  const [withId, setWithId] = useState('')
  const [bed, setBed] = useState<Bed>('double')
  const [busy, setBusy] = useState(false)

  const mates = roommates(trip.id, person.id, roomMembers)
  const roomId = roomMembers.find((m) => m.trip_id === trip.id && m.person_id === person.id)?.room_id
  const room = mates.length ? rooms.find((r) => r.id === roomId) : undefined
  const notGoing = new Set(participation.filter((p) => p.trip_id === trip.id && p.status === 'no').map((p) => p.person_id))
  const options = persons.filter((p) => p.id !== person.id && !mates.includes(p.id) && !notGoing.has(p.id))

  async function run(name: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(name, args)
    setBusy(false)
    if (result.ok) setWithId('')
  }

  return (
    <details>
      <summary>{room ? 'Kamer aanpassen' : 'Kamer delen?'}</summary>
      <div className="form subform">
        {room && (
          <div className="row-controls">
            <Segmented<Bed>
              label={`Bed voor ${person.name}`}
              value={room.double_bed ? 'double' : 'single'}
              options={BEDS}
              disabled={busy}
              onChange={(b) => void run('set_room_bed', { p_room_id: room.id, p_double_bed: b === 'double' })}
            />
            <button className="btn btn-small btn-danger" disabled={busy} onClick={() => void run('leave_room', { p_trip_id: trip.id, p_person_id: person.id })}>
              Niet meer delen
            </button>
          </div>
        )}
        <label>
          {room ? 'Nog iemand erbij' : 'Deelt kamer met'}
          <select aria-label={`${person.name} deelt kamer met`} value={withId} onChange={(e) => setWithId(e.target.value)}>
            <option value="">Kies een persoon</option>
            {households.map((h) => {
              const own = options.filter((p) => p.household_id === h.id)
              return own.length > 0 && (
                <optgroup key={h.id} label={h.name}>
                  {own.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </optgroup>
              )
            })}
          </select>
        </label>
        {!room && <Segmented<Bed> label="Soort bed" value={bed} options={BEDS} onChange={setBed} />}
        <button
          className="btn btn-primary btn-small"
          disabled={!withId || busy}
          onClick={() => void run('share_room', { p_trip_id: trip.id, p_person_id: person.id, p_with_id: withId, p_double_bed: bed === 'double' })}
        >
          Opslaan
        </button>
      </div>
    </details>
  )
}

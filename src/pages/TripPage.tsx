import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Agenda from '../components/Agenda'
import CostList from '../components/CostList'
import HouseList from '../components/HouseList'
import PhotoAlbum from '../components/PhotoAlbum'
import RoomShare from '../components/RoomShare'
import Segmented from '../components/Segmented'
import TripForm from '../components/TripForm'
import { useFamily } from '../lib/family'
import { addDays, count, countdown, formatDay, formatRange, today } from '../lib/format'
import { tripPersons } from '../lib/members'
import { removePhotoFiles } from '../lib/photos'
import { peakNeeds, roommates } from '../lib/rooms'
import type { ParticipationStatus, Person, Trip } from '../lib/types'

type Tab = 'people' | 'houses' | 'agenda' | 'costs' | 'photos'

const STATUS_LABELS: Record<ParticipationStatus, string> = { yes: 'Gaat mee', maybe: 'Misschien', no: 'Gaat niet mee' }

export default function TripPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { trips, households, persons: everyone, participation, rooms, roomMembers, plans, photos, me, isAdmin, save } = useFamily()
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<Tab>(() => (location.hash === '#agenda' && plans ? 'agenda' : 'people'))
  const [includeMaybe, setIncludeMaybe] = useState(true)
  const trip = trips.find((t) => t.id === id)

  if (!trip) return <p className="card">Deze reis bestaat niet (meer). <Link to="/">Naar alle reizen</Link></p>

  const persons = tripPersons(trip, everyone, participation, today()) // zonder wie niet meer meegaat
  const left = countdown(trip.starts_on, trip.ends_on)
  const joining = new Set(
    participation
      .filter((p) => p.trip_id === trip.id && (p.status === 'yes' || (includeMaybe && p.status === 'maybe')))
      .map((p) => p.person_id),
  )
  const going = new Set(participation.filter((p) => p.trip_id === trip.id && p.status === 'yes').map((p) => p.person_id))
  const joiningHouseholds = households.filter((h) => persons.some((p) => p.household_id === h.id && joining.has(p.id)))
  const needs = peakNeeds(trip, persons, participation, includeMaybe, rooms, roomMembers)
  const pets = joiningHouseholds.reduce((sum, h) => sum + h.pets, 0)
  const sorted = [...households].sort((a, b) => Number(b.id === me.household_id) - Number(a.id === me.household_id))

  return (
    <>
      <Link to="/" className="back">← Alle reizen</Link>
      {editing ? (
        <TripForm trip={trip} onDone={() => setEditing(false)} />
      ) : (
        <div className="card trip-head forest">
          <h1>{trip.name}</h1>
          <p>{formatRange(trip.starts_on, trip.ends_on)}{trip.destination && ` · ${trip.destination}`}</p>
          {left && <p className="countdown">{left}</p>}
          {trip.notes && <p className="notes">{trip.notes}</p>}
          {isAdmin && (
            <div className="actions">
              <button className="btn btn-small" onClick={() => setEditing(true)}>Aanpassen</button>
              <button
                className="btn btn-small btn-danger"
                onClick={async () => {
                  const album = (photos ?? []).filter((p) => p.trip_id === trip.id)
                  if (!confirm(`"${trip.name}" met alle aanmeldingen, huizen${album.length ? ` en ${count(album.length, 'foto', "foto's")}` : ''} verwijderen?`)) return
                  if (!(await save('delete_trip', { p_id: trip.id })).ok) return
                  void removePhotoFiles(album) // bestanden gaan niet vanzelf mee
                  navigate('/')
                }}
              >
                Verwijderen
              </button>
            </div>
          )}
        </div>
      )}

      <div className="trip-tabs">
      <Segmented<Tab>
        label="Onderdeel van de reis"
        value={tab}
        options={[
          { value: 'people', label: 'Wie' }, { value: 'houses', label: 'Huizen' },
          ...(plans ? [{ value: 'agenda' as const, label: 'Agenda' }] : []), { value: 'costs', label: 'Kosten' },
          ...(photos ? [{ value: 'photos' as const, label: "Foto's" }] : []),
        ]}
        onChange={setTab}
      />
      </div>

      {tab === 'people' && (
        <>
          <Responses trip={trip} persons={persons} />
      <section className="card">
        <h2>Dit hebben we nodig</h2>
        <dl className="stats">
          <div><dt>Personen</dt><dd>{needs.people}</dd></div>
          <div><dt>Slaapkamers</dt><dd>{needs.rooms}</dd></div>
          <div><dt>2-persoons bedden</dt><dd>{needs.doubleBeds}</dd></div>
          <div><dt>1-persoons bedden</dt><dd>{needs.singleBeds}</dd></div>
          <div><dt>Kinderbedjes</dt><dd>{needs.cots}</dd></div>
          <div><dt>Huisdieren</dt><dd>{pets}</dd></div>
        </dl>
        <label className="check">
          <input type="checkbox" checked={includeMaybe} onChange={(e) => setIncludeMaybe(e.target.checked)} />
          “Misschien” meetellen
        </label>
        <p className="muted small">Berekend voor de drukste nacht.</p>
      </section>
      <h2>Wie gaat er mee?</h2>
      {!persons.length && <p className="card">Er zijn nog geen personen. <Link to="/gezinnen">Vul je gezin in</Link>.</p>}
      {sorted.map((h) => {
        const members = persons.filter((p) => p.household_id === h.id)
        if (!members.length) return null
        const needed = peakNeeds(trip, members, participation, includeMaybe, rooms, roomMembers).rooms
        // Een kamer die met een ander gezin wordt gedeeld telt bij beide gezinnen; zeg dat erbij
        const mixed = members.some((p) => joining.has(p.id) && roommates(trip.id, p.id, roomMembers).some((x) => joining.has(x) && !members.some((m) => m.id === x)))
        return (
          <section className="card" key={h.id}>
            <div className="page-head">
              <h3>{h.name}</h3>
              {needed > 0 && <span className="badge">{count(needed, 'kamer', 'kamers')}{mixed && ', deels gedeeld'}</span>}
            </div>
            {(isAdmin || h.id === me.household_id) && members.length > 1 && !members.every((p) => going.has(p.id)) && (
              <button
                className="btn btn-primary btn-small"
                onClick={() => void save('set_household_participation', { p_trip_id: trip.id, p_household_id: h.id, p_status: 'yes' })}
              >
                Iedereen gaat mee
              </button>
            )}
            <ul className="tiles">
              {members.map((p) => <PersonTile key={p.id} trip={trip} person={p} persons={persons} canEdit={isAdmin || h.id === me.household_id} />)}
            </ul>
          </section>
        )
      })}
        </>
      )}
      {tab === 'houses' && <HouseList trip={trip} needs={needs} pets={pets} householdIds={new Set(joiningHouseholds.map((h) => h.id))} />}
      {tab === 'agenda' && <Agenda trip={trip} />}
      {tab === 'photos' && <PhotoAlbum trip={trip} />}
      {tab === 'costs' && <CostList trip={trip} />}
    </>
  )
}

// Stand van de aanmeldingen, met wie er nog moet reageren
function Responses({ trip, persons }: { trip: Trip; persons: Person[] }) {
  const { households, participation } = useFamily()
  const status = new Map(participation.filter((p) => p.trip_id === trip.id).map((p) => [p.person_id, p.status]))
  const total = (s: ParticipationStatus) => persons.filter((p) => status.get(p.id) === s).length
  const tone = (s: ParticipationStatus) => (total(s) ? `status-${s}` : undefined) // een nul blijft neutraal
  const pending = persons.filter((p) => !status.has(p.id))
  if (!persons.length) return null

  return (
    <section className="card">
      <h2>Aanmeldingen</h2>
      <dl className="stats stats-4">
        <div><dt>Ja</dt><dd className={tone('yes')}>{total('yes')}</dd></div>
        <div><dt>Misschien</dt><dd className={tone('maybe')}>{total('maybe')}</dd></div>
        <div><dt>Nee</dt><dd className={tone('no')}>{total('no')}</dd></div>
        <div><dt>Nog open</dt><dd>{pending.length}</dd></div>
      </dl>
      {pending.length === 0 && <p className="muted">Iedereen heeft gereageerd.</p>}
      {pending.length > 0 && trip.reply_by && (
        <p className={trip.reply_by < today() ? 'error' : undefined}>
          {trip.reply_by < today() ? 'Reageren kon tot en met' : 'Graag reageren uiterlijk'} {formatDay(trip.reply_by)}.
        </p>
      )}
      {pending.length > 0 && (
        <div className="small">
          <p className="muted">Nog niet gereageerd:</p>
          {households.map((h) => {
            const names = pending.filter((p) => p.household_id === h.id).map((p) => p.name)
            return names.length > 0 && <p key={h.id}>{h.name}: {names.join(', ')}</p>
          })}
        </div>
      )}
    </section>
  )
}

function PersonTile({ trip, person, persons, canEdit }: { trip: Trip; person: Person; persons: Person[]; canEdit: boolean }) {
  const { households, participation, roomMembers, save } = useFamily()
  const [open, setOpen] = useState(false)
  const current = participation.find((p) => p.trip_id === trip.id && p.person_id === person.id)
  const arrives = current?.arrives_on ?? trip.starts_on
  const leaves = current?.leaves_on ?? trip.ends_on
  const joins = current && current.status !== 'no'
  const partly = arrives !== trip.starts_on || leaves !== trip.ends_on
  const mates = roommates(trip.id, person.id, roomMembers).flatMap((id) => {
    const mate = persons.find((p) => p.id === id)
    if (!mate) return [] // gaat niet meer mee
    return mate.household_id === person.household_id ? mate.name : `${mate.name} (${households.find((h) => h.id === mate.household_id)?.name})`
  })

  const update = (status: ParticipationStatus, from = arrives, to = leaves) =>
    void save('set_participation', { p_trip_id: trip.id, p_person_id: person.id, p_status: status, p_arrives_on: from, p_leaves_on: to })

  return (
    <>
      <li className={`tile ${open && joins ? 'is-open' : ''}`}>
        <strong>{person.name}</strong>
        {(!canEdit || !current || current.status === 'maybe') && (
          <span className={`small ${current ? `status-${current.status}` : 'muted'}`}>{current ? STATUS_LABELS[current.status] : 'Nog niets ingevuld'}</span>
        )}
        {joins && partly && <span className="muted small">{formatDay(arrives)} t/m {formatDay(leaves)}</span>}
        {joins && mates.length > 0 && <span className="muted small">Deelt kamer met {mates.join(', ')}</span>}
        {canEdit && (
          <div className="tile-end">
            <Segmented<ParticipationStatus | null>
              label={`Gaat ${person.name} mee?`}
              value={current?.status ?? null}
              options={[{ value: 'yes', label: 'Ja' }, { value: 'maybe', label: '?', title: 'Misschien' }, { value: 'no', label: 'Nee' }]}
              onChange={(s) => s && update(s)}
            />
            {joins && (
              <button className="tile-link" aria-expanded={open} aria-label={`Dagen en kamer van ${person.name}`} onClick={() => setOpen(!open)}>
                {open ? 'Sluiten' : 'Dagen & kamer'}
              </button>
            )}
          </div>
        )}
      </li>
      {canEdit && joins && open && (
        <li className="tile-panel">
          <h4>{person.name}</h4>
          <div className="grid-2">
            <label>Aankomst<DayPick value={arrives} label={`Aankomst ${person.name}`} from={trip.starts_on} to={addDays(leaves, -1)} onPick={(d) => update(current.status, d, leaves)} /></label>
            <label>Vertrek<DayPick value={leaves} label={`Vertrek ${person.name}`} from={addDays(arrives, 1)} to={trip.ends_on} onPick={(d) => update(current.status, arrives, d)} /></label>
          </div>
          <RoomShare trip={trip} person={person} persons={persons} />
        </li>
      )}
    </>
  )
}


// Keuzelijst in plaats van een datumveld: zo kun je alleen dagen binnen de reis kiezen
function DayPick({ value, label, from, to, onPick }: { value: string; label: string; from: string; to: string; onPick: (d: string) => void }) {
  const days: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  return (
    <select aria-label={label} value={value} onChange={(e) => onPick(e.target.value)}>
      {days.map((d) => <option key={d} value={d}>{formatDay(d)}</option>)}
    </select>
  )
}

import LoadingScreen from '../components/LoadingScreen'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Agenda from '../components/Agenda'
import CostList from '../components/CostList'
import FamilyCards from '../components/FamilyCards'
import HouseList from '../components/HouseList'
import PhotoAlbum from '../components/PhotoAlbum'
import RoomShare from '../components/RoomShare'
import Segmented from '../components/Segmented'
import TripLists from '../components/TripLists'
import TripForm from '../components/TripForm'
import WhatsAppShare from '../components/WhatsAppShare'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { addDays, count, countdown, formatDay, formatRange, listNames, today } from '../lib/format'
import { tripPersons } from '../lib/members'
import { removePhotoFiles } from '../lib/photos'
import { removeReceiptFiles } from '../lib/receipts'
import { peakNeeds, roommates } from '../lib/rooms'
import type { ParticipationStatus, Person, Trip } from '../lib/types'

type Tab = 'people' | 'houses' | 'agenda' | 'lists' | 'costs' | 'photos'

const STATUS_LABELS: Record<ParticipationStatus, string> = { yes: 'Gaat mee', maybe: 'Misschien', no: 'Gaat niet mee' }
const PAST_LABELS: Record<ParticipationStatus, string> = { yes: 'Ging mee', maybe: 'Misschien', no: 'Ging niet mee' }

export default function TripPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { trips, households, persons: everyone, participation, rooms, roomMembers, plans, photos, items, expenses, receipts, me, isAdmin, save, settled } = useFamily()
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<Tab>(() => {
    if (location.hash === '#agenda' && plans) return 'agenda'
    if (location.hash === '#kosten') return 'costs'
    if (location.hash === '#huizen') return 'houses'
    if (location.hash === '#fotos' && photos) return 'photos'
    return 'people'
  })
  const [countMaybe, setCountMaybe] = useState(true)
  const trip = trips.find((t) => t.id === id)

  if (!trip && !settled) return <LoadingScreen /> // misschien net toegevoegd
  if (!trip) return <p className="card">Deze reis bestaat niet (meer). <Link to="/">Naar alle reizen</Link></p>

  const past = trip.ends_on < today()
  const includeMaybe = countMaybe && !past // achteraf telt alleen wie er echt was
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
          {past && <p><Link className="btn btn-primary btn-small btn-block" to={`/reis/${trip.id}/terugblik`}>Bekijk de terugblik</Link></p>}
          {isAdmin && (
            <div className="actions">
              <button className="btn btn-small" onClick={() => setEditing(true)}>Aanpassen</button>
              <button
                className="btn btn-small btn-danger"
                onClick={async () => {
                  const album = (photos ?? []).filter((p) => p.trip_id === trip.id)
                  const slips = (receipts ?? []).filter((r) => expenses.some((e) => e.id === r.expense_id && e.trip_id === trip.id))
                  if (!await ask(`"${trip.name}" helemaal verwijderen? Ook ${listNames(['de aanmeldingen', 'huizen', 'agenda', 'lijsten', 'kosten', ...(album.length ? [count(album.length, 'foto', "foto's")] : [])])} gaan weg. Dit kan niet terug.`, 'Verwijderen')) return
                  if (!(await save('delete_trip', { p_id: trip.id })).ok) return
                  void removePhotoFiles(album) // bestanden gaan niet vanzelf mee
                  void removeReceiptFiles(slips)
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
          ...(plans ? [{ value: 'agenda' as const, label: 'Agenda' }] : []),
          ...(items ? [{ value: 'lists' as const, label: 'Lijsten' }] : []), { value: 'costs', label: 'Kosten' },
          ...(photos ? [{ value: 'photos' as const, label: "Foto's" }] : []),
        ]}
        onChange={setTab}
      />
      </div>

      {tab === 'people' && (
        <>
      {/* Achteraf valt er niets meer te regelen: dan alleen wie er mee was */}
      {!past && <Responses trip={trip} persons={persons} />}
      {!past && <section className="card">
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
          <input type="checkbox" checked={includeMaybe} onChange={(e) => setCountMaybe(e.target.checked)} />
          “Misschien” meetellen
        </label>
        <p className="muted small">Berekend voor de drukste nacht.</p>
      </section>}
      <h2>{past ? 'Wie ging er mee?' : 'Wie gaat er mee?'}</h2>
      {!persons.length && <p className="card">Er zijn nog geen personen. <Link to="/gezinnen">Vul je gezin in</Link>.</p>}
      {persons.length > 0 && <p className="muted small">Tik op een naam om te kiezen: ja, misschien of nee.</p>}
      <FamilyCards households={households.filter((h) => persons.some((p) => p.household_id === h.id))} ownId={me.household_id}>
        {(h) => {
          const members = persons.filter((p) => p.household_id === h.id)
          const needed = peakNeeds(trip, members, participation, includeMaybe, rooms, roomMembers).rooms
          // Een kamer die met een ander gezin wordt gedeeld telt bij beide gezinnen; zeg dat erbij
          const mixed = members.some((p) => joining.has(p.id) && roommates(trip.id, p.id, roomMembers).some((x) => joining.has(x) && !members.some((m) => m.id === x)))
          const canEdit = isAdmin || h.id === me.household_id
          return (
            <>
              <div className="family-head">
                <h3>{h.name}</h3>
                {needed > 0 && <span className="muted small">{count(needed, 'kamer', 'kamers')}{mixed && ', deels gedeeld'}</span>}
                {canEdit && members.length > 1 && !members.every((p) => going.has(p.id)) && (
                  <button className="tile-link" aria-label={`Iedereen van ${h.name} ${past ? 'ging' : 'gaat'} mee`} onClick={() => void save('set_household_participation', { p_trip_id: trip.id, p_household_id: h.id, p_status: 'yes' })}>
                    Iedereen mee
                  </button>
                )}
              </div>
              <SignUps
                trip={trip}
                members={members}
                persons={persons}
                canEdit={canEdit}
              />
            </>
          )
        }}
      </FamilyCards>
        </>
      )}
      {tab === 'houses' && <HouseList trip={trip} needs={needs} pets={pets} householdIds={new Set(joiningHouseholds.map((h) => h.id))} />}
      {tab === 'agenda' && <Agenda trip={trip} />}
      {tab === 'lists' && <TripLists trip={trip} />}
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
        <details className="small">
          <summary>Wie moet er nog reageren?</summary>
          {households.map((h) => {
            const names = pending.filter((p) => p.household_id === h.id).map((p) => p.name)
            return names.length > 0 && <p key={h.id}>{h.name}: {names.join(', ')}</p>
          })}
        </details>
      )}
      {pending.length > 0 && (
        <p className="share-row">
          <WhatsAppShare
            path={`?reis=${trip.id}`}
            text={`Hoi familie! Gaan jullie mee naar ${trip.name}? (${formatRange(trip.starts_on, trip.ends_on)})\nVul het${trip.reply_by && trip.reply_by >= today() ? ` uiterlijk ${formatDay(trip.reply_by)}` : ''} in de app in. Eén iemand kan het voor het hele gezin doen.\n\nNog geen antwoord van: ${pending.map((p) => p.name).join(', ')}.\n`}
          />
        </p>
      )}
    </section>
  )
}

const MARKS: Record<ParticipationStatus, string> = { yes: '✓', maybe: '?', no: '✕' }

// Eén gezin als kleine labels, gekleurd naar het antwoord. Tik op een label voor ja/nee, dagen en kamer.
function SignUps({ trip, members, persons, canEdit }: { trip: Trip; members: Person[]; persons: Person[]; canEdit: boolean }) {
  const { households, participation, roomMembers } = useFamily()
  const [openId, setOpenId] = useState<string | null>(null)
  const open = members.find((p) => p.id === openId)
  const answer = (p: Person) => participation.find((x) => x.trip_id === trip.id && x.person_id === p.id)

  // Alleen wat afwijkt: kortere dagen of een kamer delen
  const details = members.flatMap((p) => {
    const x = answer(p)
    if (!x || x.status === 'no') return []
    const from = x.arrives_on ?? trip.starts_on
    const to = x.leaves_on ?? trip.ends_on
    const mates = roommates(trip.id, p.id, roomMembers).flatMap((id) => {
      const mate = persons.find((m) => m.id === id)
      if (!mate) return [] // gaat niet meer mee
      return mate.household_id === p.household_id ? mate.name : `${mate.name} (${households.find((h) => h.id === mate.household_id)?.name})`
    })
    const parts = [
      ...(from !== trip.starts_on || to !== trip.ends_on ? [`${formatDay(from)} t/m ${formatDay(to)}`] : []),
      ...(mates.length ? [`deelt kamer met ${mates.join(', ')}`] : []),
    ]
    return parts.length ? [{ id: p.id, text: `${p.name}: ${parts.join(', ')}` }] : []
  })

  return (
    <>
      <ul className="chips">
        {members.map((p) => {
          const status = answer(p)?.status
          const label = <>{status && <span aria-hidden="true">{MARKS[status]}</span>}{p.name}</>
          const spoken = status ? (trip.ends_on < today() ? PAST_LABELS : STATUS_LABELS)[status] : 'Nog niets ingevuld'
          return (
            <li key={p.id}>
              {canEdit
                ? <button className={`chip is-${status ?? 'open'}`} aria-label={`Aanmelding van ${p.name}: ${spoken}`} aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? null : p.id)}>{label}</button>
                : <span className={`chip is-${status ?? 'open'}`} role="img" aria-label={`${p.name}: ${spoken}`}>{label}</span>}
            </li>
          )
        })}
      </ul>
      {details.map((d) => <p key={d.id} className="muted small">{d.text}</p>)}
      {canEdit && open && <SignUpForm key={open.id} trip={trip} person={open} persons={persons} onClose={() => setOpenId(null)} />}
    </>
  )
}

function SignUpForm({ trip, person, persons, onClose }: { trip: Trip; person: Person; persons: Person[]; onClose: () => void }) {
  const { participation, save } = useFamily()
  const current = participation.find((p) => p.trip_id === trip.id && p.person_id === person.id)
  const question = `${trip.ends_on < today() ? 'Ging' : 'Gaat'} ${person.name} mee?`
  const arrives = current?.arrives_on ?? trip.starts_on
  const leaves = current?.leaves_on ?? trip.ends_on
  const update = (status: ParticipationStatus, from = arrives, to = leaves) =>
    void save('set_participation', { p_trip_id: trip.id, p_person_id: person.id, p_status: status, p_arrives_on: from, p_leaves_on: to })

  return (
    <div className="form subform">
      <div className="page-head">
        <h4>{question}</h4>
        <button type="button" className="tile-link" onClick={onClose}>Sluiten</button>
      </div>
      <Segmented<ParticipationStatus | null>
        label={question}
        value={current?.status ?? null}
        options={[{ value: 'yes', label: 'Ja' }, { value: 'maybe', label: 'Misschien' }, { value: 'no', label: 'Nee' }]}
        onChange={(s) => s && update(s)}
      />
      {current && current.status !== 'no' && (
        <>
          <div className="grid-2">
            <label>Aankomst<DayPick value={arrives} label={`Aankomst ${person.name}`} from={trip.starts_on} to={addDays(leaves, -1)} onPick={(d) => update(current.status, d, leaves)} /></label>
            <label>Vertrek<DayPick value={leaves} label={`Vertrek ${person.name}`} from={addDays(arrives, 1)} to={trip.ends_on} onPick={(d) => update(current.status, arrives, d)} /></label>
          </div>
          <RoomShare trip={trip} person={person} persons={persons} />
        </>
      )}
    </div>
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

import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import TripForm from '../components/TripForm'
import TripMap from '../components/TripMap'
import TripMemory from '../components/TripMemory'
import { useFamily } from '../lib/family'
import { cents, count, countdown, daysBetween, formatDay, formatRange, replyTime, today } from '../lib/format'
import { tripPersons } from '../lib/members'
import { dueSoon } from '../lib/payments'
import type { ParticipationStatus, Trip } from '../lib/types'

export default function TripsPage() {
  const { me, trips, isAdmin } = useFamily()
  const [adding, setAdding] = useState(false)
  const upcoming = trips.filter((t) => t.ends_on >= today())
  const past = trips.filter((t) => t.ends_on < today()).reverse()

  return (
    <>
      <div className="page-head">
        <h1>Reizen</h1>
        {isAdmin && !adding && <button className="btn btn-primary btn-small" onClick={() => setAdding(true)}>Reis toevoegen</button>}
      </div>
      {!me.household_id && (
        <p className="notice">
          Je hoort nog niet bij een gezin. <Link to="/gezinnen">Kies of maak je gezin</Link>, dan kun je je aanmelden.
        </p>
      )}
      {adding && <TripForm onDone={() => setAdding(false)} />}
      {!upcoming.length && !adding && (
        <p className="card muted">Er staat nog geen reis gepland.{!isAdmin && ' De beheerder kan er een toevoegen.'}</p>
      )}
      {/* Net thuis: wijs op de terugblik zolang de reis nog vers is */}
      {past.filter((t) => daysBetween(t.ends_on, today()) <= 30).map((t) => (
        <p key={t.id} className="notice">Weer thuis! <Link to={`/reis/${t.id}/terugblik`}>De terugblik op {t.name}</Link> staat klaar.</p>
      ))}
      <CostNotices />
      {upcoming.map((t) => <TripCard key={t.id} trip={t} />)}
      <TripMap />
      {past.length > 0 && <h2>Geweest</h2>}
      {past.map((t) => <TripCard key={t.id} trip={t} />)}
    </>
  )
}

// Wat er met uitgaven moet gebeuren: goedkeuren, of je eigen afgewezen uitgave aanpassen
function CostNotices() {
  const { me, canApprove, profiles, trips, expenses, houses } = useFamily()
  // Is er een penningmeester, dan hoeft de beheerder er niet steeds aan herinnerd te worden
  const mine = me.role === 'penningmeester' || (canApprove && !profiles.some((p) => p.role === 'penningmeester' && !p.blocked))
  return trips.map((t) => {
    const own = expenses.filter((e) => e.trip_id === t.id)
    const pending = mine ? own.filter((e) => e.status === 'pending').length : 0
    const rejected = own.filter((e) => e.status === 'rejected' && e.added_by === me.id).length
    const house = houses.find((h) => h.trip_id === t.id && h.chosen)
    const due = canApprove && house && t.ends_on >= today() ? dueSoon(house) : []
    return (
      <Fragment key={t.id}>
        {due.map((p) => (
          <p key={p.kind} className="notice">
            <Link to={`/reis/${t.id}#huizen`}>{p.label} van {cents(p.amount)}</Link> voor {t.name} {p.due! < today() ? 'had betaald moeten zijn op' : 'moet betaald zijn op'} {formatDay(p.due!)}.
          </p>
        ))}
        {pending > 0 && <p className="notice"><Link to={`/reis/${t.id}#kosten`}>{count(pending, 'uitgave', 'uitgaven')} goedkeuren</Link> voor {t.name}.</p>}
        {rejected > 0 && <p className="notice"><Link to={`/reis/${t.id}#kosten`}>{count(rejected, 'uitgave', 'uitgaven')} van jou</Link> bij {t.name} {rejected === 1 ? 'is' : 'zijn'} niet goedgekeurd.</p>}
      </Fragment>
    )
  })
}

function TripCard({ trip }: { trip: Trip }) {
  const { me, persons: everyone, participation, houses, photos } = useFamily()
  const persons = tripPersons(trip, everyone, participation, today())
  const own = participation.filter((x) => x.trip_id === trip.id && persons.some((p) => p.id === x.person_id))
  const total = (s: ParticipationStatus) => own.filter((p) => p.status === s).length
  const answered = new Set(own.map((p) => p.person_id))
  const pending = persons.filter((p) => !answered.has(p.id))
  const past = trip.ends_on < today()
  const waiting = !past && pending.some((p) => p.household_id === me.household_id)
  const tripHouses = houses.filter((h) => h.trip_id === trip.id)
  const chosen = tripHouses.find((h) => h.chosen)
  const album = past ? (photos ?? []).filter((p) => p.trip_id === trip.id) : []
  const left = countdown(trip.starts_on, trip.ends_on)

  return (
    <Link to={`/reis/${trip.id}`} className={`card card-link ${past ? '' : 'forest'}`}>
      {album.length > 0 && <TripMemory tripId={trip.id} photos={album} />}
      <h2>{trip.name}</h2>
      <p>{formatRange(trip.starts_on, trip.ends_on)}{trip.destination && ` · ${trip.destination}`}</p>
      {left && <p className="countdown">{left}</p>}
      {/* Oude reis zonder aanmeldingen: niet doen alsof er niemand mee was */}
      {(!past || total('yes') > 0) && (
        <dl className="stats stats-3">
          <div><dt>{past ? 'Gingen mee' : 'Gaan mee'}</dt><dd className={total('yes') ? 'status-yes' : undefined}>{total('yes')}</dd></div>
          {!past && <div><dt>Misschien</dt><dd className={total('maybe') ? 'status-maybe' : undefined}>{total('maybe')}</dd></div>}
          {!past && <div><dt>Nog open</dt><dd>{pending.length}</dd></div>}
        </dl>
      )}
      {chosen ? (
        <p className="small">Huis: <strong>{chosen.nickname ? `“${chosen.nickname}”` : chosen.name}</strong></p>
      ) : !past && (
        <p className="muted small">
          {tripHouses.length ? `${count(tripHouses.length, 'huis', 'huizen')} op de lijst, nog niets gekozen` : 'Nog geen huizen toegevoegd'}
        </p>
      )}
      {waiting && (
        <p className="badge badge-warn">
          Vul jullie gezin in{trip.reply_by && `, ${replyTime(trip.reply_by)}`}
        </p>
      )}
    </Link>
  )
}

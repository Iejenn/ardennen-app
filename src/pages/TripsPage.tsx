import { useState } from 'react'
import { Link } from 'react-router-dom'
import TripForm from '../components/TripForm'
import { useFamily } from '../lib/family'
import { count, formatRange, today } from '../lib/format'
import type { Trip } from '../lib/types'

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
      {upcoming.map((t) => <TripCard key={t.id} trip={t} />)}
      {past.length > 0 && <h2>Geweest</h2>}
      {past.map((t) => <TripCard key={t.id} trip={t} />)}
    </>
  )
}

function TripCard({ trip }: { trip: Trip }) {
  const { me, persons, participation, houses } = useFamily()
  const own = participation.filter((p) => p.trip_id === trip.id)
  const yes = own.filter((p) => p.status === 'yes').length
  const maybe = own.filter((p) => p.status === 'maybe').length
  const answered = new Set(own.map((p) => p.person_id))
  const waiting =
    trip.ends_on >= today() && persons.some((p) => p.household_id === me.household_id && !answered.has(p.id))
  const chosen = houses.find((h) => h.trip_id === trip.id && h.chosen)

  return (
    <Link to={`/reis/${trip.id}`} className="card card-link">
      <h2>{trip.name}</h2>
      <p>{formatRange(trip.starts_on, trip.ends_on)}{trip.destination && ` · ${trip.destination}`}</p>
      <p className="muted small">
        {count(yes, 'persoon gaat', 'personen gaan')} mee{maybe > 0 && `, ${maybe} misschien`}
        {chosen && ` · ${chosen.name}`}
      </p>
      {waiting && <p className="badge badge-warn">Jullie hebben nog niet alles ingevuld</p>}
    </Link>
  )
}

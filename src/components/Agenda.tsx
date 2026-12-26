import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useFamily } from '../lib/family'
import { addDays, daysBetween, formatDay, today } from '../lib/format'
import { tripHouseholds, tripPersons } from '../lib/members'
import type { Activity, ActivityLevel, Plan, PlanKind, Trip } from '../lib/types'
import { describeWeather, fetchForecast, FORECAST_DAYS, weatherPlace, type DayForecast, type Forecast } from '../lib/weather'

const KINDS: { value: PlanKind; label: string; order: string }[] = [
  { value: 'breakfast', label: 'Ontbijt', order: '08:00' },
  { value: 'lunch', label: 'Lunch', order: '12:30' },
  { value: 'activity', label: 'Activiteit', order: '13:00' },
  { value: 'dinner', label: 'Avondeten', order: '18:00' },
]
const kindOf = (k: PlanKind) => KINDS.find((x) => x.value === k)!
// Zonder tijd komt iets op zijn logische plek in de dag
const sortKey = (p: Plan) => p.starts_at ?? kindOf(p.kind).order

const LEVELS: { level: ActivityLevel; label: string }[] = [
  { level: 'nice', label: 'Leuk' },
  { level: 'want', label: 'Wil ik doen' },
  { level: 'join', label: 'Ik ga mee' },
]

type Editing = { plan?: Plan; activity?: Activity; day: string; kind: PlanKind }

export default function Agenda({ trip }: { trip: Trip }) {
  const { plans, houses, households } = useFamily()
  const [editing, setEditing] = useState<Editing | null>(null)
  const chosen = houses.find((h) => h.trip_id === trip.id && h.chosen)
  const { forecast, failed } = useForecast(trip, weatherPlace(chosen?.url, trip.destination))

  const own = (plans ?? []).filter((p) => p.trip_id === trip.id).sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
  const days = Array.from({ length: daysBetween(trip.starts_on, trip.ends_on) + 1 }, (_, i) => addDays(trip.starts_on, i))
  const outside = own.filter((p) => !days.includes(p.day)) // reis verschoven: niets kwijtraken
  const evenings = days.slice(0, -1) // op de vertrekdag eten we thuis
  const planned = evenings.filter((d) => own.some((p) => p.day === d && p.kind === 'dinner')).length
  const weatherFrom = addDays(trip.starts_on, 1 - FORECAST_DAYS)

  // Bij openen en na opslaan staat de juiste dag in beeld; alleen opzij, de pagina zelf blijft staan
  const strip = useRef<HTMLDivElement>(null)
  const showDay = (day: string) => {
    const box = strip.current
    const card = box?.querySelector<HTMLElement>(`[data-day="${day}"]`)
    if (box && card) box.scrollTo({ left: card.offsetLeft - box.offsetLeft - 16 })
  }
  useEffect(() => { showDay(today()) }, [])

  const row = (p: Plan) => (
    <li key={p.id}>
      <button className="plan" aria-pressed={editing?.plan?.id === p.id} onClick={() => setEditing({ plan: p, day: p.day, kind: p.kind })}>
        <span className={`plan-kind ${p.kind === 'activity' ? 'is-activity' : ''}`}>{kindOf(p.kind).label}{p.starts_at && ` ${p.starts_at.slice(0, 5)}`}</span>
        <strong>{p.title}</strong>
        {p.household_id && <span className="muted small">{households.find((h) => h.id === p.household_id)?.name}</span>}
        {p.notes && <span className="muted small">{p.notes}</span>}
      </button>
    </li>
  )

  return (
    <section>
      <div className="page-head">
        <h2>Agenda</h2>
        <span className="badge">{planned} van {evenings.length} avonden eten gepland</span>
      </div>
      <div className="strip" ref={strip} role="region" aria-label="Dagen van de reis" tabIndex={0}>
        {days.map((day) => {
          const list = own.filter((p) => p.day === day)
          const add = (kind: PlanKind) => setEditing({ day, kind })
          return (
            <section key={day} data-day={day} className={`card day ${day === today() ? 'is-today' : ''}`}>
              <h3>{formatDay(day)}{day === today() && <span className="muted small"> vandaag</span>}</h3>
              {forecast?.days[day] && <DayWeather w={forecast.days[day]} />}
              <ul className="plans">{list.map(row)}</ul>
              <div className="day-actions">
                <button className="tile-link" aria-label={`Eten toevoegen op ${formatDay(day)}`} onClick={() => add(list.some((p) => p.kind === 'dinner') ? 'lunch' : 'dinner')}>+ Eten</button>
                <button className="tile-link" aria-label={`Activiteit toevoegen op ${formatDay(day)}`} onClick={() => add('activity')}>+ Activiteit</button>
              </div>
            </section>
          )
        })}
      </div>
      {editing && (
        <PlanForm
          key={`${editing.plan?.id}-${editing.activity?.id}-${editing.day}-${editing.kind}`}
          trip={trip}
          days={days}
          editing={editing}
          onDone={(day) => { setEditing(null); if (day) showDay(day) }}
        />
      )}
      {outside.length > 0 && (
        <section className="card">
          <h3>Valt buiten de reisdagen</h3>
          <p className="muted small">De reis is verschoven. Tik erop om een nieuwe dag te kiezen.</p>
          <ul className="plans">{outside.map(row)}</ul>
        </section>
      )}
      <Ideas trip={trip} plans={own} onPlan={(activity) => setEditing({ activity, day: trip.starts_on, kind: 'activity' })} />
      <p className="muted small">
        {trip.ends_on < today() ? 'Zo zag de week eruit.'
          : failed ? 'Het weer kon niet geladen worden.'
          : forecast ? <>Weer voor {forecast.place}, via <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>. Verder dan een week vooruit is het een grove schatting.</>
          : weatherFrom > today() ? `Het weer verschijnt bij de dagen vanaf ${formatDay(weatherFrom)}.`
          : 'Weer laden…'}
      </p>
    </section>
  )
}

// Uitjes uit de lijst: per reis stemmen en van daaruit inplannen
type IdeasProps = { trip: Trip; plans: Plan[]; onPlan: (a: Activity) => void }

function Ideas({ trip, plans, onPlan }: IdeasProps) {
  const { me, profiles, activities, activityVotes, save } = useFamily()
  if (!activities || trip.ends_on < today()) return null

  return (
    <>
      <div className="page-head">
        <h3>Waar hebben we zin in?</h3>
        <Link to="/uitjes" className="tile-link">Uitje toevoegen</Link>
      </div>
      {!activities.length && <p className="muted small">Nog geen uitjes om op te stemmen.</p>}
      {activities.length > 0 && (
        <ul className="strip" aria-label="Uitjes" tabIndex={0}>
          {activities.map((a) => {
            const votes = activityVotes.filter((v) => v.trip_id === trip.id && v.activity_id === a.id)
            const mine = votes.find((v) => v.profile_id === me.id)?.level
            const names = (level: ActivityLevel) =>
              votes.filter((v) => v.level === level).map((v) => profiles.find((p) => p.id === v.profile_id)?.display_name ?? '?').join(', ')
            const lines = [['Gaat mee', names('join')], ['Wil dit doen', names('want')], ['Vindt het leuk', names('nice')]].filter(([, who]) => who)
            const planned = plans.filter((p) => p.activity_id === a.id)
            return (
              <li key={a.id} className={`tile ${mine ? 'is-on' : ''}`}>
                <strong>{a.name}</strong>
                {lines.length ? lines.map(([label, who]) => <span key={label} className="muted small">{label}: {who}</span>) : <span className="muted small">Nog geen stemmen</span>}
                <div className="tile-end">
                  <div className="segmented" role="group" aria-label={`Jouw stem voor ${a.name}`}>
                    {LEVELS.map(({ level, label }) => (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={mine === level}
                        // Nog een keer tikken haalt je stem weg
                        onClick={() => void save('set_activity_vote', { p_trip_id: trip.id, p_activity_id: a.id, p_level: mine === level ? null : level })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="tile-links">
                    {planned.length > 0 && <span className="small tile-planned">Gepland op {planned.map((p) => formatDay(p.day)).join(', ')}</span>}
                    <button className="tile-link" aria-label={`${a.name} inplannen`} onClick={() => onPlan(a)}>{planned.length ? 'Nog een keer' : 'Inplannen'}</button>
                    {a.url && <a className="tile-link" href={a.url} target="_blank" rel="noopener noreferrer">Bekijk</a>}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function DayWeather({ w }: { w: DayForecast }) {
  const { emoji, label } = describeWeather(w.code)
  return (
    <span className="small weather">
      <span role="img" aria-label={label} title={label}>{emoji}</span> <strong>{w.max}°</strong> <span className="muted">{w.min}° 💧{w.rain}%</span>
    </span>
  )
}

// Haalt het weer pas op als de reis binnen bereik van de verwachting komt
function useForecast(trip: Trip, place: string) {
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [failed, setFailed] = useState(false)
  const inRange = trip.ends_on >= today() && daysBetween(today(), trip.starts_on) < FORECAST_DAYS
  useEffect(() => {
    if (!inRange) return
    let active = true
    fetchForecast(place).then((f) => active && setForecast(f)).catch(() => active && setFailed(true))
    return () => { active = false }
  }, [inRange, place])
  return { forecast, failed }
}

function PlanForm({ trip, days, editing, onDone }: { trip: Trip; days: string[]; editing: Editing; onDone: (savedDay?: string) => void }) {
  const { households: all, persons, participation, save } = useFamily()
  const { plan } = editing
  const households = tripHouseholds(all, persons, tripPersons(trip, persons, participation, today()), [plan?.household_id])
  const [kind, setKind] = useState<PlanKind>(editing.kind)
  const [day, setDay] = useState(days.includes(editing.day) ? editing.day : days[0])
  const [title, setTitle] = useState(plan?.title ?? editing.activity?.name ?? '')
  const [time, setTime] = useState(plan?.starts_at?.slice(0, 5) ?? '')
  const [household, setHousehold] = useState(plan?.household_id ?? '')
  const [notes, setNotes] = useState(plan?.notes ?? '')
  const [busy, setBusy] = useState(false)

  // Vanuit een uitje staat het formulier hoger op de pagina: breng het in beeld
  const box = useRef<HTMLFormElement>(null)
  // Met accolades: nieuwe browsers geven hier een Promise terug, en React ziet dat als opruimfunctie
  useEffect(() => { void box.current?.scrollIntoView({ block: 'nearest' }) }, [])

  async function run(name: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(name, args)
    setBusy(false)
    if (result.ok) onDone(day)
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    void run('save_plan', {
      p_id: plan?.id ?? null, p_trip_id: trip.id, p_day: day, p_kind: kind, p_title: title,
      p_starts_at: time || null, p_household_id: household || null, p_notes: notes,
      p_activity_id: plan?.activity_id ?? editing.activity?.id ?? null,
    })
  }

  return (
    <form ref={box} className="card form plan-form" onSubmit={submit}>
      <h3>{plan ? 'Aanpassen' : kind === 'activity' ? 'Activiteit inplannen' : 'Eten inplannen'}</h3>
      <div className="grid-2">
        <label>Soort
          <select value={kind} onChange={(e) => setKind(e.target.value as PlanKind)}>
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </label>
        <label>Dag
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            {days.map((d) => <option key={d} value={d}>{formatDay(d)}</option>)}
          </select>
        </label>
      </div>
      <label>{kind === 'activity' ? 'Wat gaan we doen?' : 'Wat eten we?'}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={kind === 'activity' ? 'bijv. Kajakken op de Ourthe' : 'bijv. Lasagne'} required autoFocus />
      </label>
      <div className="grid-2">
        <label>Tijd (mag leeg)<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label>{kind === 'activity' ? 'Wie regelt het?' : 'Wie kookt?'}
          <select value={household} onChange={(e) => setHousehold(e.target.value)}>
            <option value="">Nog open</option>
            {households.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
      </div>
      <label>Opmerking (mag leeg)<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} /></label>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={() => onDone()}>Annuleren</button>
        {plan && <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => confirm(`"${plan.title}" verwijderen?`) && void run('delete_plan', { p_id: plan.id })}>Verwijderen</button>}
      </div>
    </form>
  )
}

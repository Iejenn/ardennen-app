import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { addDays, daysBetween, formatDay, today } from '../lib/format'
import { tripHouseholds, tripPersons } from '../lib/members'
import { byVotes } from '../lib/activities'
import { splitItems } from '../lib/lists'
import type { Plan, PlanKind, Trip } from '../lib/types'
import { describeWeather, fetchForecast, FORECAST_DAYS, weatherPlace, type DayForecast, type Forecast } from '../lib/weather'

const KINDS: { value: PlanKind; label: string; order: string; icon: string }[] = [
  { value: 'breakfast', label: 'Ontbijt', order: '08:00', icon: '🥐' },
  { value: 'lunch', label: 'Lunch', order: '12:30', icon: '🥪' },
  { value: 'activity', label: 'Activiteit', order: '13:00', icon: '🥾' },
  { value: 'dinner', label: 'Avondeten', order: '18:00', icon: '🍽️' },
]
const kindOf = (k: PlanKind) => KINDS.find((x) => x.value === k)!
// Zonder tijd komt iets op zijn logische plek in de dag
const sortKey = (p: Plan) => p.starts_at ?? kindOf(p.kind).order

type Editing = { plan?: Plan; day: string; kind: PlanKind }

export default function Agenda({ trip }: { trip: Trip }) {
  const { plans, houses, households, activities } = useFamily()
  const [editing, setEditing] = useState<Editing | null>(null)
  const chosen = houses.find((h) => h.trip_id === trip.id && h.chosen)
  const { forecast, failed } = useForecast(trip, weatherPlace(chosen?.url, trip.destination))

  const own = (plans ?? []).filter((p) => p.trip_id === trip.id).sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
  const days = Array.from({ length: daysBetween(trip.starts_on, trip.ends_on) + 1 }, (_, i) => addDays(trip.starts_on, i))
  const outside = own.filter((p) => !days.includes(p.day)) // reis verschoven: niets kwijtraken
  const evenings = days.slice(0, -1) // op de vertrekdag eten we thuis
  const planned = evenings.filter((d) => own.some((p) => p.day === d && p.kind === 'dinner')).length
  const weatherFrom = addDays(trip.starts_on, 1 - FORECAST_DAYS)

  const row = (p: Plan) => (
    <li key={p.id}>
      <button className="plan" aria-pressed={editing?.plan?.id === p.id} onClick={() => setEditing({ plan: p, day: p.day, kind: p.kind })}>
        <span role="img" aria-label={kindOf(p.kind).label}>{kindOf(p.kind).icon}</span>
        <span>
          <strong>{p.title}</strong>
          <span className="muted small">{[p.starts_at?.slice(0, 5), households.find((h) => h.id === p.household_id)?.name, p.notes].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
    </li>
  )

  const form = editing && (
    <PlanForm key={`${editing.plan?.id}-${editing.day}-${editing.kind}`} trip={trip} days={days} editing={editing} onDone={() => setEditing(null)} />
  )

  return (
    <section>
      <div className="page-head">
        <h2>Agenda</h2>
        {trip.ends_on >= today() && <span className="badge">{planned} van {evenings.length} avonden eten gepland</span>}
      </div>
      {/* Onder elkaar: zo past de hele week op één scherm */}
      <ul className="card week">
        {days.map((day) => {
          const list = own.filter((p) => p.day === day)
          const add = (kind: PlanKind) => setEditing({ day, kind })
          const noDinner = evenings.includes(day) && !list.some((p) => p.kind === 'dinner')
          return (
            <li key={day} data-day={day} className={day === today() ? 'is-today' : undefined}>
              <div className="day-label">
                <h3>{formatDay(day)}</h3>
                {day === today() && <span className="muted small">vandaag</span>}
                {forecast?.days[day] && <DayWeather w={forecast.days[day]} />}
              </div>
              <div className="day-plans">
                {list.length > 0 && <ul className="plans">{list.map(row)}</ul>}
                <div className="chips">
                  {noDinner && <button className="chip chip-add" aria-label={`Avondeten toevoegen op ${formatDay(day)}`} onClick={() => add('dinner')}>+ Eten</button>}
                  <button className="chip chip-add" aria-label={`Iets toevoegen op ${formatDay(day)}`} onClick={() => add('activity')}>+</button>
                </div>
              </div>
              {editing?.day === day && form}
            </li>
          )
        })}
      </ul>
      {outside.length > 0 && (
        <section className="card">
          <h3>Valt buiten de reisdagen</h3>
          <p className="muted small">De reis is verschoven. Tik erop om een nieuwe dag te kiezen.</p>
          <ul className="plans">{outside.map(row)}</ul>
          {editing && !days.includes(editing.day) && form}
        </section>
      )}
      {activities && trip.ends_on >= today() && (
        <p className="small"><Link to="/uitjes">{activities.length ? `Stemmen op ${activities.length === 1 ? 'het uitje' : `de ${activities.length} uitjes`}` : 'Uitjes bedenken'}</Link></p>
      )}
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
    fetchForecast(place).then((f) => { if (active) { setForecast(f); setFailed(false) } }).catch(() => active && setFailed(true))
    return () => { active = false }
  }, [inRange, place])
  return { forecast, failed }
}

function PlanForm({ trip, days, editing, onDone }: { trip: Trip; days: string[]; editing: Editing; onDone: () => void }) {
  const { households: all, persons, participation, activities, activityVotes, items, save } = useFamily()
  const { plan } = editing
  const [groceries, setGroceries] = useState('')
  const listed = (items ?? []).filter((i) => plan && i.plan_id === plan.id)
  const [activityId, setActivityId] = useState(plan?.activity_id ?? '')
  const ideas = byVotes(activities ?? [], activityVotes, trip.id)
  const households = tripHouseholds(all, persons, tripPersons(trip, persons, participation, today()), [plan?.household_id])
  const [kind, setKind] = useState<PlanKind>(editing.kind)
  const [day, setDay] = useState(days.includes(editing.day) ? editing.day : days[0])
  const [title, setTitle] = useState(plan?.title ?? '')
  const [time, setTime] = useState(plan?.starts_at?.slice(0, 5) ?? '')
  const [household, setHousehold] = useState(plan?.household_id ?? '')
  const [notes, setNotes] = useState(plan?.notes ?? '')
  const [busy, setBusy] = useState(false)

  // Het formulier opent onder de dag: breng het in beeld
  const box = useRef<HTMLFormElement>(null)
  // Met accolades: nieuwe browsers geven hier een Promise terug, en React ziet dat als opruimfunctie
  useEffect(() => { void box.current?.scrollIntoView({ block: 'nearest' }) }, [])

  async function run(name: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(name, args)
    setBusy(false)
    if (result.ok) onDone()
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const result = await save('save_plan', {
      p_id: plan?.id ?? null, p_trip_id: trip.id, p_day: day, p_kind: kind, p_title: title,
      p_starts_at: time || null, p_household_id: household || null, p_notes: notes,
      p_activity_id: (kind === 'activity' && activityId) || null,
    })
    // Boodschappen komen op de lijst met erbij voor welke maaltijd ze zijn
    const names = kind === 'activity' ? [] : splitItems(groceries)
    if (result.ok && names.length) await save('add_trip_items', { p_trip_id: trip.id, p_list: 'shop', p_names: names, p_plan_id: result.id })
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <form ref={box} className="form subform plan-form" onSubmit={(e) => void submit(e)}>
      <h3>{plan ? `${kind === 'activity' ? 'Activiteit' : 'Eten'} aanpassen` : kind === 'activity' ? 'Activiteit inplannen' : 'Eten inplannen'}</h3>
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
      {kind === 'activity' && ideas.length > 0 && (
        <label>Kies een uitje
          <select value={activityId} onChange={(e) => {
            setActivityId(e.target.value)
            const idea = ideas.find((x) => x.activity.id === e.target.value)
            if (idea) setTitle(idea.activity.name)
          }}>
            <option value="">Iets anders</option>
            {ideas.map(({ activity: a, votes }) => <option key={a.id} value={a.id}>{a.name}{votes.length > 0 && ` (♥ ${votes.length})`}</option>)}
          </select>
        </label>
      )}
      <label>{kind === 'activity' ? 'Wat gaan we doen?' : 'Wat eten we?'}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={kind === 'activity' ? 'bijv. Kajakken op de Ourthe' : 'bijv. Lasagne'} required autoFocus={kind !== 'activity'} />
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
      {items && kind !== 'activity' && (
        <label>Boodschappen (mag leeg)
          <textarea value={groceries} onChange={(e) => setGroceries(e.target.value)} maxLength={2000} rows={2} placeholder="bijv. 2 kg gehakt, Lasagnebladen, Kaas" />
          {listed.length > 0 && <span className="muted small">Staat al op de lijst: {listed.map((i) => i.name).join(', ')}</span>}
        </label>
      )}
      <label>Opmerking (mag leeg)<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} /></label>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={() => onDone()}>Annuleren</button>
        {plan && <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={async () => await ask(`"${plan.title}" verwijderen?`, 'Verwijderen') && void run('delete_plan', { p_id: plan.id })}>Verwijderen</button>}
      </div>
    </form>
  )
}

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useFamily } from '../lib/family'
import { count, daysBetween, formatDay, formatRange, today } from '../lib/format'
import { photoLinks, photoPaths } from '../lib/photos'
import { ranking, type QuizScore } from '../lib/quiz'
import { rpc } from '../lib/supabase'

const COLLAGE = 9

// Terugblik op een reis die geweest is, samengesteld uit wat al in de app staat. Leeg = weglaten.
export default function RecapPage() {
  const { id } = useParams()
  const { trips, persons, households, participation, houses, plans, photos } = useFamily()
  const [links, setLinks] = useState(new Map<string, string>())
  const [scores, setScores] = useState<QuizScore[]>([])
  const [seed] = useState(Math.random) // elke keer een andere foto bovenaan
  const trip = trips.find((t) => t.id === id)
  const album = useMemo(() => {
    const own = (photos ?? []).filter((p) => p.trip_id === id)
    const start = Math.floor(seed * own.length)
    return [...own.slice(start), ...own.slice(0, start)]
  }, [photos, id, seed])
  const shown = useMemo(() => album.slice(0, COLLAGE + 1), [album])

  useEffect(() => {
    let current = true
    void photoLinks(shown).then((x) => { if (current) setLinks(x) })
    return () => { current = false }
  }, [shown])
  useEffect(() => {
    let current = true
    if (id) void rpc('trip_quiz_scores', { p_trip_id: id }).then((r) => { if (current && r.ok) setScores(r.scores as QuizScore[]) })
    return () => { current = false }
  }, [id])

  if (!trip) return <p className="card">Deze reis bestaat niet (meer). <Link to="/">Naar alle reizen</Link></p>
  const back = <Link to={`/reis/${trip.id}`} className="back">← {trip.name}</Link>
  if (trip.ends_on >= today()) return <>{back}<p className="card">De terugblik staat klaar als jullie weer thuis zijn.</p></>

  const went = new Set(participation.filter((p) => p.trip_id === trip.id && p.status === 'yes').map((p) => p.person_id))
  const people = persons.filter((p) => went.has(p.id)) // ook wie nu niet meer meegaat
  const families = households.filter((h) => people.some((p) => p.household_id === h.id))
  const house = houses.find((h) => h.trip_id === trip.id && h.chosen)
  const own = (plans ?? []).filter((p) => p.trip_id === trip.id).sort((a, b) => a.day.localeCompare(b.day) || (a.starts_at ?? '').localeCompare(b.starts_at ?? ''))
  const dinners = own.filter((p) => p.kind === 'dinner')
  const done = own.filter((p) => p.kind === 'activity')
  const best = ranking(scores, persons).filter((r) => r.points > 0)
  const winners = best.filter((r) => r.rank === 1)
  const [cover, ...others] = shown
  const rest = others.slice(0, others.length < 3 ? others.length : others.length - (others.length % 3)) // volle rijen
  const cook = (h: string | null) => households.find((x) => x.id === h)?.name

  return (
    <>
      {back}
      <header className="recap-cover forest">
        {cover && links.has(photoPaths(cover).large) && <img src={links.get(photoPaths(cover).large)} alt="" />}
        <div>
          <p>Terugblik</p>
          <h1>{trip.name}</h1>
          <p>{formatRange(trip.starts_on, trip.ends_on)}{trip.destination && ` · ${trip.destination}`}</p>
        </div>
      </header>
      <section className="card">
        <dl className="stats">
          <div><dt>Nachten</dt><dd>{daysBetween(trip.starts_on, trip.ends_on)}</dd></div>
          {people.length > 0 && <div><dt>{people.length === 1 ? 'Persoon' : 'Personen'}</dt><dd>{people.length}</dd></div>}
          {album.length > 0 && <div><dt>{album.length === 1 ? 'Foto' : "Foto's"}</dt><dd>{album.length}</dd></div>}
        </dl>
      </section>
      {rest.length > 0 && (
        <Link to={`/reis/${trip.id}#fotos`} className="collage" aria-label="Alle foto's van deze reis bekijken">
          {rest.map((p) => <span key={p.id}>{links.has(photoPaths(p).small) && <img src={links.get(photoPaths(p).small)} alt="" loading="lazy" />}</span>)}
        </Link>
      )}
      {house && (
        <section className="card">
          {house.image_url && <img className="house-photo" src={house.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true }} />}
          <h2>Hier sliepen we</h2>
          <p>{house.nickname && <><strong className="nickname-big">“{house.nickname}”</strong><br /></>}<strong>{house.name}</strong><br /><span className="muted small">{count(house.bedrooms, 'slaapkamer', 'slaapkamers')}, {count(house.sleeps, 'slaapplek', 'slaapplekken')}</span></p>
        </section>
      )}
      {done.length > 0 && <Moments title="Dit deden we">{done.map((p) => <li key={p.id}><strong>🥾 {p.title}</strong><span className="muted small">{formatDay(p.day)}</span></li>)}</Moments>}
      {dinners.length > 0 && <Moments title="Dit aten we">{dinners.map((p) => <li key={p.id}><strong>🍽️ {p.title}</strong><span className="muted small">{[cook(p.household_id) && `gekookt door ${cook(p.household_id)}`, formatDay(p.day)].filter(Boolean).join(' · ')}</span></li>)}</Moments>}
      {families.length > 0 && (
        <Moments title="Wij waren erbij">
          {families.map((h) => <li key={h.id}><strong>{h.name}</strong><span className="muted small">{people.filter((p) => p.household_id === h.id).map((p) => p.name).join(', ')}</span></li>)}
        </Moments>
      )}
      {winners.length > 0 && (
        <section className="card forest recap-winner">
          <p aria-hidden="true">🏆</p>
          <h2>{winners.map((w) => w.name).join(' en ')}</h2>
          <p>{winners.length > 1 ? 'kennen' : 'kent'} de foto's van deze reis het best: {count(winners[0].points, 'punt', 'punten')} in de fotoquiz.</p>
        </section>
      )}
      {album.length < 4 && (
        <p className="card muted">Hoe meer er in staat, hoe leuker de terugblik. <Link to={`/reis/${trip.id}#fotos`}>Foto's toevoegen</Link></p>
      )}
    </>
  )
}

function Moments({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card"><h2>{title}</h2><ul className="moments">{children}</ul></section>
}

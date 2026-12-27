import LoadingScreen from '../components/LoadingScreen'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import PolaroidStack from '../components/PolaroidStack'
import SharpImage from '../components/SharpImage'
import { useFamily } from '../lib/family'
import { count, formatDay, formatRange, today } from '../lib/format'
import { familyBranches } from '../lib/members'
import { photoLinks, photoPaths } from '../lib/photos'
import { shuffled } from '../lib/pick'
import { ranking, type QuizScore } from '../lib/quiz'
import { rpc } from '../lib/supabase'

// Terugblik op een reis die geweest is, samengesteld uit wat al in de app staat. Leeg = weglaten.
export default function RecapPage() {
  const { id } = useParams()
  const { me, trips, persons, households, participation, houses, plans, photos, settled } = useFamily()
  const [links, setLinks] = useState(new Map<string, string>())
  const [scores, setScores] = useState<QuizScore[]>([])
  const [seed] = useState(Math.random) // elke keer een andere foto bovenaan
  const trip = trips.find((t) => t.id === id)
  const album = useMemo(() => shuffled((photos ?? []).filter((p) => p.trip_id === id), seed), [photos, id, seed])
  const cover = album[0]
  const rest = useMemo(() => album.slice(1), [album])

  useEffect(() => {
    let current = true
    if (cover) void photoLinks([cover]).then((x) => { if (current) setLinks(x) })
    return () => { current = false }
  }, [cover])
  useEffect(() => {
    let current = true
    if (id) void rpc('trip_quiz_scores', { p_trip_id: id }).then((r) => { if (current && r.ok) setScores(r.scores as QuizScore[]) })
    return () => { current = false }
  }, [id])

  if (!trip && !settled) return <LoadingScreen /> // misschien net toegevoegd
  if (!trip) return <p className="card">Deze reis bestaat niet (meer). <Link to="/">Naar alle reizen</Link></p>
  const back = <Link to={`/reis/${trip.id}`} className="back">← {trip.name}</Link>
  if (trip.ends_on >= today()) return <>{back}<p className="card">De terugblik staat klaar als jullie weer thuis zijn.</p></>

  const went = new Set(participation.filter((p) => p.trip_id === trip.id && p.status === 'yes').map((p) => p.person_id))
  const people = persons.filter((p) => went.has(p.id)) // ook wie nu niet meer meegaat
  // Eén regel per familie: ouders eerst, dan hun kinderen. Alleen wie er echt bij was.
  const families = familyBranches(households, me.household_id)
    .map((branch) => branch.map(({ household: h }) => listNames(people.filter((p) => p.household_id === h.id).map((p) => p.name))).filter(Boolean))
    .filter((names) => names.length > 0)
  const house = houses.find((h) => h.trip_id === trip.id && h.chosen)
  const own = (plans ?? []).filter((p) => p.trip_id === trip.id).sort((a, b) => a.day.localeCompare(b.day) || (a.starts_at ?? '').localeCompare(b.starts_at ?? ''))
  const dinners = own.filter((p) => p.kind === 'dinner')
  const done = own.filter((p) => p.kind === 'activity')
  const best = ranking(scores, persons).filter((r) => r.points > 0)
  const winners = best.filter((r) => r.rank === 1)
  const cook = (h: string | null) => households.find((x) => x.id === h)?.name

  return (
    <>
      {back}
      <header className="recap-cover forest">
        {cover && links.has(photoPaths(cover).large) && <SharpImage key={cover.id} small={links.get(photoPaths(cover).small)} large={links.get(photoPaths(cover).large)!} />}
        <div>
          <p>Terugblik</p>
          <h1>{trip.name}</h1>
          <p>{formatRange(trip.starts_on, trip.ends_on)}{trip.destination && ` · ${trip.destination}`}</p>
        </div>
      </header>
      {people.length + album.length > 0 && <section className="card">
        <dl className="stats">
          {people.length > 0 && <div><dt>{people.length === 1 ? 'Persoon' : 'Personen'}</dt><dd>{people.length}</dd></div>}
          {album.length > 0 && <div><dt>{album.length === 1 ? 'Foto' : "Foto's"}</dt><dd>{album.length}</dd></div>}
        </dl>
      </section>}
      {rest.length > 0 && <PolaroidStack photos={rest} />}
      {album.length > 0 && <p><Link to={`/reis/${trip.id}#fotos`}>Alle foto's van deze reis</Link></p>}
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
          {families.map((names) => <li key={names.join()}>{names.join(' · ')}</li>)}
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

// "A", "A en B", "A, B en C"
const listNames = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' en $1')

function Moments({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card"><h2>{title}</h2><ul className="moments">{children}</ul></section>
}

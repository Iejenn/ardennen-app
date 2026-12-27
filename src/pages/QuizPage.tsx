import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Confetti from '../components/Confetti'
import PhotoViewer, { ZoomPhoto } from '../components/PhotoViewer'
import YearPicker from '../components/YearPicker'
import { useFamily } from '../lib/family'
import { today } from '../lib/format'
import { isActive } from '../lib/members'
import SharpImage from '../components/SharpImage'
import { photoLinks, photoPaths } from '../lib/photos'
import { quizYears, ranking, type QuizScore } from '../lib/quiz'
import { reasonText, rpc } from '../lib/supabase'
import ClaimPage from './ClaimPage'

type Round = { round_id: string; photo_id: string; counts: boolean }
type Result = { correct: boolean; year: number; trip: string; points: number }

const FLY_MS = 380 // gelijk aan polaroid-fly in styles.css

// Elke foto ligt net wat anders op tafel: -3 tot 3 graden, vast per vraag
const tilt = (id?: string) => (id ? (parseInt(id.slice(0, 2), 16) % 7) - 3 : -2)

// Raad in welk jaar een foto is gemaakt. De server kiest de foto, kijkt na en telt de punten.
export default function QuizPage() {
  const { me, trips, persons, profiles, photos, reload } = useFamily()
  const navigate = useNavigate()
  const [choosing, setChoosing] = useState(false) // bezig met "Wie ben jij?"
  const years = quizYears(trips, today())
  const [round, setRound] = useState<Round | null>(null)
  const [verdict, setVerdict] = useState<Result | null>(null)
  const [rolling, setRolling] = useState(false) // de tijdlijn rolt nog, dus het antwoord blijft geheim
  const [leaving, setLeaving] = useState(false) // de oude polaroid vliegt weg
  const result = rolling ? null : verdict
  const [url, setUrl] = useState<string>()
  const [small, setSmall] = useState<string>()
  const [picked, setYear] = useState<number>()
  const year = picked ?? years[Math.floor(years.length / 2)]
  const [scores, setScores] = useState<QuizScore[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [zoomed, setZoomed] = useState(false) // foto schermvullend
  const asked = useRef(false)
  const claimed = new Set(profiles.map((p) => p.person_id))
  const canClaim = persons.some((p) => isActive(p) && !p.is_child && !claimed.has(p.id) && (!me.household_id || p.household_id === me.household_id))

  const loadScores = useCallback(async () => {
    const r = await rpc('quiz_scores')
    if (r.ok) setScores(r.scores as QuizScore[])
    return r.ok
  }, [])

  const next = useCallback(async (previous?: string) => {
    setBusy(true)
    setLeaving(previous !== undefined)
    // Even wachten tot de oude foto weg is; de nieuwe wordt intussen al opgehaald
    const [r] = await Promise.all([
      rpc('start_quiz', previous ? { p_previous: previous } : {}),
      new Promise((done) => setTimeout(done, previous ? FLY_MS : 0)),
    ])
    setBusy(false)
    setLeaving(false)
    if (!r.ok) return setProblem(r.reason ?? 'error')
    setProblem(null)
    setVerdict(null)
    setUrl(undefined)
    setRound(r as unknown as Round)
  }, [])

  useEffect(() => {
    void loadScores()
  }, [loadScores])

  // Net je naam gekozen? Dan begint de quiz meteen
  useEffect(() => {
    if (asked.current || !me.person_id) return
    asked.current = true
    void next()
  }, [next, me.person_id])

  const photo = photos?.find((p) => p.id === round?.photo_id)
  useEffect(() => {
    if (!round) return
    if (!photo) { void reload(); return } // net door een ander geplaatst
    let current = true
    void photoLinks([photo]).then((links) => { if (!current) return; setSmall(links.get(photoPaths(photo).small)); setUrl(links.get(photoPaths(photo).large)) })
    return () => { current = false }
    // Alleen op id: na elke keer laden zijn het nieuwe objecten met dezelfde inhoud
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.round_id, photo?.id])

  async function answer() {
    if (!round) return
    setBusy(true)
    const r = await rpc('answer_quiz', { p_round_id: round.round_id, p_year: year })
    setBusy(false)
    if (!r.ok) {
      // Op een ander toestel al beantwoord, of de foto is intussen verwijderd
      if (r.reason === 'not_found') return next(round.photo_id)
      return setProblem(r.reason ?? 'error')
    }
    setVerdict(r as unknown as Result)
    setRolling(true)
  }

  // Uitgerold, of overgeslagen door te tikken. De ranglijst pas nu: die zou het antwoord verklappen.
  function reveal() {
    if (!verdict) return
    setRolling(false)
    setYear(verdict.year)
    void loadScores()
  }

  if (!me.person_id && choosing) return <ClaimPage onSkip={() => navigate('/gezinnen')} />

  const list = ranking(scores ?? [], persons.filter(isActive))

  return (
    <>
      <h1>Fotoquiz</h1>
      {!me.person_id ? (
        <section className="card forest">
          <h2>Wie ben jij?</h2>
          {canClaim ? (
            <>
              <p>Kies eerst je naam, dan houden we je punten bij.</p>
              <button className="btn btn-primary" onClick={() => setChoosing(true)}>Kies je naam</button>
            </>
          ) : (
            <>
              <p>Je naam staat nog niet in de lijst. Voeg jezelf toe bij je gezin en kies daarna je naam.</p>
              <Link className="btn btn-primary btn-block" to="/gezinnen">Naar Gezinnen</Link>
            </>
          )}
        </section>
      ) : problem === 'no_photos' ? (
        <p className="card">Er zijn nog te weinig foto's. Zet bij minstens twee oude reizen uit verschillende jaren foto's, dan kunnen we spelen. <Link to="/">Naar de reizen</Link></p>
      ) : problem ? (
        <div className="card">
          <p>{problem === 'error' ? 'De quiz kan nu niet laden. Controleer je internet. Blijft dit staan? Vraag het de beheerder.' : reasonText(problem)}</p>
          <button className="btn btn-small" onClick={() => (round && !result ? setProblem(null) : void next())}>Opnieuw proberen</button>
        </div>
      ) : (
        <section className="card forest quiz">
          <h2>In welk jaar was dit?</h2>
          {/* Vaste hoogte, met en zonder foto, zodat de knoppen niet verspringen */}
          <div className="polaroid-table">
            <div key={round?.round_id} className="polaroid-stack" style={{ rotate: `${tilt(round?.round_id)}deg` }}>
              <figure className={`polaroid ${result && !result.correct ? 'is-shaking' : ''} ${leaving ? 'is-leaving' : ''}`}>
                {url ? (
                  // Ook wie meteen op de polaroid gaat knijpen, krijgt de grote foto in plaats van een ingezoomde app
                  <button className="polaroid-photo" aria-label="Foto groot bekijken" onClick={() => setZoomed(true)} onTouchStart={(e) => { if (e.touches.length > 1) setZoomed(true) }}>
                    <SharpImage key={url} small={small} large={url} alt="Foto van een van onze reizen" />
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21M10.5 7.8v5.4M7.8 10.5h5.4" />
                    </svg>
                  </button>
                ) : <div className="polaroid-empty" />}
                <figcaption>{result ? result.year : `${year}?`}</figcaption>
                {result && <span className={`stamp ${result.correct ? 'is-good' : 'is-wrong'}`} aria-hidden="true">{result.correct ? 'Goed!' : 'Mis!'}</span>}
              </figure>
            </div>
          </div>
          {zoomed && url && (
            <PhotoViewer start="quiz" onClose={() => setZoomed(false)}>
              <figure data-photo="quiz">
                <ZoomPhoto src={url} alt="Foto van een van onze reizen" />
                <figcaption><span>Knijp of dubbeltik om in te zoomen</span></figcaption>
              </figure>
            </PhotoViewer>
          )}
          <YearPicker years={years} value={year} onChange={setYear} disabled={verdict !== null} rollTo={rolling ? verdict?.year : undefined} onRolled={reveal} />
          {result ? (
            <>
              {result.correct && <Confetti />}
              <p className="quiz-result" role="status">
                {result.correct ? 'Goed!' : `Helaas, het was ${result.year}.`}
                {round?.counts && ` ${result.points > 0 ? '+3 punten' : '−1 punt'}`}
              </p>
              <p className="small">{result.trip}</p>
              <button className="btn btn-sun" disabled={busy} onClick={() => void next(round?.photo_id)}>Volgende foto</button>
            </>
          ) : rolling ? (
            <>
              <button className="btn btn-sun" onClick={reveal}>Het was…</button>
              <p className="small">Tik om over te slaan.</p>
            </>
          ) : (
            <>
              <button className="btn btn-sun" disabled={busy || !round || !url} onClick={() => void answer()}>Het was in {year}</button>
              <p className="small">
                {round && !round.counts ? 'Je hebt alle foto\'s al gehad. Dit is oefenen, zonder punten.' : 'Goed is 3 punten, fout kost 1 punt.'}
              </p>
            </>
          )}
        </section>
      )}

      {scores && (
        <section className="card">
          <h2>Ranglijst</h2>
          {!list.length && <p className="muted">Nog niemand heeft gespeeld.</p>}
          <ol className="ranking">
            {list.map((s) => (
              <li key={s.person_id} className={s.person_id === me.person_id ? 'is-me' : undefined}>
                <span className="rank" aria-label={`Plek ${s.rank}`}>{['🥇', '🥈', '🥉'][s.rank - 1] ?? s.rank}</span>
                <span><strong>{s.name}</strong> <span className="muted small">{s.correct} van {s.played} goed</span></span>
                <strong className="amount">{s.points}</strong>
              </li>
            ))}
          </ol>
          <p className="muted small">Elke foto telt één keer. Nieuwe foto's bij een reis zijn dus nieuwe punten.</p>
        </section>
      )}
    </>
  )
}

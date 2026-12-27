import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import type { Game } from '../lib/types'

// Spellen voor 's avonds: links naar andere sites, die waar het kan in de app openen
export default function GamesPage() {
  const { isAdmin, games } = useFamily()
  const [editing, setEditing] = useState<string | null>(null) // 'new' of een id
  const close = () => setEditing(null)

  if (!games) return <p className="card">Dit onderdeel komt eraan. De beheerder moet de database nog bijwerken.</p>
  return (
    <>
      <div className="page-head">
        <h1>Spellen</h1>
        {isAdmin && editing !== 'new' && <button className="btn btn-primary btn-small" onClick={() => setEditing('new')}>Spel toevoegen</button>}
      </div>
      {editing === 'new' && <div className="card"><GameForm onDone={close} /></div>}
      {!games.length && editing !== 'new' && <p className="card muted">Nog geen spellen.</p>}
      {games.map((g) => editing === g.id ? <div className="card" key={g.id}><GameForm game={g} onDone={close} /></div> : (
        <section className="card forest game" key={g.id}>
          <h2>{g.name}</h2>
          {g.notes && <p>{g.notes}</p>}
          <div className="actions">
            {g.in_app
              ? <Link className="btn btn-sun" to={`/spellen/${g.id}`} aria-label={`${g.name} openen`}>Openen</Link>
              : <a className="btn btn-sun" href={g.url} target="_blank" rel="noopener noreferrer" aria-label={`${g.name} openen`}>Openen</a>}
            {isAdmin && <button className="btn btn-small" aria-label={`${g.name} aanpassen`} onClick={() => setEditing(g.id)}>Aanpassen</button>}
          </div>
        </section>
      ))}
    </>
  )
}

// De andere site schermvullend, met een balk om terug te gaan
export function GamePage() {
  const { id } = useParams()
  const { games } = useFamily()
  const game = games?.find((g) => g.id === id)

  if (!game) return <p className="card">Dit spel bestaat niet (meer). <Link to="/spellen">Naar de spellen</Link></p>
  return (
    <div className="game-view">
      <div className="game-bar">
        <Link to="/spellen">← Spellen</Link>
        <h1>{game.name}</h1>
        <a href={game.url} target="_blank" rel="noopener noreferrer">Los openen</a>
      </div>
      {/* sandbox: de site mag gewoon werken, maar kan onze app niet wegsturen naar een andere pagina */}
      <iframe src={game.url} title={game.name} sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" allow="fullscreen" referrerPolicy="no-referrer" />
    </div>
  )
}

function GameForm({ game, onDone }: { game?: Game; onDone: () => void }) {
  const { save } = useFamily()
  const [name, setName] = useState(game?.name ?? '')
  const [url, setUrl] = useState(game?.url ?? '')
  const [notes, setNotes] = useState(game?.notes ?? '')
  const [inApp, setInApp] = useState(game?.in_app ?? true)
  const [busy, setBusy] = useState(false)

  async function run(rpcName: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(rpcName, args)
    setBusy(false)
    if (result.ok) onDone()
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    void run('save_game', { p_id: game?.id ?? null, p_name: name, p_url: url, p_notes: notes, p_in_app: inApp })
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>Naam<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="bijv. Weerwolven" required /></label>
      <label>Link<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={1000} placeholder="https://" pattern="[hH][tT][tT][pP][sS]://.+" title="Een link die met https:// begint" required /></label>
      <label>Uitleg (mag leeg)<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} placeholder="bijv. Alle kaarten uitgelegd" /></label>
      <label className="check"><input type="checkbox" checked={inApp} onChange={(e) => setInApp(e.target.checked)} />In de app openen</label>
      <p className="muted small">Blijft het scherm leeg? Dan staat die site dat niet toe. Zet het vinkje uit, dan opent hij in de browser.</p>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
        {game && <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={async () => await ask(`"${game.name}" uit de lijst halen?`, 'Verwijderen') && void run('delete_game', { p_id: game.id })}>Verwijderen</button>}
      </div>
    </form>
  )
}

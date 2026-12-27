import LoadingScreen from '../components/LoadingScreen'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import type { UsefulLink } from '../lib/types'

// Handige links naar andere sites (spellen, het huis, …), die waar het kan in de app openen
export default function LinksPage() {
  const { isAdmin, links } = useFamily()
  const [editing, setEditing] = useState<string | null>(null) // 'new' of een id
  const close = () => setEditing(null)

  if (!links) return <p className="card">Dit onderdeel komt eraan. De beheerder moet de database nog bijwerken.</p>
  return (
    <>
      <div className="page-head">
        <h1>Handige links</h1>
        {isAdmin && editing !== 'new' && <button className="btn btn-primary btn-small" onClick={() => setEditing('new')}>Link toevoegen</button>}
      </div>
      {editing === 'new' && <div className="card"><LinkForm onDone={close} /></div>}
      {!links.length && editing !== 'new' && <p className="card muted">Nog geen links.</p>}
      {links.map((g) => editing === g.id ? <div className="card" key={g.id}><LinkForm link={g} onDone={close} /></div> : (
        <section className="card forest" key={g.id}>
          <h2>{g.name}</h2>
          {g.notes && <p>{g.notes}</p>}
          <div className="actions">
            {g.in_app
              ? <Link className="btn btn-sun" to={`/links/${g.id}`} aria-label={`${g.name} openen`}>Openen</Link>
              : <a className="btn btn-sun" href={g.url} target="_blank" rel="noopener noreferrer" aria-label={`${g.name} openen`}>Openen</a>}
            {isAdmin && <button className="btn btn-small" aria-label={`${g.name} aanpassen`} onClick={() => setEditing(g.id)}>Aanpassen</button>}
          </div>
        </section>
      ))}
    </>
  )
}

// De andere site schermvullend, met een balk om terug te gaan
export function LinkPage() {
  const { id } = useParams()
  const { links, settled } = useFamily()
  const link = links?.find((g) => g.id === id)

  if (!link && !settled) return <LoadingScreen /> // misschien net toegevoegd
  if (!link) return <p className="card">Deze link bestaat niet (meer). <Link to="/links">Naar de links</Link></p>
  return (
    <div className="site-view">
      <div className="site-bar">
        <Link to="/links">← Links</Link>
        <h1>{link.name}</h1>
        <a href={link.url} target="_blank" rel="noopener noreferrer">Los openen</a>
      </div>
      {/* sandbox: de site mag gewoon werken, maar kan onze app niet wegsturen naar een andere pagina */}
      <iframe src={link.url} title={link.name} sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" allow="fullscreen" referrerPolicy="no-referrer" />
    </div>
  )
}

function LinkForm({ link, onDone }: { link?: UsefulLink; onDone: () => void }) {
  const { save } = useFamily()
  const [name, setName] = useState(link?.name ?? '')
  const [url, setUrl] = useState(link?.url ?? '')
  const [notes, setNotes] = useState(link?.notes ?? '')
  const [inApp, setInApp] = useState(link?.in_app ?? true)
  const [busy, setBusy] = useState(false)

  async function run(rpcName: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(rpcName, args)
    setBusy(false)
    if (result.ok) onDone()
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    void run('save_game', { p_id: link?.id ?? null, p_name: name, p_url: url, p_notes: notes, p_in_app: inApp })
  }

  return (
    <form className="form" onSubmit={submit}>
      <h2>{link ? 'Link aanpassen' : 'Nieuwe link'}</h2>
      <label>Naam<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="bijv. Weerwolven" required /></label>
      <label>Link<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={1000} placeholder="https://" pattern="[hH][tT][tT][pP][sS]://.+" title="Een link die met https:// begint" required /></label>
      <label>Uitleg (mag leeg)<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} placeholder="bijv. Alle kaarten uitgelegd" /></label>
      <label className="check"><input type="checkbox" checked={inApp} onChange={(e) => setInApp(e.target.checked)} />In de app openen</label>
      <p className="muted small">Blijft het scherm leeg? Dan staat die site dat niet toe. Zet het vinkje uit, dan opent hij in de browser.</p>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
        {link && <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={async () => await ask(`"${link.name}" uit de lijst halen?`, 'Verwijderen') && void run('delete_game', { p_id: link.id })}>Verwijderen</button>}
      </div>
    </form>
  )
}

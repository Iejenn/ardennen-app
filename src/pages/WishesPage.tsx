import { useEffect, useState, type FormEvent } from 'react'
import WhatsAppShare from '../components/WhatsAppShare'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { count } from '../lib/format'
import { facilityScores } from '../lib/rating'
import type { Facility, VoteLevel } from '../lib/types'

const LEVELS: { level: VoteLevel; label: string; icon: string; iconOn: string }[] = [
  { level: 'nice', label: 'Leuk', icon: '✓', iconOn: '✓' },
  { level: 'must', label: 'Moet', icon: '♡', iconOn: '♥' },
]

export default function WishesPage() {
  const { facilities, votes, save } = useFamily()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null) // wens waarvan je ziet wie er gestemd heeft
  const ranked = facilityScores(facilities, votes)
  // Belangrijkste bovenaan, vastgezet bij het openen: anders verspringt de lijst terwijl je stemt
  const [order] = useState(() => new Map(ranked.map((s, i) => [s.facility.id, i])))
  const sorted = [...facilities].sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || 0) // nieuw: onderaan

  async function add(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    if ((await save('add_facility', { p_name: name })).ok) setName('')
    setBusy(false)
  }

  return (
    <>
      <h1>Wensen</h1>
      <p className="muted small">
        <strong>✓ Leuk</strong> om te hebben, of <strong>♥ Moet</strong> er echt zijn: die telt drie keer zo zwaar. Nog een keer tikken haalt je stem weg.
      </p>
      <p><WhatsAppShare path="wensen" text="Hoi familie! Kunnen jullie in de app nog aangeven wat jullie wensen zijn voor het huis?" /></p>
      {sorted.length > 0 && (
        <ul className="card ideas">
          {sorted.map((f) => <WishRow key={f.id} facility={f} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} />)}
        </ul>
      )}
      <form className="card form" onSubmit={add}>
        <h2>Mis je iets?</h2>
        <div className="inline-form">
          <input aria-label="Nieuwe wens" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="bijv. Tafeltennistafel" required />
          <button className="btn btn-primary" disabled={busy}>Toevoegen</button>
        </div>
      </form>
    </>
  )
}

// Eén regel per wens, net als bij Uitjes. Tik op de naam om te zien wie er gestemd heeft.
function WishRow({ facility: f, open, onToggle }: { facility: Facility; open: boolean; onToggle: () => void }) {
  const { me, isAdmin, profiles, votes: all, save } = useFamily()
  const [editing, setEditing] = useState(false)
  // Dichtgeklapt (ook door een andere te openen): volgende keer niet meteen weer het formulier
  useEffect(() => { if (!open) setEditing(false) }, [open])
  const votes = all.filter((v) => v.facility_id === f.id)
  const serverMine = votes.find((v) => v.profile_id === me.id)?.level
  const [optimisticMine, setOptimisticMine] = useState<{ value: VoteLevel | null; serverValue: VoteLevel | null } | null>(null)
  const [voteBusy, setVoteBusy] = useState(false)
  const mine = optimisticMine?.serverValue === (serverMine ?? null) ? optimisticMine.value : serverMine

  async function vote(level: VoteLevel) {
    const next = mine === level ? null : level
    setOptimisticMine({ value: next, serverValue: serverMine ?? null })
    setVoteBusy(true)
    const result = await save('set_vote', { p_facility_id: f.id, p_level: next })
    if (!result.ok) setOptimisticMine(null)
    setVoteBusy(false)
  }

  if (open && editing) return <li><FacilityForm facility={f} onDone={() => setEditing(false)} /></li>
  return (
    <li>
      <div className="idea-head">
        <button className="idea-name" aria-expanded={open} onClick={onToggle}><strong>{f.name}</strong></button>
        <div className="vote-pair" role="group" aria-label={`Jouw stem voor ${f.name}`}>
          {LEVELS.map(({ level, label, icon, iconOn }) => {
            const total = votes.filter((v) => v.level === level).length + Number(mine === level) - Number(serverMine === level)
            return (
              <button
                key={level}
                type="button"
                className={level === 'must' ? 'heart heart-like' : 'heart'}
                aria-pressed={mine === level}
                aria-label={`${label}, ${count(total, 'stem', 'stemmen')}`}
                // Nog een keer tikken haalt je stem weg
                disabled={voteBusy}
                onClick={() => void vote(level)}
              >
                {mine === level ? iconOn : icon}{total > 0 && <span>{total}</span>}
              </button>
            )
          })}
        </div>
      </div>
      {open && (
        <div className="idea-more">
          {!votes.length && <p className="muted small">Nog geen stemmen</p>}
          {[...LEVELS].reverse().map(({ level, label }) => {
            const names = votes.filter((v) => v.level === level).map((v) => profiles.find((p) => p.id === v.profile_id)?.display_name ?? '?')
            return names.length > 0 && <p key={level} className="muted small">{label}: {names.join(', ')}</p>
          })}
          {isAdmin && <div className="tile-links"><button className="tile-link" aria-label={`${f.name} aanpassen`} onClick={() => setEditing(true)}>Aanpassen</button></div>}
        </div>
      )}
    </li>
  )
}

// Alleen voor de beheerder
function FacilityForm({ facility, onDone }: { facility: Facility; onDone: () => void }) {
  const { save } = useFamily()
  const [name, setName] = useState(facility.name)
  const [busy, setBusy] = useState(false)

  async function run(rpcName: string, args: Record<string, unknown>) {
    setBusy(true)
    const result = await save(rpcName, { p_id: facility.id, ...args })
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void run('rename_facility', { p_name: name }) }}>
      <label>Naam van de wens<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus /></label>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
        <button
          type="button"
          className="btn btn-small btn-danger"
          disabled={busy}
          onClick={async () => await ask(`"${facility.name}" en alle stemmen erop verwijderen?`, 'Verwijderen') && void run('delete_facility', {})}
        >
          Verwijderen
        </button>
      </div>
    </form>
  )
}

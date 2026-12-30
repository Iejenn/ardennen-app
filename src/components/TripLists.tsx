import { useState, type ClipboardEvent, type FormEvent } from 'react'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { today } from '../lib/format'
import { shopRows, splitItems, suggestions, type ShopRow } from '../lib/lists'
import { rpc } from '../lib/supabase'
import type { ListKind, Trip, TripItem } from '../lib/types'
import Segmented from './Segmented'

// Twee lijsten van iedereen samen: wie neemt wat mee, en de boodschappen
export default function TripLists({ trip }: { trip: Trip }) {
  const { items, plans } = useFamily()
  // Zijn we er al, dan heb je de boodschappen nodig
  const [list, setList] = useState<ListKind>(trip.starts_on <= today() ? 'shop' : 'pack')
  const own = (items ?? []).filter((i) => i.trip_id === trip.id && i.list === list)
  const free = own.filter((i) => !i.taken_by).length
  const open = shopRows(own.filter((i) => !i.done), plans ?? [])
  const done = shopRows(own.filter((i) => i.done), plans ?? [])

  return (
    <section>
      <div className="page-head">
        <h2>{list === 'pack' ? 'Wie neemt wat mee?' : 'Boodschappen'}</h2>
        {own.length > 0 && <span className="badge">{list === 'pack' ? (free ? `${free} nog vrij` : 'Alles geregeld') : `${open.length} te halen`}</span>}
      </div>
      <Segmented<ListKind> label="Welke lijst" value={list} options={[{ value: 'pack', label: 'Meenemen' }, { value: 'shop', label: 'Boodschappen' }]} onChange={setList} />
      <AddItems key={list} trip={trip} list={list} />
      {!own.length && (
        <p className="card muted">
          {list === 'pack' ? 'Nog niets op de lijst. Denk aan een kinderstoel, bordspellen of een box.' : 'Nog niets nodig. Je kunt ook bij een maaltijd in de agenda boodschappen invullen.'}
        </p>
      )}
      {list === 'pack' && own.length > 0 && <ul className="card ideas">{own.map((i) => <PackRow key={i.id} item={i} />)}</ul>}
      {list === 'shop' && open.length > 0 && <ul className="card ideas">{open.map((r) => <ShopItem key={r.key} row={r} />)}</ul>}
      {list === 'shop' && done.length > 0 && (
        <details className="card" open={!open.length}>
          <summary>In het mandje ({done.length})</summary>
          <ul className="ideas in-cart">{done.map((r) => <ShopItem key={r.key} row={r} />)}</ul>
        </details>
      )}
    </section>
  )
}

function AddItems({ trip, list }: { trip: Trip; list: ListKind }) {
  const { items, save } = useFamily()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const quick = suggestions(items ?? [], trip.id, list, text)

  async function add(names: string[], clear: boolean) {
    if (!names.length) return
    setBusy(true)
    const result = await save('add_trip_items', { p_trip_id: trip.id, p_list: list, p_names: names })
    setBusy(false)
    if (result.ok && clear) setText('')
  }

  // Een geplakt lijstje: de browser haalt de regeleinden weg, dus maken we er zelf komma's van
  function paste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text')
    if (!pasted.includes('\n')) return
    e.preventDefault()
    setText(splitItems(`${text}\n${pasted}`).join(', '))
  }

  return (
    <div className="add-items">
      <form className="inline-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void add(splitItems(text), true) }}>
        <input aria-label={list === 'pack' ? 'Wat moet er mee?' : 'Wat moeten we halen?'} value={text} onChange={(e) => setText(e.target.value)} onPaste={paste} maxLength={1000} placeholder={list === 'pack' ? 'bijv. Kinderstoel, Box' : 'bijv. Brood, Melk'} enterKeyHint="done" required />
        <button className="btn btn-primary" disabled={busy}>Toevoegen</button>
      </form>
      {quick.length > 0 && (
        <div className="chips">
          {quick.map((name) => <button key={name} type="button" className="chip chip-add" disabled={busy} onClick={() => void add([name], text !== '')}>+ {name}</button>)}
        </div>
      )}
    </div>
  )
}

function useRemove() {
  const { save } = useFamily()
  return async (name: string, ids: string[]) => {
    if (await ask(`"${name}" van de lijst halen?`, 'Verwijderen')) for (const id of ids) await save('delete_trip_item', { p_id: id })
  }
}

function PackRow({ item }: { item: TripItem }) {
  const { me, isAdmin, profiles, save } = useFamily()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const remove = useRemove()
  const name = (id: string | null) => profiles.find((p) => p.id === id)?.display_name ?? 'iemand'
  const serverMine = item.taken_by === me.id
  const [optimisticMine, setOptimisticMine] = useState<{ value: boolean; serverValue: boolean } | null>(null)
  const mine = optimisticMine?.serverValue === serverMine ? optimisticMine.value : serverMine

  async function set(on: boolean) {
    setOptimisticMine({ value: on, serverValue: serverMine })
    setBusy(true)
    const result = await save('set_trip_item', { p_id: item.id, p_on: on })
    if (!result.ok) setOptimisticMine(null)
    setBusy(false)
  }

  return (
    <li>
      <div className="idea-head">
        <button className="idea-name" aria-expanded={open} onClick={() => setOpen(!open)}><strong>{item.name}</strong></button>
        {item.taken_by && !mine
          ? <span className="chip is-open">{name(item.taken_by)}</span>
          : <button className={`chip ${mine ? 'is-yes' : 'chip-add'}`} aria-pressed={mine} aria-label={`${item.name}: neem ik mee`} disabled={busy} onClick={() => void set(!mine)}>{mine ? <><span aria-hidden="true">✓</span>Neem ik mee</> : 'Neem ik mee'}</button>}
      </div>
      {open && (
        <div className="idea-more">
          {item.added_by && <p className="muted small">Op de lijst gezet door {name(item.added_by)}</p>}
          <div className="tile-links">
            {isAdmin && item.taken_by && !mine && <button className="tile-link" onClick={() => void set(false)}>Weer vrijmaken</button>}
            <button className="tile-link" onClick={() => void remove(item.name, [item.id])}>Verwijderen</button>
          </div>
        </div>
      )}
    </li>
  )
}

function ShopItem({ row }: { row: ShopRow }) {
  const { profiles, reload } = useFamily()
  const done = row.items[0].done
  // Meteen afgevinkt laten zien: in de winkel is het bereik vaak slecht
  const [ticked, setTicked] = useState(done)
  const [failed, setFailed] = useState(false)
  const remove = useRemove()
  const by = done && profiles.find((p) => p.id === row.items[0].taken_by)?.display_name

  async function toggle() {
    setTicked(!ticked)
    setFailed(false)
    const results = await Promise.all(row.items.map((i) => rpc('set_trip_item', { p_id: i.id, p_on: !done })))
    if (results.some((r) => !r.ok)) {
      setTicked(done)
      setFailed(true)
    }
    await reload()
  }

  return (
    <li className="idea-head">
      <label className="check shop-item">
        <input type="checkbox" checked={ticked} disabled={ticked !== done} onChange={() => void toggle()} />
        <span>
          <strong>{row.name}</strong>
          {row.meals.length > 0 && <span className="muted small">voor {row.meals.join(', ')}</span>}
          {by && <span className="muted small">gehaald door {by}</span>}
          {failed && <span className="error small" role="alert">Niet gelukt, tik nog een keer.</span>}
        </span>
      </label>
      <button className="remove" aria-label={`${row.name} van de lijst halen`} onClick={() => void remove(row.name, row.items.map((i) => i.id))}>✕</button>
    </li>
  )
}

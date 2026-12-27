import { useEffect, useState, type ChangeEvent } from 'react'
import { count } from '../lib/format'
import { MAX_RECEIPTS, prepareReceipt, receiptLinks, receiptPath } from '../lib/receipts'
import type { Receipt } from '../lib/types'
import PhotoViewer, { ZoomPhoto } from './PhotoViewer'

// Bij de uitgave: knopje dat de bonnetjes schermvullend toont
export function ReceiptButton({ receipts, name }: { receipts: Receipt[]; name: string }) {
  const [links, setLinks] = useState<Map<string, string> | null>(null) // pas ophalen als iemand kijkt
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!receipts.length) return null

  async function open() {
    setBusy(true)
    const found = await receiptLinks(receipts)
    setBusy(false)
    setFailed(!found.size)
    if (found.size) setLinks(found)
  }

  return (
    <>
      <button className="tile-link" disabled={busy} aria-label={`${count(receipts.length, 'bonnetje', 'bonnetjes')} van ${name} bekijken`} onClick={() => void open()}>
        {busy ? 'Laden…' : count(receipts.length, 'bonnetje', 'bonnetjes')}
      </button>
      {failed && <span className="error"> Laden is niet gelukt.</span>}
      {links && (
        <PhotoViewer start={receipts[0].id} onClose={() => setLinks(null)}>
          {receipts.map((r, i) => {
            const url = links.get(receiptPath(r))
            return (
              <figure key={r.id} data-photo={r.id}>
                {url && <ZoomPhoto src={url} alt={`Bonnetje ${i + 1} van ${name}`} />}
                <figcaption><span>{name}{receipts.length > 1 && ` (${i + 1} van ${receipts.length})`}</span></figcaption>
              </figure>
            )
          })}
        </PhotoViewer>
      )}
    </>
  )
}

export type NewReceipt = { url: string; blob: Blob } // url: voorbeeld op dit toestel

type PickerProps = {
  existing: Receipt[]
  added: NewReceipt[]
  onRemove: (id: string) => void
  onAdded: (next: NewReceipt[]) => void
}

// In het formulier: kiezen en weghalen. Er gebeurt pas echt iets bij Opslaan.
export function ReceiptPicker({ existing, added, onRemove, onAdded }: PickerProps) {
  const [links, setLinks] = useState(new Map<string, string>())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const room = MAX_RECEIPTS - existing.length - added.length

  useEffect(() => {
    let current = true
    if (existing.length) void receiptLinks(existing).then((x) => { if (current) setLinks(x) })
    return () => { current = false }
  }, [existing])

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = '' // zodat je dezelfde foto nog eens kunt kiezen
    if (!files.length) return
    if (files.length > room) return setMessage(`Er ${room === 1 ? 'kan nog 1 foto' : `kunnen nog ${room} foto's`} bij.`)
    setMessage('')
    setBusy(true)
    const ready: NewReceipt[] = []
    for (const file of files) { // één voor één: een telefoon heeft weinig geheugen
      const blob = await prepareReceipt(file)
      if (blob) ready.push({ url: URL.createObjectURL(blob), blob })
    }
    setBusy(false)
    if (ready.length < files.length) setMessage('Deze foto kan de app niet openen. Kies een andere, of maak er een schermafbeelding van.')
    onAdded([...added, ...ready])
  }

  const thumb = (key: string, url: string | undefined, i: number, remove: () => void) => (
    <li key={key}>
      {url && <img src={url} alt={`Bonnetje ${i + 1}`} />}
      <button type="button" aria-label={`Bonnetje ${i + 1} weghalen`} onClick={remove}>✕</button>
    </li>
  )
  return (
    <fieldset>
      <legend>Bonnetjes (mag leeg)</legend>
      {existing.length + added.length > 0 && (
        <ul className="receipts">
          {existing.map((r, i) => thumb(r.id, links.get(receiptPath(r)), i, () => onRemove(r.id)))}
          {added.map((n, i) => thumb(n.url, n.url, existing.length + i, () => { URL.revokeObjectURL(n.url); onAdded(added.filter((x) => x !== n)) }))}
        </ul>
      )}
      {room > 0 ? (
        <div className="actions">
          {/* Twee knoppen: niet elke telefoon biedt de camera aan als je een foto kiest */}
          <label className={`btn btn-small upload ${busy ? 'is-busy' : ''}`}>
            {busy ? 'Even geduld…' : 'Foto maken'}
            <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(e) => void pick(e)} />
          </label>
          <label className={`btn btn-small upload ${busy ? 'is-busy' : ''}`}>
            Foto kiezen
            <input type="file" accept="image/*" multiple disabled={busy} onChange={(e) => void pick(e)} />
          </label>
          <span className="muted small">Nog {room}</span>
        </div>
      ) : <p className="muted small">Dit is het maximum van {MAX_RECEIPTS}.</p>}
      {message && <p className="error" role="alert">{message}</p>}
    </fieldset>
  )
}

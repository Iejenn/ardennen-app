import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { useFamily } from '../lib/family'
import { MAX_PHOTOS, photoLinks, photoPaths, removePhotoFiles, uploadPhoto } from '../lib/photos'
import type { Photo, Trip } from '../lib/types'

// Fotoalbum van een reis: iedereen mag toevoegen, weghalen kan bij je eigen foto's
export default function PhotoAlbum({ trip }: { trip: Trip }) {
  const { me, isAdmin, profiles, photos, save, reload } = useFamily()
  const [links, setLinks] = useState(new Map<string, string>())
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const own = (photos ?? []).filter((p) => p.trip_id === trip.id)
  const mine = own.filter((p) => p.added_by === me.id).length
  const left = Math.max(0, MAX_PHOTOS - mine)

  useEffect(() => {
    let current = true
    void photoLinks((photos ?? []).filter((p) => p.trip_id === trip.id)).then((x) => { if (current) setLinks(x) })
    return () => { current = false }
  }, [photos, trip.id])

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = '' // zodat je dezelfde foto nog eens kunt kiezen
    if (!files.length) return
    // Te veel gekozen: niets plaatsen, want zomaar de eerste paar nemen zijn vast niet de leukste
    if (files.length > left) return setMessage(`Je koos ${files.length} foto's, maar er ${left === 1 ? 'kan' : 'kunnen'} er nog ${left} bij. Kies alleen je leukste.`)
    setMessage('')
    let full = false
    let failed = 0
    // Eén voor één: een telefoon heeft weinig geheugen voor veel grote foto's tegelijk
    for (const [i, file] of files.entries()) {
      setProgress(`Foto ${i + 1} van ${files.length} uploaden…`)
      const outcome = await uploadPhoto(trip.id, file)
      if (outcome === 'full') { full = true; break } // op een ander toestel volgemaakt
      if (outcome === 'failed') failed++
    }
    await reload()
    setProgress('')
    if (full) setMessage(`Je zit aan ${MAX_PHOTOS} foto's voor deze reis. De rest is niet geplaatst.`)
    else if (failed) setMessage(`${failed} van ${files.length} niet gelukt. Controleer je internet en probeer die opnieuw.`)
  }

  async function remove(photo: Photo) {
    if (!confirm('Deze foto voor iedereen verwijderen?')) return
    setOpen(null)
    if (await removePhotoFiles([photo])) await save('delete_photo', { p_id: photo.id })
    else setMessage('Verwijderen is niet gelukt, probeer het opnieuw.')
  }

  return (
    <section>
      <div className="page-head">
        <h2>Foto's</h2>
        {left > 0 && <label className={`btn btn-primary btn-small upload ${progress ? 'is-busy' : ''}`}>
          {progress || "Foto's toevoegen"}
          <input type="file" accept="image/*" multiple disabled={progress !== ''} onChange={(e) => void upload(e)} />
        </label>}
      </div>
      <p className="muted small">
        {left ? `Kies je leukste: je kunt er nog ${left} van de ${MAX_PHOTOS} plaatsen.` : `Jouw ${MAX_PHOTOS} foto's staan erop. Ruilen? Verwijder dan eerst een eigen foto.`}
      </p>
      {message && <p className="error" role="alert">{message}</p>}
      {!own.length && <p className="card muted">Nog geen foto's van deze reis. Alleen de familie ziet wat je hier plaatst.</p>}
      <ul className="photos">
        {own.map((p, i) => (
          <li key={p.id}>
            <button aria-label={`Foto ${i + 1} van ${own.length} bekijken`} onClick={() => setOpen(p.id)}>
              {links.has(photoPaths(p).small) && <img src={links.get(photoPaths(p).small)} alt="" loading="lazy" />}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Viewer start={open} onClose={() => setOpen(null)}>
          {own.map((p) => {
            const url = links.get(photoPaths(p).large)
            const by = profiles.find((x) => x.id === p.added_by)?.display_name
            return (
              <figure key={p.id} data-photo={p.id}>
                {url && <img src={url} alt={by ? `Foto van ${by}` : 'Foto'} loading="lazy" />}
                <figcaption>
                  <span>{by}</span>
                  {url && <a className="tile-link" href={`${url}&download=ardennen.jpg`}>Bewaren</a>}
                  {(isAdmin || p.added_by === me.id) && <button className="tile-link" onClick={() => void remove(p)}>Verwijderen</button>}
                </figcaption>
              </figure>
            )
          })}
        </Viewer>
      )}
    </section>
  )
}

// Schermvullend; vegen naar de volgende foto gaat met gewoon scrollen
function Viewer({ start, onClose, children }: { start: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    const slide = strip.current?.querySelector<HTMLElement>(`[data-photo="${start}"]`)
    if (strip.current && slide) strip.current.scrollLeft = slide.offsetLeft
    strip.current?.focus()
  }, [start])

  return (
    <dialog ref={dialog} className="viewer" aria-label="Foto bekijken" onClose={onClose}>
      <button className="btn btn-small viewer-close" onClick={() => dialog.current?.close()}>Sluiten</button>
      <div className="viewer-strip" ref={strip} tabIndex={0}>{children}</div>
    </dialog>
  )
}

import { useEffect, useState, type ChangeEvent } from 'react'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { count } from '../lib/format'
import { photoLinks, photoPaths, removePhotoFiles, uploadPhoto } from '../lib/photos'
import PhotoViewer, { ZoomPhoto } from './PhotoViewer'
import type { Photo, Trip } from '../lib/types'

const MAX_AT_ONCE = 15 // zo kies je de leukste, in plaats van je hele filmrol

// Fotoalbum van een reis: iedereen mag toevoegen, weghalen kan bij je eigen foto's
export default function PhotoAlbum({ trip }: { trip: Trip }) {
  const { me, isAdmin, profiles, photos, save, reload } = useFamily()
  const [links, setLinks] = useState(new Map<string, string>())
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const own = (photos ?? []).filter((p) => p.trip_id === trip.id)

  useEffect(() => {
    let current = true
    void photoLinks((photos ?? []).filter((p) => p.trip_id === trip.id)).then((x) => { if (current) setLinks(x) })
    return () => { current = false }
  }, [photos, trip.id])

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = '' // zodat je dezelfde foto nog eens kunt kiezen
    if (!files.length) return
    // Te veel gekozen: niets plaatsen, want zomaar de eerste 15 nemen zijn vast niet de leukste
    if (files.length > MAX_AT_ONCE) return setMessage(`Je koos ${files.length} foto's, maar het kunnen er ${MAX_AT_ONCE} per keer zijn. Kies alleen je leukste.`)
    setMessage('')
    let failed = 0
    let unreadable = 0 // geen foto, of een soort die deze telefoon niet kent
    // Eén voor één: een telefoon heeft weinig geheugen voor veel grote foto's tegelijk
    for (const [i, file] of files.entries()) {
      setProgress(`Foto ${i + 1} van ${files.length} uploaden…`)
      const result = await uploadPhoto(trip.id, file)
      if (result === 'failed') failed++
      if (result === 'unreadable') unreadable++
    }
    await reload()
    setProgress('')
    setMessage([
      failed > 0 && `${failed} van ${files.length} niet gelukt. Controleer je internet en probeer die opnieuw.`,
      unreadable > 0 && `${count(unreadable, 'bestand kan', 'bestanden kunnen')} niet als foto geopend worden.`,
    ].filter(Boolean).join(' '))
  }

  async function remove(photo: Photo) {
    if (!await ask('Deze foto voor iedereen verwijderen?', 'Verwijderen')) return
    setOpen(null)
    if (await removePhotoFiles([photo])) await save('delete_photo', { p_id: photo.id })
    else setMessage('Verwijderen is niet gelukt, probeer het opnieuw.')
  }

  return (
    <section>
      <div className="page-head">
        <h2>Foto's</h2>
        <label className={`btn btn-primary btn-small upload ${progress ? 'is-busy' : ''}`}>
          {progress || "Foto's toevoegen"}
          <input type="file" accept="image/*" multiple disabled={progress !== ''} onChange={(e) => void upload(e)} />
        </label>
      </div>
      <p className="muted small">Kies je leukste foto's, hooguit {MAX_AT_ONCE} per keer.</p>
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
        <PhotoViewer start={open} onClose={() => setOpen(null)}>
          {own.map((p) => {
            const url = links.get(photoPaths(p).large)
            const by = profiles.find((x) => x.id === p.added_by)?.display_name
            return (
              <figure key={p.id} data-photo={p.id}>
                {url && <ZoomPhoto src={url} alt={by ? `Foto van ${by}` : 'Foto'} />}
                <figcaption>
                  <span>{by}</span>
                  {url && <a className="tile-link" href={`${url}&download=ardennen.jpg`}>Bewaren</a>}
                  {(isAdmin || p.added_by === me.id) && <button className="tile-link" onClick={() => void remove(p)}>Verwijderen</button>}
                </figcaption>
              </figure>
            )
          })}
        </PhotoViewer>
      )}
    </section>
  )
}

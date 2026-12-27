import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { photoLinks, photoPaths } from '../lib/photos'
import type { Photo } from '../lib/types'
import SharpImage from './SharpImage'
import PhotoViewer, { ZoomPhoto } from './PhotoViewer'

const FLY_MS = 220
const SWIPE = 55 // zoveel pixels vegen telt als "volgende"

// Eén grote polaroid op een stapel. Vegen geeft de volgende of de vorige; na de laatste begint hij opnieuw.
export default function PolaroidStack({ photos }: { photos: Photo[] }) {
  const [index, setIndex] = useState(0)
  const [links, setLinks] = useState(new Map<string, string>())
  const [zoomed, setZoomed] = useState(false)
  const card = useRef<HTMLElement>(null)
  const from = useRef<{ x: number; moved: boolean } | null>(null)
  const flying = useRef(false)
  const n = photos.length
  const at = index % n
  const photo = photos[at]
  const url = links.get(photoPaths(photo).large)

  // Alleen deze en de buren ophalen: een heel album kost te veel data
  useEffect(() => {
    let current = true
    const near = [...new Set([photos[at], photos[(at + 1) % n], photos[(at + n - 1) % n]])]
    void photoLinks(near).then((found) => {
      if (!current) return
      setLinks((old) => new Map([...old, ...found]))
      for (const p of near) for (const path of Object.values(photoPaths(p))) new Image().src = found.get(path) ?? '' // alvast laden, dan is vegen vlot
    })
    return () => { current = false }
  }, [photos, at, n])

  // Rechtstreeks, zonder React: dit gebeurt bij elke vingerbeweging
  const place = (x: number, transition = '') => {
    if (!card.current) return
    card.current.style.transition = transition
    card.current.style.transform = x ? `translateX(${x}px) rotate(${x / 22}deg)` : ''
  }
  function go(step: 1 | -1) {
    if (flying.current || n < 2) return place(0, 'transform 0.2s')
    flying.current = true
    place(-step * window.innerWidth, `transform ${FLY_MS}ms ease-in`)
    setTimeout(() => {
      flying.current = false
      setIndex((i) => (i + step + n) % n) // nieuwe key, dus de volgende begint weer in het midden
    }, FLY_MS)
  }
  function down(e: PointerEvent) {
    if (e.isPrimary && !flying.current) from.current = { x: e.clientX, moved: false }
  }
  function move(e: PointerEvent<HTMLElement>) {
    if (!from.current || !e.isPrimary) return
    const x = e.clientX - from.current.x
    if (Math.abs(x) > 8 && !from.current.moved) {
      from.current.moved = true
      e.currentTarget.setPointerCapture(e.pointerId) // ook buiten de foto blijven volgen
    }
    if (from.current.moved) place(x)
  }
  function up(e: PointerEvent) {
    const start = from.current
    from.current = null
    if (!start || !e.isPrimary) return
    if (!start.moved) return setZoomed(e.type === 'pointerup' && Boolean(url)) // gewone tik
    const x = e.clientX - start.x
    if (e.type === 'pointerup' && Math.abs(x) > SWIPE) go(x < 0 ? 1 : -1)
    else place(0, 'transform 0.2s')
  }

  return (
    <section className="card forest polaroids">
      <div className="polaroid-table">
        <div className="polaroid-stack" style={{ rotate: `${(parseInt(photo.id.slice(0, 2), 16) % 5) - 2}deg` }}>
          <figure key={photo.id} ref={card} className="polaroid" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            {url ? <SharpImage small={links.get(photoPaths(photo).small)} large={url} alt="Foto van deze reis" draggable={false} /> : <div className="polaroid-empty" />}
            <figcaption>{at + 1} van {n}</figcaption>
          </figure>
        </div>
      </div>
      <div className="polaroid-nav">
        <button type="button" className="btn btn-small" aria-label="Vorige foto" disabled={n < 2} onClick={() => go(-1)}>←</button>
        <button type="button" className="btn btn-small" disabled={!url} onClick={() => setZoomed(true)}>Groot bekijken</button>
        <button type="button" className="btn btn-small" aria-label="Volgende foto" disabled={n < 2} onClick={() => go(1)}>→</button>
      </div>
      {zoomed && url && (
        <PhotoViewer start={photo.id} onClose={() => setZoomed(false)}>
          <figure data-photo={photo.id}>
            <ZoomPhoto src={url} alt="Foto van deze reis" />
            <figcaption><span>Knijp of dubbeltik om in te zoomen</span></figcaption>
          </figure>
        </PhotoViewer>
      )}
    </section>
  )
}

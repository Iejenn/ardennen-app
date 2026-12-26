import { useEffect, useRef, type ReactNode } from 'react'
import { IDENTITY, limit, zoomAt, type View } from '../lib/zoom'

// Schermvullend; vegen naar de volgende foto gaat met gewoon scrollen
export default function PhotoViewer({ start, onClose, children }: { start: string; onClose: () => void; children: ReactNode }) {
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

// Knijpen of dubbeltikken zoomt alleen de foto. Zonder dit zoomt de browser de hele app.
export function ZoomPhoto({ src, alt }: { src: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const el = box.current!
    const photo = img.current!
    let view: View = IDENTITY
    let from: { x: number; y: number; gap: number } | null = null
    let moved = false
    let lastTap = { time: 0, x: 0, y: 0 }

    // Plek ten opzichte van het midden, want daar vandaan wordt vergroot
    const point = (x: number, y: number) => {
      const r = el.getBoundingClientRect()
      return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 }
    }
    const show = (next: View) => {
      view = limit(next, { width: el.clientWidth, height: el.clientHeight }, { width: photo.naturalWidth, height: photo.naturalHeight })
      // Rechtstreeks, zonder React: dit gebeurt bij elke vingerbeweging
      photo.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
    }
    const toggle = (x: number, y: number) => show(view.scale > 1 ? IDENTITY : zoomAt(view, 2.5, point(x, y)))
    const measure = (touches: TouchList) => {
      const [a, b] = [touches[0], touches[1] ?? touches[0]]
      return { ...point((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2), gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }
    }

    const down = (e: TouchEvent) => {
      if (e.touches.length === 1) moved = false
      else moved = true // knijpen is geen tik
      from = measure(e.touches)
    }
    const move = (e: TouchEvent) => {
      if (!from) return
      const now = measure(e.touches)
      if (Math.hypot(now.x - from.x, now.y - from.y) > 8) moved = true
      if (e.touches.length < 2 && view.scale === 1) return // gewoon vegen naar de volgende foto
      if (e.cancelable) e.preventDefault()
      const zoomed = from.gap && now.gap ? zoomAt(view, (view.scale * now.gap) / from.gap, from) : view
      show({ ...zoomed, x: zoomed.x + now.x - from.x, y: zoomed.y + now.y - from.y })
      from = now
    }
    const up = (e: TouchEvent) => {
      from = e.touches.length ? measure(e.touches) : null
      if (e.touches.length || moved) return
      const { clientX: x, clientY: y } = e.changedTouches[0]
      const double = e.timeStamp - lastTap.time < 300 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30
      lastTap = { time: double ? 0 : e.timeStamp, x, y }
      if (!double) return
      e.preventDefault() // anders volgt er ook nog een dblclick
      toggle(x, y)
    }
    const wheel = (e: WheelEvent) => {
      if (!e.deltaY) return // zijwaarts is naar de volgende foto
      e.preventDefault()
      show(zoomAt(view, view.scale * Math.exp(-e.deltaY / 300), point(e.clientX, e.clientY)))
    }
    const double = (e: MouseEvent) => toggle(e.clientX, e.clientY)
    const reset = () => show(IDENTITY) // telefoon gedraaid

    // Zelf koppelen: React luistert "passive" en dan mag je het zoomen van de browser niet tegenhouden
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', up, { passive: false })
    el.addEventListener('touchcancel', up, { passive: false })
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('dblclick', double)
    window.addEventListener('resize', reset)
    return () => {
      el.removeEventListener('touchstart', down)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', up)
      el.removeEventListener('touchcancel', up)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('dblclick', double)
      window.removeEventListener('resize', reset)
    }
  }, [src])

  return <div ref={box} className="zoom"><img ref={img} src={src} alt={alt} loading="lazy" draggable={false} /></div>
}

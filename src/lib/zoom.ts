// Rekenwerk voor inzoomen op een foto. x en y zijn de verschuiving vanaf het midden.
export type View = { scale: number; x: number; y: number }
type Size = { width: number; height: number }

export const IDENTITY: View = { scale: 1, x: 0, y: 0 }
const MAX_SCALE = 6

// Vergroten, waarbij het punt onder je vingers op zijn plek blijft
export function zoomAt(view: View, scale: number, at: { x: number; y: number }): View {
  const next = Math.min(MAX_SCALE, Math.max(1, scale))
  const ratio = next / view.scale
  return { scale: next, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio }
}

// Niet verder schuiven dan de rand van de foto, anders raak je hem kwijt
export function limit(view: View, box: Size, photo: Size): View {
  if (view.scale <= 1 || !photo.width || !photo.height) return IDENTITY
  const fit = Math.min(box.width / photo.width, box.height / photo.height) * view.scale
  const clamp = (value: number, room: number) => {
    const max = Math.max(0, room / 2)
    return Math.min(max, Math.max(-max, value))
  }
  return { scale: view.scale, x: clamp(view.x, photo.width * fit - box.width), y: clamp(view.y, photo.height * fit - box.height) }
}

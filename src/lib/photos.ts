import { rpc, supabase } from './supabase'
import type { Photo } from './types'

// Per persoon per reis: alleen de leukste. De database bewaakt dit ook (add_photo in 012_photo_limit.sql)
export const MAX_PHOTOS = 15

const bucket = () => supabase.storage.from('trip-photos')
export const photoPaths = (p: Pick<Photo, 'id' | 'trip_id'>) => ({ large: `${p.trip_id}/${p.id}.jpg`, small: `${p.trip_id}/${p.id}_s.jpg` })

// Verkleinen in de browser: scheelt opslag en data, en de locatie in de foto gaat eraf
async function resize(img: HTMLImageElement, max: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // doorzichtig wordt anders zwart
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('resize'))), 'image/jpeg', quality))
}

export async function uploadPhoto(tripId: string, file: File): Promise<'ok' | 'full' | 'failed'> {
  const src = URL.createObjectURL(file)
  const photo = { id: crypto.randomUUID(), trip_id: tripId }
  const { large, small } = photoPaths(photo)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const blobs = [[large, await resize(img, 1800, 0.82)], [small, await resize(img, 400, 0.75)]] as const
    const results = await Promise.all(blobs.map(([path, blob]) => bucket().upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })))
    const added = results.every((r) => !r.error) ? await rpc('add_photo', { p_id: photo.id, p_trip_id: tripId }) : null
    if (added?.ok) return 'ok'
    await bucket().remove([large, small]) // half gelukt: niets laten slingeren
    return added?.reason === 'photo_limit' ? 'full' : 'failed'
  } catch {
    return 'failed' // geen foto, of geen verbinding
  } finally {
    URL.revokeObjectURL(src)
  }
}

export async function removePhotoFiles(photos: Photo[]): Promise<boolean> {
  if (!photos.length) return true
  const { error } = await bucket().remove(photos.flatMap((p) => Object.values(photoPaths(p))))
  return !error
}

// Tijdelijke links, onthouden zodat foto's niet steeds opnieuw gedownload worden
const HOURS = 3600
const links = new Map<string, { url: string; until: number }>()

export async function photoLinks(photos: Photo[]): Promise<Map<string, string>> {
  const paths = photos.flatMap((p) => Object.values(photoPaths(p)))
  const missing = paths.filter((p) => (links.get(p)?.until ?? 0) < Date.now())
  if (missing.length) {
    const { data } = await bucket().createSignedUrls(missing, 12 * HOURS)
    for (const x of data ?? []) if (x.path && x.signedUrl) links.set(x.path, { url: x.signedUrl, until: Date.now() + 10 * HOURS * 1000 })
  }
  return new Map(paths.flatMap((p) => (links.has(p) ? [[p, links.get(p)!.url] as const] : [])))
}

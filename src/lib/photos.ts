import { loadSaved, save } from './saved'
import { rpc, supabase } from './supabase'
import type { Photo } from './types'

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

// Maakt van een foto één of meer kleinere versies; null = dit bestand kan de browser niet openen
export async function shrink(file: File, sizes: [max: number, quality: number][]): Promise<Blob[] | null> {
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const blobs: Blob[] = []
    for (const [max, quality] of sizes) blobs.push(await resize(img, max, quality))
    return blobs
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(src)
  }
}

export async function uploadPhoto(tripId: string, file: File): Promise<'ok' | 'unreadable' | 'failed'> {
  const photo = { id: crypto.randomUUID(), trip_id: tripId }
  const { large, small } = photoPaths(photo)
  const blobs = await shrink(file, [[1800, 0.82], [400, 0.75]])
  if (!blobs) return 'unreadable'
  try {
    const results = await Promise.all([large, small].map((path, i) => bucket().upload(path, blobs[i], { contentType: 'image/jpeg', cacheControl: '31536000' })))
    if (results.every((r) => !r.error) && (await rpc('add_photo', { p_id: photo.id, p_trip_id: tripId })).ok) return 'ok'
    await bucket().remove([large, small]) // half gelukt: niets laten slingeren
    return 'failed'
  } catch {
    return 'failed' // geen verbinding
  }
}

export async function removePhotoFiles(photos: Photo[]): Promise<boolean> {
  if (!photos.length) return true
  const { error } = await bucket().remove(photos.flatMap((p) => Object.values(photoPaths(p))))
  return !error
}

// Tijdelijke links. Fotolinks blijven bewaard op het toestel: met dezelfde link herkent de browser
// een foto van vorige keer en hoeft hij hem niet opnieuw te downloaden.
type Links = Record<string, { url: string; until: number }>
const HOUR = 3600
const LINKS = 'photo-links'
const links = new Map(Object.entries(loadSaved<Links>(LINKS, '1') ?? {}))
export const forgetPhotoLinks = () => links.clear()

export async function signedLinks(from: string, paths: string[], hours = 12): Promise<Map<string, string>> {
  const key = (path: string) => `${from}/${path}`
  const missing = paths.filter((p) => (links.get(key(p))?.until ?? 0) < Date.now())
  if (missing.length) {
    const { data } = await supabase.storage.from(from).createSignedUrls(missing, hours * HOUR)
    // Iets eerder vernieuwen dan nodig, zodat een link niet verloopt terwijl je kijkt
    for (const x of data ?? []) if (x.path && x.signedUrl) links.set(key(x.path), { url: x.signedUrl, until: Date.now() + hours * 0.85 * HOUR * 1000 })
  }
  return new Map(paths.flatMap((p) => (links.has(key(p)) ? [[p, links.get(key(p))!.url] as const] : [])))
}

export async function photoLinks(photos: Photo[]) {
  const paths = photos.flatMap((p) => Object.values(photoPaths(p)))
  const stale = paths.some((p) => (links.get(`trip-photos/${p}`)?.until ?? 0) < Date.now())
  const found = await signedLinks('trip-photos', paths, 7 * 24)
  // Bonnetjes horen hier niet bij: die links blijven kort en worden niet bewaard
  if (stale) save(LINKS, Object.fromEntries([...links].filter(([k, x]) => k.startsWith('trip-photos/') && x.until > Date.now())), '1')
  return found
}

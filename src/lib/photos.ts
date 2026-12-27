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

export async function uploadPhoto(tripId: string, file: File): Promise<boolean> {
  const photo = { id: crypto.randomUUID(), trip_id: tripId }
  const { large, small } = photoPaths(photo)
  const blobs = await shrink(file, [[1800, 0.82], [400, 0.75]])
  if (!blobs) return false
  try {
    const results = await Promise.all([large, small].map((path, i) => bucket().upload(path, blobs[i], { contentType: 'image/jpeg', cacheControl: '31536000' })))
    if (results.every((r) => !r.error) && (await rpc('add_photo', { p_id: photo.id, p_trip_id: tripId })).ok) return true
    await bucket().remove([large, small]) // half gelukt: niets laten slingeren
    return false
  } catch {
    return false // geen verbinding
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

export async function signedLinks(from: string, paths: string[]): Promise<Map<string, string>> {
  const key = (path: string) => `${from}/${path}`
  const missing = paths.filter((p) => (links.get(key(p))?.until ?? 0) < Date.now())
  if (missing.length) {
    const { data } = await supabase.storage.from(from).createSignedUrls(missing, 12 * HOURS)
    for (const x of data ?? []) if (x.path && x.signedUrl) links.set(key(x.path), { url: x.signedUrl, until: Date.now() + 10 * HOURS * 1000 })
  }
  return new Map(paths.flatMap((p) => (links.has(key(p)) ? [[p, links.get(key(p))!.url] as const] : [])))
}

export const photoLinks = (photos: Photo[]) => signedLinks('trip-photos', photos.flatMap((p) => Object.values(photoPaths(p))))

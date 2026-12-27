import { useEffect, useState } from 'react'
import SharpImage from './SharpImage'
import { photoLinks, photoPaths } from '../lib/photos'
import { pickOther } from '../lib/pick'
import type { Photo } from '../lib/types'

const key = (tripId: string) => `ardennen-memory-${tripId}`
const lastShown = (tripId: string) => {
  try { return localStorage.getItem(key(tripId)) } catch { return null }
}

// Willekeurige foto uit het album van een reis die geweest is; elke keer een andere
export default function TripMemory({ tripId, photos }: { tripId: string; photos: Photo[] }) {
  const [shownId, setShownId] = useState(() => pickOther(photos, lastShown(tripId))?.id)
  const [url, setUrl] = useState<{ small?: string; large: string }>()
  // Is de foto intussen verwijderd, pak dan de eerste
  const photo = photos.find((p) => p.id === shownId) ?? photos[0]

  useEffect(() => {
    let current = true
    try { localStorage.setItem(key(tripId), photo.id) } catch { /* privémodus: dan zonder geheugen */ }
    void photoLinks([photo]).then((links) => { if (current) { const { small, large } = photoPaths(photo); const found = links.get(large); setUrl(found ? { small: links.get(small), large: found } : undefined) } })
    return () => { current = false }
    // Alleen op id: na elke keer laden zijn het nieuwe objecten met dezelfde inhoud
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, photo.id])

  // Terug in de app: weer een andere foto
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') setShownId(pickOther(photos, lastShown(tripId))?.id) }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [photos, tripId])

  return <div className="memory">{url && <SharpImage key={url.large} {...url} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true }} />}</div>
}

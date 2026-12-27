import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFamily } from '../lib/family'
import { count, formatRange, today } from '../lib/format'
import { groupSpots, mapItems, type MapItem, type Spot } from '../lib/mapSpots'
import { findPlace, type Place } from '../lib/places'
import TripMemory from './TripMemory'

// Lukt het laden niet (geen bereik), dan alleen een melding in plaats van een vastgelopen app
const MapCanvas = lazy(() => import('./MapCanvas').catch(() => ({ default: () => <p className="map-failed">De kaart laadt nu niet.</p> })))

export default function TripMap() {
  const { trips, houses } = useFamily()
  const [places, setPlaces] = useState<Map<string, Place>>()
  const [open, setOpen] = useState(false)
  const items = useMemo(() => mapItems(trips, houses, today()), [trips, houses])
  const names = [...new Set(items.map((i) => i.placeName).filter(Boolean))].sort().join('|')

  useEffect(() => {
    if (!names) return
    let current = true
    void Promise.all(names.split('|').map(async (name) => [name, await findPlace(name).catch(() => null)] as const))
      .then((found) => { if (current) setPlaces(new Map(found.flatMap(([name, place]) => (place ? [[name, place]] : [])))) })
    return () => { current = false }
  }, [names])

  const spots = useMemo(() => groupSpots(items, places ?? new Map()), [items, places])
  // Kleine kaart: alleen waar we echt heen gingen of gaan, zodat hij rustig blijft
  const main = useMemo(() => {
    const visited = groupSpots(items.filter((i) => i.kind !== 'option'), places ?? new Map())
    return visited.length ? visited : spots
  }, [items, places, spots])
  if (!spots.length) return null

  const been = items.filter((i) => i.kind === 'been' && places?.has(i.placeName)).length
  return (
    <section>
      <div className="map-preview">
        {/* key: andere spelden vragen om een ander beeld */}
        <Suspense><MapCanvas key={main.map((s) => s.key).join()} spots={main} /></Suspense>
        <button aria-label="Kaart met al onze huizen openen" onClick={() => setOpen(true)}>
          <span>{been ? `${count(been, 'reis', 'reizen')} op de kaart` : 'Onze huizen op de kaart'} ›</span>
        </button>
      </div>
      {open && <FullMap items={items} places={places!} onClose={() => setOpen(false)} />}
    </section>
  )
}

function FullMap({ items, places, onClose }: { items: MapItem[]; places: Map<string, Place>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [ready, setReady] = useState(false)
  const visited = useMemo(() => items.filter((i) => i.kind !== 'option'), [items])
  // Standaard uit, dat houdt de kaart rustig; aan als er nog niets anders te zien is
  const [options, setOptions] = useState(!visited.some((i) => places.has(i.placeName)))
  const [selected, setSelected] = useState<string>()
  // De kaart meet zijn eigen grootte, dus pas tekenen als het venster open is
  useEffect(() => { dialog.current?.showModal(); setReady(true) }, [])

  const shown = options ? items : visited
  const visible = useMemo(() => groupSpots(shown, places), [shown, places])
  const spot = visible.find((s) => s.key === selected)
  const optionCount = items.filter((i) => i.kind === 'option' && places.has(i.placeName)).length
  const missing = shown.filter((i) => !places.has(i.placeName)).length

  return (
    <dialog ref={dialog} className="viewer map-full" aria-label="Kaart met al onze huizen" onClose={onClose}>
      {/* key: bij aan- of uitzetten opnieuw passend in beeld */}
      {ready && <Suspense><MapCanvas key={String(options)} interactive spots={visible} selected={selected} onSelect={setSelected} /></Suspense>}
      <button className="btn btn-small viewer-close" onClick={() => dialog.current?.close()}>Sluiten</button>
      <div className="map-legend">
        <span className="key is-been">Geweest</span>
        <span className="key is-next">Gaan we heen</span>
        {optionCount > 0 && (
          <label className="key is-option">
            <input type="checkbox" checked={options} onChange={(e) => setOptions(e.target.checked)} />
            Niet gekozen ({optionCount})
          </label>
        )}
      </div>
      {spot ? <SpotCard key={spot.key} spot={spot} /> : missing > 0 && (
        <p className="map-note">{count(missing, 'huis of reis', 'huizen of reizen')} zonder bekende plaats {missing === 1 ? 'staat' : 'staan'} er niet op.</p>
      )}
    </dialog>
  )
}

function SpotCard({ spot }: { spot: Spot }) {
  const { photos } = useFamily()
  const trip = spot.items.find((i) => i.kind === 'been' && photos?.some((p) => p.trip_id === i.trip.id))?.trip
  return (
    <div className="map-card" role="region" aria-label={spot.place.name}>
      {trip && <TripMemory tripId={trip.id} photos={photos!.filter((p) => p.trip_id === trip.id)} />}
      <h2>{spot.place.name}</h2>
      <ul>
        {spot.items.map(({ kind, trip, house }) => (
          <li key={house?.id ?? trip.id}>
            <Link to={`/reis/${trip.id}`}>
              <strong>{kind === 'option' ? house!.name : trip.name}</strong>
              <span className="muted small">
                {kind === 'option' ? `Niet gekozen voor ${trip.name}` : `${formatRange(trip.starts_on, trip.ends_on)}${house ? ` · ${house.nickname || house.name}` : ''}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

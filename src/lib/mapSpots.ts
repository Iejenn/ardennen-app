import type { Place } from './places.ts'
import type { House, Trip } from './types.ts'
import { weatherPlace } from './weather.ts'

export type SpotKind = 'next' | 'been' | 'option' // in volgorde van belang
export type MapItem = { kind: SpotKind; trip: Trip; house?: House; placeName: string }
export type Spot = { key: string; place: Place; kind: SpotKind; year: string; items: MapItem[] }

const ORDER: SpotKind[] = ['next', 'been', 'option']

// Alles wat op de kaart hoort: gekozen huizen, reizen die geweest zijn en huizen die het niet werden
export function mapItems(trips: Trip[], houses: House[], today: string): MapItem[] {
  return trips.flatMap((trip) => {
    const past = trip.ends_on < today
    const own = houses.filter((h) => h.trip_id === trip.id)
    const chosen = own.find((h) => h.chosen)
    const items: MapItem[] = own.filter((h) => !h.chosen)
      .map((house) => ({ kind: 'option', trip, house, placeName: weatherPlace(house.url, trip.destination) }))
    // Een oude reis telt ook mee als er geen huis is ingevuld
    if (chosen || past) items.push({ kind: past ? 'been' : 'next', trip, house: chosen, placeName: weatherPlace(chosen?.url, trip.destination) })
    return items
  })
}

// Zelfde plaats = één speld; de belangrijkste soort bepaalt hoe die eruitziet
export function groupSpots(items: MapItem[], places: Map<string, Place>): Spot[] {
  const groups = new Map<string, { place: Place; items: MapItem[] }>()
  for (const item of items) {
    const place = places.get(item.placeName)
    if (!place) continue
    const key = `${place.latitude},${place.longitude}`
    const group = groups.get(key) ?? { place, items: [] }
    group.items.push(item)
    groups.set(key, group)
  }
  return [...groups].map(([key, { place, items }]) => {
    items.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.trip.starts_on.localeCompare(a.trip.starts_on))
    return { key, place, kind: items[0].kind, year: items[0].trip.starts_on.slice(0, 4), items }
  })
}

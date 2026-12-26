import type { ListKind, Plan, TripItem } from './types'

const itemKey = (name: string) => name.trim().toLowerCase()

// "Kaas, 1,5 liter melk⏎- Brood" wordt drie losse dingen. Een komma in een getal splitst niet.
export function splitItems(text: string): string[] {
  const seen = new Map<string, string>()
  // \u0001 staat tijdelijk voor de komma in een getal (lookbehind kan niet: oudere iPhones lopen daarop vast)
  for (const part of text.replace(/(\d),(?=\d)/g, '$1\u0001').split(/[\n;,]/)) {
    const name = part.replace(/\u0001/g, ',').replace(/^[\s•*-]+/, '').trim().slice(0, 80)
    if (name && !seen.has(itemKey(name))) seen.set(itemKey(name), name)
  }
  return [...seen.values()]
}

export type ShopRow = { key: string; name: string; items: TripItem[]; meals: string[] }

// Hetzelfde voor twee maaltijden is één regel: "Uien, voor Soep en Lasagne"
export function shopRows(items: TripItem[], plans: Plan[]): ShopRow[] {
  const rows = new Map<string, ShopRow>()
  for (const item of items) {
    const key = itemKey(item.name)
    const row = rows.get(key) ?? { key, name: item.name, items: [], meals: [] }
    row.items.push(item)
    const meal = plans.find((p) => p.id === item.plan_id)?.title
    if (meal && !row.meals.includes(meal)) row.meals.push(meal)
    rows.set(key, row)
  }
  return [...rows.values()]
}

// Snelknoppen: wat op eerdere reizen op de lijst stond en er nu nog niet op staat, vaakst gebruikt eerst
export function suggestions(all: TripItem[], tripId: string, list: ListKind, typed: string): string[] {
  const now = new Set(all.filter((i) => i.trip_id === tripId && i.list === list).map((i) => itemKey(i.name)))
  const counts = new Map<string, { name: string; trips: Set<string> }>()
  for (const i of all) {
    const key = itemKey(i.name)
    if (i.trip_id === tripId || i.list !== list || now.has(key) || !key.includes(itemKey(typed))) continue
    const entry = counts.get(key) ?? { name: i.name, trips: new Set() }
    entry.trips.add(i.trip_id)
    counts.set(key, entry)
  }
  return [...counts.values()].sort((a, b) => b.trips.size - a.trips.size || a.name.localeCompare(b.name)).slice(0, 8).map((x) => x.name)
}

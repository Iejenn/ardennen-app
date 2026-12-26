import type { Household, Participation, Person, Trip } from './types'

// Wie "niet meer meegaat" blijft in de database, zodat oude reizen en kosten blijven kloppen.

// undefined = 011 is nog niet gedraaid, dan is iedereen gewoon actief
export const isActive = (p: Person) => p.active !== false

// Wie hoort er bij deze reis? Oud-leden alleen als de reis geweest is en ze er echt bij waren.
export function tripPersons(trip: Trip, persons: Person[], participation: Participation[], today: string): Person[] {
  const joined = new Set(
    trip.ends_on < today ? participation.filter((x) => x.trip_id === trip.id && x.status === 'yes').map((x) => x.person_id) : [],
  )
  return persons.filter((p) => isActive(p) || joined.has(p.id))
}

// Een gezin zonder personen is net aangemaakt en telt gewoon mee
export function isFormer(household: Household, persons: Person[]): boolean {
  const members = persons.filter((p) => p.household_id === household.id)
  return members.length > 0 && !members.some(isActive)
}

// Gezinnen om uit te kiezen bij een reis. keep: gezinnen die al ingevuld staan, die mogen niet verdwijnen
export function tripHouseholds(households: Household[], persons: Person[], present: Person[], keep: (string | null | undefined)[] = []): Household[] {
  return households.filter((h) => !isFormer(h, persons) || keep.includes(h.id) || present.some((p) => p.household_id === h.id))
}

export type Branch = { household: Household; depth: number }

// Gezinnen per familietak: ouders eerst, kinderen ("Hoort bij") er ingesprongen onder.
// Eigen tak bovenaan, dan de andere takken met kinderen, dan losse gezinnen.
export function familyBranches(households: Household[], ownId: string | null): Branch[][] {
  const known = new Set(households.map((h) => h.id))
  const seen = new Set<string>()
  const walk = (h: Household, depth: number): Branch[] => {
    if (seen.has(h.id)) return []
    seen.add(h.id)
    return [{ household: h, depth }, ...households.filter((x) => x.parent_id === h.id).flatMap((x) => walk(x, depth + 1))]
  }
  // Gaat het oudergezin niet meer mee, dan staan de kinderen gewoon los
  const branches = households.filter((h) => !h.parent_id || !known.has(h.parent_id)).map((h) => walk(h, 0))
  const order = (b: Branch[]) => (b.some((x) => x.household.id === ownId) ? 0 : b.length > 1 ? 1 : 2)
  return branches.sort((a, b) => order(a) - order(b))
}

// Zelfde takken, verdeeld over kaarten: de losse gezinnen samen in één kaart, dat scheelt ruimte
export function familyCards(households: Household[], ownId: string | null): Branch[][] {
  const branches = familyBranches(households, ownId)
  const alone = branches.filter((b) => b.length === 1 && b[0].household.id !== ownId)
  return [...branches.filter((b) => !alone.includes(b)), alone.flat()].filter((card) => card.length > 0)
}

// Dit gezin en alles wat eronder hangt: daar kan het zelf niet bij horen
export const withDescendants = (id: string, households: Household[]): Set<string> => {
  const found = new Set([id])
  for (let size = 0; size !== found.size;) {
    size = found.size
    for (const h of households) if (h.parent_id && found.has(h.parent_id)) found.add(h.id)
  }
  return found
}

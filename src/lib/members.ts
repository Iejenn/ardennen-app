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

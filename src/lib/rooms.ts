import type { Participation, Person, Trip } from './types'

// Kamerberekening. Pure functies, dus makkelijk te testen (tests/logic.test.ts).

export type Needs = {
  people: number
  rooms: number
  doubleBeds: number
  singleBeds: number
  cots: number
}

const EMPTY: Needs = { people: 0, rooms: 0, doubleBeds: 0, singleBeds: 0, cots: 0 }

function add(a: Needs, b: Needs): Needs {
  return {
    people: a.people + b.people,
    rooms: a.rooms + b.rooms,
    doubleBeds: a.doubleBeds + b.doubleBeds,
    singleBeds: a.singleBeds + b.singleBeds,
    cots: a.cots + b.cots,
  }
}

// Wat één gezin nodig heeft als precies deze personen er slapen
export function householdNeeds(persons: Person[]): Needs {
  const shared = persons.filter((p) => p.sleep === 'shared')
  const sharedAdults = shared.filter((p) => !p.is_child).length
  // Per twee volwassenen één gezinskamer; kinderen slapen daarbij
  const sharedRooms = shared.length ? Math.max(1, Math.ceil(sharedAdults / 2)) : 0
  const kidsRoom = persons.some((p) => p.sleep === 'kids') ? 1 : 0
  const ownRooms = persons.filter((p) => p.sleep === 'own').length
  const cots = persons.filter((p) => p.needs_cot).length
  const doubleBeds = Math.floor(sharedAdults / 2)

  return {
    people: persons.length,
    rooms: sharedRooms + kidsRoom + ownRooms,
    doubleBeds,
    singleBeds: persons.length - cots - doubleBeds * 2,
    cots,
  }
}

export function needsFor(persons: Person[]): Needs {
  const groups = new Map<string, Person[]>()
  for (const p of persons) groups.set(p.household_id, [...(groups.get(p.household_id) ?? []), p])
  return [...groups.values()].map(householdNeeds).reduce(add, EMPTY)
}

// Alle nachten van de reis; de vertrekdag telt niet als nacht.
// In UTC rekenen, anders verschuift de zomertijd een dag.
export function tripNights(trip: Pick<Trip, 'starts_on' | 'ends_on'>): string[] {
  const nights: string[] = []
  const end = Date.parse(trip.ends_on)
  for (let t = Date.parse(trip.starts_on); t < end; t += 86_400_000) {
    nights.push(new Date(t).toISOString().slice(0, 10))
  }
  return nights
}

// Aantal overnachtingen van één persoon; 0 als die (nog) niet zeker meegaat.
// Zo betaalt wie korter blijft ook minder voor het huis.
export function nightsOf(trip: Trip, personId: string, participation: Participation[]): number {
  const x = participation.find((p) => p.trip_id === trip.id && p.person_id === personId)
  if (x?.status !== 'yes') return 0
  return tripNights({ starts_on: x.arrives_on ?? trip.starts_on, ends_on: x.leaves_on ?? trip.ends_on }).length
}

// Per onderdeel de drukste nacht: twee gezinnen die elkaar afwisselen
// hebben samen maar één kamer nodig.
export function peakNeeds(trip: Trip, persons: Person[], participation: Participation[], includeMaybe: boolean): Needs {
  const byPerson = new Map(participation.filter((x) => x.trip_id === trip.id).map((x) => [x.person_id, x]))
  let peak = EMPTY
  for (const night of tripNights(trip)) {
    const present = persons.filter((p) => {
      const x = byPerson.get(p.id)
      if (!x || x.status === 'no' || (x.status === 'maybe' && !includeMaybe)) return false
      return (x.arrives_on ?? trip.starts_on) <= night && night < (x.leaves_on ?? trip.ends_on)
    })
    const n = needsFor(present)
    peak = {
      people: Math.max(peak.people, n.people),
      rooms: Math.max(peak.rooms, n.rooms),
      doubleBeds: Math.max(peak.doubleBeds, n.doubleBeds),
      singleBeds: Math.max(peak.singleBeds, n.singleBeds),
      cots: Math.max(peak.cots, n.cots),
    }
  }
  return peak
}

import type { Needs } from './rooms'
import type { Facility, House, HouseFacility, Vote } from './types'

// "Moet" weegt 3x zo zwaar als "leuk"
const WEIGHT = { must: 3, nice: 1 } as const

export type FacilityScore = { facility: Facility; must: number; nice: number; points: number }

export function facilityScores(facilities: Facility[], votes: Vote[]): FacilityScore[] {
  return facilities
    .map((facility) => {
      const own = votes.filter((v) => v.facility_id === facility.id)
      const must = own.filter((v) => v.level === 'must').length
      const nice = own.length - must
      return { facility, must, nice, points: must * WEIGHT.must + nice * WEIGHT.nice }
    })
    .sort((a, b) => b.points - a.points || a.facility.position - b.facility.position)
}

export type HouseRating = {
  score: number | null // 0-100, null zolang er niet gestemd is
  problems: string[] // harde eisen waar het huis niet aan voldoet
  missingMusts: string[]
}

export function rateHouse(
  house: House,
  scores: FacilityScore[],
  houseFacilities: HouseFacility[],
  needs: Needs,
  pets: number,
): HouseRating {
  const has = new Set(houseFacilities.filter((x) => x.house_id === house.id).map((x) => x.facility_id))
  const total = scores.reduce((sum, s) => sum + s.points, 0)
  const got = scores.reduce((sum, s) => sum + (has.has(s.facility.id) ? s.points : 0), 0)

  // Kamers en slaapplekken staan los van het cijfer: een sauna maakt een te klein huis niet goed
  const problems: string[] = []
  const rooms = needs.rooms - house.bedrooms
  const places = needs.people - needs.cots - house.sleeps // een kinderbedje is geen slaapplek
  if (rooms > 0) problems.push(`${rooms} ${rooms === 1 ? 'slaapkamer' : 'slaapkamers'} te weinig`)
  if (places > 0) problems.push(`${places} ${places === 1 ? 'slaapplek' : 'slaapplekken'} te weinig`)
  if (pets > 0 && !house.pets_allowed) problems.push('huisdieren niet toegestaan')

  return {
    score: total ? Math.round((got / total) * 100) : null,
    problems,
    missingMusts: scores.filter((s) => s.must > 0 && !has.has(s.facility.id)).map((s) => s.facility.name),
  }
}

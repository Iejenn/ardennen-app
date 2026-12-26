import type { Facility } from './types'

export type HouseImport = {
  url: string
  name: string
  bedrooms: string
  bathrooms: string
  sleeps: string
  petsAllowed: boolean
  facilityIds: string[]
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function decode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

// Haalt uit een geplakte link en/of tekst wat we al weten. De app kan de huizensite
// zelf niet openen (browsers blokkeren dat), maar in de link staat vaak genoeg.
export function parseHouse(input: string, facilities: Facility[]): HouseImport {
  const url = input.match(/https?:\/\/[^\s<>"]+/i)?.[0] ?? ''
  const path = decode(url.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, ''))
  const text = input.replace(url, ' ').trim()
  const words = `${text} ${path.replace(/[-_/]+/g, ' ')}`.toLowerCase()

  // Ardennes-Etape: /vakantiehuizen-ardennen/<plaats>/<soort-faciliteiten>-<nummer>-<nn>/
  const etape = path.match(/\/vakantiehuizen-ardennen\/([^/]+)\/([a-z-]+?)-*\d{5,}-\d+/i)
  let name = ''
  if (etape) {
    const kind = etape[2].split('-').filter((w) => !/^(sauna|jacuzzi|zwembad|stoombad)$/i.test(w)).join(' ')
    name = `${kind} ${etape[1].replace(/-/g, ' ')}`
  } else if (text) {
    name = text.split(/[\n,|]/)[0]
  }

  const number = (pattern: RegExp) => words.match(pattern)?.[1] ?? ''
  const has = (word: string) =>
    new RegExp(`(?<!\\p{L})(?<!(?:geen|zonder) )${escape(word.toLowerCase())}(?!\\p{L})`, 'u').test(words)

  return {
    url,
    name: name.trim().slice(0, 60),
    bedrooms: number(/(?<!\d)(\d{1,2}) ?(?:slaapkamers?|slpk)/),
    bathrooms: number(/(?<!\d)(\d{1,2}) ?badkamers?/),
    sleeps: number(/(?<!\d)(\d{1,3}) ?(?:personen|persoons|pers\b|slaapplaatsen|slaapplekken)/),
    petsAllowed: /huisdier(?:en)?:? (?:zijn )?(?:toegestaan|toegelaten|welkom)/.test(words),
    facilityIds: facilities.filter((f) => has(f.name)).map((f) => f.id),
  }
}

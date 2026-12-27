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

// Tekst van de huizenpagina, opgehaald door de database (read_house_page)
export type HousePage = { head?: string | null; data?: string | null; text?: string | null }

// Meer dan 60 kan bij een vakantiehuis niet kloppen ("maximaal 297 gasten per boeking"): dan verder zoeken
const first = (text: string, ...patterns: RegExp[]) => {
  for (const p of patterns) {
    for (const m of text.matchAll(new RegExp(p, 'g'))) {
      if (Number(m[1]) > 0 && Number(m[1]) <= 60) return m[1]
    }
  }
  return ''
}

const SLEEPS = /(?<!\d)(\d{1,3}) ?(?:personen|persoons|pers\b|slaapplaatsen|slaapplekken)/

// "Max. 18 gasten" zegt iets over het huis; een los "16 gasten" kan ook je eigen zoekopdracht zijn, dus dat telt als laatste
const MAX_GUESTS = /(?:max\.?|maximaal|maximum|tot) ?:? ?(\d{1,3}) (?:gasten|personen|pers\b)/
const MAX_TOTAL = /(?:max\. aantal|personen \(max\.?\)) ?: ?(\d{1,3})(?!\d)/
const GUESTS = /(?<!\d)(\d{1,3}) gasten/

// Zoekt de aantallen op een pagina. Alleen meervoud telt: in de indeling staat vaak
// "Niveau 1 Slaapkamer 1", en dat is niet "1 slaapkamer".
export function parsePage(page: HousePage): Pick<HouseImport, 'bedrooms' | 'bathrooms' | 'sleeps'> {
  const head = (page.head ?? '').toLowerCase()
  const data = page.data ?? ''
  const text = (page.text ?? '').replace(/\s+/g, ' ').toLowerCase()
  const before = (word: string) => first(text, new RegExp(`(?<![\\d.,/-])(\\d{1,2}) ?(?:aparte |ruime |luxe )?${word}(?:s|\\(s\\))`))
  const after = (word: string) => first(text, new RegExp(`${word}(?:s|\\(s\\)) ?:? ?(\\d{1,2})(?![\\d.,/])`))

  // "6 slaapkamers 3 badkamers" of "Slaapkamers 6 Badkamers 3": kies de leesrichting die voor beide klopt
  let bedrooms = before('slaapkamer')
  let bathrooms = before('badkamer')
  if (!(bedrooms && bathrooms) && after('slaapkamer') && after('badkamer')) {
    bedrooms = after('slaapkamer')
    bathrooms = after('badkamer')
  }

  // Ardennes-Etape: "24 Personen - 6 Kamers" bovenaan, en verderop "Slaapkamer 1", "Slaapkamer 2", …
  const summary = text.match(/(\d{1,3}) personen ?[-–|·] ?(\d{1,2}) kamers/)
  const numbered = Math.max(0, ...[...text.matchAll(/slaapkamer (\d{1,2})(?!\d)/g)].map((m) => Number(m[1])))
  // Gegevens voor zoekmachines zijn het betrouwbaarst, daarna de titel, daarna de rest van de pagina
  const sleeps = first(data, /"occupancy"\s*:\s*\{[^}]*?"(?:maxValue|value)"\s*:\s*"?(\d{1,3})(?!\d)/)
    || first(head, SLEEPS) || summary?.[1] || first(text, MAX_TOTAL, MAX_GUESTS, SLEEPS, GUESTS)
  // Past het bij het aantal mensen? 22 personen in 2 slaapkamers hoort bij een ander huis op de pagina: dan liever leeg
  const guess = [bedrooms, String(numbered || '')].find((n) => n && (!sleeps || Number(sleeps) <= Number(n) * 5)) ?? ''
  return {
    bedrooms: first(data, /"numberOfBedrooms"\s*:\s*"?(\d{1,2})/) || summary?.[2] || guess,
    bathrooms: first(data, /"numberOfBathrooms(?:Total)?"\s*:\s*"?(\d{1,2})/) || bathrooms,
    sleeps,
  }
}

// Sommige sites (zoals Ardennes-Etape) sturen de app naar een "ben je een mens?"-pagina
export const isBotCheck = (page: HousePage) => /bot detection|(?:are|if) you(?: are|'re)? (?:a )?human|just a moment|captcha/i.test(page.head ?? '')

// Haalt uit een geplakte link en/of tekst wat we al weten; in de link zelf staat vaak al genoeg
export function parseHouse(input: string, facilities: Facility[]): HouseImport {
  const url = input.match(/https?:\/\/[^\s<>"]+/i)?.[0] ?? ''
  const path = decode(url.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, ''))
  const text = input.replace(url, ' ').trim()
  // Een hele gekopieerde pagina: daar staan ook menu's en andere huizen in, dus alleen de aantallen tellen
  const wholePage = text.length > 400
  const fromPage = parsePage({ text })
  const words = `${wholePage ? '' : text} ${path.replace(/[-_/]+/g, ' ')}`.toLowerCase()

  // Ardennes-Etape: /vakantiehuizen-ardennen/<plaats>/<soort-faciliteiten>-<nummer>-<nn>/
  const etape = path.match(/\/vakantiehuizen-ardennen\/([^/]+)\/([a-z-]+?)-*\d{5,}-\d+/i)
  let name = ''
  if (etape) {
    const kind = etape[2].split('-').filter((w) => !/^(sauna|jacuzzi|zwembad|stoombad)$/i.test(w)).join(' ')
    name = `${kind} ${etape[1].replace(/-/g, ' ')}`
  } else if (text && !wholePage) {
    name = text.split(/[\n,|]/)[0]
  }

  const number = (pattern: RegExp) => words.match(pattern)?.[1] ?? ''
  const has = (word: string) =>
    new RegExp(`(?<!\\p{L})(?<!(?:geen|zonder) )${escape(word.toLowerCase())}(?!\\p{L})`, 'u').test(words)

  return {
    url,
    name: name.trim().slice(0, 60),
    bedrooms: number(/(?<!\d)(\d{1,2}) ?(?:slaapkamers?|slpk)/) || fromPage.bedrooms,
    bathrooms: number(/(?<!\d)(\d{1,2}) ?badkamers?/) || fromPage.bathrooms,
    sleeps: number(SLEEPS) || fromPage.sleeps,
    petsAllowed: /huisdier(?:en)?:? (?:zijn )?(?:toegestaan|toegelaten|welkom)/.test(words),
    facilityIds: facilities.filter((f) => has(f.name)).map((f) => f.id),
  }
}

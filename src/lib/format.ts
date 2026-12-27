// Datums zijn 'YYYY-MM-DD' zonder tijd; UTC voorkomt dat ze een dag verschuiven
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('nl-NL', { ...o, timeZone: 'UTC' })
const short = fmt({ weekday: 'short', day: 'numeric', month: 'short' })
const long = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export const formatRange = (from: string, to: string) =>
  `${short.format(new Date(from))} t/m ${long.format(new Date(to))}`

export const formatDay = (d: string) => short.format(new Date(d))

export const today = () => new Date().toLocaleDateString('sv-SE') // sv-SE = YYYY-MM-DD, lokale tijd

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// "A", "A en B", "A, B en C"
export const listNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} en ${names.at(-1)}` : names.join())

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10)

// Aftellen tot de reis; null als hij geweest is
export function countdown(startsOn: string, endsOn: string, now = today()): string | null {
  const nights = daysBetween(now, startsOn)
  if (now > endsOn) return null
  if (nights > 1) return `Nog ${nights} nachtjes slapen`
  if (nights === 1) return 'Nog 1 nachtje slapen, morgen gaan we!'
  if (nights === 0) return 'Vandaag gaan we!'
  return now === endsOn ? 'Vandaag weer naar huis' : `Dag ${1 - nights} van ${daysBetween(startsOn, endsOn) + 1}`
}

// Hoeveel tijd er nog is om te reageren
export function replyTime(replyBy: string, now = today()): string {
  const days = daysBetween(now, replyBy)
  if (days < 0) return 'de reageerdatum is voorbij'
  return days === 0 ? 'vandaag is de laatste dag' : `nog ${count(days, 'dag', 'dagen')} de tijd`
}

export const cents = (n: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n / 100)

export const euro = (n: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)

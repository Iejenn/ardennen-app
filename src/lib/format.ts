// Datums zijn 'YYYY-MM-DD' zonder tijd; UTC voorkomt dat ze een dag verschuiven
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('nl-NL', { ...o, timeZone: 'UTC' })
const short = fmt({ weekday: 'short', day: 'numeric', month: 'short' })
const long = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export const formatRange = (from: string, to: string) =>
  `${short.format(new Date(from))} t/m ${long.format(new Date(to))}`

export const formatDay = (d: string) => short.format(new Date(d))

export const today = () => new Date().toLocaleDateString('sv-SE') // sv-SE = YYYY-MM-DD, lokale tijd

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export const cents = (n: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n / 100)

export const euro = (n: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)

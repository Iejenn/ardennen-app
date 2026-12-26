// Weer van Open-Meteo: gratis, zonder sleutel. Zelfde bron als de huishouden-app.
export type DayForecast = { code: number; max: number; min: number; rain: number }
export type Forecast = { place: string; days: Record<string, DayForecast> }

export const FORECAST_DAYS = 16 // verder vooruit is er geen verwachting

export function describeWeather(code: number): { emoji: string; label: string } {
  if (code === 0) return { emoji: '☀️', label: 'Zonnig' }
  if (code <= 2) return { emoji: '🌤️', label: 'Licht bewolkt' }
  if (code === 3) return { emoji: '☁️', label: 'Bewolkt' }
  if (code === 45 || code === 48) return { emoji: '🌫️', label: 'Mist' }
  if (code >= 51 && code <= 57) return { emoji: '🌦️', label: 'Motregen' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { emoji: '🌧️', label: 'Regen' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { emoji: '🌨️', label: 'Sneeuw' }
  if (code >= 95) return { emoji: '⛈️', label: 'Onweer' }
  return { emoji: '🌤️', label: 'Wisselend' }
}

// Plaats van het gekozen huis (staat in de link van Ardennes-Etape), anders de bestemming van de reis
export function weatherPlace(houseUrl: string | null | undefined, destination: string | null): string {
  const fromUrl = houseUrl?.match(/\/vakantiehuizen-ardennen\/([^/?#]+)\//i)?.[1]
  if (fromUrl) return fromUrl.replace(/%[0-9a-f]{2}/gi, ' ').replace(/-/g, ' ')
  // Een streek is geen plaats: dan het midden van de Ardennen
  return destination && !/ardennen|ardennes|belgi/i.test(destination) ? destination : ''
}

const DEFAULT = { latitude: 50.18, longitude: 5.58, name: 'La Roche-en-Ardenne' }
type Place = typeof DEFAULT & { country_code?: string }

async function getJson(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`weer ${res.status}`)
  return res.json()
}

async function findPlace(name: string): Promise<Place> {
  if (!name) return DEFAULT
  const data = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=nl&format=json`)
  const found = (data.results ?? []) as Place[]
  // Veel plaatsnamen bestaan vaker; België en de buren gaan voor
  for (const country of ['BE', 'LU', 'FR', 'DE', 'NL']) {
    const match = found.find((p) => p.country_code === country)
    if (match) return match
  }
  return found[0] ?? DEFAULT
}

const CACHE_MS = 30 * 60_000 // vaker dan elk half uur vragen heeft geen zin

export async function fetchForecast(name: string): Promise<Forecast> {
  const key = `forecast:${name}`
  try {
    const cached = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.forecast
  } catch {
    // geen opslag: gewoon ophalen
  }
  const place = await findPlace(name)
  const { daily } = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    `&timezone=Europe%2FBrussels&forecast_days=${FORECAST_DAYS}`,
  )
  const days: Forecast['days'] = {}
  ;(daily.time as string[]).forEach((date, i) => {
    // De laatste dagen kunnen nog leeg zijn
    if (daily.weather_code[i] === null || daily.temperature_2m_max[i] === null) return
    days[date] = {
      code: daily.weather_code[i],
      max: Math.round(daily.temperature_2m_max[i]),
      min: Math.round(daily.temperature_2m_min[i]),
      rain: daily.precipitation_probability_max[i] ?? 0,
    }
  })
  const forecast = { place: place.name, days }
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), forecast }))
  } catch {
    // zonder opslag werkt het ook
  }
  return forecast
}

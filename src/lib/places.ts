// Zoekt plaatsnamen op bij Open-Meteo: gratis, zonder sleutel. Gebruikt door het weer en de kaart.
export type Place = { latitude: number; longitude: number; name: string; country_code?: string }

export async function getJson(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  return res.json()
}

// null = onbekende plaats; geeft een fout als de verbinding niet lukt
export async function findPlace(name: string): Promise<Place | null> {
  // Een plaats verhuist niet, dus één keer opzoeken per telefoon is genoeg
  const key = `place:${name.toLowerCase()}`
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved) return saved
  } catch {
    // geen opslag: gewoon ophalen
  }
  const data = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=nl&format=json`)
  const found = (data.results ?? []) as Place[]
  // Veel plaatsnamen bestaan vaker; België en de buren gaan voor
  const country = ['BE', 'LU', 'FR', 'DE', 'NL'].find((c) => found.some((p) => p.country_code === c))
  const match = found.find((p) => p.country_code === country) ?? found[0]
  if (!match) return null
  const place = { latitude: match.latitude, longitude: match.longitude, name: match.name }
  try {
    localStorage.setItem(key, JSON.stringify(place))
  } catch {
    // zonder opslag werkt het ook
  }
  return place
}

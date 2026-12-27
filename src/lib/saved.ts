// Bewaart de laatste stand op dit toestel, zodat de app meteen opent en daarna pas ververst.
// Alleen om snel iets te tonen: wat iemand mag zien of wijzigen, bepaalt de database.
const PREFIX = 'ardennen-saved-'
// De bestandsnaam verandert bij elke nieuwe versie van de app: oude gegevens passen misschien niet meer
const VERSION = import.meta.url

// Na het wissen niets meer bewaren: een verzoek dat nog onderweg was, zou het anders terugzetten
let allowed = true
export const allowSaving = () => { allowed = true }

export function loadSaved<T>(name: string, version = VERSION): T | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + name) ?? 'null') as { version: string; value: T } | null
    return saved?.version === version ? saved.value : null
  } catch {
    return null
  }
}

export function save(name: string, value: unknown, version = VERSION) {
  if (!allowed) return
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify({ version, value }))
  } catch {
    // vol of privémodus: dan laadt de app gewoon zoals eerst
  }
}

// Bij uitloggen of geen toegang meer: niets van de familie achterlaten op het toestel
export function clearSaved() {
  allowed = false
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key)
  } catch {
    // geen opslag, dus ook niets te wissen
  }
}

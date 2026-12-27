// Willekeurig item, maar liever niet hetzelfde als de vorige keer
export function pickOther<T extends { id: string }>(items: T[], lastId: string | null, random = Math.random): T | undefined {
  const others = items.filter((x) => x.id !== lastId)
  const pool = others.length ? others : items
  return pool[Math.floor(random() * pool.length)]
}

// Door elkaar, maar met hetzelfde seed-getal steeds in dezelfde volgorde. Zo verspringt er niets als de gegevens verversen.
export function shuffled<T extends { id: string }>(items: T[], seed: number): T[] {
  const place = (id: string) => {
    let h = Math.floor(seed * 2 ** 31)
    for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
    return (h ^ (h >>> 15)) >>> 0
  }
  return [...items].sort((a, b) => place(a.id) - place(b.id))
}

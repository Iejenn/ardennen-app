// Willekeurig item, maar liever niet hetzelfde als de vorige keer
export function pickOther<T extends { id: string }>(items: T[], lastId: string | null, random = Math.random): T | undefined {
  const others = items.filter((x) => x.id !== lastId)
  const pool = others.length ? others : items
  return pool[Math.floor(random() * pool.length)]
}

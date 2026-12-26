import type { Person, Trip } from './types'

export type QuizScore = { person_id: string; points: number; correct: number; played: number }
export type Ranked = QuizScore & { name: string; rank: number }

// Jaren op de tijdlijn: alleen jaren waarin we echt op reis zijn geweest
export const quizYears = (trips: Trip[], today: string): number[] =>
  [...new Set(trips.filter((t) => t.starts_on <= today).map((t) => Number(t.starts_on.slice(0, 4))))].sort((a, b) => a - b)

// Gelijke punten = gelijke plek (1, 2, 2, 4)
export function ranking(scores: QuizScore[], persons: Person[]): Ranked[] {
  const list = scores
    .flatMap((s) => {
      const person = persons.find((p) => p.id === s.person_id)
      return person ? [{ ...s, name: person.name }] : []
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
  return list.map((s) => ({ ...s, rank: list.findIndex((x) => x.points === s.points) + 1 }))
}

// Rollende tijdlijn: start bij `from`, kaatst tegen de uiteinden en eindigt precies op `to`.
// Legt altijd minstens de hele tijdlijn af, zodat je onderweg niet al ziet waar hij stopt.
// Geeft de plek (0 = eerste jaar, komma's zijn onderweg) voor een voortgang van 0 tot 1.
export function rollPath(from: number, to: number, last: number): (progress: number) => number {
  if (last < 1) return () => to
  const lap = 2 * last // heen en terug
  const far = from + Math.max(last, 5)
  let end = Infinity
  for (const mirrored of [to, lap - to]) end = Math.min(end, mirrored + Math.ceil((far - mirrored) / lap) * lap)
  return (progress) => {
    const eased = 1 - (1 - progress) ** 2 // snel weg, rustig uitrollen
    const place = (from + (end - from) * eased) % lap
    return place > last ? lap - place : place
  }
}

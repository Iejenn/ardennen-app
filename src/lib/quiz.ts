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

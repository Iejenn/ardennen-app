import type { Activity, ActivityVote } from './types'

// Uitjes met hun stemmen voor deze reis, populairste eerst (gelijk = op naam)
export const byVotes = (activities: Activity[], votes: ActivityVote[], tripId?: string) =>
  activities
    .map((activity) => ({ activity, votes: votes.filter((v) => v.trip_id === tripId && v.activity_id === activity.id) }))
    .sort((a, b) => b.votes.length - a.votes.length || a.activity.name.localeCompare(b.activity.name))

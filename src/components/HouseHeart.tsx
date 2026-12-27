import { useFamily } from '../lib/family'
import { count } from '../lib/format'
import type { House } from '../lib/types'

// "Deze vind ik leuk", los van de berekende match met de wensen
export default function HouseHeart({ house }: { house: House }) {
  const { me, profiles, houseVotes, save } = useFamily()
  if (!houseVotes) return null // 019 is nog niet gedraaid
  const votes = houseVotes.filter((v) => v.house_id === house.id)
  const mine = votes.some((v) => v.profile_id === me.id)
  const names = votes.map((v) => profiles.find((p) => p.id === v.profile_id)?.display_name).filter(Boolean)
  return (
    <div className="house-heart">
      <button
        type="button" className="heart" aria-pressed={mine}
        aria-label={`${house.name}: vind ik leuk, ${count(votes.length, 'hartje', 'hartjes')}`}
        onClick={() => void save('set_house_vote', { p_house_id: house.id, p_liked: !mine })}
      >
        {mine ? '♥' : '♡'}{votes.length > 0 && <span>{votes.length}</span>}
      </button>
      <span className="muted small">{names.length ? `Leuk volgens ${names.join(', ')}` : 'Vind je dit huis leuk? Geef een hartje.'}</span>
    </div>
  )
}

import { useState } from 'react'
import { useFamily } from '../lib/family'
import { count } from '../lib/format'
import type { House } from '../lib/types'

// "Deze vind ik leuk", los van de berekende match met de wensen
export default function HouseHeart({ house }: { house: House }) {
  const { me, profiles, houseVotes, save } = useFamily()
  const votes = houseVotes?.filter((v) => v.house_id === house.id) ?? []
  const serverMine = votes.some((v) => v.profile_id === me.id)
  const [optimisticMine, setOptimisticMine] = useState<{ value: boolean; serverValue: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const mine = optimisticMine?.serverValue === serverMine ? optimisticMine.value : serverMine
  const visibleCount = votes.length + Number(mine) - Number(serverMine)
  const names = votes.map((v) => profiles.find((p) => p.id === v.profile_id)?.display_name).filter(Boolean)

  async function toggle() {
    const next = !mine
    setOptimisticMine({ value: next, serverValue: serverMine })
    setBusy(true)
    const result = await save('set_house_vote', { p_house_id: house.id, p_liked: next })
    if (!result.ok) setOptimisticMine(null)
    setBusy(false)
  }

  if (!houseVotes) return null // 019 is nog niet gedraaid

  return (
    <div className="house-heart">
      <button
        type="button" className="heart heart-like" aria-pressed={mine} disabled={busy}
        aria-label={`${house.name}: vind ik leuk, ${count(visibleCount, 'hartje', 'hartjes')}`}
        onClick={() => void toggle()}
      >
        {mine ? '♥' : '♡'}{visibleCount > 0 && <span>{visibleCount}</span>}
      </button>
      <span className="muted small">{names.length ? `Leuk volgens ${names.join(', ')}` : 'Vind je dit huis leuk? Geef een hartje.'}</span>
    </div>
  )
}

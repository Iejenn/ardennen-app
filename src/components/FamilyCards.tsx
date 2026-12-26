import type { ReactNode } from 'react'
import { familyCards } from '../lib/members'
import type { Household } from '../lib/types'

// Gezinnen onder elkaar, met kinderen ingesprongen onder hun ouders. Gebruikt bij Gezinnen en "Wie gaat er mee?".
export default function FamilyCards({ households, ownId, children }: { households: Household[]; ownId: string | null; children: (h: Household) => ReactNode }) {
  return familyCards(households, ownId).map((card) => (
    <section key={card[0].household.id} className="card families">
      {card.map(({ household, depth }) => (
        // Hooguit drie stapjes inspringen, anders blijft er op een telefoon niets over
        <div key={household.id} className={depth ? 'family is-below' : 'family'} style={{ marginLeft: Math.max(0, Math.min(depth, 3) - 1) * 16 }}>
          {children(household)}
        </div>
      ))}
    </section>
  ))
}

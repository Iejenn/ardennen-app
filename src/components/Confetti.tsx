import { useState } from 'react'
import { createPortal } from 'react-dom'

const ACORNS = [
  { body: '#d9a441', cap: '#6f4a26' },
  { body: '#c9682a', cap: '#8f4519' },
  { body: '#b0c9b5', cap: '#1f4d3a' },
  { body: '#e08a45', cap: '#6f4a26' },
  { body: '#8eaa93', cap: '#1f4d3a' },
  { body: '#d9a441', cap: '#72502b' },
]

// Snippers over het hele scherm. Je kunt er gewoon doorheen tikken; de stijl staat in styles.css.
export default function Confetti() {
  // Eén keer gooien: de snippers mogen niet verspringen als de pagina opnieuw tekent
  const [pieces] = useState(() => Array.from({ length: 80 }, () => {
    const fromLeft = Math.random() < 0.5
    return {
      ...(fromLeft ? { left: `${Math.random() * 12}%` } : { right: `${Math.random() * 12}%` }),
      ...ACORNS[Math.floor(Math.random() * ACORNS.length)],
      animationDelay: `${Math.random() * 0.35}s`,
      animationDuration: `${1.1 + Math.random() * 0.8}s`,
      '--drift': `${(fromLeft ? 1 : -1) * (12 + Math.random() * 65)}vw`,
      '--spin': `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 720)}deg`,
    }
  }))
  return createPortal(
    <div className="confetti" aria-hidden="true">
      {pieces.map((style, i) => (
        <svg key={i} viewBox="0 0 24 28" style={style}>
          <path d="M4.6 9h14.8c2.3 4.9.4 12.1-5.2 15.4-1.3.8-3 .8-4.4 0C4.2 21.1 2.3 13.9 4.6 9Z" fill={style.body} />
          <path d="M10.2 5.1c-.3-2.6 2.6-3.8 5.6-2.7-2 .6-2.5 1.9-2.1 3.4 2.9.3 5.1 2 5.7 4.2H4.6c.8-2.7 2.9-4.5 5.6-4.9Z" fill={style.cap} />
        </svg>
      ))}
    </div>,
    document.body,
  )
}

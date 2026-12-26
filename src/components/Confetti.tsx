import { useState } from 'react'
import { createPortal } from 'react-dom'

const COLORS = ['#f2c14e', '#e4572e', '#4fb286', '#5aa9e6', '#f7a8c4', '#fdfcf7']

// Snippers over het hele scherm. Je kunt er gewoon doorheen tikken; de stijl staat in styles.css.
export default function Confetti() {
  // Eén keer gooien: de snippers mogen niet verspringen als de pagina opnieuw tekent
  const [pieces] = useState(() =>
    Array.from({ length: 80 }, (_, i) => ({
      left: `${Math.random() * 100}%`,
      background: COLORS[i % COLORS.length],
      animationDelay: `${Math.random() * 0.5}s`,
      animationDuration: `${1.8 + Math.random() * 1.4}s`,
      '--drift': `${Math.random() * 160 - 80}px`,
      '--spin': `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 720)}deg`,
    })),
  )
  return createPortal(
    <div className="confetti" aria-hidden="true">{pieces.map((style, i) => <i key={i} style={style} />)}</div>,
    document.body,
  )
}

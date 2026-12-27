import { useState, type ImgHTMLAttributes } from 'react'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onLoad'> & { small?: string; large: string }

// Toont eerst de kleine foto en wisselt naar de scherpe zodra die binnen is.
// De scherpe begint pas als de kleine er staat: zo blijft loading="lazy" ook voor de grote werken.
// Geef een key mee per foto, dan begint een andere foto weer klein.
export default function SharpImage({ small, large, alt = '', ...rest }: Props) {
  const [sharp, setSharp] = useState(!small)
  function loadLarge() {
    if (sharp) return
    const img = new Image()
    img.onload = () => setSharp(true)
    img.src = large // mislukt dit, dan blijft de kleine gewoon staan
  }
  return <img {...rest} alt={alt} src={sharp ? large : small} onLoad={loadLarge} onError={(e) => (sharp ? rest.onError?.(e) : setSharp(true))} />
}

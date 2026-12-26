import { Link } from 'react-router-dom'
import BelgiumMap from '../components/BelgiumMap'

export default function NotFoundPage() {
  return (
    <div className="not-found">
      <BelgiumMap />
      <h1>404: Ardennen not found</h1>
      <p>We hebben heel België afgezocht. De zee ligt er nog en de friet is nog warm, maar iemand heeft de Ardennen meegenomen.</p>
      <p className="muted small">Heb jij ze ingepakt? Leg ze even terug, we moeten nog op vakantie.</p>
      <Link to="/" className="btn btn-primary">Terug naar de bewoonde wereld</Link>
    </div>
  )
}

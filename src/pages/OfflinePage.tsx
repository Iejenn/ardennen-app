import { useEffect } from 'react'

const tree = (x: number, h: number) => `M${x} 100h30l-9-${h * 0.36}h5l-8-${h * 0.34}h4l-7-${h * 0.3}-7 ${h * 0.3}h4l-8 ${h * 0.34}h5z`

export default function OfflinePage() {
  // Weer bereik? Dan vanzelf verder
  useEffect(() => {
    const again = () => location.reload()
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [])

  return (
    <div className="not-found">
      <svg className="tree-signal" viewBox="0 0 190 110" role="img" aria-label="Bereik: één dennenboom van de vier">
        <path className="is-full" d={tree(10, 32)} />
        <path d={tree(56, 50)} /><path d={tree(102, 70)} /><path d={tree(148, 90)} />
      </svg>
      <h1>Geen bereik</h1>
      <p>Eén dennenboom ontvangst, dat is zelfs voor de Ardennen weinig. De app kan je gegevens nu niet ophalen.</p>
      <p className="muted small">Loop even de heuvel op of zoek de wifi. Zodra er weer internet is, gaat de app vanzelf verder.</p>
      <button className="btn btn-primary" onClick={() => location.reload()}>Opnieuw proberen</button>
    </div>
  )
}

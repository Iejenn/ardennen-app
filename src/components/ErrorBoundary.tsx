import { Component, type ReactNode } from 'react'
import { clearSaved } from '../lib/saved'

// Vangt fouten in de app op; zonder dit krijg je een leeg wit scherm.
// Kan in React alleen met een class.
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError = (error: Error) => ({ error })

  // Lag het aan de bewaarde gegevens, dan zou de app anders bij elke start weer vastlopen
  componentDidCatch() {
    clearSaved()
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="not-found">
        <svg className="breakdown" viewBox="0 0 200 120" role="img" aria-label="Auto met pech">
          <g className="smoke"><circle cx="152" cy="42" r="9" /><circle cx="164" cy="28" r="12" /><circle cx="180" cy="13" r="9" /></g>
          <path d="M52 98V86q0-5 6-6l8-1 10-14q1-2 4-2h34q3 0 5 2l12 14 10 2q6 1 6 7v10z" fill="var(--acorn)" />
          <path d="M131 80l24-22 4 4-18 21z" fill="var(--acorn)" />
          <path d="M75 79l8-11h12v11zM99 68h14l9 11H99z" fill="#eaf4ef" />
          <circle cx="71" cy="99" r="10" fill="#1b2a23" stroke="#8a9a91" /><circle cx="127" cy="99" r="10" fill="#1b2a23" stroke="#8a9a91" />
          <path d="M14 109l14-25 14 25z" fill="#fff" stroke="#b3321f" strokeWidth="5" strokeLinejoin="round" />
        </svg>
        <h1>Pech onderweg</h1>
        <p>De app is met rokende motor tot stilstand gekomen. Je gegevens zijn veilig, alleen wat je net aan het typen was misschien niet.</p>
        {/* Volledig opnieuw laden: na een fout is de staat van de app niet te vertrouwen */}
        <button className="btn btn-primary" onClick={() => location.assign(document.baseURI)}>Opnieuw starten</button>
        <p className="muted small">Gebeurt het vaker? Stuur een schermafbeelding naar de beheerder.<br /><code>{this.state.error.message.slice(0, 200)}</code></p>
      </div>
    )
  }
}

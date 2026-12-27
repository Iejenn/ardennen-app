import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { logout, reasonText, rpc } from '../lib/supabase'

// Nieuwe accounts zien niets tot ze de familiecode invullen
export default function JoinPage() {
  const { refreshProfile } = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const result = await rpc('join_family', { p_code: code })
    setBusy(false)
    if (result.ok) await refreshProfile()
    else setError(reasonText(result.reason))
  }

  return (
    <div className="center-screen">
      <form className="card form login-card" onSubmit={submit}>
        <h1>Familiecode</h1>
        <p className="muted">Vul de code in die je van de beheerder hebt gekregen.</p>
        <label>
          Code
          <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" autoComplete="off" required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>Meedoen</button>
        <button type="button" className="btn btn-link" onClick={() => void logout()}>Uitloggen</button>
      </form>
    </div>
  )
}

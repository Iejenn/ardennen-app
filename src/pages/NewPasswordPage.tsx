import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { reasonText, rpc, supabase } from '../lib/supabase'

// Na een reset door de beheerder: eerst zelf een wachtwoord kiezen, dan pas verder
export default function NewPasswordPage() {
  const { profile, refreshProfile } = useAuth()
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError(reasonText('bad_password'))
    setBusy(true)
    const result = await rpc('choose_password', { p_password: password })
    if (result.ok) await refreshProfile()
    // Dit toestel was al ingelogd voor de reset: opnieuw inloggen met het tijdelijke wachtwoord
    else if (result.reason === 'login_again') await supabase.auth.signOut({ scope: 'local' })
    else setError(reasonText(result.reason))
    setBusy(false)
  }

  return (
    <div className="center-screen">
      <form className="card form login-card" onSubmit={submit}>
        <h1>Kies een nieuw wachtwoord</h1>
        <p className="muted">Je bent ingelogd met een tijdelijk wachtwoord. Kies er nu zelf een, van minstens 8 tekens.</p>
        {/* Zo weet de telefoon bij welk account hij het wachtwoord moet bewaren */}
        <input type="text" name="username" autoComplete="username" value={profile?.username ?? ''} readOnly hidden />
        <label>
          Nieuw wachtwoord
          <input type={visible ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoCapitalize="none" required />
        </label>
        <label className="check"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />Laat zien wat ik typ</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Even geduld…' : 'Opslaan en verder'}</button>
        <button type="button" className="btn btn-link" onClick={() => void supabase.auth.signOut()}>Uitloggen</button>
      </form>
    </div>
  )
}

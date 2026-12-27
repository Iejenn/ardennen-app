import { useState, type FormEvent } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import PasswordField from '../components/PasswordField'
import { supabase, USERNAME_PATTERN, usernameToEmail } from '../lib/supabase'

export default function LoginPage() {
  const [register, setRegister] = useState(false)
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim().toLowerCase()
    if (!USERNAME_PATTERN.test(name)) return setError('Gebruikersnaam: 3 tot 20 tekens, alleen letters, cijfers en _.')
    if (password.length < 8) return setError('Je wachtwoord moet minimaal 8 tekens zijn.')

    setError(null)
    setBusy(true)
    const email = usernameToEmail(name)
    const { error } = register
      ? await supabase.auth.signUp({
          email,
          password,
          options: { data: { username: name, display_name: displayName.trim() || name } },
        })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (!error) return
    if (error.status === 429) setError('Te vaak geprobeerd. Wacht een paar minuten en probeer het opnieuw.')
    else if (isAuthRetryableFetchError(error)) setError('Geen verbinding. Controleer je internet en probeer het opnieuw.')
    else if (!register) setError('Inloggen mislukt. Controleer je gebruikersnaam en wachtwoord. Vergeten? Vraag de beheerder om een nieuw wachtwoord.')
    else if (error.message.toLowerCase().includes('already')) setError('Deze gebruikersnaam is al in gebruik.')
    else setError('Registreren mislukt. Probeer het later opnieuw.')
  }

  return (
    <div className="center-screen">
      <form className="card form login-card" onSubmit={submit}>
        <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" className="login-logo" />
        <h1>Ardennen App</h1>
        <p className="muted">{register ? 'Maak een account aan' : 'Samen op vakantie, zonder gedoe'}</p>
        <label>
          Gebruikersnaam
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </label>
        {register && (
          <label>
            Je naam
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} required />
          </label>
        )}
        <PasswordField label="Wachtwoord" value={password} isNew={register} onChange={setPassword} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Even geduld…' : register ? 'Account maken' : 'Inloggen'}</button>
        {!register && <p className="or"><span>Nieuw hier?</span></p>}
        <button type="button" className={register ? 'btn btn-link' : 'btn'} onClick={() => { setRegister(!register); setError(null) }}>
          {register ? 'Al een account? Log in' : 'Account maken'}
        </button>
      </form>
    </div>
  )
}

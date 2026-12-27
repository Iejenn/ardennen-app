import { useEffect, useState } from 'react'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { rpc } from '../lib/supabase'
import { ROLE_LABELS, type Profile, type Role } from '../lib/types'

export default function AdminPage() {
  const { profiles } = useFamily()
  const [code, setCode] = useState('')

  async function loadCode(renew: boolean) {
    const result = await rpc('admin_invite_code', { p_renew: renew })
    setCode(result.ok ? String(result.code) : 'Laden mislukt')
  }
  useEffect(() => {
    void loadCode(false)
  }, [])

  return (
    <>
      <h1>Beheer</h1>
      <section className="card forest">
        <h2>Familiecode</h2>
        <p>Stuur deze code samen met de link van de app naar je familie. Zonder code ziet een nieuw account niets.</p>
        <p className="code">{code || '…'}</p>
        <button className="btn btn-small" onClick={async () => await ask('Nieuwe code maken? De oude werkt dan niet meer.') && void loadCode(true)}>
          Nieuwe code
        </button>
      </section>
      <section className="card">
        <h2>Accounts</h2>
        <p className="muted small">Heeft iemand de verkeerde naam gekozen? Zet het gezin op “Geen gezin”, dan kan die opnieuw kiezen.</p>
        <p className="muted small">De penningmeester keurt uitgaven goed voordat ze meetellen. Als beheerder kun jij dat ook.</p>
        <ul className="rows">{profiles.map((p) => <UserRow key={p.id} user={p} />)}</ul>
      </section>
    </>
  )
}

function UserRow({ user }: { user: Profile }) {
  const { me, households, persons, save } = useFamily()
  const person = persons.find((p) => p.id === user.person_id)
  const self = user.id === me.id
  const [temporary, setTemporary] = useState<string | null>(null) // tijdelijk wachtwoord, alleen nu te zien
  const [copied, setCopied] = useState(false)
  const details = `Gebruikersnaam: ${user.username}\nTijdelijk wachtwoord: ${temporary}\n${document.baseURI}`

  async function resetPassword() {
    if (!await ask(`${user.display_name} een nieuw wachtwoord geven? Het oude werkt dan niet meer.`, 'Nieuw wachtwoord')) return
    setCopied(false)
    const result = await save('admin_reset_password', { p_user_id: user.id })
    if (result.ok) setTemporary(String(result.password))
  }
  async function toggleBlocked() {
    if (user.blocked || await ask(`${user.display_name} blokkeren? Diegene kan dan niet meer in de app, tot je het weer terugzet.`, 'Blokkeren')) update({ blocked: !user.blocked })
  }
  // Een lijst verschuift zo onder je duim; bij deze twee rollen wil je dat niet per ongeluk
  async function changeRole(role: Role) {
    if (role === 'beheerder' && !await ask(`${user.display_name} beheerder maken? Die kan dan alles aanpassen en verwijderen.`)) return
    if (role === 'gast' && !await ask(`${user.display_name} gast maken? Die ziet dan niets meer, tot die de familiecode weer invult.`)) return
    update({ role })
  }
  const update = (change: Partial<Profile>) => {
    const next = { ...user, ...change }
    void save('admin_update_user', { p_user_id: user.id, p_role: next.role, p_blocked: next.blocked, p_household_id: next.household_id })
  }

  return (
    <li>
      <div>
        <strong>{user.display_name}</strong>
        <div className="muted small">{user.username}{person && ` · is ${person.name}`}{user.blocked && ' · geblokkeerd'}{user.must_change_password && ' · moet nog een wachtwoord kiezen'}</div>
      </div>
      <div className="row-controls">
        <select aria-label={`Gezin van ${user.display_name}`} value={user.household_id ?? ''} onChange={(e) => update({ household_id: e.target.value || null })}>
          <option value="">Geen gezin</option>
          {households.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <select aria-label={`Rol van ${user.display_name}`} value={user.role} disabled={self} onChange={(e) => void changeRole(e.target.value as Role)}>
          {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {!self && <button className="btn btn-small btn-danger" onClick={() => void toggleBlocked()}>{user.blocked ? 'Deblokkeren' : 'Blokkeren'}</button>}
        {!self && 'must_change_password' in user && <button className="btn btn-small" aria-label={`Nieuw wachtwoord voor ${user.display_name}`} onClick={() => void resetPassword()}>Nieuw wachtwoord</button>}
      </div>
      {temporary && (
        <div className="subform temporary" role="status">
          <p>Stuur dit alleen naar {user.display_name}, niet in de groepsapp. Bij het inloggen kiest die zelf een nieuw wachtwoord.</p>
          <p className="login-details">{details}</p>
          <div className="actions">
            <button className="btn btn-primary btn-small" onClick={() => void navigator.clipboard?.writeText(details).then(() => setCopied(true), () => {})}>{copied ? 'Gekopieerd' : 'Kopiëren'}</button>
            <button className="btn btn-small" onClick={() => setTemporary(null)}>Klaar</button>
          </div>
        </div>
      )}
    </li>
  )
}

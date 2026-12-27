import { useState, type FormEvent } from 'react'
import FamilyCards from '../components/FamilyCards'
import { FormerMembers, removeText, StopForm } from '../components/FormerMembers'
import MoveForm from '../components/MoveForm'
import WhatsAppShare from '../components/WhatsAppShare'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { count } from '../lib/format'
import { isActive, isFormer, withDescendants } from '../lib/members'
import { householdNeeds } from '../lib/rooms'
import type { Household, Person, Sleep } from '../lib/types'

const SLEEP_LABELS = {
  adult: { shared: 'Samen met partner', own: 'Eigen kamer' },
  child: { shared: 'Bij de ouders op de kamer', kids: 'Op de kinderkamer', own: 'Eigen kamer' },
}

// Zolang 011 niet gedraaid is bestaat de kolom nog niet; dan de knop ook niet tonen
const canStop = (people: Person[]) => people.some((p) => p.active)

export default function HouseholdsPage() {
  const { me, households, persons, isAdmin } = useFamily()
  const [adding, setAdding] = useState(false)
  const own = households.filter((h) => h.id === me.household_id)
  const shown = households.filter((h) => h.id === me.household_id || !isFormer(h, persons))

  return (
    <>
      <div className="page-head">
        <h1>Gezinnen</h1>
        {isAdmin && own.length > 0 && !adding && (
          <button className="btn btn-primary btn-small" onClick={() => setAdding(true)}>Gezin toevoegen</button>
        )}
      </div>
      {!own.length && (
        <>
          {households.length > 0 && <JoinHousehold />}
          <p className="muted">
            {households.length > 0 ? 'Staat je gezin er niet bij? Maak het dan aan.' : 'Maak je eigen gezin aan.'} Een stel of
            iemand alleen telt ook als gezin.
          </p>
          <HouseholdForm />
        </>
      )}
      {adding && <HouseholdForm onDone={() => setAdding(false)} />}
      {own.length > 0 && <Invite />}
      <FamilyCards households={shown} ownId={me.household_id}>{(h) => <HouseholdRow household={h} />}</FamilyCards>
      <FormerMembers />
    </>
  )
}

// Wie nog geen account heeft, met een kant-en-klare uitnodiging. De familiecode staat er bewust niet in.
function Invite() {
  const { persons, profiles } = useFamily()
  const linked = new Set(profiles.map((p) => p.person_id))
  const adults = persons.filter((p) => isActive(p) && !p.is_child)
  const missing = adults.filter((p) => !linked.has(p.id))
  if (!missing.length) return null
  return (
    <section className="card">
      <h2>{adults.length - missing.length} van de {adults.length} volwassenen in de app</h2>
      <p className="muted small">Nog niet: {missing.map((p) => p.name).join(', ')}.</p>
      <p>
        <WhatsAppShare
          path=""
          label="Uitnodigen via WhatsApp"
          text={'Hoi familie! We plannen de Ardennen nu in onze eigen app: huizen, uitjes, kosten en foto\'s op één plek.\n\nZo doe je mee:\n1. Open de link onderaan\n2. Tik op *Account maken*\n3. Vul de familiecode in (nog niet? vraag er even om)\n4. Kies je naam\n5. Tik onderaan op *Zet op startscherm*\n'}
        />
      </p>
    </section>
  )
}

// Heeft je partner het gezin al aangemaakt, dan sluit je je daar zelf bij aan
function JoinHousehold() {
  const { households: all, persons, save } = useFamily()
  const households = all.filter((h) => !isFormer(h, persons))
  const [id, setId] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    await save('join_household', { p_household_id: id })
    setBusy(false)
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Bij welk gezin hoor je?</h2>
      <label>
        Gezin
        <select value={id} onChange={(e) => setId(e.target.value)} required>
          <option value="">Kies een gezin</option>
          {households.map((h) => {
            const names = persons.filter((p) => p.household_id === h.id && isActive(p)).map((p) => p.name).join(', ')
            return <option key={h.id} value={h.id}>{h.name}{names && ` (${names})`}</option>
          })}
        </select>
      </label>
      <button className="btn btn-primary" disabled={busy}>Hier hoor ik bij</button>
    </form>
  )
}

function HouseholdForm({ household, onDone }: { household?: Household; onDone?: () => void }) {
  const { isAdmin, households, persons, save } = useFamily()
  const members = persons.filter((p) => p.household_id === household?.id && isActive(p))
  const [stopping, setStopping] = useState(false)
  const [name, setName] = useState(household?.name ?? '')
  const [pets, setPets] = useState(household?.pets ?? 0)
  const [notes, setNotes] = useState(household?.notes ?? '')
  const [parent, setParent] = useState(household?.parent_id ?? '')
  // Zolang 012 niet gedraaid is bestaat de kolom nog niet; dan de keuze ook niet tonen
  const below = household ? withDescendants(household.id, households) : new Set<string>()
  const parents = households.filter((h) => h.parent_id !== undefined && !below.has(h.id) && (!isFormer(h, persons) || h.id === household?.parent_id))
  const [busy, setBusy] = useState(false)
  const [createdId, setCreatedId] = useState<string | null>(null) // ging alleen "Hoort bij" mis, dan niet nog een gezin aanmaken

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const id = household?.id ?? createdId
    let result = await save('save_household', { p_id: id, p_name: name, p_pets: pets, p_notes: notes })
    if (result.ok) setCreatedId(String(result.id))
    if (result.ok && parent !== (household?.parent_id ?? '')) {
      result = await save('set_household_parent', { p_household_id: result.id, p_parent_id: parent || null })
    }
    setBusy(false)
    if (result.ok) onDone?.()
  }

  async function remove() {
    if (!household || !await ask(`${household.name} met alle personen helemaal verwijderen? Ze verdwijnen dan ook uit alle oude reizen. Dit kan niet terug.`, 'Verwijderen')) return
    setBusy(true)
    await save('delete_household', { p_id: household.id })
    setBusy(false)
  }

  if (household && stopping) return <StopForm people={members} name={household.name} onDone={() => { setStopping(false); onDone?.() }} />
  return (
    <form className={household ? 'form subform' : 'card form'} onSubmit={submit}>
      {!household && <h2>Nieuw gezin</h2>}
      <div className="grid-2">
        <label>Naam van het gezin<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
        <label>Huisdieren die meegaan<input type="number" min={0} max={10} value={pets} onChange={(e) => setPets(Number(e.target.value))} /></label>
      </div>
      {parents.length > 0 && (
        <label>
          Hoort bij (bijv. je ouders)
          <select value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">Niemand</option>
            {parents.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
      )}
      <label>Handig om te weten<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="bijv. vegetarisch, of liever geen trappen" /></label>
      <div className="actions">
        <button className="btn btn-primary" disabled={busy}>Opslaan</button>
        {onDone && <button type="button" className="btn" onClick={onDone}>Annuleren</button>}
        {canStop(members) && <button type="button" className="btn" onClick={() => setStopping(true)}>Gaat niet meer mee</button>}
        {household && isAdmin && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            Verwijderen
          </button>
        )}
      </div>
    </form>
  )
}

// Eén gezin in een paar regels: naam, en iedereen als klein label. Tik op een label om diegene aan te passen.
function HouseholdRow({ household }: { household: Household }) {
  const { me, persons, profiles, isAdmin, save } = useFamily()
  const claimed = new Set(profiles.map((p) => p.person_id))
  const [editing, setEditing] = useState<string | null>(null) // 'household', 'new' of een persoon-id
  const members = persons.filter((p) => p.household_id === household.id && isActive(p))
  const canEdit = isAdmin || household.id === me.household_id
  const needs = householdNeeds(members)
  const close = () => setEditing(null)
  const toggle = (key: string) => setEditing(editing === key ? null : key)
  const person = members.find((p) => p.id === editing)
  const free = household.id === me.household_id && !me.person_id ? members.filter((p) => !p.is_child && !claimed.has(p.id)) : []

  return (
    <>
      <div className="family-head">
        <h2>{household.name}</h2>
        <span className="muted small">
          {count(needs.people, 'persoon', 'personen')} · {count(needs.rooms, 'kamer', 'kamers')}
          {household.pets > 0 && ` · ${count(household.pets, 'huisdier', 'huisdieren')}`}
        </span>
        {canEdit && (
          <button className="pencil" aria-label={`${household.name} aanpassen`} aria-expanded={editing === 'household'} onClick={() => toggle('household')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z M14.5 6.5l3 3" /></svg>
          </button>
        )}
      </div>
      {household.notes && <p className="notes muted small">{household.notes}</p>}
      <ul className="chips">
        {members.map((p) => {
          const label = <>{p.name}{p.is_child && <span className="muted">kind</span>}{p.id === me.person_id && <span className="badge badge-good">Jij</span>}</>
          return (
            <li key={p.id}>
              {canEdit
                ? <button className="chip" aria-label={`${p.name} aanpassen`} aria-expanded={editing === p.id} onClick={() => toggle(p.id)}>{label}</button>
                : <span className="chip">{label}</span>}
            </li>
          )
        })}
        {canEdit && (
          <li><button className="chip chip-add" aria-label={`Persoon toevoegen bij ${household.name}`} aria-expanded={editing === 'new'} onClick={() => toggle('new')}>+</button></li>
        )}
      </ul>
      {free.length > 0 && !editing && (
        <div className="actions">
          {free.map((p) => (
            <button key={p.id} className="btn btn-small" onClick={async () => await ask(`Ben jij ${p.name}?`) && void save('claim_person', { p_person_id: p.id })}>Ik ben {p.name}</button>
          ))}
        </div>
      )}
      {editing === 'household' && <HouseholdForm household={household} onDone={close} />}
      {/* key: wissel je van label, dan moet het formulier de gegevens van die persoon laden */}
      {(person || editing === 'new') && <PersonForm key={editing} householdId={household.id} person={person} onDone={close} />}
    </>
  )
}

function PersonForm({ householdId, person, onDone }: { householdId: string; person?: Person; onDone: () => void }) {
  const { isAdmin, households, save } = useFamily()
  const [moving, setMoving] = useState(false)
  const [name, setName] = useState(person?.name ?? '')
  const [isChild, setIsChild] = useState(person?.is_child ?? false)
  const [sleep, setSleep] = useState<Sleep>(person?.sleep ?? 'shared')
  const [cot, setCot] = useState(person?.needs_cot ?? false)
  const [stopping, setStopping] = useState(false)
  const [busy, setBusy] = useState(false)

  function changeKind(child: boolean) {
    setIsChild(child)
    // Kinderkamer en kinderbedje bestaan niet voor volwassenen
    if (!child) {
      setCot(false)
      if (sleep === 'kids') setSleep('shared')
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const result = await save('save_person', {
      p_id: person?.id ?? null, p_household_id: householdId, p_name: name, p_is_child: isChild, p_sleep: sleep, p_needs_cot: cot,
    })
    setBusy(false)
    if (result.ok) onDone()
  }

  async function remove() {
    if (!person || !await ask(removeText(person.name), 'Verwijderen')) return
    setBusy(true)
    await save('delete_person', { p_id: person.id })
    setBusy(false)
  }

  if (person && moving) return <MoveForm person={person} onDone={() => { setMoving(false); onDone() }} />
  if (person && stopping) return <StopForm people={[person]} name={person.name} onDone={onDone} />
  return (
    <form className="form subform" onSubmit={submit}>
      <label>Naam<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
      <div className="grid-2">
        <label>
          Leeftijd
          <select value={isChild ? 'child' : 'adult'} onChange={(e) => changeKind(e.target.value === 'child')}>
            <option value="adult">Volwassene</option>
            <option value="child">Kind</option>
          </select>
        </label>
        <label>
          Slaapt
          <select value={sleep} onChange={(e) => setSleep(e.target.value as Sleep)}>
            {Object.entries(SLEEP_LABELS[isChild ? 'child' : 'adult']).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      {isChild && (
        <label className="check"><input type="checkbox" checked={cot} onChange={(e) => setCot(e.target.checked)} />Kinderbedje nodig</label>
      )}
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Opslaan</button>
        <button type="button" className="btn btn-small" onClick={onDone}>Annuleren</button>
        {person && isAdmin && households.some((h) => h.parent_id !== undefined) && (
          <button type="button" className="btn btn-small" onClick={() => setMoving(true)}>Naar een ander gezin</button>
        )}
        {person && canStop([person]) && <button type="button" className="btn btn-small" onClick={() => setStopping(true)}>Gaat niet meer mee</button>}
        {person && (
          <button
            type="button"
            className="btn btn-small btn-danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            Verwijderen
          </button>
        )}
      </div>
    </form>
  )
}

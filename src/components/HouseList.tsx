import { useState, type FormEvent } from 'react'
import { ask } from '../lib/ask'
import { useFamily } from '../lib/family'
import { count, euro, today } from '../lib/format'
import { parseCents } from '../lib/costs'
import { isBotCheck, parseHouse, parsePage, type HousePage } from '../lib/houseImport'
import { tripPersons } from '../lib/members'
import { rpc } from '../lib/supabase'
import { facilityScores, rateHouse } from '../lib/rating'
import { peakNeeds, type Needs } from '../lib/rooms'
import type { House, Trip } from '../lib/types'
import HouseHeart from './HouseHeart'
import HouseInfo from './HouseInfo'
import HouseNickname from './HouseNickname'
import HousePayments from './HousePayments'
import WhatsAppShare from './WhatsAppShare'

type Props = { trip: Trip; needs: Needs; pets: number; householdIds: Set<string> }

export default function HouseList({ trip, needs, pets, householdIds }: Props) {
  const { me, isAdmin, profiles, facilities, votes, houses, houseFacilities, persons: everyone, participation, rooms, roomMembers, save } = useFamily()
  const [editing, setEditing] = useState<string | null>(null) // 'new' of een huis-id
  const [fetching, setFetching] = useState<string | null>(null) // huis waarvan de foto wordt opgehaald
  const close = () => setEditing(null)

  // Zonder eigen foto-link zoekt de database er een via de link van het huis
  async function loadPhoto(id: string, imageUrl?: string) {
    setFetching(id)
    await save('set_house_image', { p_house_id: id, ...(imageUrl && { p_image_url: imageUrl }) })
    setFetching(null)
  }

  // De prijs per persoon hangt af van wie er echt meegaat, dus tonen we beide uitersten
  const persons = tripPersons(trip, everyone, participation, today())
  const certain = peakNeeds(trip, persons, participation, false, rooms, roomMembers).people
  const possible = peakNeeds(trip, persons, participation, true, rooms, roomMembers).people
  function perPerson(price: number): string {
    if (!possible) return ''
    if (!certain || certain === possible) return `${euro(price / possible)} p.p. met ${possible} personen`
    return `${euro(price / certain)} p.p. met de ${certain} die zeker gaan, ${euro(price / possible)} als alle ${possible} meegaan`
  }

  // Alleen stemmen van gezinnen die meegaan. Heeft nog niemand daarvan gestemd, dan telt iedereen.
  const joiningIds = new Set(profiles.filter((p) => p.household_id && householdIds.has(p.household_id)).map((p) => p.id))
  const joiningVotes = votes.filter((v) => joiningIds.has(v.profile_id))
  const scores = facilityScores(facilities, joiningVotes.length ? joiningVotes : votes)

  // Gekozen huis bovenaan, dan huizen die passen, dan op score
  const rated = houses
    .filter((h) => h.trip_id === trip.id)
    .map((house) => ({ house, ...rateHouse(house, scores, houseFacilities, needs, pets) }))
    .sort((a, b) =>
      Number(b.house.chosen) - Number(a.house.chosen) ||
      Number(a.problems.length > 0) - Number(b.problems.length > 0) ||
      (b.score ?? 0) - (a.score ?? 0))

  const chosen = houses.find((h) => h.trip_id === trip.id && h.chosen)
  const past = trip.ends_on < today()

  // *vet* is opmaak van WhatsApp zelf
  const shareText = (house: House) => [
    chosen?.id === house.id ? `Dit wordt ons huis voor ${trip.name}:` : `Wat vinden jullie van dit huis voor ${trip.name}?`,
    `*${house.name}*`,
    [count(house.bedrooms, 'slaapkamer', 'slaapkamers'), house.bathrooms && count(house.bathrooms, 'badkamer', 'badkamers'), count(house.sleeps, 'slaapplek', 'slaapplekken')].filter(Boolean).join(', '),
    house.price !== null && `${euro(house.price)}${possible > 0 ? ` (${perPerson(house.price)})` : ''}`,
    house.url,
    chosen ? '\nMeer in de app:' : '\nGeef een hartje in de app:',
  ].filter(Boolean).join('\n')

  return (
    <section>
      {/* address ontbreekt zolang 013 niet gedraaid is */}
      {chosen && 'address' in chosen && <HouseInfo key={chosen.id} house={chosen} />}
      {chosen && !past && 'deposit_cents' in chosen && <HousePayments key={`pay-${chosen.id}`} house={chosen} />}
      <div className="page-head">
        <h2>Huizen</h2>
        {editing !== 'new' && <button className="btn btn-primary btn-small" onClick={() => setEditing('new')}>Huis toevoegen</button>}
      </div>
      {editing === 'new' && <HouseForm trip={trip} onDone={close} onPhoto={loadPhoto} />}
      {!rated.length && editing !== 'new' && (
        <p className="card muted">Nog geen huizen. Voeg er een toe en zie meteen hoe goed het bij de wensen past.</p>
      )}
      {rated.map(({ house, score, problems, missingMusts }) =>
        editing === house.id ? (
          <HouseForm key={house.id} trip={trip} house={house} onDone={close} onPhoto={loadPhoto} />
        ) : (
          <article key={house.id} className={`card house ${house.chosen ? 'is-chosen' : ''}`}>
            {house.image_url && (
              // Laadt de foto niet (meer), dan verbergen we hem
              <img key={house.image_url} className="house-photo" src={house.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true }} />
            )}
            <div className="page-head">
              <div>
                <h3>{house.name} {house.chosen && <span className="badge badge-good">Gekozen</span>}</h3>
                <p className="muted small">
                  {count(house.bedrooms, 'slaapkamer', 'slaapkamers')}, {count(house.sleeps, 'slaapplek', 'slaapplekken')},{' '}
                  {house.bathrooms ? count(house.bathrooms, 'badkamer', 'badkamers') : 'badkamers onbekend'}
                  {house.price !== null && ` · ${euro(house.price)}`}
                </p>
              </div>
              <div className="score" title="Hoe goed dit huis bij de stemmen past">
                {score === null ? <span className="muted small">Nog geen stemmen</span> : <><strong>{score}%</strong><span className="small">match</span></>}
              </div>
            </div>
            {/* Alleen voor huizen waar je echt (geweest) bent */}
            {house.chosen && house.nickname !== undefined && <HouseNickname house={house} />}
            {score !== null && <div className="bar" aria-hidden="true"><span style={{ width: `${score}%` }} /></div>}
            {house.price !== null && possible > 0 && <p className="small">{perPerson(house.price)}</p>}
            {house.bathrooms && needs.people > 0 ? (
              <p className="small">{(needs.people / house.bathrooms).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} personen per badkamer</p>
            ) : null}
            {problems.length > 0 && <p className="error">Past niet: {problems.join(', ')}.</p>}
            {missingMusts.length > 0 && <p className="small">Mist (iemand vindt dit een must): {missingMusts.join(', ')}.</p>}
            {house.notes && <p className="notes">{house.notes}</p>}
            {!past && !chosen && <HouseHeart house={house} />}
            <div className="actions">
              {house.url && <a className="btn btn-small" href={house.url} target="_blank" rel="noopener noreferrer">Bekijk huis</a>}
              {!past && <WhatsAppShare label="Delen" text={shareText(house)} path={`?reis=${trip.id}#huizen`} />}
              {isAdmin && (
                <button className="btn btn-small" onClick={() => void save('choose_house', { p_id: house.id, p_chosen: !house.chosen })}>
                  {house.chosen ? 'Keuze intrekken' : 'Kiezen'}
                </button>
              )}
              {(isAdmin || house.added_by === me.id) && house.url && house.image_url === null && (
                <button className="btn btn-small" disabled={fetching !== null} onClick={() => void loadPhoto(house.id)}>
                  {fetching === house.id ? 'Foto zoeken…' : 'Foto ophalen'}
                </button>
              )}
              {(isAdmin || house.added_by === me.id) && <button className="btn btn-small" onClick={() => setEditing(house.id)}>Aanpassen</button>}
            </div>
          </article>
        ),
      )}
    </section>
  )
}

type HouseFormProps = { trip: Trip; house?: House; onDone: () => void; onPhoto: (id: string, imageUrl?: string) => Promise<void> }

function HouseForm({ trip, house, onDone, onPhoto }: HouseFormProps) {
  const { facilities, houses, houseFacilities, save } = useFamily()
  // Zolang 006 niet gedraaid is, kent de database nog geen foto's
  const photosReady = !houses.length || 'image_url' in houses[0]
  const [name, setName] = useState(house?.name ?? '')
  const [url, setUrl] = useState(house?.url ?? '')
  const [image, setImage] = useState(house?.image_url ?? '')
  const [bedrooms, setBedrooms] = useState(String(house?.bedrooms ?? ''))
  const [bathrooms, setBathrooms] = useState(String(house?.bathrooms ?? ''))
  const [sleeps, setSleeps] = useState(String(house?.sleeps ?? ''))
  const [price, setPrice] = useState(String(house?.price ?? ''))
  const [petsAllowed, setPetsAllowed] = useState(house?.pets_allowed ?? false)
  const [notes, setNotes] = useState(house?.notes ?? '')
  const [selected, setSelected] = useState(
    () => new Set(houseFacilities.filter((x) => x.house_id === house?.id).map((x) => x.facility_id)),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pasted, setPasted] = useState('')
  const [reading, setReading] = useState(false)
  const [imported, setImported] = useState('') // melding: wat er gevonden is

  // De wens "Meerdere badkamers" volgt vanzelf uit het aantal
  function changeBathrooms(value: string) {
    setBathrooms(value)
    if (value === '') return
    setSelected((old) => {
      const next = new Set(old)
      for (const f of facilities.filter((x) => x.name.toLowerCase() === 'meerdere badkamers')) {
        if (Number(value) > 1) next.add(f.id)
        else next.delete(f.id)
      }
      return next
    })
  }

  // Eerst wat in de link of tekst staat, daarna de pagina zelf. Vult alleen in wat gevonden is.
  async function fillIn(input: string) {
    const found = parseHouse(input, facilities)
    if (found.url) setUrl(found.url)
    if (found.name) setName((old) => old || found.name)
    if (found.petsAllowed) setPetsAllowed(true)
    setSelected((old) => new Set([...old, ...found.facilityIds]))

    // Staat alles al in de geplakte tekst, dan hoeft de pagina niet gelezen te worden
    const complete = found.bedrooms && found.bathrooms && found.sleeps
    setReading(true)
    const page = found.url && !complete ? await rpc('read_house_page', { p_url: found.url }) : { ok: false }
    setReading(false)
    const onPage = page.ok ? parsePage(page as HousePage) : { bedrooms: '', bathrooms: '', sleeps: '' }
    const beds = found.bedrooms || onPage.bedrooms
    const baths = found.bathrooms || onPage.bathrooms
    const places = found.sleeps || onPage.sleeps
    if (beds) setBedrooms(beds)
    if (baths) changeBathrooms(baths)
    if (places) setSleeps(places)

    const got = [beds && count(Number(beds), 'slaapkamer', 'slaapkamers'), baths && count(Number(baths), 'badkamer', 'badkamers'), places && count(Number(places), 'slaapplek', 'slaapplekken')].filter(Boolean)
    const missing = [!beds && 'slaapkamers', !baths && 'badkamers', !places && 'slaapplekken'].filter(Boolean)
    setImported([
      got.length > 0 && `Gevonden: ${got.join(', ')}. Controleer het even.`,
      missing.length > 0 && `Niet gevonden: ${missing.join(', ')}.`,
      missing.length > 0 && (found.url && !complete && (!page.ok || isBotCheck(page as HousePage))
        ? 'Deze site laat de app niet meelezen. Open de pagina in je browser, houd je vinger op de tekst, kies Alles selecteren en Kopiëren, en plak het hierboven. Of vul het zelf in.'
        : 'Vul dat zelf in.'),
    ].filter(Boolean).join(' '))
  }

  function toggle(id: string) {
    const next = new Set(selected)
    if (!next.delete(id)) next.add(id)
    setSelected(next)
  }

  async function remove(house: House) {
    if (!await ask(`"${house.name}" verwijderen?`, 'Verwijderen')) return
    setBusy(true)
    await save('delete_house', { p_id: house.id })
    setBusy(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    // Zelfde invoer als bij Kosten ("1.099,50"); de database bewaart hele euro's
    const total = parseCents(price)
    if (price.trim() && total === null) return setError('Vul een bedrag in, bijvoorbeeld 1099,50.')
    setError(null)
    setBusy(true)
    const result = await save('save_house', {
      p_id: house?.id ?? null, p_trip_id: trip.id, p_name: name, p_bedrooms: Number(bedrooms), p_sleeps: Number(sleeps),
      p_pets_allowed: petsAllowed, p_url: url, p_price: total === null ? null : Math.round(total / 100), p_notes: notes,
      p_facility_ids: [...selected],
      // Leeg weglaten: de database maakt er dan "onbekend" van
      ...(bathrooms && { p_bathrooms: Number(bathrooms) }),
    })
    setBusy(false)
    if (!result.ok) return
    onDone()
    // De foto komt daarna: zo is het huis nooit kwijt als de site traag is of niet meewerkt
    if (photosReady) {
      const id = String(result.id)
      const typed = image.trim()
      const changed = typed !== (house?.image_url ?? '')
      if (typed && changed) void onPhoto(id, typed)
      else if (url && (!typed || url !== house?.url)) void onPhoto(id)
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>{house ? 'Huis aanpassen' : 'Nieuw huis'}</h3>
      {(!house || imported) && (
        <div className="form subform">
          <label>
            {house ? 'Plak de tekst van de huizenpagina' : 'Plak de link of tekst van de huizensite'}
            <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} rows={3} placeholder={house ? 'Alles selecteren, kopiëren en hier plakken' : 'https://'} />
          </label>
          <button type="button" className="btn btn-small" disabled={!pasted.trim() || reading} onClick={() => void fillIn(pasted)}>{reading ? 'Pagina lezen…' : 'Vul in wat bekend is'}</button>
          {imported && <p className="small" role="status">{imported}</p>}
        </div>
      )}
      <label>Naam<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required /></label>
      <label>Link naar het huis<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={1000} placeholder="https://" pattern="[hH][tT][tT][pP][sS]?://.*" /></label>
      {house && url && !imported && (
        <div>
          <button type="button" className="btn btn-small" disabled={reading} onClick={() => void fillIn(url)}>
            {reading ? 'Pagina lezen…' : 'Kamers ophalen via de link'}
          </button>
        </div>
      )}
      {photosReady && (
        <label>
          Link naar foto
          <input type="url" value={image} onChange={(e) => setImage(e.target.value)} maxLength={2000} placeholder="Leeg laten: de app zoekt zelf" pattern="[hH][tT][tT][pP][sS]://.*" />
        </label>
      )}
      <div className="grid-2">
        <label>Slaapkamers<input type="number" min={1} max={50} value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} required /></label>
        <label>Badkamers<input type="number" min={1} max={50} value={bathrooms} onChange={(e) => changeBathrooms(e.target.value)} /></label>
        <label>Slaapplekken<input type="number" min={1} max={100} value={sleeps} onChange={(e) => setSleeps(e.target.value)} required /></label>
        <label>Totaalprijs (€)<input inputMode="decimal" value={price} placeholder="0,00" onChange={(e) => setPrice(e.target.value)} /></label>
      </div>
      <fieldset>
        <legend>Wat heeft dit huis?</legend>
        <div className="check-grid">
          {facilities.map((f) => (
            <label key={f.id} className="check"><input type="checkbox" checked={selected.has(f.id)} onChange={() => toggle(f.id)} />{f.name}</label>
          ))}
          <label className="check"><input type="checkbox" checked={petsAllowed} onChange={(e) => setPetsAllowed(e.target.checked)} />Huisdieren toegestaan</label>
        </div>
      </fieldset>
      <label>Opmerkingen<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="btn btn-primary" disabled={busy}>Opslaan</button>
        <button type="button" className="btn" onClick={onDone}>Annuleren</button>
        {house && (
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove(house)}>
            Verwijderen
          </button>
        )}
      </div>
    </form>
  )
}

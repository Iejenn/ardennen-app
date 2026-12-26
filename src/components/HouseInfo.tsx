import { useState, type FormEvent } from 'react'
import { useFamily } from '../lib/family'
import type { House } from '../lib/types'

// Alles wat je nodig hebt als je er bent. Alleen bij het gekozen huis; elk familielid mag het aanvullen.
export default function HouseInfo({ house }: { house: House }) {
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)
  const empty = !(house.address || house.check_in || house.check_out || house.wifi_name || house.wifi_password || house.info)

  if (editing) return <InfoForm house={house} onDone={() => setEditing(false)} />
  const route = house.address && `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(house.address)}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(house.wifi_password!)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* mag niet van de browser: het wachtwoord staat er gewoon */ }
  }

  return (
    <section className="card forest house-info">
      <div className="page-head">
        <h2>Handig om te weten</h2>
        <button className="tile-link" onClick={() => setEditing(true)}>{empty ? 'Invullen' : 'Aanpassen'}</button>
      </div>
      {empty && <p className="small">Vul het adres, de inchecktijd en de wifi in, dan heeft iedereen het bij de hand.</p>}
      <dl>
        {house.address && <div><dt>Adres</dt><dd>{house.address}</dd></div>}
        {house.check_in && <div><dt>Inchecken</dt><dd>vanaf {house.check_in.slice(0, 5)}</dd></div>}
        {house.check_out && <div><dt>Uitchecken</dt><dd>voor {house.check_out.slice(0, 5)}</dd></div>}
        {house.wifi_name && <div><dt>Wifi</dt><dd>{house.wifi_name}</dd></div>}
        {house.wifi_password && (
          <div><dt>Wifi-wachtwoord</dt><dd><code>{house.wifi_password}</code> <button className="tile-link" onClick={() => void copy()}>{copied ? 'Gekopieerd' : 'Kopiëren'}</button></dd></div>
        )}
      </dl>
      {house.info && <p className="notes">{house.info}</p>}
      {route && <div className="actions"><a className="btn btn-primary btn-small" href={route} target="_blank" rel="noopener noreferrer">Route</a></div>}
    </section>
  )
}

function InfoForm({ house, onDone }: { house: House; onDone: () => void }) {
  const { save } = useFamily()
  const [address, setAddress] = useState(house.address ?? '')
  const [checkIn, setCheckIn] = useState(house.check_in?.slice(0, 5) ?? '')
  const [checkOut, setCheckOut] = useState(house.check_out?.slice(0, 5) ?? '')
  const [wifi, setWifi] = useState(house.wifi_name ?? '')
  const [password, setPassword] = useState(house.wifi_password ?? '')
  const [info, setInfo] = useState(house.info ?? '')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const result = await save('save_house_info', {
      p_house_id: house.id, p_address: address, p_check_in: checkIn || null, p_check_out: checkOut || null,
      p_wifi_name: wifi, p_wifi_password: password, p_info: info,
    })
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Handig om te weten</h2>
      <label>Adres<input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="Straat, nummer en plaats" autoComplete="off" /></label>
      <div className="grid-2">
        <label>Inchecken vanaf<input type="time" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} /></label>
        <label>Uitchecken voor<input type="time" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></label>
      </div>
      <div className="grid-2">
        <label>Naam van de wifi<input value={wifi} onChange={(e) => setWifi(e.target.value)} maxLength={64} autoComplete="off" autoCapitalize="none" /></label>
        <label>Wifi-wachtwoord<input value={password} onChange={(e) => setPassword(e.target.value)} maxLength={64} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
      </div>
      <label>Huisregels en tips<textarea value={info} onChange={(e) => setInfo(e.target.value)} maxLength={1000} rows={3} placeholder="bijv. Afval naar de container bij de weg" /></label>
      <p className="muted small">Zet hier geen code van een sleutelkastje in. Die kun je beter vlak voor vertrek persoonlijk sturen.</p>
      <div className="actions">
        <button className="btn btn-primary" disabled={busy}>Opslaan</button>
        <button type="button" className="btn" onClick={onDone}>Annuleren</button>
      </div>
    </form>
  )
}

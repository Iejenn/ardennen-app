import { useState, type FormEvent } from 'react'
import { useFamily } from '../lib/family'
import { cents, formatDay, today } from '../lib/format'
import { parseCents } from '../lib/costs'
import { paymentArgs, paymentsOf, type Payment } from '../lib/payments'
import type { House } from '../lib/types'

// Aanbetaling en restbedrag aan de verhuurder. Iedereen ziet het, de penningmeester en beheerder vullen het in.
export default function HousePayments({ house }: { house: House }) {
  const { canApprove, save } = useFamily()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const payments = paymentsOf(house)

  if (editing) return <PaymentsForm house={house} onDone={() => setEditing(false)} />
  if (!payments.length && !canApprove) return null

  async function toggle(payment: Payment) {
    setBusy(true)
    await save('save_house_payments', paymentArgs(house, { [`p_${payment.kind}_paid`]: !payment.paid }))
    setBusy(false)
  }

  return (
    <section className="card">
      <div className="page-head">
        <h2>Huis betalen</h2>
        {canApprove && <button className="tile-link" onClick={() => setEditing(true)}>{payments.length ? 'Aanpassen' : 'Invullen'}</button>}
      </div>
      {!payments.length && <p className="muted small">Zet de aanbetaling en het restbedrag erin, dan herinnert de app je op tijd.</p>}
      {payments.length > 0 && (
        <ul className="payments">
          {payments.map((p) => {
            const late = !p.paid && p.due !== null && p.due < today()
            return (
              <li key={p.kind}>
                <span>
                  <strong>{p.label}: {cents(p.amount)}</strong><br />
                  <span className={late ? 'error small' : 'muted small'}>
                    {p.paid ? 'Betaald' : p.due ? `${late ? 'Had betaald moeten zijn op' : 'Uiterlijk'} ${formatDay(p.due)}` : 'Nog niet betaald'}
                  </span>
                </span>
                {canApprove && <button className="btn btn-small" disabled={busy} onClick={() => void toggle(p)}>{p.paid ? 'Toch niet' : 'Is betaald'}</button>}
              </li>
            )
          })}
        </ul>
      )}
      {canApprove && payments.some((p) => p.paid) && <p className="muted small">Zet wat betaald is ook bij Kosten, dan wordt het verdeeld.</p>}
    </section>
  )
}

const toText = (n: number | null | undefined) => (n ? (n / 100).toFixed(2).replace('.', ',') : '')

function PaymentsForm({ house, onDone }: { house: House; onDone: () => void }) {
  const { save } = useFamily()
  const [deposit, setDeposit] = useState(toText(house.deposit_cents))
  const [depositDue, setDepositDue] = useState(house.deposit_due ?? '')
  const [balance, setBalance] = useState(toText(house.balance_cents))
  const [balanceDue, setBalanceDue] = useState(house.balance_due ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const amounts = [deposit, balance].map(parseCents) // null = leeg of onleesbaar
    if ([deposit, balance].some((x, i) => x.trim() && !((amounts[i] ?? 0) > 0))) return setError('Vul een bedrag in, bijvoorbeeld 1099,50.')
    if ((depositDue && !amounts[0]) || (balanceDue && !amounts[1])) return setError('Vul bij de datum ook het bedrag in.')
    setBusy(true)
    const result = await save('save_house_payments', paymentArgs(house, {
      p_deposit_cents: amounts[0], p_deposit_due: depositDue || null, p_balance_cents: amounts[1], p_balance_due: balanceDue || null,
    }))
    setBusy(false)
    if (result.ok) onDone()
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Huis betalen</h2>
      <div className="grid-2">
        <label>Aanbetaling (€)<input inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="0,00" /></label>
        <label>Uiterlijk op<input type="date" value={depositDue} onChange={(e) => setDepositDue(e.target.value)} /></label>
      </div>
      <div className="grid-2">
        <label>Restbedrag (€)<input inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="0,00" /></label>
        <label>Uiterlijk op<input type="date" value={balanceDue} onChange={(e) => setBalanceDue(e.target.value)} /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="btn btn-primary" disabled={busy}>Opslaan</button>
        <button type="button" className="btn" onClick={onDone}>Annuleren</button>
      </div>
    </form>
  )
}

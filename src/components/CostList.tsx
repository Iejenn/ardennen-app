import { useMemo, useRef, useState, type FormEvent } from 'react'
import { ask } from '../lib/ask'
import { balances, isApproved, parseCents, settle } from '../lib/costs'
import { useFamily } from '../lib/family'
import { cents, count, today } from '../lib/format'
import { familyCards, tripHouseholds, tripPersons } from '../lib/members'
import { nightsOf } from '../lib/rooms'
import { deleteReceipt, removeReceiptFiles, uploadReceipt } from '../lib/receipts'
import type { Expense, ExpenseCategory, Trip } from '../lib/types'
import { ReceiptButton, ReceiptPicker, type NewReceipt } from './Receipts'
import Stepper from './Stepper'

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  house: 'Huis', groceries: 'Boodschappen', activity: 'Activiteit', other: 'Overig', repayment: 'Terugbetaling',
}

export default function CostList({ trip }: { trip: Trip }) {
  const { me, isAdmin, canApprove, profiles, households, expenses, expenseShares, receipts, save } = useFamily()
  const [editing, setEditing] = useState<string | null>(null) // 'new' of een uitgave-id
  const [busy, setBusy] = useState(false)
  const [warning, setWarning] = useState('')
  const close = (message = '') => { setEditing(null); setWarning(message) }
  const receiptsOf = (id: string) => (receipts ?? []).filter((r) => r.expense_id === id)
  const nameOf = (id: string) => households.find((h) => h.id === id)?.name ?? '?'

  // Wat nog iets nodig heeft bovenaan
  const own = expenses.filter((e) => e.trip_id === trip.id).sort((a, b) => Number(isApproved(a)) - Number(isApproved(b)))
  const approved = own.filter(isApproved)
  const waiting = own.filter((e) => e.status === 'pending')
  // Zelfde volgorde als op Gezinnen: eigen familie eerst, kinderen onder hun ouders. Zo vind je jezelf snel.
  const families = familyCards(households, me.household_id).map((card) => card.map((b) => b.household.id))
  const order = families.flat()
  const byFamily = (a: string, b: string) => order.indexOf(a) - order.indexOf(b)
  const familyOf = (id?: string) => families.findIndex((f) => f.includes(id ?? ''))
  // Dikkere lijn waar een andere familie begint
  const divider = (id: string, previous?: string) => (previous && familyOf(id) !== familyOf(previous) ? 'next-family' : undefined)
  const mine = (id: string) => id === me.household_id && <> <span className="badge">Jouw gezin</span></>

  // Eerst verdelen, dan pas sorteren: de volgorde verschilt per kijker, wie aan wie betaalt mag dat niet
  const unsorted = balances(approved, expenseShares)
  const transfers = settle(unsorted)
  const list = [...unsorted].sort((a, b) => byFamily(a.householdId, b.householdId))
  const payers = [...new Set(transfers.map((t) => t.from))].sort(byFamily) // wie aan twee gezinnen betaalt, staat in één blokje
  const costs = approved.filter((e) => e.category !== 'repayment')
  const total = costs.reduce((sum, e) => sum + e.amount_cents, 0)

  async function markPaid(from: string, to: string, amount: number) {
    if (!await ask(`${nameOf(from)} heeft ${cents(amount)} betaald aan ${nameOf(to)}?`)) return
    setBusy(true)
    await save('save_expense', {
      p_id: null, p_trip_id: trip.id, p_category: 'repayment', p_description: 'Terugbetaling',
      p_amount_cents: amount, p_paid_by: from, p_shares: { [to]: 1 },
    })
    setBusy(false)
  }

  return (
    <section>
      <div className="page-head">
        <h2>Kosten</h2>
        {editing !== 'new' && households.length > 0 && (
          <button className="btn btn-primary btn-small" onClick={() => { setWarning(''); setEditing('new') }}>Uitgave toevoegen</button>
        )}
      </div>
      {warning && <p className="error" role="alert">{warning}</p>}
      {editing === 'new' && <ExpenseForm trip={trip} onDone={close} />}
      {!own.length && editing !== 'new' && (
        <p className="card muted">Nog geen uitgaven. Vul in wie wat betaalde, dan rekent de app uit wie wat terugkrijgt.</p>
      )}

      {own.length > 0 && (
        <div className="card">
          <h3>Afrekenen</h3>
          {!transfers.length && <p>{approved.length ? 'Alles is verrekend.' : 'Er is nog niets goedgekeurd.'}</p>}
          {waiting.length > 0 && <p className="muted small">{count(waiting.length, 'uitgave telt', 'uitgaven tellen')} nog niet mee: eerst goedkeuren.</p>}
          <ul className="rows settle">
            {payers.map((from, i) => (
              <li key={from} className={divider(from, payers[i - 1])}>
                <strong>{nameOf(from)}</strong>{mine(from)}
                {transfers.filter((t) => t.from === from).map((t) => (
                  <div key={t.to}>
                    <span className="small">betaalt <strong>{cents(t.cents)}</strong> aan {nameOf(t.to)}</span>
                    {waiting.some((e) => e.category === 'repayment' && e.paid_by === t.from && expenseShares.some((s) => s.expense_id === e.id && s.household_id === t.to))
                      ? <span className="badge">Betaling gemeld</span>
                      : <button className="btn btn-small" disabled={busy} onClick={() => void markPaid(t.from, t.to, t.cents)}>Is betaald</button>}
                  </div>
                ))}
              </li>
            ))}
          </ul>
          {approved.length > 0 && <div className="table-wrap">
            <table>
              <thead><tr><th>Gezin</th><th>Eigen deel</th><th>Voorgeschoten</th></tr></thead>
              <tbody>
                {list.map((b, i) => (
                  <tr key={b.householdId} className={divider(b.householdId, list[i - 1]?.householdId)}><td>{nameOf(b.householdId)}</td><td>{cents(b.share)}</td><td>{cents(b.paid)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><td>Totaal</td><td>{cents(total)}</td><td>{cents(total)}</td></tr></tfoot>
            </table>
          </div>}
        </div>
      )}

      {own.length > 0 && (
        <div className="card">
          <h3>Uitgaven</h3>
          <ul className="rows">
            {own.map((e) => {
              const shares = expenseShares.filter((s) => s.expense_id === e.id)
              if (editing === e.id) return <li key={e.id}><ExpenseForm trip={trip} expense={e} onDone={close} /></li>
              const canEdit = isAdmin || e.added_by === me.id
              const canDelete = canApprove || (e.added_by === me.id && e.status !== 'approved')
              const by = profiles.find((p) => p.id === e.added_by)?.display_name
              return (
                <li key={e.id}>
                  <div>
                    <strong>{e.description}</strong>{' '}
                    {e.status === 'pending' && <span className="badge">Wacht op goedkeuring</span>}
                    {e.status === 'rejected' && <span className="badge badge-warn">Afgewezen</span>}
                    <div className="muted small">
                      {e.category === 'repayment'
                        ? `${nameOf(e.paid_by)} aan ${shares.map((s) => nameOf(s.household_id)).join(', ')}`
                        : `${CATEGORY_LABELS[e.category]} · ${e.amount_cents < 0 ? 'ontvangen' : 'betaald'} door ${nameOf(e.paid_by)}`}
                    </div>
                    {e.category !== 'repayment' && (
                      <div className="muted small">
                        {shares.map((s) => `${nameOf(s.household_id)} ${Number(s.shares).toLocaleString('nl-NL')}`).join(' · ')}
                      </div>
                    )}
                    <ReceiptButton receipts={receiptsOf(e.id)} name={e.description} />
                    {receipts && e.status === 'pending' && e.category !== 'repayment' && !receiptsOf(e.id).length && <div className="muted small">Zonder bonnetje</div>}
                    {!isApproved(e) && by && <div className="muted small">Ingevoerd door {by}</div>}
                    {e.status === 'rejected' && e.review_note && <div className="small">Reden: {e.review_note}</div>}
                  </div>
                  <div className="row-controls">
                    <strong className="amount">{cents(e.amount_cents)}</strong>
                    {canEdit && e.category !== 'repayment' && (
                      <button className="btn btn-small" aria-label={`${e.description} aanpassen`} onClick={() => setEditing(e.id)}>Aanpassen</button>
                    )}
                    {canDelete && (
                      <button
                        className="btn btn-small btn-danger"
                        aria-label={`${e.description} verwijderen`}
                        onClick={async () => {
                          const slips = receiptsOf(e.id)
                          if (!await ask(`"${e.description}" van ${cents(e.amount_cents)} verwijderen?`, 'Verwijderen')) return
                          if ((await save('delete_expense', { p_id: e.id })).ok) void removeReceiptFiles(slips) // bestanden gaan niet vanzelf mee
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {canApprove && e.status === 'pending' && <Review key={e.changed_at} expense={e} />}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

// Goedkeuren of afwijzen met een reden, zodat de indiener weet wat er moet gebeuren
function Review({ expense }: { expense: Expense }) {
  const { save } = useFamily()
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function review(approve: boolean) {
    setBusy(true)
    // p_seen: is de uitgave intussen aangepast, dan weigert de database
    await save('review_expense', { p_id: expense.id, p_approve: approve, p_seen: expense.changed_at, p_note: approve ? null : note })
    setBusy(false)
  }

  if (!rejecting) {
    return (
      <div className="actions review">
        <button className="btn btn-primary btn-small" aria-label={`${expense.description} goedkeuren`} disabled={busy} onClick={() => void review(true)}>Goedkeuren</button>
        <button className="btn btn-small" aria-label={`${expense.description} afwijzen`} disabled={busy} onClick={() => setRejecting(true)}>Afwijzen</button>
      </div>
    )
  }
  return (
    <form className="form subform review" onSubmit={(e) => { e.preventDefault(); void review(false) }}>
      <label>Wat klopt er niet?<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="bijv. Het bedrag is 45 euro" required autoFocus /></label>
      <div className="actions">
        <button className="btn btn-primary btn-small" disabled={busy}>Afwijzen</button>
        <button type="button" className="btn btn-small" onClick={() => setRejecting(false)}>Annuleren</button>
      </div>
    </form>
  )
}

function ExpenseForm({ trip, expense, onDone }: { trip: Trip; expense?: Expense; onDone: (warning?: string) => void }) {
  const { me, canApprove, profiles, households: all, persons: everyone, participation, expenses, expenseShares, receipts, save, reload } = useFamily()

  // Wie niet meer meegaat staat er alleen bij als die op deze reis was, of al in deze uitgave staat
  const persons = tripPersons(trip, everyone, participation, today())
  const filled = expenseShares.filter((s) => s.expense_id === expense?.id).map((s) => s.household_id)
  const households = familyCards(tripHouseholds(all, everyone, persons, [expense?.paid_by, ...filled]), me.household_id).flat().map((b) => b.household)

  const sharesOf = (id: string) =>
    Object.fromEntries(expenseShares.filter((s) => s.expense_id === id).map((s) => [s.household_id, String(Number(s.shares))]))

  // Voorstel voor de verdeling: het huis per persoon per nacht, boodschappen net als
  // de vorige keer, en anders 1 deel per persoon die meegaat
  function suggest(category: ExpenseCategory): Record<string, string> {
    const last = expenses.filter((e) => e.trip_id === trip.id && e.category === 'groceries').at(-1)
    if (category === 'groceries' && last) return sharesOf(last.id)
    return Object.fromEntries(
      households
        .map((h) => {
          const nights = persons.filter((p) => p.household_id === h.id).map((p) => nightsOf(trip, p.id, participation))
          const n = category === 'house' ? nights.reduce((a, b) => a + b, 0) : nights.filter((x) => x > 0).length
          return [h.id, n] as const
        })
        .filter(([, n]) => n > 0)
        .map(([id, n]) => [id, String(n)]),
    )
  }

  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? 'groceries')
  const [description, setDescription] = useState(expense?.description ?? '')
  const [amount, setAmount] = useState(expense ? (Math.abs(expense.amount_cents) / 100).toFixed(2).replace('.', ',') : '')
  const [refund, setRefund] = useState((expense?.amount_cents ?? 0) < 0)
  const [paidBy, setPaidBy] = useState(expense?.paid_by ?? me.household_id ?? households[0]?.id ?? '')
  const [shares, setShares] = useState<Record<string, string>>(() => (expense ? sharesOf(expense.id) : suggest('groceries')))
  const [touched, setTouched] = useState(Boolean(expense)) // zelf aangepaste verdeling niet overschrijven
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState<NewReceipt[]>([])
  const receiptsRef = useRef<HTMLDivElement>(null)
  const [removed, setRemoved] = useState<string[]>([])
  const before = useMemo(() => (receipts ?? []).filter((r) => r.expense_id === expense?.id), [receipts, expense?.id])
  const kept = useMemo(() => before.filter((r) => !removed.includes(r.id)), [before, removed])

  const value = parseCents(amount)
  const totalShares = Object.values(shares).reduce((sum, s) => sum + Number(s || 0), 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!value) return setError('Vul een bedrag in, bijvoorbeeld 12,50.')
    if (!totalShares) return setError('Vul bij minstens één gezin een aantal delen in.')
    setError(null)
    // Alleen bij een nieuwe uitgave; geen bonnetje mag, maar niet per ongeluk
    if (receipts && !expense && !added.length) {
      const treasurer = profiles.find((p) => p.role === 'penningmeester' && !p.blocked)
      const angry = treasurer?.id === me.id ? 'Jij wordt toch altijd boos zonder bonnetjes?' : `${treasurer?.display_name ?? 'De penningmeester'} wordt boos zonder bonnetjes! 😠`
      if (!await ask(`Weet je zeker dat er geen bonnetje bij zit? ${angry}`, 'Toch opslaan', 'Bonnetje toevoegen')) {
        receiptsRef.current?.scrollIntoView({ block: 'center' })
        return
      }
    }
    setBusy(true)
    const result = await save('save_expense', {
      p_id: expense?.id ?? null, p_trip_id: trip.id, p_category: category, p_description: description,
      p_amount_cents: refund ? -value : value, p_paid_by: paidBy,
      p_shares: Object.fromEntries(Object.entries(shares).map(([id, s]) => [id, Number(s || 0)] as const).filter(([, n]) => n > 0)),
    })
    if (!result.ok) return setBusy(false)
    // De uitgave staat er nu. Mislukt een bonnetje, dan sluiten we toch: nog eens opslaan zou hem dubbel zetten.
    let failed = 0
    for (const r of before) if (removed.includes(r.id) && !(await deleteReceipt(r))) failed++
    for (const n of added) if (!(await uploadReceipt(String(result.id), n.blob))) failed++
    for (const n of added) URL.revokeObjectURL(n.url)
    if (added.length || removed.length) await reload()
    setBusy(false)
    onDone(failed ? 'De uitgave is opgeslagen, maar met de bonnetjes ging iets mis. Tik bij de uitgave op Aanpassen en probeer het opnieuw.' : '')
  }

  return (
    <form className={expense ? 'form subform' : 'card form'} onSubmit={submit}>
      <h3>{expense ? 'Uitgave aanpassen' : 'Nieuwe uitgave'}</h3>
      <div className="grid-2">
        <label>
          Soort
          <select
            value={category}
            onChange={(e) => {
              const next = e.target.value as ExpenseCategory
              setCategory(next)
              if (!touched) setShares(suggest(next))
            }}
          >
            {Object.entries(CATEGORY_LABELS).filter(([v]) => v !== 'repayment').map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
        <label>Bedrag (€)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" required /></label>
      </div>
      <label>Omschrijving<input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={80} placeholder="bijv. Kanovaren" required /></label>
      <label>
        {refund ? 'Ontvangen door' : 'Betaald door'}
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {households.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} />Dit is geld terug, bijvoorbeeld de borg</label>
      <fieldset>
        <legend>Verdeling in delen</legend>
        <p className="muted small">
          {category === 'house'
            ? 'Voorstel: 1 deel per persoon per nacht, dus wie korter blijft betaalt minder.'
            : 'Meestal 1 deel per persoon. Half deel voor een klein kind? Tik op het getal en typ 0,5.'}
        </p>
        <div className="steppers">
          {households.map((h) => (
            <Stepper key={h.id} label={h.name} max={1000} value={shares[h.id] ?? ''} onChange={(n) => { setTouched(true); setShares({ ...shares, [h.id]: n }) }} />
          ))}
        </div>
        {value && totalShares > 0 ? <p className="small">{cents(value / totalShares)} per deel</p> : null}
      </fieldset>
      {receipts && <div ref={receiptsRef}><ReceiptPicker existing={kept} added={added} onAdded={setAdded} onRemove={(id) => setRemoved([...removed, id])} /></div>}
      {error && <p className="error" role="alert">{error}</p>}
      {!canApprove && <p className="muted small">De uitgave telt mee zodra de penningmeester hem heeft goedgekeurd.</p>}
      <div className="actions">
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => onDone()}>Annuleren</button>
      </div>
    </form>
  )
}

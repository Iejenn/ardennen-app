import type { Expense, ExpenseShare } from './types'

// Alleen goedgekeurde uitgaven tellen mee. Geen status = van voor de penningmeester, dus goed.
export const isApproved = (e: Pick<Expense, 'status'>) => !e.status || e.status === 'approved'

export type Balance = {
  householdId: string
  share: number // eigen deel van de kosten, in centen
  paid: number // voorgeschoten, in centen
  balance: number // + = krijgt nog geld, - = moet nog betalen
}

// Per uitgave: bedrag / totaal aantal delen x eigen delen.
// Pas aan het eind afronden, anders tellen afrondingsverschillen per bon op.
export function balances(expenses: Expense[], shares: ExpenseShare[]): Balance[] {
  const rows = new Map<string, { share: number; paid: number; raw: number }>()
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, { share: 0, paid: 0, raw: 0 })
    return rows.get(id)!
  }
  for (const e of expenses) {
    const own = shares.filter((s) => s.expense_id === e.id)
    const total = own.reduce((sum, s) => sum + Number(s.shares), 0)
    if (!total) continue
    // Terugbetalingen veranderen wel het saldo, maar zijn geen kosten van de reis
    const isCost = e.category !== 'repayment'
    row(e.paid_by).raw += e.amount_cents
    if (isCost) row(e.paid_by).paid += e.amount_cents
    for (const s of own) {
      const part = (e.amount_cents * Number(s.shares)) / total
      row(s.household_id).raw -= part
      if (isCost) row(s.household_id).share += part
    }
  }

  const result = [...rows].map(([householdId, r]) => ({
    householdId, share: Math.round(r.share), paid: r.paid, balance: Math.round(r.raw), rest: r.raw - Math.round(r.raw),
  }))
  // Saldo's moeten samen precies nul zijn; losse centen gaan naar wie het meest is weggerond
  let diff = -result.reduce((sum, r) => sum + r.balance, 0)
  const step = Math.sign(diff)
  for (const r of [...result].sort((a, b) => step * (b.rest - a.rest))) {
    if (!diff) break
    r.balance += step
    diff -= step
  }
  return result.map(({ householdId, share, paid, balance }) => ({ householdId, share, paid, balance }))
}

export type Transfer = { from: string; to: string; cents: number }

// Wie betaalt wie: steeds de grootste schuld aan het grootste tegoed
export function settle(list: Balance[]): Transfer[] {
  const open = list.map((b) => ({ id: b.householdId, left: b.balance }))
  const transfers: Transfer[] = []
  for (;;) {
    open.sort((a, b) => a.left - b.left)
    const debtor = open[0]
    const creditor = open.at(-1)
    if (!debtor || !creditor || debtor.left >= 0 || creditor.left <= 0) return transfers
    const cents = Math.min(-debtor.left, creditor.left)
    transfers.push({ from: debtor.id, to: creditor.id, cents })
    debtor.left += cents
    creditor.left -= cents
  }
}

// "1.234,50", "12,5" of "12.50" -> centen; null als het geen bedrag is
export function parseCents(input: string): number | null {
  let s = input.replace(/[€\s]/g, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  return Math.round(Number(s) * 100)
}

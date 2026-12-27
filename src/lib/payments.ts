import { daysBetween, today } from './format.ts'
import type { House } from './types'

export type Payment = { kind: 'deposit' | 'balance'; label: string; amount: number; due: string | null; paid: boolean }

// Wat er aan de verhuurder betaald moet worden; leeg zolang er niets is ingevuld (of 019 niet gedraaid is)
export function paymentsOf(house: House): Payment[] {
  const list: Payment[] = []
  if (house.deposit_cents) list.push({ kind: 'deposit', label: 'Aanbetaling', amount: house.deposit_cents, due: house.deposit_due ?? null, paid: Boolean(house.deposit_paid) })
  if (house.balance_cents) list.push({ kind: 'balance', label: 'Restbedrag', amount: house.balance_cents, due: house.balance_due ?? null, paid: Boolean(house.balance_paid) })
  return list
}

// Vanaf 30 dagen van tevoren herinneren, en daarna tot het betaald is
export const dueSoon = (house: House, now = today()) => paymentsOf(house).filter((p) => !p.paid && p.due !== null && daysBetween(now, p.due) <= 30)

// De functie slaat alles tegelijk op, dus wat niet verandert gaat ongewijzigd mee
export const paymentArgs = (house: House, changes: Record<string, unknown>) => ({
  p_house_id: house.id,
  p_deposit_cents: house.deposit_cents ?? null, p_deposit_due: house.deposit_due ?? null, p_deposit_paid: Boolean(house.deposit_paid),
  p_balance_cents: house.balance_cents ?? null, p_balance_due: house.balance_due ?? null, p_balance_paid: Boolean(house.balance_paid),
  ...changes,
})

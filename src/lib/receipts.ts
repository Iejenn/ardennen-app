import { shrink, signedLinks } from './photos'
import { rpc, supabase } from './supabase'
import type { Receipt } from './types'

export const MAX_RECEIPTS = 3 // de database bewaakt dit ook

const bucket = () => supabase.storage.from('receipts')
export const receiptPath = (r: Pick<Receipt, 'id' | 'expense_id'>) => `${r.expense_id}/${r.id}.jpg`

// Wat groter dan vakantiefoto's: kleine lettertjes moeten leesbaar blijven
export const prepareReceipt = (file: File) => shrink(file, [[2200, 0.8]]).then((blobs) => blobs?.[0] ?? null)

export async function uploadReceipt(expenseId: string, blob: Blob): Promise<boolean> {
  const receipt = { id: crypto.randomUUID(), expense_id: expenseId }
  const path = receiptPath(receipt)
  const { error } = await bucket().upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) return false
  if ((await rpc('add_receipt', { p_id: receipt.id, p_expense_id: expenseId })).ok) return true
  await bucket().remove([path]) // half gelukt: niets laten slingeren
  return false
}

export async function deleteReceipt(receipt: Receipt): Promise<boolean> {
  if (!(await rpc('delete_receipt', { p_id: receipt.id })).ok) return false
  await removeReceiptFiles([receipt])
  return true
}

// Pas nadat de uitgave of het bonnetje uit de database is: eerder weigert de opslag het
export async function removeReceiptFiles(receipts: Receipt[]): Promise<void> {
  if (receipts.length) await bucket().remove(receipts.map(receiptPath))
}

export const receiptLinks = (receipts: Receipt[]) => signedLinks('receipts', receipts.map(receiptPath))

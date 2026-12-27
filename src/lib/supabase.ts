import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && key)

// Fallback zodat de app niet crasht zonder instellingen; App.tsx toont dan een melding
export const supabase = createClient(url || 'http://localhost', key || 'missing')

// Supabase Auth wil een e-mailadres, wij alleen een gebruikersnaam. Dus maken we
// er intern een nep-adres van; er wordt nooit mail naartoe gestuurd.
export const usernameToEmail = (username: string) => `${username.trim().toLowerCase()}@users.ardennen.app`

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/

const REASONS: Record<string, string> = {
  not_allowed: 'Je hebt hier geen rechten voor.',
  bad_password: 'Je wachtwoord moet minimaal 8 tekens zijn (en niet extreem lang).',
  same_password: 'Dit is het tijdelijke wachtwoord. Kies een ander.',
  wrong_code: 'Deze familiecode klopt niet.',
  already_has_household: 'Je hoort al bij een gezin.',
  invalid_input: 'Controleer de ingevulde gegevens.',
  circular: 'Dat kan niet: dat gezin hoort al bij dit gezin.',
  invalid_dates: 'Deze datums passen niet bij de reis.',
  not_found: 'Dit bestaat niet (meer).',
  already_exists: 'Deze staat al in de lijst.',
  already_approved: 'Deze uitgave is al goedgekeurd. Vraag de penningmeester om hem weg te halen.',
  changed: 'Deze uitgave is net aangepast. Bekijk hem nog een keer.',
  already_taken: 'Iemand anders neemt dit al mee.',
  receipts_full: 'Er kunnen hooguit 3 bonnetjes bij een uitgave.',
  list_full: 'De lijst is vol. Haal eerst iets weg.',
  already_claimed: 'Deze persoon is al gekozen door iemand anders. Vraag de beheerder.',
  already_linked: 'Je hebt al een persoon of gezin gekozen. Vraag de beheerder om dit te wijzigen.',
  no_image: 'Via deze link is geen foto gevonden. Je kunt bij Aanpassen zelf een foto-link plakken.',
  invalid_image: 'Deze foto-link werkt niet. Hij moet met https:// beginnen.',
  has_expenses: 'Dit gezin staat in de kosten van een reis en kan daarom niet weg. Kies “Gaat niet meer mee”.',
  no_person: 'Kies eerst bij Gezinnen wie je bent.',
  login_again: 'Log opnieuw in en probeer het nog een keer.',
  no_photos: 'Er zijn nog te weinig foto\'s.',
  cannot_change_self: 'Je kunt je eigen rol of blokkade niet aanpassen.',
}

export type RpcResult = { ok: boolean; reason?: string; [k: string]: unknown }

export const reasonText = (reason?: string) =>
  (reason && REASONS[reason]) || 'Er ging iets mis, probeer het opnieuw.'

// Lukt overal uitloggen niet (geen verbinding), dan in elk geval op dit toestel. Anders doet de knop niets.
export async function logout() {
  const { error } = await supabase.auth.signOut()
  if (error) await supabase.auth.signOut({ scope: 'local' })
}

// Roept een RPC aan en geeft altijd {ok, reason} terug
export async function rpc(name: string, args: Record<string, unknown> = {}): Promise<RpcResult> {
  const { data, error } = await supabase.rpc(name, args)
  return error ? { ok: false, reason: 'error' } : (data as RpcResult)
}

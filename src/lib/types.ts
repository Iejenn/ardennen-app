// Types die 1-op-1 de databasetabellen volgen (snake_case zoals de kolommen)

export type Role = 'gast' | 'familielid' | 'penningmeester' | 'beheerder'
export const ROLE_LABELS: Record<Role, string> = { gast: 'Gast', familielid: 'Familielid', penningmeester: 'Penningmeester', beheerder: 'Beheerder' }

export type Profile = {
  id: string
  username: string
  display_name: string
  role: Role
  blocked: boolean
  household_id: string | null
  person_id?: string | null // welke persoon dit account is
  must_change_password?: boolean // tijdelijk wachtwoord van de beheerder; bestaat vanaf 015
}

export type Household = { id: string; name: string; pets: number; notes: string | null; parent_id?: string | null } // parent_id: "Hoort bij", bestaat vanaf 012

// shared = gezinskamer, kids = kinderkamer, own = eigen kamer
export type Sleep = 'shared' | 'kids' | 'own'

export type Person = {
  id: string
  household_id: string
  name: string
  is_child: boolean
  sleep: Sleep
  needs_cot: boolean
  active?: boolean // false = gaat niet meer mee; ontbreekt zolang 011 niet gedraaid is
}

export type Facility = { id: string; name: string; position: number }

export type VoteLevel = 'must' | 'nice'
export type Vote = { profile_id: string; facility_id: string; level: VoteLevel }

export type Trip = {
  id: string
  name: string
  destination: string | null
  starts_on: string // 'YYYY-MM-DD'
  ends_on: string
  notes: string | null
  reply_by?: string | null // uiterlijk op deze dag graag reageren
}

export type ParticipationStatus = 'yes' | 'maybe' | 'no'
export type Participation = {
  trip_id: string
  person_id: string
  status: ParticipationStatus
  arrives_on: string | null // null = vanaf het begin
  leaves_on: string | null // null = tot het eind
}

export type House = {
  id: string
  trip_id: string
  name: string
  url: string | null
  bedrooms: number
  bathrooms?: number | null // null = nog niet ingevuld
  sleeps: number
  pets_allowed: boolean
  price: number | null
  notes: string | null
  image_url?: string | null // ontbreekt zolang 006 niet gedraaid is
  chosen: boolean
  added_by: string | null
  // Huisinfo; ontbreekt zolang 013 niet gedraaid is
  address?: string | null
  check_in?: string | null // 'HH:MM:SS'
  check_out?: string | null
  wifi_name?: string | null
  wifi_password?: string | null
  info?: string | null
  nickname?: string | null // ontbreekt zolang 017 niet gedraaid is
  // Betalingen aan de verhuurder; ontbreken zolang 019 niet gedraaid is
  deposit_cents?: number | null
  deposit_due?: string | null
  deposit_paid?: boolean
  balance_cents?: number | null
  balance_due?: string | null
  balance_paid?: boolean
}

export type HouseVote = { house_id: string; profile_id: string }

export type HouseFacility = { house_id: string; facility_id: string }

export type ExpenseCategory = 'house' | 'groceries' | 'activity' | 'other' | 'repayment'
export type Expense = {
  id: string
  trip_id: string
  category: ExpenseCategory
  description: string
  amount_cents: number
  paid_by: string // gezin
  added_by: string | null
  // Ontbreekt zolang 014 niet gedraaid is; dan telt alles mee
  status?: 'pending' | 'approved' | 'rejected'
  review_note?: string | null // waarom afgewezen
  reviewed_by?: string | null
  changed_at?: string
}
export type Receipt = { id: string; expense_id: string; added_by: string | null; created_at: string }
export type ExpenseShare = { expense_id: string; household_id: string; shares: number }

// Gedeelde kamers per reis; wie hier niet in staat volgt de slaapkeuze van zijn gezin
export type Room = { id: string; trip_id: string; double_bed: boolean }
export type RoomMember = { trip_id: string; person_id: string; room_id: string }

// Agenda: eten en activiteiten per dag
export type PlanKind = 'breakfast' | 'lunch' | 'dinner' | 'activity'
export type Plan = {
  id: string
  trip_id: string
  day: string // 'YYYY-MM-DD'
  kind: PlanKind
  title: string
  starts_at: string | null // 'HH:MM:SS'
  household_id: string | null // wie het regelt
  activity_id: string | null // uit de lijst met uitjes
  notes: string | null
}

export type Activity = { id: string; name: string; url: string | null; notes: string | null; added_by: string | null }
export type ActivityLevel = 'nice' | 'want' | 'join'
export type ActivityVote = { trip_id: string; activity_id: string; profile_id: string; level: ActivityLevel }
// pack = wie neemt wat mee, shop = boodschappen
export type ListKind = 'pack' | 'shop'
export type TripItem = {
  id: string
  trip_id: string
  list: ListKind
  name: string
  plan_id: string | null // boodschap voor deze maaltijd
  taken_by: string | null // account dat het meeneemt of in het mandje legde
  done: boolean
  added_by: string | null
}
export type Photo = { id: string; trip_id: string; added_by: string | null; created_at: string }

// Handige link; in_app = binnen onze app tonen. De tabel heet nog games: het begon met alleen spellen.
export type UsefulLink = { id: string; name: string; url: string; notes: string | null; in_app: boolean }

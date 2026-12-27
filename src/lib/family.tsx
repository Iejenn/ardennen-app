import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import LoadingScreen from '../components/LoadingScreen'
import OfflinePage from '../pages/OfflinePage'
import { useAuth } from './auth'
import { today } from './format'
import { isActive } from './members'
import { loadSaved, save as keep } from './saved'
import { reasonText, rpc, supabase, type RpcResult } from './supabase'
import type { Activity, ActivityVote, Expense, ExpenseShare, Facility, House, HouseFacility, HouseVote, Household, Participation, Person, Photo, Plan, Profile, Receipt, Room, RoomMember, Trip, TripItem, Vote, UsefulLink } from './types'

// Alle familiegegevens in één keer. Het gaat om een paar honderd rijen, dus alles
// opnieuw laden na een wijziging is eenvoudiger dan alles apart bijhouden.
type Data = {
  profiles: Profile[]
  households: Household[]
  persons: Person[]
  facilities: Facility[]
  votes: Vote[]
  trips: Trip[]
  participation: Participation[]
  houses: House[]
  houseFacilities: HouseFacility[]
  expenses: Expense[]
  expenseShares: ExpenseShare[]
  rooms: Room[]
  roomMembers: RoomMember[]
  plans: Plan[] | null // null = 008 is nog niet gedraaid
  activities: Activity[] | null
  activityVotes: ActivityVote[]
  photos: Photo[] | null // null = 010 is nog niet gedraaid
  items: TripItem[] | null // null = 013 is nog niet gedraaid
  receipts: Receipt[] | null // null = 018 is nog niet gedraaid
  houseVotes: HouseVote[] | null // null = 019 is nog niet gedraaid
  links: UsefulLink[] | null // null = 016 is nog niet gedraaid
}

type FamilyState = Data & {
  me: Profile
  settled: boolean // false = nog de stand van de vorige keer, het verversen loopt
  isAdmin: boolean
  canApprove: boolean // mag uitgaven goedkeuren: penningmeester, en de beheerder als reserve
  reload: () => Promise<void>
  // Voert een RPC uit en laadt daarna opnieuw; toont zelf de foutmelding
  save: (name: string, args?: Record<string, unknown>) => Promise<RpcResult>
}

const FamilyContext = createContext<FamilyState | null>(null)

async function fetchAll(): Promise<Data | null> {
  const required = Promise.all([
    supabase.from('profiles').select('*').order('display_name'),
    supabase.from('households').select('*').order('name'),
    supabase.from('persons').select('*').order('is_child').order('created_at'),
    supabase.from('facilities').select('*').order('position').order('name'),
    supabase.from('votes').select('*'),
    supabase.from('trips').select('*').order('starts_on'),
    supabase.from('participation').select('*'),
    supabase.from('houses').select('*').order('created_at'),
    supabase.from('house_facilities').select('*'),
    supabase.from('expenses').select('*').order('created_at'),
    supabase.from('expense_shares').select('*'),
  ])
  // Apart: ontbreken deze tabellen nog (004 of 008 niet gedraaid), dan werkt de rest gewoon
  const optional = Promise.all([
    supabase.from('trip_rooms').select('*'),
    supabase.from('trip_room_members').select('*'),
    supabase.from('trip_plans').select('*'),
    supabase.from('activities').select('*').order('name'),
    supabase.from('activity_votes').select('*'),
    supabase.from('trip_photos').select('*').order('created_at'),
    supabase.from('trip_items').select('*').order('created_at'),
    supabase.from('games').select('*').order('name'),
    supabase.from('expense_receipts').select('*').order('created_at'),
    supabase.from('house_votes').select('*'),
  ])
  // Alles is al onderweg, dus dit is één keer wachten in plaats van twee
  const [results, [rooms, members, plans, activities, activityVotes, photos, items, links, receipts, houseVotes]] = await Promise.all([required, optional])
  if (results.some((r) => r.error)) return null
  const [profiles, households, persons, facilities, votes, trips, participation, houses, houseFacilities, expenses, expenseShares] =
    results.map((r) => r.data) as unknown[]
  return { profiles, households, persons, facilities, votes, trips, participation, houses, houseFacilities, expenses, expenseShares, rooms: rooms.data ?? [], roomMembers: members.data ?? [], plans: plans.data, activities: activities.data, activityVotes: activityVotes.data ?? [], photos: photos.data, items: items.data, links: links.data, receipts: receipts.data, houseVotes: houseVotes.data } as Data
}

// Stemmen van wie niet meer meegaat of geen toegang meer heeft, sturen de keuze voor nieuwe reizen niet.
// Je eigen stem zie je altijd.
function withoutFormerVotes(data: Data, meId: string): Data {
  const former = new Set(data.persons.filter((p) => !isActive(p)).map((p) => p.id))
  const gone = new Set(data.profiles.filter((p) => p.id !== meId && (p.blocked || (p.person_id && former.has(p.person_id)))).map((p) => p.id))
  if (!gone.size) return data
  const upcoming = new Set(data.trips.filter((t) => t.ends_on >= today()).map((t) => t.id))
  return {
    ...data,
    votes: data.votes.filter((v) => !gone.has(v.profile_id)),
    houseVotes: data.houseVotes?.filter((v) => !gone.has(v.profile_id)) ?? null,
    activityVotes: data.activityVotes.filter((v) => !gone.has(v.profile_id) || !upcoming.has(v.trip_id)),
  }
}

export function FamilyProvider({ me, children }: { me: Profile; children: ReactNode }) {
  const { refreshProfile } = useAuth()
  const [data, setData] = useState(() => {
    const saved = loadSaved<{ meId: string; data: Data }>('data')
    return saved?.meId === me.id ? saved.data : null
  })
  const [status, setStatus] = useState<'loading' | 'fresh' | 'failed'>('loading')
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const next = await fetchAll()
    setStatus(next ? 'fresh' : 'failed')
    if (!next) return
    const own = withoutFormerVotes(next, me.id)
    setData(own)
    keep('data', { meId: me.id, data: own })
  }, [me.id])

  useEffect(() => {
    void reload()
    // Terug in de app: laat zien wat anderen intussen hebben ingevuld
    const onVisible = () => document.visibilityState === 'visible' && void reload()
    const onOnline = () => void reload() // weer bereik
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [reload])

  const save = useCallback(
    async (name: string, args: Record<string, unknown> = {}) => {
      setError(null)
      const result = await rpc(name, args)
      if (!result.ok) setError(reasonText(result.reason))
      await Promise.all([reload(), refreshProfile()])
      return result
    },
    [reload, refreshProfile],
  )

  const notice = error ?? (status === 'failed' ? 'Geen verbinding. Je ziet de gegevens van de vorige keer.' : null)
  return (
    <>
      {notice && data && (
        <div className="toast" role="alert">
          {notice}
          <button className="btn btn-small" onClick={() => { setError(null); void reload() }}>{error ? 'Oké' : 'Opnieuw'}</button>
        </div>
      )}
      {data ? (
        <FamilyContext.Provider value={{ ...data, me, settled: status !== 'loading', isAdmin: me.role === 'beheerder', canApprove: me.role === 'beheerder' || me.role === 'penningmeester', reload, save }}>
          {children}
        </FamilyContext.Provider>
      ) : (
        status === 'failed' ? <OfflinePage /> : <LoadingScreen />
      )}
    </>
  )
}

export function useFamily(): FamilyState {
  const ctx = useContext(FamilyContext)
  if (!ctx) throw new Error('useFamily moet binnen <FamilyProvider> gebruikt worden')
  return ctx
}

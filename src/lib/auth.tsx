import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { forgetPhotoLinks } from './photos'
import { allowSaving, clearSaved, loadSaved, save } from './saved'
import { supabase } from './supabase'
import type { Profile } from './types'

type AuthState = {
  session: Session | null
  profile: Profile | null | undefined // undefined = nog aan het laden
  loading: boolean
  offline: boolean // profiel ophalen mislukte door de verbinding
  refreshProfile: () => Promise<void>
}

function forget() {
  clearSaved()
  forgetPhotoLinks()
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null | undefined>(() => loadSaved<Profile>('profile') ?? undefined) // vorige keer: meteen beginnen
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const userId = session?.user.id

  const refreshProfile = useCallback(async () => {
    if (!userId) return
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    setOffline(Boolean(error))
    // Even geen internet: houd het profiel dat we al hadden, anders verdwijnt de hele pagina
    if (error) return
    const next = (data as Profile | null) ?? null
    setProfile(next)
    if (next && !next.blocked && !next.must_change_password && next.role !== 'gast') {
      allowSaving()
      save('profile', next)
    } else forget()
  }, [userId])

  useEffect(() => {
    // Vuurt meteen een keer met de opgeslagen sessie, daarna bij in- en uitloggen
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      if (event === 'SIGNED_OUT') forget()
      // Alleen zonder internet mag het bewaarde profiel zonder sessie blijven staan
      setProfile((old) => (next ? old?.id === next.user.id : event !== 'SIGNED_OUT' && !navigator.onLine) ? old : undefined)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    void refreshProfile()
  }, [refreshProfile])

  return <AuthContext.Provider value={{ session, profile, loading, offline, refreshProfile }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth moet binnen <AuthProvider> gebruikt worden')
  return ctx
}

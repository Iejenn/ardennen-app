import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'

type AuthState = {
  session: Session | null
  profile: Profile | null | undefined // undefined = nog aan het laden
  loading: boolean
  offline: boolean // profiel ophalen mislukte door de verbinding
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const userId = session?.user.id

  const refreshProfile = useCallback(async () => {
    if (!userId) return setProfile(undefined)
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    setOffline(Boolean(error))
    // Even geen internet: houd het profiel dat we al hadden, anders verdwijnt de hele pagina
    if (!error) setProfile((data as Profile | null) ?? null)
  }, [userId])

  useEffect(() => {
    // Vuurt meteen een keer met de opgeslagen sessie, daarna bij in- en uitloggen
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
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

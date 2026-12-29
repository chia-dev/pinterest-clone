import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { boardsOf, profileById, savesIn } from './api'
import { supabase } from './supabase'
import type { Profile } from './types'

type Auth = { ready: boolean; userId: string | null; email: string; me: Profile | null; recovering: boolean; doneRecovering: () => void }
const Ctx = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const last = useRef<string | null | undefined>(undefined)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      const id = next?.user.id ?? null
      // Never show one person's cached boards or notifications to the next
      if (last.current !== undefined && last.current !== id) client.clear()
      last.current = id
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(next)
      setReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [client])

  const userId = session?.user.id ?? null
  const { data: me } = useQuery({ queryKey: ['me', userId], queryFn: () => profileById(userId!), enabled: !!userId })

  return (
    <Ctx value={{ ready, userId, email: session?.user.email ?? '', me: (userId && me) || null, recovering, doneRecovering: () => setRecovering(false) }}>
      {children}
    </Ctx>
  )
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth needs AuthProvider')
  return v
}

export function useMyBoards() {
  const { userId } = useAuth()
  return useQuery({ queryKey: ['boards', userId], queryFn: () => boardsOf(userId!), enabled: !!userId })
}

/** pin id -> ids of my boards that hold it */
export function useMySaves() {
  const { userId } = useAuth()
  const { data: boards } = useMyBoards()
  const ids = boards?.map((b) => b.id).sort() ?? []
  return useQuery({
    queryKey: ['saves', userId, ids],
    enabled: !!userId && !!boards,
    queryFn: async () => {
      const map = new Map<string, string[]>()
      for (const r of await savesIn(ids)) map.set(r.pin_id, [...(map.get(r.pin_id) ?? []), r.board_id])
      return map
    },
  })
}

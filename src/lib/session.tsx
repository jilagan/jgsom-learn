import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { sb } from './supabase'

export type Person = { id: string; email: string; full_name: string; job_title: string | null; org_id: string | null; is_admin: boolean; consent_at: string | null }
type Ctx = {
  session: Session | null
  me: Person | null
  loading: boolean
  isAdmin: boolean
  isManager: boolean
  enrolled: number
  staffRoles: { center: string; role: string }[]
  needsMfa: boolean
  hasMfa: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}
const C = createContext<Ctx>(null as any)
export const useSession = () => useContext(C)

const IDLE_MS = 60 * 60 * 1000

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Person | null>(null)
  const [loading, setLoading] = useState(true)
  const [isAdmin, setAdmin] = useState(false)
  const [isManager, setManager] = useState(false)
  const [enrolled, setEnrolled] = useState(0)
  const [staffRoles, setStaffRoles] = useState<{ center: string; role: string }[]>([])
  const [needsMfa, setNeedsMfa] = useState(false)
  const [hasMfa, setHasMfa] = useState(false)
  const lastActive = useRef(Date.now())

  const load = useCallback(async (s: Session | null) => {
    setSession(s)
    if (!s) { setMe(null); setAdmin(false); setManager(false); setNeedsMfa(false); setLoading(false); return }
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    setHasMfa(aal?.nextLevel === 'aal2')
    setNeedsMfa(aal?.nextLevel === 'aal2' && aal?.currentLevel !== 'aal2')
    const { data: pid } = await sb.rpc('lms_link_me')
    if (pid) {
      const { data: p } = await sb.from('lms_people').select('id,email,full_name,job_title,org_id,is_admin,consent_at').eq('id', pid).single()
      setMe(p as Person)
      const [a, m, e, st] = await Promise.all([
        sb.rpc('lms_is_admin'), sb.rpc('lms_is_any_manager'),
        sb.from('lms_enrollments').select('cohort_id', { count: 'exact', head: true }).eq('person_id', pid).neq('status', 'withdrawn'),
        sb.from('lms_center_staff').select('role, lms_centers(name)').eq('person_id', pid),
      ])
      setAdmin(a.data === true); setManager(m.data === true); setEnrolled(e.count ?? 0)
      setStaffRoles((st.data ?? []).map((r: any) => ({ center: r.lms_centers?.name ?? '', role: r.role })))
    } else { setMe(null); setAdmin(false); setManager(false) }
    setLoading(false)
  }, [])

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => load(data.session))
    const { data: sub } = sb.auth.onAuthStateChange((ev, s) => {
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'MFA_CHALLENGE_VERIFIED' || ev === 'USER_UPDATED') setTimeout(() => load(s), 0)
      else setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [load])

  // sign out after an hour without activity
  useEffect(() => {
    const touch = () => { lastActive.current = Date.now() }
    const evs = ['pointerdown', 'keydown', 'scroll']
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const t = setInterval(() => {
      if (session && Date.now() - lastActive.current > IDLE_MS) sb.auth.signOut()
    }, 60_000)
    return () => { evs.forEach((e) => window.removeEventListener(e, touch)); clearInterval(t) }
  }, [session])

  const value: Ctx = {
    session, me, loading, isAdmin, isManager, enrolled, staffRoles, needsMfa, hasMfa,
    refresh: async () => { const { data } = await sb.auth.getSession(); await load(data.session) },
    signOut: async () => { await sb.auth.signOut() },
  }
  return <C.Provider value={value}>{children}</C.Provider>
}

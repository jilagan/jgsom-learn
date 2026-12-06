import { useEffect, useState } from 'react'
import { NavLink, Link } from 'react-router-dom'
import { mdToHtml, initials } from '../lib/util'
import { useSession } from '../lib/session'

export function useAsync<T>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    setLoading(true)
    fn().then((d) => { if (live) { setData(d); setError(null) } })
      .catch((e) => { if (live) setError(e?.message ?? String(e)) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData }
}

export function Markdown({ md }: { md?: string | null }) {
  if (!md) return null
  return <div className="prose" dangerouslySetInnerHTML={{ __html: mdToHtml(md) }} />
}

export const Loading = () => <div className="spin">Loading…</div>
export const ErrorBox = ({ error }: { error?: string | null }) => (error ? <div className="err" role="alert">{error}</div> : null)
export const Empty = ({ children }: { children: React.ReactNode }) => <div className="empty">{children}</div>

export function Shell({ children, brand, orgName }: { children: React.ReactNode; brand?: string | null; orgName?: string | null }) {
  const { me, isManager, enrolled, signOut } = useSession()
  useEffect(() => {
    document.documentElement.style.setProperty('--brand', brand || '#003a70')
  }, [brand])
  return (
    <>
      <header className="topbar">
        <div className="topbar-in">
          <Link to={isManager && !enrolled ? "/admin" : "/"} className="wordmark">
            <b>JGSOM Executive Learning</b>
            <span>{orgName || 'Ateneo de Manila University'}</span>
          </Link>
          <nav className="nav">
            {isManager && <NavLink to="/admin">Administration</NavLink>}
            {(!isManager || enrolled > 0) && <NavLink to="/" end>{isManager ? 'My cohorts' : 'My programs'}</NavLink>}
            <NavLink to="/account">Account</NavLink>
          </nav>
          {me && (
            <div className="who">
              <span>{me.full_name || me.email}</span>
              <span className="avatar" aria-hidden>{initials(me.full_name || me.email)}</span>
              <button className="btn link" onClick={signOut}>Sign out</button>
            </div>
          )}
        </div>
      </header>
      <main>{children}</main>
    </>
  )
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="f">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div>
      <div className="bar" aria-label={`${pct}% complete`}><i style={{ width: `${pct}%` }} /></div>
      <small>{done} of {total} required items complete</small>
    </div>
  )
}

export function Check({ on }: { on: boolean }) {
  return <span className={'check' + (on ? ' on' : '')} aria-label={on ? 'Complete' : 'Not complete'} />
}

export function StatusBadge({ status }: { status: string }) {
  const cls = status === 'active' ? 'ok' : status === 'draft' ? 'warn' : status === 'archived' || status === 'withdrawn' ? 'bad' : ''
  return <span className={'badge ' + cls}>{status}</span>
}

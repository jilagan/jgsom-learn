import { useState } from 'react'
import { sb, must } from '../lib/supabase'
import { useSession } from '../lib/session'
import { useAsync, ErrorBox, Field, Loading } from '../components/ui'
import { useCohort, requiredItems } from './Cohort'
import { fmtDate } from '../lib/util'

export function Account() {
  const { me, refresh, isManager } = useSession()
  const [name, setName] = useState(me?.full_name ?? '')
  const [title, setTitle] = useState(me?.job_title ?? '')
  const [msg, setMsg] = useState<string | null>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    await sb.from('lms_people').update({ full_name: name.trim(), job_title: title.trim() || null }).eq('id', me!.id)
    setMsg('Saved.'); refresh()
  }
  return (
    <div className="wrap narrow stack">
      <h1>Account</h1>
      <form className="panel" onSubmit={save}>
        <div className="panel-h"><h3>Profile</h3></div>
        <div className="panel-b">
          {msg && <div className="ok-note">{msg}</div>}
          <Field label="Email"><input value={me?.email ?? ''} disabled /></Field>
          <Field label="Full name (shown on certificates)"><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Position"><input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <button className="btn">Save</button>
        </div>
      </form>
      <Mfa recommended={isManager} />
    </div>
  )
}

function Mfa({ recommended }: { recommended: boolean }) {
  const { refresh } = useSession()
  const { data: factors, reload } = useAsync(async () => (await sb.auth.mfa.listFactors()).data?.totp ?? [], [])
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const verified = (factors ?? []).filter((f: any) => f.status === 'verified')
  async function start() {
    setErr(null)
    for (const f of (factors ?? []).filter((f: any) => f.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator ' + new Date().toISOString().slice(0, 10) })
    if (error) return setErr(error.message)
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
  }
  async function confirmCode(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enroll!.id, code })
    if (error) return setErr('Wrong code. Try the current one in your app.')
    setEnroll(null); setCode(''); reload(); refresh()
  }
  async function remove(id: string) {
    if (!confirm('Turn off two-step verification?')) return
    const { error } = await sb.auth.mfa.unenroll({ factorId: id })
    if (error) setErr(error.message); else { reload(); refresh() }
  }
  return (
    <div className="panel">
      <div className="panel-h"><h3>Two-step verification</h3>{verified.length ? <span className="badge ok">on</span> : <span className="badge">off</span>}</div>
      <div className="panel-b">
        <ErrorBox error={err} />
        {recommended && !verified.length && <div className="note">You manage programs or people. Turn this on to protect learner records.</div>}
        {verified.map((f: any) => (
          <div key={f.id} className="actions" style={{ justifyContent: 'space-between' }}>
            <span>{f.friendly_name || 'Authenticator app'}</span>
            <button className="btn danger small" onClick={() => remove(f.id)}>Turn off</button>
          </div>
        ))}
        {!verified.length && !enroll && <button className="btn secondary" onClick={start}>Set up with an authenticator app</button>}
        {enroll && (
          <form onSubmit={confirmCode}>
            <p>Scan this with Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6-digit code.</p>
            <img src={enroll.qr} alt="QR code for authenticator app" width={180} height={180} style={{ background: '#fff', border: '1px solid var(--line)' }} />
            <p className="muted" style={{ fontSize: 13 }}>Or enter this key: <code>{enroll.secret}</code></p>
            <Field label="Code"><input className="code-input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
            <button className="btn" disabled={code.length !== 6}>Turn on</button>
          </form>
        )}
      </div>
    </div>
  )
}

export function Certificate() {
  const { d } = useCohort()
  const { me } = useSession()
  const { data, loading } = useAsync(async () => {
    const p: any[] = await must(sb.from('lms_progress').select('item_id,completed_at').eq('cohort_id', d.cohort.id).eq('person_id', me!.id))
    return p
  }, [d.cohort.id])
  if (loading) return <Loading />
  const req = requiredItems(d)
  const done = (data ?? []).filter((p) => req.some((r: any) => r.id === p.item_id))
  if (d.role !== 'learner' || done.length < req.length || !req.length) return <div className="panel"><div className="panel-b">The certificate is available once all required items are complete ({done.length} of {req.length}).</div></div>
  const last = done.map((p) => p.completed_at).sort().pop()
  const serial = `${d.program.code || 'JGSOM'}-${d.cohort.id.slice(0, 4)}-${me!.id.slice(0, 8)}`.toUpperCase()
  return (
    <div>
      <div className="actions noprint" style={{ marginBottom: 16 }}><button className="btn" onClick={() => window.print()}>Print or save as PDF</button></div>
      <div className="cert">
        <div className="eyebrow">Ateneo de Manila University · John Gokongwei School of Management</div>
        <h1>Certificate of Completion</h1>
        <p>This certifies that</p>
        <div className="name">{me!.full_name}</div>
        <p>has completed the program</p>
        <h2 style={{ fontSize: '1.4rem', margin: '6px 0 4px' }}>{d.program.title}</h2>
        <p className="muted">{d.cohort.name}{d.org ? ` · ${d.org.name}` : ''}</p>
        <p style={{ marginTop: 28 }}>Completed {fmtDate(last)}</p>
        <p className="muted" style={{ fontSize: 12, marginTop: 36 }}>Certificate no. {serial}</p>
      </div>
    </div>
  )
}

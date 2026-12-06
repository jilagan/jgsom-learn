import { useEffect, useState } from 'react'
import { sb, SUPABASE_URL } from '../lib/supabase'
import { useSession } from '../lib/session'
import { ErrorBox, Field } from '../components/ui'

export function Login() {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function requestCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/lms-auth`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Could not send the code. Try again.')
      setStep('code')
    } catch (err: any) { setError(err.message) } finally { setBusy(false) }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.replace(/\D/g, ''), type: 'email' })
    setBusy(false)
    if (error) setError('That code is wrong or has expired. Request a new one.')
  }

  return (
    <div className="center-box">
      <div className="login">
        <div style={{ marginBottom: 18 }}>
          <div className="eyebrow">John Gokongwei School of Management</div>
          <h1 style={{ margin: 0 }}>JGSOM Executive Learning</h1>
        </div>
        <div className="panel">
          <div className="panel-b">
            <ErrorBox error={error} />
            {step === 'email' ? (
              <form onSubmit={requestCode}>
                <Field label="Work email">
                  <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
                </Field>
                <button className="btn" disabled={busy} style={{ width: '100%', justifyContent: 'center' }}>{busy ? 'Sending…' : 'Send sign-in code'}</button>
                <p className="muted" style={{ fontSize: 13, marginTop: 14, marginBottom: 0 }}>
                  Access is by invitation. Use the email address registered with the program office.
                </p>
              </form>
            ) : (
              <form onSubmit={verify}>
                <p style={{ fontSize: 14 }}>If <b>{email}</b> is registered, a sign-in code is on its way. Check your inbox and spam folder.</p>
                <Field label="Sign-in code">
                  <input className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={10} required
                    value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
                </Field>
                <button className="btn" disabled={busy || code.length < 6} style={{ width: '100%', justifyContent: 'center' }}>{busy ? 'Checking…' : 'Sign in'}</button>
                <div className="actions" style={{ marginTop: 12, justifyContent: 'space-between' }}>
                  <button type="button" className="btn link" onClick={() => { setStep('email'); setCode('') }}>Use a different email</button>
                  <button type="button" className="btn link" onClick={requestCode as any} disabled={busy}>Send again</button>
                </div>
              </form>
            )}
          </div>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 16 }}>Ateneo de Manila University · Personal data is processed under the Data Privacy Act of 2012.</p>
      </div>
    </div>
  )
}

export function MfaChallenge() {
  const { refresh, signOut } = useSession()
  const [factorId, setFactorId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    sb.auth.mfa.listFactors().then(({ data }) => setFactorId(data?.totp?.[0]?.id ?? null))
  }, [])
  async function go(e: React.FormEvent) {
    e.preventDefault()
    if (!factorId) return
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code })
    if (error) setError('Wrong code. Use the current code from your authenticator app.')
    else await refresh()
  }
  return (
    <div className="center-box">
      <form className="login panel" onSubmit={go}>
        <div className="panel-b">
          <h2>Two-step verification</h2>
          <ErrorBox error={error} />
          <Field label="6-digit code from your authenticator app">
            <input className="code-input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
          </Field>
          <div className="actions">
            <button className="btn" disabled={code.length !== 6}>Verify</button>
            <button type="button" className="btn secondary" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </form>
    </div>
  )
}

export function NoAccess() {
  const { session, signOut } = useSession()
  return (
    <div className="center-box">
      <div className="login panel"><div className="panel-b">
        <h2>No program access</h2>
        <p>{session?.user.email} is not registered for any JGSOM Executive Learning program. Contact your program coordinator.</p>
        <button className="btn secondary" onClick={signOut}>Sign out</button>
      </div></div>
    </div>
  )
}

export function Consent() {
  const { me, refresh, signOut, isAdmin, isManager, staffRoles, enrolled, hasMfa } = useSession()
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(me?.full_name ?? '')
  const [title, setTitle] = useState(me?.job_title ?? '')
  const staff = isAdmin || staffRoles.length > 0
  async function agree(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    await sb.from('lms_people').update({ consent_at: new Date().toISOString(), full_name: name.trim(), job_title: title.trim() || null }).eq('id', me!.id)
    await refresh()
  }
  const roleLines = [
    ...(isAdmin ? ['Platform administrator: all centers, programs, clients and people'] : []),
    ...staffRoles.map((r) => `${r.role === 'manager' ? 'Manager' : 'Facilitator'}, ${r.center}`),
    ...(enrolled ? [`Enrolled in ${enrolled} cohort${enrolled === 1 ? '' : 's'}`] : []),
  ]
  return (
    <div className="center-box">
      <form className="panel" style={{ maxWidth: 620 }} onSubmit={agree}>
        <div className="panel-h"><h2>{staff ? 'Staff access' : 'Before you start'}</h2></div>
        <div className="panel-b">
          {staff && (
            <>
              <p>This account has staff access. It is not enrolled as a learner.</p>
              <ul style={{ marginTop: 0 }}>{roleLines.map((l) => <li key={l}>{l}</li>)}</ul>
            </>
          )}
          <div className="row">
            <Field label={staff ? 'Full name' : 'Full name (as it should appear on certificates)'}><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Position"><input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          </div>
          {staff ? (
            <>
              <h3>Handling learner data</h3>
              <div className="prose" style={{ fontSize: 14 }}>
                <p>You can see the names, emails, positions, submissions, discussion posts, attendance and grades of learners in the programs you {isManager ? 'manage or teach' : 'teach'}. Use them only to deliver and administer those programs, and do not copy them outside this platform except for reports the client has agreed to receive.</p>
                <p>Data is processed under the Data Privacy Act of 2012. Report any incident to the Ateneo University Data Protection Office at alert.udpo@ateneo.edu.</p>
                {!hasMfa && <p>Turn on two-step verification under Account after you continue.</p>}
              </div>
            </>
          ) : (
            <>
              <h3>Privacy notice</h3>
              <div className="prose" style={{ fontSize: 14 }}>
                <p>The John Gokongwei School of Management (JGSOM), Ateneo de Manila University, processes your name, work email, position, organization, course activity, submissions, discussion posts, attendance and grades to deliver this program, assess your work and issue certificates.</p>
                <p>Your program facilitators and the program managers of the delivering center can see this information. Designated coordinators of your organization can see your enrollment, progress, attendance and grades for programs your organization sponsors. Other participants in your cohort can see your name, position and discussion posts.</p>
                <p>Records are kept under the University's records retention policy. You may ask for access, correction or deletion by writing to the Ateneo University Data Protection Office at info.udpo@ateneo.edu.</p>
              </div>
            </>
          )}
          <div className="actions" style={{ marginTop: 14 }}>
            <button className="btn" disabled={busy || !name.trim()}>{staff ? 'Continue' : 'I have read this notice and agree'}</button>
            <button type="button" className="btn secondary" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </form>
    </div>
  )
}

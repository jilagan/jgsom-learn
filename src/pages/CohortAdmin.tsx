import { useState } from 'react'
import { sb, must } from '../lib/supabase'
import { useAsync, ErrorBox, Empty, Field, StatusBadge } from '../components/ui'
import { useCohort } from './Cohort'
import { toLocalInput, fromLocalInput, KIND_LABEL } from '../lib/util'

export function ScheduleTab() {
  const { d, reload } = useCohort()
  const [rows, setRows] = useState<Record<string, any>>(() =>
    Object.fromEntries(d.items.map((i: any) => [i.id, { ...(d.schedule[i.id] ?? {}), cohort_id: d.cohort.id, item_id: i.id }])))
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const set = (id: string, k: string, v: any) => setRows((r) => ({ ...r, [id]: { ...r[id], [k]: v } }))
  async function save() {
    setErr(null); setMsg(null)
    try {
      const payload = Object.values(rows).map((r: any) => ({
        cohort_id: r.cohort_id, item_id: r.item_id, starts_at: r.starts_at || null, ends_at: r.ends_at || null, due_at: r.due_at || null,
        meeting_url: r.meeting_url?.trim() || null, location: r.location?.trim() || null, hidden: !!r.hidden,
      }))
      await must(sb.from('lms_cohort_items').upsert(payload))
      setMsg('Schedule saved.'); reload()
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <div className="panel">
      <div className="panel-h">
        <h3>Dates, links and visibility for this cohort</h3>
        <button className="btn" onClick={save}>Save schedule</button>
      </div>
      <div className="panel-b" style={{ paddingBottom: 0 }}>
        <ErrorBox error={err} />{msg && <div className="ok-note">{msg}</div>}
        <p className="muted" style={{ fontSize: 13 }}>Times are Philippine time. Meeting links must start with https://.</p>
      </div>
      <div className="scroll-x">
        <table className="t">
          <thead><tr><th>Item</th><th>Start / due</th><th>End</th><th>Meeting link</th><th>Venue</th><th>Hide</th></tr></thead>
          <tbody>
            {d.modules.map((m: any) => d.items.filter((i: any) => i.module_id === m.id).map((i: any) => {
              const r = rows[i.id] ?? {}
              const isSession = i.kind === 'live_session'
              const dueKind = ['quiz', 'assignment', 'discussion'].includes(i.kind)
              return (
                <tr key={i.id}>
                  <td style={{ minWidth: 220 }}>{i.title}<br /><small>{m.title} · {KIND_LABEL[i.kind]}</small></td>
                  <td>{isSession
                    ? <input type="datetime-local" value={toLocalInput(r.starts_at)} onChange={(e) => set(i.id, 'starts_at', fromLocalInput(e.target.value))} />
                    : dueKind ? <input type="datetime-local" value={toLocalInput(r.due_at)} onChange={(e) => set(i.id, 'due_at', fromLocalInput(e.target.value))} /> : null}</td>
                  <td>{isSession && <input type="datetime-local" value={toLocalInput(r.ends_at)} onChange={(e) => set(i.id, 'ends_at', fromLocalInput(e.target.value))} />}</td>
                  <td>{isSession && <input placeholder="https://" value={r.meeting_url ?? ''} onChange={(e) => set(i.id, 'meeting_url', e.target.value)} />}</td>
                  <td>{isSession && <input value={r.location ?? ''} onChange={(e) => set(i.id, 'location', e.target.value)} />}</td>
                  <td><input type="checkbox" checked={!!r.hidden} onChange={(e) => set(i.id, 'hidden', e.target.checked)} /></td>
                </tr>
              )
            }))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function EnrollmentTab() {
  const { d, reload: reloadCohort } = useCohort()
  const c = d.cohort
  const { data, error, reload } = useAsync(() => must(sb.from('lms_enrollments').select('person_id,role,status,group_name,enrolled_at,lms_people(full_name,email,job_title,user_id)').eq('cohort_id', c.id)), [c.id])
  const [form, setForm] = useState({ name: c.name, starts_on: c.starts_on ?? '', ends_on: c.ends_on ?? '', status: c.status })
  const [paste, setPaste] = useState('')
  const [defRole, setDefRole] = useState('learner')
  const [notify, setNotify] = useState(true)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function saveCohort(e: React.FormEvent) {
    e.preventDefault(); setErr(null); setMsg(null)
    try {
      await must(sb.from('lms_cohorts').update({ name: form.name, starts_on: form.starts_on || null, ends_on: form.ends_on || null, status: form.status }).eq('id', c.id))
      setMsg('Cohort saved.'); reloadCohort()
    } catch (e: any) { setErr(e.message) }
  }

  async function addPeople(e: React.FormEvent) {
    e.preventDefault(); setErr(null); setMsg(null); setBusy(true)
    try {
      const lines = paste.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      const parsed = lines.map((l) => {
        const [email, full_name = '', role = defRole, group_name = '', job_title = ''] = l.split(/\t|,/).map((x) => x.trim())
        return { email: email.toLowerCase(), full_name, role: ['learner', 'facilitator', 'observer'].includes(role.toLowerCase()) ? role.toLowerCase() : defRole, group_name, job_title }
      })
      const bad = parsed.filter((p) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email))
      if (bad.length) throw new Error(`Not valid email addresses: ${bad.map((b) => b.email || '(blank)').join(', ')}`)
      const emails = [...new Set(parsed.map((p) => p.email))]
      const existing: any[] = await must(sb.from('lms_people').select('id,email').in('email', emails))
      const missing = parsed.filter((p, k) => !existing.some((x) => x.email === p.email) && parsed.findIndex((q) => q.email === p.email) === k)
      if (missing.length) {
        const ins: any[] = await must(sb.from('lms_people').insert(missing.map((p) => ({ email: p.email, full_name: p.full_name, job_title: p.job_title || null, org_id: c.org_id }))).select('id,email'))
        existing.push(...ins)
      }
      const enr = parsed.map((p) => ({ cohort_id: c.id, person_id: existing.find((x) => x.email === p.email)!.id, role: p.role, group_name: p.group_name || null, status: 'active' }))
      const uniq = Object.values(Object.fromEntries(enr.map((x) => [x.person_id, x])))
      await must(sb.from('lms_enrollments').upsert(uniq))
      let note = `Added ${uniq.length} people.`
      if (notify) {
        if (c.status === 'draft') note += ' No emails sent because the cohort is still a draft. Send them after you activate it.'
        else {
          const { data: r, error } = await sb.functions.invoke('lms-notify', { body: { type: 'enrollment', cohort_id: c.id, person_ids: uniq.map((u: any) => u.person_id) } })
          note += error ? ' Emails could not be sent.' : ` Emailed ${r.sent}.${r.failed?.length ? ` Failed: ${r.failed.join(', ')}` : ''}`
        }
      }
      setMsg(note); setPaste(''); reload()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  async function update(pid: string, patch: any) {
    setErr(null)
    try { await must(sb.from('lms_enrollments').update(patch).eq('cohort_id', c.id).eq('person_id', pid)); reload() } catch (e: any) { setErr(e.message) }
  }
  async function remove(pid: string, name: string) {
    if (!confirm(`Remove ${name} from this cohort? Their progress, submissions and posts in this cohort stay on record. To keep them listed, set status to withdrawn instead.`)) return
    try { await must(sb.from('lms_enrollments').delete().eq('cohort_id', c.id).eq('person_id', pid)); reload() } catch (e: any) { setErr(e.message) }
  }
  async function resend() {
    setBusy(true); setErr(null)
    const { data: r, error } = await sb.functions.invoke('lms-notify', { body: { type: 'enrollment', cohort_id: c.id } })
    setBusy(false)
    if (error) setErr('Emails could not be sent.'); else setMsg(`Enrollment email sent to ${r.sent} people.`)
  }

  return (
    <div className="stack">
      <ErrorBox error={err || error} />{msg && <div className="ok-note">{msg}</div>}
      <div className="grid2">
        <div className="panel">
          <div className="panel-h">
            <h3>Enrolled ({data?.length ?? 0})</h3>
            <button className="btn secondary small" disabled={busy || c.status === 'draft'} onClick={resend} title={c.status === 'draft' ? 'Activate the cohort first' : ''}>Email everyone sign-in instructions</button>
          </div>
          <div className="scroll-x">
            <table className="t">
              <thead><tr><th>Name</th><th>Role</th><th>Group</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {(data ?? []).sort((a: any, b: any) => (a.lms_people?.full_name ?? '').localeCompare(b.lms_people?.full_name ?? '')).map((r: any) => (
                  <tr key={r.person_id}>
                    <td>{r.lms_people?.full_name || '—'}<br /><small>{r.lms_people?.email}{r.lms_people?.user_id ? '' : ' · not signed in yet'}</small></td>
                    <td><select value={r.role} onChange={(e) => update(r.person_id, { role: e.target.value })}><option>learner</option><option>facilitator</option><option>observer</option></select></td>
                    <td><input defaultValue={r.group_name ?? ''} onBlur={(e) => e.target.value !== (r.group_name ?? '') && update(r.person_id, { group_name: e.target.value || null })} style={{ width: 110 }} /></td>
                    <td><select value={r.status} onChange={(e) => update(r.person_id, { status: e.target.value })}><option>active</option><option>completed</option><option>withdrawn</option></select></td>
                    <td><button className="btn danger small" onClick={() => remove(r.person_id, r.lms_people?.full_name || r.lms_people?.email)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data?.length && <Empty>Nobody enrolled yet.</Empty>}
          </div>
        </div>
        <div className="stack">
          <form className="panel" onSubmit={saveCohort}>
            <div className="panel-h"><h3>Cohort</h3><StatusBadge status={c.status} /></div>
            <div className="panel-b">
              <Field label="Name"><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <div className="row">
                <Field label="Starts"><input type="date" value={form.starts_on} onChange={(e) => setForm({ ...form, starts_on: e.target.value })} /></Field>
                <Field label="Ends"><input type="date" value={form.ends_on} onChange={(e) => setForm({ ...form, ends_on: e.target.value })} /></Field>
              </div>
              <Field label="Status" hint="Learners and observers see the cohort only when it is active or completed.">
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="draft">draft</option><option value="active">active</option><option value="completed">completed</option><option value="archived">archived</option>
                </select>
              </Field>
              <button className="btn">Save</button>
            </div>
          </form>
          <form className="panel" onSubmit={addPeople}>
            <div className="panel-h"><h3>Add people</h3></div>
            <div className="panel-b">
              <Field label="One person per line" hint="email, full name, role, group, position. Only email is required. Paste straight from Excel works too.">
                <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'juan.delacruz@company.com, Juan dela Cruz, learner, Group A, Assistant Manager\nhr.lead@company.com, Maria Santos, observer'} />
              </Field>
              <div className="row">
                <Field label="Default role"><select value={defRole} onChange={(e) => setDefRole(e.target.value)}><option>learner</option><option>facilitator</option><option>observer</option></select></Field>
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginBottom: 14 }}>
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email them sign-in instructions
              </label>
              <button className="btn" disabled={busy || !paste.trim()}>{busy ? 'Adding…' : 'Add to cohort'}</button>
              <p className="muted" style={{ fontSize: 12.5, marginTop: 12, marginBottom: 0 }}>Observers are client coordinators (for example HR). They see progress, attendance and grades but not submission files.</p>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

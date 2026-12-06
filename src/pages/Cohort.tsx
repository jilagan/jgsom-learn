import { createContext, useContext, useState } from 'react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { sb, must } from '../lib/supabase'
import { useSession } from '../lib/session'
import { useAsync, Loading, ErrorBox, Empty, Markdown, Progress, Check, StatusBadge, Shell, Field } from '../components/ui'
import { fmtDate, fmtDateTime, KIND_LABEL, downloadCsv } from '../lib/util'

export type CohortData = Awaited<ReturnType<typeof loadCohort>>
const Ctx = createContext<{ d: CohortData; reload: () => void }>(null as any)
export const useCohort = () => useContext(Ctx)

async function loadCohort(cid: string, meId: string) {
  const cohort: any = await must(sb.from('lms_cohorts').select('*, lms_programs(*), lms_orgs(name,short_name,brand_color)').eq('id', cid).single())
  const [modules, items, sched, progress, roleRes, teachRes, repRes, manRes]: any[] = await Promise.all([
    must(sb.from('lms_modules').select('*').eq('program_id', cohort.program_id).order('position')),
    must(sb.from('lms_items').select('*').eq('program_id', cohort.program_id).order('position')),
    must(sb.from('lms_cohort_items').select('*').eq('cohort_id', cid)),
    must(sb.from('lms_progress').select('item_id').eq('cohort_id', cid).eq('person_id', meId)),
    sb.rpc('lms_cohort_role', { c: cid }),
    sb.rpc('lms_teaches', { c: cid }),
    sb.rpc('lms_sees_reports', { c: cid }),
    sb.rpc('lms_manages_program', { pid: cohort.program_id }),
  ])
  const schedule: Record<string, any> = Object.fromEntries(sched.map((s: any) => [s.item_id, s]))
  const teaches = teachRes.data === true
  const visibleItems = items.filter((i: any) => teaches || (i.published && !schedule[i.id]?.hidden))
  return {
    cohort, program: cohort.lms_programs, org: cohort.lms_orgs, modules, items: visibleItems, schedule,
    done: new Set<string>(progress.map((p: any) => p.item_id)),
    role: (roleRes.data as string | null) ?? (teaches ? 'facilitator' : null),
    teaches, seesReports: repRes.data === true, manages: manRes.data === true,
  }
}

export function CohortLayout() {
  const { cid } = useParams()
  const { me } = useSession()
  const { data, error, loading, reload } = useAsync(() => loadCohort(cid!, me!.id), [cid, me?.id])
  if (loading && !data) return <Shell><Loading /></Shell>
  if (error || !data) return <Shell><div className="wrap"><ErrorBox error={error || 'Not found'} /></div></Shell>
  const d = data
  const learner = d.role === 'learner'
  return (
    <Shell brand={d.org?.brand_color} orgName={d.org?.name}>
      <Ctx.Provider value={{ d, reload }}>
        <div className="wrap">
          <div className="crumbs"><Link to="/">My programs</Link> / {d.cohort.name}</div>
          <div className="pagehead">
            <div>
              <div className="eyebrow">{d.program.code} · {d.org?.short_name}</div>
              <h1>{d.program.title}</h1>
            </div>
            <div className="meta">
              <span>{d.cohort.name}</span>
              {d.cohort.starts_on && <span>{fmtDate(d.cohort.starts_on)} – {fmtDate(d.cohort.ends_on)}</span>}
              <StatusBadge status={d.cohort.status} />
            </div>
          </div>
          <nav className="tabs">
            <NavLink to="" end>Course</NavLink>
            <NavLink to="announcements">Announcements</NavLink>
            <NavLink to="people">People</NavLink>
            {learner && <NavLink to="grades">My grades</NavLink>}
            {d.seesReports && <NavLink to="gradebook">Gradebook</NavLink>}
            {d.teaches && <NavLink to="schedule">Schedule</NavLink>}
            {d.manages && <NavLink to="enrollment">Enrollment</NavLink>}
          </nav>
          <Outlet />
        </div>
      </Ctx.Provider>
    </Shell>
  )
}

export function requiredItems(d: CohortData) {
  return d.items.filter((i: any) => i.required && i.published)
}

export function CourseTab() {
  const { d } = useCohort()
  const req = requiredItems(d)
  const done = req.filter((i: any) => d.done.has(i.id)).length
  const upcoming = d.items
    .filter((i: any) => d.schedule[i.id]?.starts_at || d.schedule[i.id]?.due_at)
    .map((i: any) => ({ i, at: d.schedule[i.id].starts_at || d.schedule[i.id].due_at }))
    .filter((x: any) => new Date(x.at).getTime() > Date.now() - 86400000)
    .sort((a: any, b: any) => a.at.localeCompare(b.at)).slice(0, 6)
  return (
    <div className="grid2">
      <div className="panel">
        {d.modules.map((m: any) => {
          const its = d.items.filter((i: any) => i.module_id === m.id)
          if (!its.length && !d.teaches) return null
          return (
            <div className="module" key={m.id}>
              <div className="module-h">
                <h3>{m.title}</h3>
                {m.summary_md && <small>{m.summary_md}</small>}
              </div>
              {its.map((i: any) => {
                const s = d.schedule[i.id]
                return (
                  <Link key={i.id} to={`i/${i.id}`} className="item">
                    <Check on={d.done.has(i.id)} />
                    <span>
                      {i.title}
                      {!i.published && <span className="badge warn" style={{ marginLeft: 8 }}>unpublished</span>}
                      {s?.hidden && <span className="badge warn" style={{ marginLeft: 8 }}>hidden</span>}
                      {(s?.starts_at || s?.due_at) && <small style={{ display: 'block' }}>{s.starts_at ? fmtDateTime(s.starts_at) : 'Due ' + fmtDateTime(s.due_at)}</small>}
                    </span>
                    <span className="tag">{KIND_LABEL[i.kind]}{Number(i.points) > 0 ? ` · ${i.points} pts` : ''}</span>
                  </Link>
                )
              })}
            </div>
          )
        })}
        {!d.modules.length && <Empty>No content yet.</Empty>}
      </div>
      <aside className="stack">
        {d.role === 'learner' && (
          <div className="panel"><div className="panel-b">
            <h3>Your progress</h3>
            <Progress done={done} total={req.length} />
            {req.length > 0 && done === req.length && <p style={{ marginTop: 12, marginBottom: 0 }}><Link to="certificate">View certificate of completion</Link></p>}
          </div></div>
        )}
        <div className="panel">
          <div className="panel-h"><h3>Coming up</h3></div>
          {upcoming.length ? (
            <table className="t"><tbody>
              {upcoming.map(({ i, at }: any) => (
                <tr key={i.id}><td><Link to={`i/${i.id}`}>{i.title}</Link><br /><small>{fmtDateTime(at)}</small></td></tr>
              ))}
            </tbody></table>
          ) : <Empty>Nothing scheduled.</Empty>}
        </div>
        <div className="panel"><div className="panel-b">
          <h3>About this program</h3>
          <Markdown md={d.program.description_md || d.program.summary} />
        </div></div>
      </aside>
    </div>
  )
}

export function AnnouncementsTab() {
  const { d } = useCohort()
  const { data, error, reload } = useAsync(() => must(sb.from('lms_announcements').select('*, lms_people(full_name)').eq('cohort_id', d.cohort.id).order('created_at', { ascending: false })), [d.cohort.id])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [email, setEmail] = useState(true)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function post(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const { data: me } = await sb.rpc('lms_me')
      const a: any = await must(sb.from('lms_announcements').insert({ cohort_id: d.cohort.id, person_id: me, title, body }).select('id').single())
      if (email) {
        const { data: r, error } = await sb.functions.invoke('lms-notify', { body: { type: 'announcement', cohort_id: d.cohort.id, announcement_id: a.id } })
        setMsg(error ? 'Posted. Email could not be sent.' : `Posted and emailed to ${r.sent} people.`)
      } else setMsg('Posted.')
      setTitle(''); setBody(''); reload()
    } catch (err: any) { setMsg(err.message) } finally { setBusy(false) }
  }
  return (
    <div className="grid2">
      <div className="panel">
        <ErrorBox error={error} />
        {data?.length ? data.map((a: any) => (
          <div key={a.id} className="panel-b" style={{ borderBottom: '1px solid var(--line-2)' }}>
            <h3 style={{ marginBottom: 2 }}>{a.title}</h3>
            <small>{a.lms_people?.full_name} · {fmtDateTime(a.created_at)}</small>
            <div style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>{a.body}</div>
          </div>
        )) : <Empty>No announcements yet.</Empty>}
      </div>
      {d.teaches && (
        <form className="panel" onSubmit={post}>
          <div className="panel-h"><h3>New announcement</h3></div>
          <div className="panel-b">
            {msg && <div className="note">{msg}</div>}
            <Field label="Title"><input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Message"><textarea required value={body} onChange={(e) => setBody(e.target.value)} /></Field>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginBottom: 14 }}>
              <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /> Also email everyone in the cohort
            </label>
            <button className="btn" disabled={busy}>Post</button>
          </div>
        </form>
      )}
    </div>
  )
}

export function PeopleTab() {
  const { d } = useCohort()
  const { data, error } = useAsync(() => must(sb.from('lms_enrollments').select('role,status,group_name,lms_people(id,full_name,email,job_title)').eq('cohort_id', d.cohort.id)), [d.cohort.id])
  const order: Record<string, number> = { facilitator: 0, observer: 1, learner: 2 }
  const rows = (data ?? []).filter((r: any) => r.lms_people).sort((a: any, b: any) => order[a.role] - order[b.role] || a.lms_people.full_name.localeCompare(b.lms_people.full_name))
  return (
    <div className="panel scroll-x">
      <ErrorBox error={error} />
      <table className="t">
        <thead><tr><th>Name</th><th>Position</th><th>Role</th><th>Group</th>{d.seesReports && <th>Email</th>}</tr></thead>
        <tbody>
          {rows.map((r: any) => (
            <tr key={r.lms_people.id}>
              <td>{r.lms_people.full_name || '—'}</td>
              <td>{r.lms_people.job_title}</td>
              <td><span className={'badge' + (r.role !== 'learner' ? ' brand' : '')}>{r.role}</span>{r.status !== 'active' && <> <StatusBadge status={r.status} /></>}</td>
              <td>{r.group_name}</td>
              {d.seesReports && <td>{r.lms_people.email}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

async function loadGrades(d: CohortData, personId?: string) {
  const graded = d.items.filter((i: any) => ['quiz', 'assignment', 'discussion'].includes(i.kind))
  let qa = sb.from('lms_quiz_attempts').select('item_id,person_id,score,max_score,needs_review,submitted_at').eq('cohort_id', d.cohort.id)
  let su = sb.from('lms_submissions').select('item_id,person_id,grade,submitted_at,graded_at').eq('cohort_id', d.cohort.id)
  let pr = sb.from('lms_progress').select('item_id,person_id').eq('cohort_id', d.cohort.id)
  let at = sb.from('lms_attendance').select('item_id,person_id,status').eq('cohort_id', d.cohort.id)
  if (personId) { qa = qa.eq('person_id', personId); su = su.eq('person_id', personId); pr = pr.eq('person_id', personId); at = at.eq('person_id', personId) }
  const [attempts, subs, progress, attendance]: any[] = await Promise.all([must(qa), must(su), must(pr), must(at)])
  const score = (itemId: string, pid: string) => {
    const it = graded.find((g: any) => g.id === itemId)
    if (it?.kind === 'quiz') {
      const a = attempts.filter((x: any) => x.item_id === itemId && x.person_id === pid)
      if (!a.length) return null
      const best = a.reduce((m: any, x: any) => (Number(x.score) > Number(m.score) ? x : m))
      return { v: Number(best.score), max: Number(best.max_score), review: best.needs_review }
    }
    const s = subs.find((x: any) => x.item_id === itemId && x.person_id === pid)
    if (!s) return null
    return { v: s.grade == null ? null : Number(s.grade), max: Number(it?.points ?? 0), submitted: true }
  }
  return { graded, score, progress, attendance }
}

export function MyGradesTab() {
  const { d } = useCohort()
  const { me } = useSession()
  const { data, error, loading } = useAsync(() => loadGrades(d, me!.id), [d.cohort.id])
  if (loading) return <Loading />
  return (
    <div className="panel">
      <ErrorBox error={error} />
      <table className="t">
        <thead><tr><th>Item</th><th>Type</th><th className="num">Score</th><th className="num">Out of</th></tr></thead>
        <tbody>
          {data?.graded.map((i: any) => {
            const s = data.score(i.id, me!.id)
            return (
              <tr key={i.id}>
                <td><Link to={`../i/${i.id}`}>{i.title}</Link></td>
                <td>{KIND_LABEL[i.kind]}</td>
                <td className="num">{s == null ? <small>not submitted</small> : s.v == null ? <small>awaiting grade</small> : s.v}{s?.review && <small> (pending review)</small>}</td>
                <td className="num">{Number(i.points) || s?.max || ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function GradebookTab() {
  const { d } = useCohort()
  const { data, error, loading } = useAsync(async () => {
    const people: any[] = await must(sb.from('lms_enrollments').select('person_id,group_name,status,lms_people(full_name,email,job_title)').eq('cohort_id', d.cohort.id).eq('role', 'learner'))
    const g = await loadGrades(d)
    return { people: people.filter((p) => p.lms_people).sort((a, b) => a.lms_people.full_name.localeCompare(b.lms_people.full_name)), ...g }
  }, [d.cohort.id])
  if (loading) return <Loading />
  if (!data) return <ErrorBox error={error} />
  const req = requiredItems(d)
  const sessions = d.items.filter((i: any) => i.kind === 'live_session')
  const rowFor = (p: any) => {
    const done = data.progress.filter((x: any) => x.person_id === p.person_id && req.some((r: any) => r.id === x.item_id)).length
    const present = data.attendance.filter((x: any) => x.person_id === p.person_id && ['present', 'late'].includes(x.status)).length
    const cells = data.graded.map((i: any) => data.score(i.id, p.person_id))
    const total = cells.reduce((s: number, c: any) => s + (c?.v ?? 0), 0)
    const max = data.graded.reduce((s: number, i: any, k: number) => s + (Number(i.points) || cells[k]?.max || 0), 0)
    return { done, present, cells, total, max }
  }
  function exportCsv() {
    const head = ['Name', 'Email', 'Position', 'Group', 'Status', 'Completed', 'Required', 'Sessions attended', ...data!.graded.map((i: any) => i.title), 'Total', 'Max']
    const rows = data!.people.map((p: any) => {
      const r = rowFor(p)
      return [p.lms_people.full_name, p.lms_people.email, p.lms_people.job_title, p.group_name, p.status, r.done, req.length, r.present,
        ...r.cells.map((c: any) => (c?.v ?? '')), r.total, r.max]
    })
    downloadCsv(`${d.cohort.name.replace(/[^\w]+/g, '_')}_gradebook.csv`, [head, ...rows])
  }
  return (
    <div className="panel">
      <div className="panel-h">
        <h3>{data.people.length} learners</h3>
        <button className="btn secondary small" onClick={exportCsv}>Download CSV</button>
      </div>
      <div className="scroll-x">
        <table className="t">
          <thead><tr>
            <th>Learner</th><th className="num">Completion</th><th className="num">Sessions</th>
            {data.graded.map((i: any) => <th key={i.id} className="num" title={i.title}>{i.title.length > 22 ? i.title.slice(0, 20) + '…' : i.title}</th>)}
            <th className="num">Total</th>
          </tr></thead>
          <tbody>
            {data.people.map((p: any) => {
              const r = rowFor(p)
              return (
                <tr key={p.person_id}>
                  <td>{p.lms_people.full_name}<br /><small>{p.group_name}</small></td>
                  <td className="num">{req.length ? Math.round((r.done / req.length) * 100) : 0}%</td>
                  <td className="num">{r.present}/{sessions.length}</td>
                  {r.cells.map((c: any, k: number) => <td key={k} className="num">{c == null ? '–' : c.v == null ? <span className="badge warn">to grade</span> : c.v}</td>)}
                  <td className="num"><b>{r.total}</b> / {r.max}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!data.people.length && <Empty>No learners enrolled.</Empty>}
      </div>
    </div>
  )
}

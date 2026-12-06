import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { sb, must } from '../../lib/supabase'
import { useSession } from '../../lib/session'
import { useAsync, ErrorBox, Empty, Field, StatusBadge, Loading } from '../../components/ui'
import { fmtDate, fmtDateTime } from '../../lib/util'

export function AdminLayout() {
  const { isAdmin } = useSession()
  return (
    <div className="wrap">
      <div className="pagehead"><div><div className="eyebrow">Administration</div><h1>Programs and clients</h1></div></div>
      <nav className="tabs">
        <NavLink to="" end>Programs</NavLink>
        <NavLink to="cohorts">Cohorts</NavLink>
        <NavLink to="people">People</NavLink>
        <NavLink to="orgs">Client organizations</NavLink>
        {isAdmin && <NavLink to="centers">Centers and staff</NavLink>}
        {isAdmin && <NavLink to="audit">Audit log</NavLink>}
      </nav>
      <Outlet />
    </div>
  )
}

export function ProgramsAdmin() {
  const nav = useNavigate()
  const { data, error, loading } = useAsync(async () => {
    const [programs, centers]: any[] = await Promise.all([
      must(sb.from('lms_programs').select('*, lms_centers(name,slug), lms_cohorts(id), lms_modules(id)').order('title')),
      must(sb.from('lms_centers').select('*').order('name')),
    ])
    const managed = await Promise.all(centers.map(async (c: any) => ((await sb.rpc('lms_manages_center', { c: c.id })).data ? c : null)))
    return { programs, centers: managed.filter(Boolean) }
  }, [])
  const [form, setForm] = useState({ title: '', code: '', center_id: '' })
  const [err, setErr] = useState<string | null>(null)
  if (loading) return <Loading />
  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr(null)
    try {
      const p: any = await must(sb.from('lms_programs').insert({ title: form.title, code: form.code || null, center_id: form.center_id || data!.centers[0].id }).select('id').single())
      nav(`programs/${p.id}`)
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <div className="grid2">
      <div className="panel">
        <ErrorBox error={error} />
        <table className="t">
          <thead><tr><th>Program</th><th>Center</th><th className="num">Modules</th><th className="num">Cohorts</th><th>Status</th></tr></thead>
          <tbody>
            {data?.programs.map((p: any) => (
              <tr key={p.id}>
                <td><Link to={`programs/${p.id}`}>{p.title}</Link><br /><small>{p.code}</small></td>
                <td>{p.lms_centers?.name}</td>
                <td className="num">{p.lms_modules?.length}</td>
                <td className="num">{p.lms_cohorts?.length}</td>
                <td>{p.published ? <span className="badge ok">ready</span> : <span className="badge warn">in development</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data?.programs.length && <Empty>No programs yet.</Empty>}
      </div>
      {!!data?.centers.length && (
        <form className="panel" onSubmit={create}>
          <div className="panel-h"><h3>New program</h3></div>
          <div className="panel-b">
            <ErrorBox error={err} />
            <Field label="Title"><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label="Code"><input value={form.code} placeholder="e.g. BMP-II" onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
            <Field label="Delivering center">
              <select value={form.center_id} onChange={(e) => setForm({ ...form, center_id: e.target.value })}>
                {data.centers.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <button className="btn">Create</button>
          </div>
        </form>
      )}
    </div>
  )
}

export function CohortsAdmin() {
  const nav = useNavigate()
  const { data, error, loading } = useAsync(async () => {
    const [cohorts, programs, orgs]: any[] = await Promise.all([
      must(sb.from('lms_cohorts').select('*, lms_programs(title,code), lms_orgs(short_name), lms_enrollments(role)').order('created_at', { ascending: false })),
      must(sb.from('lms_programs').select('id,title,code').order('title')),
      must(sb.from('lms_orgs').select('id,name').order('name')),
    ])
    const manageable = (await Promise.all(programs.map(async (p: any) => ((await sb.rpc('lms_manages_program', { pid: p.id })).data ? p : null)))).filter(Boolean)
    return { cohorts, programs: manageable, orgs }
  }, [])
  const [f, setF] = useState({ program_id: '', org_id: '', name: '', starts_on: '', ends_on: '' })
  const [err, setErr] = useState<string | null>(null)
  if (loading) return <Loading />
  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr(null)
    try {
      const c: any = await must(sb.from('lms_cohorts').insert({ program_id: f.program_id, org_id: f.org_id || null, name: f.name, starts_on: f.starts_on || null, ends_on: f.ends_on || null }).select('id').single())
      nav(`/c/${c.id}/enrollment`)
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <div className="grid2">
      <div className="panel scroll-x">
        <ErrorBox error={error} />
        <table className="t">
          <thead><tr><th>Cohort</th><th>Client</th><th>Dates</th><th className="num">Learners</th><th>Status</th></tr></thead>
          <tbody>
            {data?.cohorts.map((c: any) => (
              <tr key={c.id}>
                <td><Link to={`/c/${c.id}`}>{c.name}</Link><br /><small>{c.lms_programs?.code} · {c.lms_programs?.title}</small></td>
                <td>{c.lms_orgs?.short_name}</td>
                <td><small>{c.starts_on ? `${fmtDate(c.starts_on)} – ${fmtDate(c.ends_on)}` : 'not set'}</small></td>
                <td className="num">{c.lms_enrollments?.filter((e: any) => e.role === 'learner').length}</td>
                <td><StatusBadge status={c.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data?.cohorts.length && <Empty>No cohorts yet.</Empty>}
      </div>
      <form className="panel" onSubmit={create}>
        <div className="panel-h"><h3>New cohort</h3></div>
        <div className="panel-b">
          <ErrorBox error={err} />
          <Field label="Program"><select required value={f.program_id} onChange={(e) => setF({ ...f, program_id: e.target.value })}>
            <option value="">Select…</option>{data?.programs.map((p: any) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select></Field>
          <Field label="Client organization"><select value={f.org_id} onChange={(e) => setF({ ...f, org_id: e.target.value })}>
            <option value="">Open enrollment (no client)</option>{data?.orgs.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select></Field>
          <Field label="Cohort name"><input required value={f.name} placeholder="e.g. Client – Program Batch 2" onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <div className="row">
            <Field label="Starts"><input type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></Field>
            <Field label="Ends"><input type="date" value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></Field>
          </div>
          <button className="btn">Create and enroll people</button>
        </div>
      </form>
    </div>
  )
}

export function PeopleAdmin() {
  const { isAdmin } = useSession()
  const [q, setQ] = useState('')
  const { data, error, reload } = useAsync(async () => {
    const [people, orgs]: any[] = await Promise.all([
      must(sb.from('lms_people').select('*, lms_orgs(short_name), lms_enrollments(role, status, lms_cohorts(name))').order('full_name').limit(2000)),
      must(sb.from('lms_orgs').select('id,name,short_name').order('name')),
    ])
    return { people, orgs }
  }, [])
  const [err, setErr] = useState<string | null>(null)
  async function patch(id: string, p: any) {
    setErr(null)
    try { await must(sb.from('lms_people').update(p).eq('id', id)); reload() } catch (e: any) { setErr(e.message) }
  }
  const rows = (data?.people ?? []).filter((p: any) => !q || (p.full_name + ' ' + p.email).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="panel">
      <div className="panel-h">
        <input placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
        <small>{rows.length} people. Add people from a cohort's Enrollment tab.</small>
      </div>
      <ErrorBox error={err || error} />
      <div className="scroll-x">
        <table className="t">
          <thead><tr><th>Name</th><th>Organization</th><th>Cohorts</th><th>Last sign-in</th><th>Active</th>{isAdmin && <th>Admin</th>}</tr></thead>
          <tbody>
            {rows.map((p: any) => (
              <tr key={p.id}>
                <td>{p.full_name || '—'}<br /><small>{p.email}{p.job_title ? ` · ${p.job_title}` : ''}</small></td>
                <td><select value={p.org_id ?? ''} onChange={(e) => patch(p.id, { org_id: e.target.value || null })}>
                  <option value="">—</option>{data?.orgs.map((o: any) => <option key={o.id} value={o.id}>{o.short_name || o.name}</option>)}
                </select></td>
                <td><small>{p.lms_enrollments?.map((e: any) => `${e.lms_cohorts?.name} (${e.role}${e.status !== 'active' ? ', ' + e.status : ''})`).join('; ')}</small></td>
                <td><small>{p.last_seen_at ? fmtDateTime(p.last_seen_at) : 'never'}</small></td>
                <td><input type="checkbox" checked={p.active} onChange={(e) => patch(p.id, { active: e.target.checked })} title="Inactive people cannot sign in or see anything" /></td>
                {isAdmin && <td><input type="checkbox" checked={p.is_admin} onChange={(e) => confirm(e.target.checked ? `Make ${p.email} a platform administrator? They will see and manage every program, client and learner record.` : `Remove admin rights from ${p.email}?`) && patch(p.id, { is_admin: e.target.checked })} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function OrgsAdmin() {
  const { data, error, reload } = useAsync(() => must(sb.from('lms_orgs').select('*, lms_cohorts(id), lms_people(id)').order('name')), [])
  const [f, setF] = useState({ name: '', short_name: '', brand_color: '#003a70' })
  const [err, setErr] = useState<string | null>(null)
  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr(null)
    try { await must(sb.from('lms_orgs').insert(f)); setF({ name: '', short_name: '', brand_color: '#003a70' }); reload() } catch (e: any) { setErr(e.message) }
  }
  async function patch(id: string, p: any) { try { await must(sb.from('lms_orgs').update(p).eq('id', id)); reload() } catch (e: any) { setErr(e.message) } }
  return (
    <div className="grid2">
      <div className="panel">
        <ErrorBox error={error || err} />
        <table className="t">
          <thead><tr><th>Organization</th><th>Short name</th><th>Accent</th><th className="num">People</th><th className="num">Cohorts</th></tr></thead>
          <tbody>{data?.map((o: any) => (
            <tr key={o.id}>
              <td>{o.name}</td>
              <td><input defaultValue={o.short_name ?? ''} onBlur={(e) => e.target.value !== (o.short_name ?? '') && patch(o.id, { short_name: e.target.value || null })} style={{ width: 130 }} /></td>
              <td><input type="color" value={o.brand_color ?? '#003a70'} onChange={(e) => patch(o.id, { brand_color: e.target.value })} style={{ width: 48, padding: 2 }} /></td>
              <td className="num">{o.lms_people?.length}</td>
              <td className="num">{o.lms_cohorts?.length}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <form className="panel" onSubmit={create}>
        <div className="panel-h"><h3>New client organization</h3></div>
        <div className="panel-b">
          <Field label="Legal or display name"><input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Short name"><input value={f.short_name} onChange={(e) => setF({ ...f, short_name: e.target.value })} /></Field>
          <Field label="Accent color" hint="Used for the top bar when this client's learners sign in."><input type="color" value={f.brand_color} onChange={(e) => setF({ ...f, brand_color: e.target.value })} style={{ width: 60, padding: 2 }} /></Field>
          <button className="btn">Add</button>
        </div>
      </form>
    </div>
  )
}

export function CentersAdmin() {
  const { data, error, reload } = useAsync(async () => {
    const [centers, staff, people]: any[] = await Promise.all([
      must(sb.from('lms_centers').select('*').order('name')),
      must(sb.from('lms_center_staff').select('*, lms_people(full_name,email)')),
      must(sb.from('lms_people').select('id,full_name,email').order('full_name')),
    ])
    return { centers, staff, people }
  }, [])
  const [err, setErr] = useState<string | null>(null)
  const [nc, setNc] = useState({ name: '', slug: '' })
  const [add, setAdd] = useState<Record<string, { email: string; role: string }>>({})
  async function addStaff(cid: string) {
    setErr(null)
    const a = add[cid]; if (!a?.email) return
    try {
      let p = data!.people.find((x: any) => x.email === a.email.trim().toLowerCase())
      if (!p) p = await must(sb.from('lms_people').insert({ email: a.email.trim().toLowerCase() }).select('id').single())
      await must(sb.from('lms_center_staff').upsert({ center_id: cid, person_id: p.id, role: a.role || 'facilitator' }))
      setAdd({ ...add, [cid]: { email: '', role: 'facilitator' } }); reload()
    } catch (e: any) { setErr(e.message) }
  }
  async function removeStaff(cid: string, pid: string) {
    await sb.from('lms_center_staff').delete().eq('center_id', cid).eq('person_id', pid); reload()
  }
  async function createCenter(e: React.FormEvent) {
    e.preventDefault()
    try { await must(sb.from('lms_centers').insert({ name: nc.name, slug: nc.slug.toLowerCase().replace(/[^a-z0-9-]/g, '') })); setNc({ name: '', slug: '' }); reload() } catch (e: any) { setErr(e.message) }
  }
  return (
    <div className="stack">
      <ErrorBox error={error || err} />
      <div className="note">Managers create and edit programs and cohorts for their center and see all learner records in them. Facilitators can view the center's programs; they teach a cohort once enrolled in it as facilitator.</div>
      {data?.centers.map((c: any) => (
        <div className="panel" key={c.id}>
          <div className="panel-h"><h3>{c.name}</h3><small>{c.slug}</small></div>
          <table className="t"><tbody>
            {data.staff.filter((s: any) => s.center_id === c.id).map((s: any) => (
              <tr key={s.person_id}><td>{s.lms_people?.full_name || s.lms_people?.email}<br /><small>{s.lms_people?.email}</small></td><td>{s.role}</td>
                <td style={{ width: 90 }}><button className="btn danger small" onClick={() => removeStaff(c.id, s.person_id)}>Remove</button></td></tr>
            ))}
            <tr><td><input placeholder="email" value={add[c.id]?.email ?? ''} onChange={(e) => setAdd({ ...add, [c.id]: { role: 'facilitator', ...add[c.id], email: e.target.value } })} /></td>
              <td><select value={add[c.id]?.role ?? 'facilitator'} onChange={(e) => setAdd({ ...add, [c.id]: { email: '', ...add[c.id], role: e.target.value } })}><option>facilitator</option><option>manager</option></select></td>
              <td><button className="btn small" onClick={() => addStaff(c.id)}>Add</button></td></tr>
          </tbody></table>
        </div>
      ))}
      <form className="panel" onSubmit={createCenter}>
        <div className="panel-h"><h3>New center</h3></div>
        <div className="panel-b row">
          <Field label="Name"><input required value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
          <Field label="Short code"><input required value={nc.slug} onChange={(e) => setNc({ ...nc, slug: e.target.value })} /></Field>
          <div style={{ alignSelf: 'center', flex: 0 }}><button className="btn">Add</button></div>
        </div>
      </form>
    </div>
  )
}

export function AuditAdmin() {
  const { data, error } = useAsync(async () => {
    const [rows, people]: any[] = await Promise.all([
      must(sb.from('lms_audit').select('*').order('at', { ascending: false }).limit(300)),
      must(sb.from('lms_people').select('user_id,email').not('user_id', 'is', null)),
    ])
    const who = Object.fromEntries(people.map((p: any) => [p.user_id, p.email]))
    return rows.map((r: any) => ({ ...r, by: r.actor ? who[r.actor] ?? r.actor.slice(0, 8) : 'system' }))
  }, [])
  return (
    <div className="panel scroll-x">
      <ErrorBox error={error} />
      <table className="t">
        <thead><tr><th>When</th><th>Action</th><th>Record</th><th>Detail</th><th>By</th></tr></thead>
        <tbody>{data?.map((a: any) => (
          <tr key={a.id}><td><small>{fmtDateTime(a.at)}</small></td><td>{a.action}</td><td>{a.entity.replace('lms_', '')}</td>
            <td><code style={{ fontSize: 12 }}>{JSON.stringify(a.detail)}</code></td><td><small>{a.by}</small></td></tr>
        ))}</tbody>
      </table>
    </div>
  )
}

import { Link } from 'react-router-dom'
import { sb, must } from '../lib/supabase'
import { useSession } from '../lib/session'
import { useAsync, Loading, ErrorBox, Empty, Progress, StatusBadge } from '../components/ui'
import { fmtDate } from '../lib/util'

export function Home() {
  const { me, isManager } = useSession()
  const { data, error, loading } = useAsync(async () => {
    const enr: any[] = await must(sb.from('lms_enrollments')
      .select('role,status,group_name,lms_cohorts(id,name,status,starts_on,ends_on,program_id,lms_programs(title,summary,code),lms_orgs(short_name))')
      .eq('person_id', me!.id).neq('status', 'withdrawn'))
    const rows = enr.filter((e) => e.lms_cohorts && (e.lms_cohorts.status !== 'draft' || e.role === 'facilitator'))
    const programIds = [...new Set(rows.map((e) => e.lms_cohorts.program_id))]
    const cohortIds = rows.map((e) => e.lms_cohorts.id)
    const items: any[] = programIds.length ? await must(sb.from('lms_items').select('id,program_id').in('program_id', programIds).eq('required', true).eq('published', true)) : []
    const prog: any[] = cohortIds.length ? await must(sb.from('lms_progress').select('cohort_id,item_id').eq('person_id', me!.id).in('cohort_id', cohortIds)) : []
    return rows.map((e) => {
      const req = items.filter((i) => i.program_id === e.lms_cohorts.program_id).map((i) => i.id)
      const done = prog.filter((p) => p.cohort_id === e.lms_cohorts.id && req.includes(p.item_id)).length
      return { ...e, total: req.length, done }
    })
  }, [me?.id])

  if (loading) return <Loading />
  const groups = {
    learner: (data ?? []).filter((e) => e.role === 'learner'),
    other: (data ?? []).filter((e) => e.role !== 'learner'),
  }
  return (
    <div className="wrap">
      <div className="pagehead">
        <div>
          <div className="eyebrow">Welcome</div>
          <h1>{me?.full_name || me?.email}</h1>
        </div>
        {isManager && <Link className="btn secondary" to="/admin">Administration</Link>}
      </div>
      <ErrorBox error={error} />
      {!data?.length && <div className="panel"><Empty>{isManager
        ? <>You are not enrolled in any cohort. Programs, cohorts and enrollment are under <Link to="/admin">Administration</Link>.</>
        : 'You are not enrolled in an active program yet. Your coordinator will let you know when your cohort opens.'}</Empty></div>}
      {groups.learner.length > 0 && (
        <section className="stack" style={{ marginBottom: 28 }}>
          <h2>My programs</h2>
          <div className="grid-cards">
            {groups.learner.map((e) => <CohortCard key={e.lms_cohorts.id} e={e} />)}
          </div>
        </section>
      )}
      {groups.other.length > 0 && (
        <section className="stack">
          <h2>Teaching and monitoring</h2>
          <div className="grid-cards">
            {groups.other.map((e) => <CohortCard key={e.lms_cohorts.id} e={e} />)}
          </div>
        </section>
      )}
    </div>
  )
}

function CohortCard({ e }: { e: any }) {
  const c = e.lms_cohorts
  return (
    <Link to={`/c/${c.id}`} className="card">
      <div className="eyebrow">{c.lms_programs?.code} · {c.lms_orgs?.short_name}</div>
      <h3>{c.lms_programs?.title}</h3>
      <div className="meta" style={{ marginBottom: 12 }}>
        <span>{c.name}</span>
        {c.starts_on && <span>{fmtDate(c.starts_on)} – {fmtDate(c.ends_on)}</span>}
        {e.role !== 'learner' && <span className="badge brand">{e.role}</span>}
        {c.status !== 'active' && <StatusBadge status={c.status} />}
      </div>
      {e.role === 'learner' && <Progress done={e.done} total={e.total} />}
    </Link>
  )
}

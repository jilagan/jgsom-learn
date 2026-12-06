import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { sb, must, signedUrl, safeName } from '../lib/supabase'
import { useSession } from '../lib/session'
import { useAsync, Loading, ErrorBox, Empty, Markdown, Field, Check } from '../components/ui'
import { useCohort } from './Cohort'
import { fmtDateTime, KIND_LABEL, embedUrl } from '../lib/util'

export function ItemPage() {
  const { iid } = useParams()
  const { d, reload } = useCohort()
  const nav = useNavigate()
  const item = d.items.find((i: any) => i.id === iid)
  if (!item) return <div className="panel"><Empty>This item is not available.</Empty></div>
  const s = d.schedule[item.id] ?? {}
  const mod = d.modules.find((m: any) => m.id === item.module_id)
  const flat = d.modules.flatMap((m: any) => d.items.filter((i: any) => i.module_id === m.id))
  const k = flat.findIndex((i: any) => i.id === item.id)
  const prev = flat[k - 1], next = flat[k + 1]
  const learner = d.role === 'learner'
  const done = d.done.has(item.id)

  async function toggleDone() {
    if (done) await sb.from('lms_progress').delete().eq('cohort_id', d.cohort.id).eq('item_id', item.id).eq('person_id', (await sb.rpc('lms_me')).data)
    else await sb.from('lms_progress').insert({ cohort_id: d.cohort.id, item_id: item.id, person_id: (await sb.rpc('lms_me')).data })
    reload()
  }
  const selfComplete = ['page', 'file', 'link', 'live_session'].includes(item.kind)

  return (
    <div className="grid2">
      <article className="panel">
        <div className="panel-h">
          <div>
            <div className="eyebrow">{mod?.title} · {KIND_LABEL[item.kind]}</div>
            <h2 style={{ margin: 0 }}>{item.title}</h2>
          </div>
          {learner && <span className="actions"><Check on={done} /><small>{done ? 'Complete' : 'Not complete'}</small></span>}
        </div>
        <div className="panel-b">
          {item.kind === 'live_session' && <SessionInfo item={item} s={s} />}
          {(s.due_at) && <div className="note">Due {fmtDateTime(s.due_at)}</div>}
          <Markdown md={item.body_md} />
          {item.kind === 'link' && <LinkBlock url={item.url} />}
          {item.kind === 'file' && item.file_path && <FileBlock path={item.file_path} />}
          {item.kind === 'quiz' && <Quiz item={item} />}
          {item.kind === 'assignment' && (learner ? <MySubmission item={item} /> : d.teaches ? <GradeSubmissions item={item} /> : null)}
          {item.kind === 'discussion' && <Discussion item={item} />}
          {item.kind === 'live_session' && d.teaches && <Attendance item={item} />}
        </div>
      </article>
      <aside className="stack">
        {learner && selfComplete && (
          <div className="panel"><div className="panel-b">
            <button className={'btn' + (done ? ' secondary' : '')} onClick={toggleDone}>{done ? 'Mark as not complete' : 'Mark as complete'}</button>
          </div></div>
        )}
        <div className="panel"><div className="panel-b actions" style={{ justifyContent: 'space-between' }}>
          {prev ? <button className="btn secondary small" onClick={() => nav(`../i/${prev.id}`)}>Previous</button> : <span />}
          <Link to="..">Course outline</Link>
          {next ? <button className="btn secondary small" onClick={() => nav(`../i/${next.id}`)}>Next</button> : <span />}
        </div></div>
      </aside>
    </div>
  )
}

function SessionInfo({ item, s }: any) {
  return (
    <dl className="kv" style={{ marginBottom: 18 }}>
      <dt>When</dt><dd>{s.starts_at ? `${fmtDateTime(s.starts_at)}${s.ends_at ? ' – ' + fmtDateTime(s.ends_at) : ''}` : 'To be announced'}</dd>
      {item.duration_min ? <><dt>Duration</dt><dd>{item.duration_min >= 60 ? `${item.duration_min / 60} hours` : `${item.duration_min} minutes`}</dd></> : null}
      {s.location && <><dt>Venue</dt><dd>{s.location}</dd></>}
      {s.meeting_url && <><dt>Join</dt><dd><a href={s.meeting_url} target="_blank" rel="noopener noreferrer">Open meeting link</a></dd></>}
    </dl>
  )
}

function LinkBlock({ url }: { url?: string }) {
  if (!url) return null
  const em = embedUrl(url)
  if (em) return <div className="video" style={{ marginTop: 16 }}><iframe src={em} title="Video" allow="fullscreen; picture-in-picture" /></div>
  return <p style={{ marginTop: 16 }}><a className="btn secondary" href={url} target="_blank" rel="noopener noreferrer">Open link</a></p>
}

function FileBlock({ path }: { path: string }) {
  const [err, setErr] = useState<string | null>(null)
  const name = path.split('/').pop()!
  async function open() {
    try { window.open(await signedUrl(path, name), '_blank', 'noopener') } catch (e: any) { setErr(e.message) }
  }
  return <div style={{ marginTop: 16 }}><ErrorBox error={err} /><button className="btn secondary" onClick={open}>Download {name.replace(/^\d+_/, '')}</button></div>
}

function Quiz({ item }: { item: any }) {
  const { d, reload } = useCohort()
  const { me } = useSession()
  const learner = d.role === 'learner'
  const { data, error, loading, reload: re } = useAsync(async () => {
    const [qs, attempts]: any[] = await Promise.all([
      must(sb.from('lms_quiz_questions').select('*').eq('item_id', item.id).order('position')),
      learner ? must(sb.from('lms_quiz_attempts').select('*').eq('cohort_id', d.cohort.id).eq('item_id', item.id).eq('person_id', me!.id).order('submitted_at')) : Promise.resolve([]),
    ])
    return { qs, attempts }
  }, [item.id])
  const [ans, setAns] = useState<Record<string, any>>({})
  const [result, setResult] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  if (loading) return <Loading />
  if (!data) return <ErrorBox error={error} />
  const max = Number(item.settings?.max_attempts ?? 1)
  const left = max - data.attempts.length
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!confirm('Submit your answers? You cannot change them after submitting.')) return
    setErr(null)
    const { data: r, error } = await sb.rpc('lms_submit_quiz', { p_cohort: d.cohort.id, p_item: item.id, p_answers: ans })
    if (error) setErr(error.message); else { setResult(r); setAns({}); re(); reload() }
  }
  const toggle = (qid: string, idx: number, multi: boolean) => setAns((a) => {
    const cur: string[] = a[qid] ?? []
    const v = String(idx)
    return { ...a, [qid]: multi ? (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]) : [v] }
  })
  return (
    <div style={{ marginTop: 18 }}>
      {!data.qs.length && <Empty>No questions yet.</Empty>}
      {data.attempts.length > 0 && (
        <div className="note">
          {data.attempts.map((a: any, k: number) => <div key={a.id}>Attempt {k + 1}: <b>{a.score}</b> / {a.max_score}{a.needs_review ? ' (written answers pending review)' : ''} · {fmtDateTime(a.submitted_at)}</div>)}
        </div>
      )}
      {result && <div className="ok-note">Submitted. Score {result.score} / {result.max_score}.</div>}
      <ErrorBox error={err} />
      {learner && left > 0 && data.qs.length > 0 && (
        <form onSubmit={submit}>
          {data.qs.map((q: any, n: number) => (
            <fieldset key={q.id} style={{ border: 0, padding: 0, margin: '0 0 22px' }}>
              <legend style={{ fontWeight: 500, marginBottom: 8 }}>{n + 1}. {q.prompt} <small>({q.points} pt{Number(q.points) === 1 ? '' : 's'})</small></legend>
              {q.qtype === 'text' ? (
                <textarea value={ans[q.id] ?? ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} style={{ minHeight: 90 }} />
              ) : (q.options as string[]).map((o, idx) => (
                <label key={idx} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '5px 0', fontSize: 14.5 }}>
                  <input type={q.qtype === 'multi' ? 'checkbox' : 'radio'} name={q.id} checked={(ans[q.id] ?? []).includes(String(idx))} onChange={() => toggle(q.id, idx, q.qtype === 'multi')} />
                  <span>{o}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="actions"><button className="btn">Submit answers</button><small>{left} attempt{left === 1 ? '' : 's'} left</small></div>
        </form>
      )}
      {learner && left <= 0 && <small>No attempts left.</small>}
      {!learner && <QuizResults item={item} qs={data.qs} />}
    </div>
  )
}

function QuizResults({ item, qs }: any) {
  const { d } = useCohort()
  const { data } = useAsync(() => must(sb.from('lms_quiz_attempts').select('*, lms_people(full_name)').eq('cohort_id', d.cohort.id).eq('item_id', item.id).order('submitted_at')), [item.id])
  if (!data?.length) return <Empty>No attempts yet. {qs.length} question{qs.length === 1 ? '' : 's'}.</Empty>
  return (
    <table className="t" style={{ marginTop: 12 }}>
      <thead><tr><th>Learner</th><th>Submitted</th><th className="num">Score</th></tr></thead>
      <tbody>{data.map((a: any) => <tr key={a.id}><td>{a.lms_people?.full_name}</td><td>{fmtDateTime(a.submitted_at)}</td><td className="num">{a.score} / {a.max_score}{a.needs_review && <> <span className="badge warn">review</span></>}</td></tr>)}</tbody>
    </table>
  )
}

function MySubmission({ item }: { item: any }) {
  const { d, reload } = useCohort()
  const { me } = useSession()
  const { data, loading, reload: re } = useAsync(() => must(sb.from('lms_submissions').select('*').eq('cohort_id', d.cohort.id).eq('item_id', item.id).eq('person_id', me!.id).maybeSingle()), [item.id])
  const [body, setBody] = useState<string | null>(null)
  const [files, setFiles] = useState<FileList | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (loading) return <Loading />
  const sub: any = data
  const locked = sub?.grade != null
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null)
    try {
      const paths: string[] = [...(sub?.files ?? [])]
      for (const f of Array.from(files ?? [])) {
        if (f.size > 50 * 1024 * 1024) throw new Error(`${f.name} is larger than 50 MB`)
        const p = `submissions/${d.cohort.id}/${me!.id}/${item.id}/${Date.now()}_${safeName(f.name)}`
        const { error } = await sb.storage.from('lms').upload(p, f, { contentType: f.type || undefined })
        if (error) throw new Error(`${f.name}: ${error.message}`)
        paths.push(p)
      }
      const text = body ?? sub?.body ?? ''
      if (sub) await must(sb.from('lms_submissions').update({ body: text, files: paths }).eq('id', sub.id))
      else await must(sb.from('lms_submissions').insert({ cohort_id: d.cohort.id, item_id: item.id, person_id: me!.id, body: text, files: paths }))
      await sb.from('lms_progress').upsert({ cohort_id: d.cohort.id, item_id: item.id, person_id: me!.id }, { ignoreDuplicates: true })
      setFiles(null); setBody(null); re(); reload()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  async function removeFile(p: string) {
    if (!confirm('Remove this file from your submission?')) return
    await sb.storage.from('lms').remove([p])
    await sb.from('lms_submissions').update({ files: sub.files.filter((x: string) => x !== p) }).eq('id', sub.id)
    re()
  }
  return (
    <div style={{ marginTop: 18 }} className="stack">
      {sub && <div className={locked ? 'ok-note' : 'note'}>
        {locked ? <>Graded: <b>{sub.grade}</b> / {item.points}</> : <>Submitted {fmtDateTime(sub.updated_at)}. You can update it until it is graded.</>}
        {sub.feedback && <div style={{ marginTop: 8, whiteSpace: 'pre-wrap', color: 'var(--ink)' }}><b>Feedback:</b> {sub.feedback}</div>}
      </div>}
      <ErrorBox error={err} />
      {sub?.files?.length > 0 && (
        <div>{sub.files.map((p: string) => <FileRow key={p} path={p} onRemove={locked ? undefined : () => removeFile(p)} />)}</div>
      )}
      {!locked && (
        <form onSubmit={save}>
          <Field label="Notes or written answer"><textarea value={body ?? sub?.body ?? ''} onChange={(e) => setBody(e.target.value)} /></Field>
          <Field label="Attach files" hint="PDF, Word, PowerPoint, Excel or images. Up to 50 MB each."><input type="file" multiple onChange={(e) => setFiles(e.target.files)} /></Field>
          <button className="btn" disabled={busy}>{busy ? 'Uploading…' : sub ? 'Update submission' : 'Submit'}</button>
        </form>
      )}
    </div>
  )
}

function FileRow({ path, onRemove }: { path: string; onRemove?: () => void }) {
  const name = path.split('/').pop()!.replace(/^\d+_/, '')
  return (
    <div className="actions" style={{ padding: '4px 0' }}>
      <button className="btn link" onClick={async () => window.open(await signedUrl(path, name), '_blank', 'noopener')}>{name}</button>
      {onRemove && <button className="btn link" style={{ color: 'var(--bad)' }} onClick={onRemove}>remove</button>}
    </div>
  )
}

function GradeSubmissions({ item }: { item: any }) {
  const { d } = useCohort()
  const { data, error, reload } = useAsync(async () => {
    const [learners, subs]: any[] = await Promise.all([
      must(sb.from('lms_enrollments').select('person_id,group_name,lms_people(full_name)').eq('cohort_id', d.cohort.id).eq('role', 'learner').neq('status', 'withdrawn')),
      must(sb.from('lms_submissions').select('*').eq('cohort_id', d.cohort.id).eq('item_id', item.id)),
    ])
    return learners.map((l: any) => ({ ...l, sub: subs.find((s: any) => s.person_id === l.person_id) }))
      .sort((a: any, b: any) => (a.lms_people?.full_name ?? '').localeCompare(b.lms_people?.full_name ?? ''))
  }, [item.id])
  const [open, setOpen] = useState<string | null>(null)
  if (!data) return <ErrorBox error={error} />
  return (
    <div style={{ marginTop: 18 }}>
      <h3>Submissions ({data.filter((x: any) => x.sub).length} of {data.length})</h3>
      <table className="t">
        <thead><tr><th>Learner</th><th>Submitted</th><th className="num">Grade</th><th></th></tr></thead>
        <tbody>
          {data.map((r: any) => (
            <Fragment key={r.person_id}>
              <tr>
                <td>{r.lms_people?.full_name}<br /><small>{r.group_name}</small></td>
                <td>{r.sub ? fmtDateTime(r.sub.updated_at) : <small>—</small>}</td>
                <td className="num">{r.sub?.grade ?? (r.sub ? <span className="badge warn">to grade</span> : '')}</td>
                <td>{r.sub && <button className="btn secondary small" onClick={() => setOpen(open === r.person_id ? null : r.person_id)}>{open === r.person_id ? 'Close' : 'Review'}</button>}</td>
              </tr>
              {open === r.person_id && r.sub && (
                <tr><td colSpan={4}><GradeForm item={item} sub={r.sub} onSaved={() => { setOpen(null); reload() }} /></td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function GradeForm({ item, sub, onSaved }: any) {
  const [grade, setGrade] = useState(sub.grade ?? '')
  const [fb, setFb] = useState(sub.feedback ?? '')
  const [err, setErr] = useState<string | null>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(null)
    const g = grade === '' ? null : Number(grade)
    if (g != null && (isNaN(g) || g < 0 || g > Number(item.points))) return setErr(`Grade must be between 0 and ${item.points}`)
    try { await must(sb.from('lms_submissions').update({ grade: g, feedback: fb || null }).eq('id', sub.id)); onSaved() } catch (e: any) { setErr(e.message) }
  }
  return (
    <form onSubmit={save} style={{ background: '#fafbfc', padding: 14, border: '1px solid var(--line-2)' }}>
      {sub.body && <div style={{ whiteSpace: 'pre-wrap', marginBottom: 12 }}>{sub.body}</div>}
      {sub.files?.map((p: string) => <FileRow key={p} path={p} />)}
      <ErrorBox error={err} />
      <div className="row" style={{ marginTop: 12 }}>
        <Field label={`Grade (out of ${item.points})`}><input type="number" step="0.5" min={0} max={item.points} value={grade} onChange={(e) => setGrade(e.target.value)} /></Field>
      </div>
      <Field label="Feedback to learner"><textarea value={fb} onChange={(e) => setFb(e.target.value)} style={{ minHeight: 80 }} /></Field>
      <button className="btn small">Save grade</button>
    </form>
  )
}

function Discussion({ item }: { item: any }) {
  const { d, reload: reloadCohort } = useCohort()
  const { me } = useSession()
  const { data, error, reload } = useAsync(() => must(sb.from('lms_posts').select('*, lms_people(full_name,job_title)').eq('cohort_id', d.cohort.id).eq('item_id', item.id).order('created_at')), [item.id])
  const [text, setText] = useState('')
  const [reply, setReply] = useState<{ to: string; text: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const canPost = d.role !== 'observer'
  async function post(body: string, parent_id: string | null) {
    setErr(null)
    try {
      await must(sb.from('lms_posts').insert({ cohort_id: d.cohort.id, item_id: item.id, person_id: me!.id, body, parent_id }))
      if (d.role === 'learner' && !d.done.has(item.id)) { await sb.from('lms_progress').upsert({ cohort_id: d.cohort.id, item_id: item.id, person_id: me!.id }, { ignoreDuplicates: true }); reloadCohort() }
      reload()
    } catch (e: any) { setErr(e.message) }
  }
  async function hide(id: string) {
    if (!confirm('Hide this post from the discussion?')) return
    await sb.from('lms_posts').update({ deleted_at: new Date().toISOString() }).eq('id', id); reload()
  }
  const posts = (data ?? []).filter((p: any) => !p.parent_id)
  const Post = ({ p }: any) => (
    <div className="post">
      <div className="who"><b>{p.lms_people?.full_name}</b><small>{p.lms_people?.job_title} · {fmtDateTime(p.created_at)}{p.edited_at ? ' · edited' : ''}</small></div>
      {p.deleted_at ? <small><i>Post removed.</i></small> : <div style={{ whiteSpace: 'pre-wrap' }}>{p.body}</div>}
      <div className="actions" style={{ marginTop: 6 }}>
        {!p.parent_id && canPost && !p.deleted_at && <button className="btn link" onClick={() => setReply({ to: p.id, text: '' })}>Reply</button>}
        {(p.person_id === me!.id || d.teaches) && !p.deleted_at && <button className="btn link" style={{ color: 'var(--muted)' }} onClick={() => hide(p.id)}>Remove</button>}
      </div>
    </div>
  )
  return (
    <div style={{ marginTop: 18 }}>
      <ErrorBox error={err || error} />
      {canPost && (
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { post(text.trim(), null); setText('') } }} style={{ marginBottom: 18 }}>
          <Field label="Your post"><textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={20000} /></Field>
          <button className="btn" disabled={!text.trim()}>Post</button>
        </form>
      )}
      {!posts.length && <Empty>No posts yet.</Empty>}
      {posts.map((p: any) => (
        <div key={p.id}>
          <Post p={p} />
          <div className="replies">
            {(data ?? []).filter((r: any) => r.parent_id === p.id).map((r: any) => <Post key={r.id} p={r} />)}
            {reply?.to === p.id && (
              <form onSubmit={(e) => { e.preventDefault(); if (reply.text.trim()) { post(reply.text.trim(), p.id); setReply(null) } }} style={{ padding: '10px 0' }}>
                <textarea value={reply.text} onChange={(e) => setReply({ to: p.id, text: e.target.value })} style={{ minHeight: 70 }} autoFocus />
                <div className="actions" style={{ marginTop: 6 }}><button className="btn small">Reply</button><button type="button" className="btn link" onClick={() => setReply(null)}>Cancel</button></div>
              </form>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function Attendance({ item }: { item: any }) {
  const { d } = useCohort()
  const { data, reload } = useAsync(async () => {
    const [learners, att]: any[] = await Promise.all([
      must(sb.from('lms_enrollments').select('person_id,lms_people(full_name)').eq('cohort_id', d.cohort.id).eq('role', 'learner').neq('status', 'withdrawn')),
      must(sb.from('lms_attendance').select('*').eq('cohort_id', d.cohort.id).eq('item_id', item.id)),
    ])
    return learners.map((l: any) => ({ ...l, status: att.find((a: any) => a.person_id === l.person_id)?.status ?? '' }))
      .sort((a: any, b: any) => (a.lms_people?.full_name ?? '').localeCompare(b.lms_people?.full_name ?? ''))
  }, [item.id])
  async function mark(pid: string, status: string) {
    const { data: meId } = await sb.rpc('lms_me')
    if (!status) await sb.from('lms_attendance').delete().eq('cohort_id', d.cohort.id).eq('item_id', item.id).eq('person_id', pid)
    else await sb.from('lms_attendance').upsert({ cohort_id: d.cohort.id, item_id: item.id, person_id: pid, status, marked_by: meId, marked_at: new Date().toISOString() })
    reload()
  }
  async function allPresent() {
    const { data: meId } = await sb.rpc('lms_me')
    await sb.from('lms_attendance').upsert(data!.filter((r: any) => !r.status).map((r: any) => ({ cohort_id: d.cohort.id, item_id: item.id, person_id: r.person_id, status: 'present', marked_by: meId })))
    reload()
  }
  if (!data) return null
  return (
    <div style={{ marginTop: 24 }}>
      <div className="actions" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>Attendance</h3>
        <button className="btn secondary small" onClick={allPresent}>Mark unmarked as present</button>
      </div>
      <table className="t"><tbody>
        {data.map((r: any) => (
          <tr key={r.person_id}><td>{r.lms_people?.full_name}</td><td style={{ width: 160 }}>
            <select value={r.status} onChange={(e) => mark(r.person_id, e.target.value)}>
              <option value="">—</option><option>present</option><option>late</option><option>absent</option><option>excused</option>
            </select>
          </td></tr>
        ))}
      </tbody></table>
      {!data.length && <Empty>No learners enrolled.</Empty>}
    </div>
  )
}

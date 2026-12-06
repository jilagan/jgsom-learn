import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { sb, must, safeName } from '../../lib/supabase'
import { useAsync, ErrorBox, Empty, Field, Loading, Markdown } from '../../components/ui'
import { KIND_LABEL } from '../../lib/util'

const KINDS = ['page', 'live_session', 'assignment', 'discussion', 'quiz', 'file', 'link']

export function ProgramEditor() {
  const { pid } = useParams()
  const { data, error, loading, reload } = useAsync(async () => {
    const [program, modules, items, cohorts]: any[] = await Promise.all([
      must(sb.from('lms_programs').select('*, lms_centers(name)').eq('id', pid).single()),
      must(sb.from('lms_modules').select('*').eq('program_id', pid).order('position')),
      must(sb.from('lms_items').select('*').eq('program_id', pid).order('position')),
      must(sb.from('lms_cohorts').select('id,name,status').eq('program_id', pid).order('created_at')),
    ])
    const { data: can } = await sb.rpc('lms_manages_program', { pid })
    return { program, modules, items, cohorts, can: can === true }
  }, [pid])
  const [sel, setSel] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  if (loading && !data) return <Loading />
  if (!data) return <ErrorBox error={error} />
  const { program, modules, items, can } = data
  const selected = items.find((i: any) => i.id === sel)

  async function addModule() {
    const title = prompt('Module title'); if (!title) return
    try { await must(sb.from('lms_modules').insert({ program_id: pid, title, position: (modules.at(-1)?.position ?? 0) + 1 })); reload() } catch (e: any) { setErr(e.message) }
  }
  async function renameModule(m: any) {
    const title = prompt('Module title', m.title); if (!title) return
    const summary = prompt('Short note under the title (optional)', m.summary_md ?? '')
    await sb.from('lms_modules').update({ title, summary_md: summary || null }).eq('id', m.id); reload()
  }
  async function deleteModule(m: any) {
    if (!confirm(`Delete "${m.title}" and all its items? Learner work on those items will be deleted too.`)) return
    await sb.from('lms_modules').delete().eq('id', m.id); reload()
  }
  async function moveModule(m: any, dir: -1 | 1) {
    const k = modules.findIndex((x: any) => x.id === m.id); const o = modules[k + dir]; if (!o) return
    await Promise.all([sb.from('lms_modules').update({ position: o.position }).eq('id', m.id), sb.from('lms_modules').update({ position: m.position }).eq('id', o.id)])
    reload()
  }
  async function addItem(m: any, kind: string) {
    const its = items.filter((i: any) => i.module_id === m.id)
    try {
      const it: any = await must(sb.from('lms_items').insert({ program_id: pid, module_id: m.id, kind, title: 'New ' + KIND_LABEL[kind].toLowerCase(), position: (its.at(-1)?.position ?? 0) + 1, published: false }).select('id').single())
      setSel(it.id); reload()
    } catch (e: any) { setErr(e.message) }
  }
  async function moveItem(i: any, dir: -1 | 1) {
    const its = items.filter((x: any) => x.module_id === i.module_id)
    const k = its.findIndex((x: any) => x.id === i.id); const o = its[k + dir]; if (!o) return
    await Promise.all([sb.from('lms_items').update({ position: o.position }).eq('id', i.id), sb.from('lms_items').update({ position: i.position }).eq('id', o.id)])
    reload()
  }

  return (
    <div className="stack">
      <div className="crumbs"><Link to="/admin">Programs</Link> / {program.title}</div>
      <ErrorBox error={err} />
      <ProgramForm program={program} can={can} onSaved={reload} />
      <div className="grid2">
        <div className="panel">
          <div className="panel-h"><h3>Modules and items</h3>{can && <button className="btn secondary small" onClick={addModule}>Add module</button>}</div>
          {modules.map((m: any, mk: number) => (
            <div className="module" key={m.id}>
              <div className="module-h">
                <h3>{m.title}</h3>
                {can && <span className="actions">
                  <button className="btn link" disabled={mk === 0} onClick={() => moveModule(m, -1)}>↑</button>
                  <button className="btn link" disabled={mk === modules.length - 1} onClick={() => moveModule(m, 1)}>↓</button>
                  <button className="btn link" onClick={() => renameModule(m)}>Rename</button>
                  <button className="btn link" style={{ color: 'var(--bad)' }} onClick={() => deleteModule(m)}>Delete</button>
                </span>}
              </div>
              {items.filter((i: any) => i.module_id === m.id).map((i: any) => (
                <div key={i.id} className="item" style={{ cursor: 'pointer', background: sel === i.id ? '#eef2f7' : undefined }} onClick={() => setSel(i.id)}>
                  <span className="tag" style={{ border: 0, padding: 0 }}>{i.position}</span>
                  <span>{i.title} {!i.published && <span className="badge warn">unpublished</span>}</span>
                  <span className="tag">{KIND_LABEL[i.kind]}{Number(i.points) ? ` · ${i.points}` : ''}</span>
                </div>
              ))}
              {can && (
                <div style={{ padding: '8px 18px 14px 22px' }}>
                  <select value="" onChange={(e) => e.target.value && addItem(m, e.target.value)} style={{ width: 'auto', fontSize: 13 }}>
                    <option value="">+ Add item…</option>
                    {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  </select>
                </div>
              )}
            </div>
          ))}
          {!modules.length && <Empty>No modules yet.</Empty>}
        </div>
        <div className="stack" style={{ position: 'sticky', top: 72 }}>
          {selected ? <ItemForm key={selected.id} item={selected} can={can} onSaved={reload} onMove={(d: -1 | 1) => moveItem(selected, d)} onDeleted={() => { setSel(null); reload() }} />
            : <div className="panel"><Empty>Select an item to edit it.</Empty></div>}
          <div className="panel">
            <div className="panel-h"><h3>Cohorts</h3><Link to="/admin/cohorts">New cohort</Link></div>
            <table className="t"><tbody>
              {data.cohorts.map((c: any) => <tr key={c.id}><td><Link to={`/c/${c.id}`}>{c.name}</Link></td><td>{c.status}</td></tr>)}
            </tbody></table>
          </div>
        </div>
      </div>
    </div>
  )
}

function ProgramForm({ program, can, onSaved }: any) {
  const [f, setF] = useState({ title: program.title, code: program.code ?? '', summary: program.summary ?? '', description_md: program.description_md ?? '', published: program.published })
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await sb.from('lms_programs').update({ ...f, code: f.code || null, updated_at: new Date().toISOString() }).eq('id', program.id)
    setMsg(error ? error.message : 'Saved.'); onSaved()
  }
  return (
    <form className="panel" onSubmit={save}>
      <div className="panel-h">
        <div><div className="eyebrow">{program.lms_centers?.name} · {program.code}</div><h2 style={{ margin: 0 }}>{program.title}</h2></div>
        <button type="button" className="btn secondary small" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Edit program details'}</button>
      </div>
      {open && (
        <div className="panel-b">
          {msg && <div className="note">{msg}</div>}
          <div className="row">
            <Field label="Title"><input disabled={!can} required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="Code"><input disabled={!can} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
          </div>
          <Field label="One-line summary"><input disabled={!can} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
          <Field label="Description (Markdown)"><textarea disabled={!can} value={f.description_md} onChange={(e) => setF({ ...f, description_md: e.target.value })} style={{ minHeight: 180 }} /></Field>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14 }}><input type="checkbox" disabled={!can} checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} /> Ready for delivery</label>
          {can && <button className="btn">Save program</button>}
        </div>
      )}
    </form>
  )
}

function ItemForm({ item, can, onSaved, onDeleted, onMove }: any) {
  const [f, setF] = useState({ ...item, max_attempts: item.settings?.max_attempts ?? 1 })
  const [preview, setPreview] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }))
  async function save(e?: React.FormEvent) {
    e?.preventDefault(); setErr(null); setMsg(null)
    try {
      await must(sb.from('lms_items').update({
        title: f.title, body_md: f.body_md || null, url: f.url?.trim() || null, duration_min: f.duration_min ? Number(f.duration_min) : null,
        points: Number(f.points) || 0, required: f.required, published: f.published, file_path: f.file_path || null,
        settings: { ...(item.settings ?? {}), ...(item.kind === 'quiz' ? { max_attempts: Number(f.max_attempts) || 1 } : {}) },
        updated_at: new Date().toISOString(),
      }).eq('id', item.id))
      setMsg('Saved.'); onSaved()
    } catch (e: any) { setErr(e.message) }
  }
  async function upload(file: File) {
    setBusy(true); setErr(null)
    try {
      const p = `programs/${item.program_id}/${item.id}/${Date.now()}_${safeName(file.name)}`
      const { error } = await sb.storage.from('lms').upload(p, file, { contentType: file.type || undefined })
      if (error) throw new Error(error.message)
      if (f.file_path) await sb.storage.from('lms').remove([f.file_path])
      set('file_path', p)
      await must(sb.from('lms_items').update({ file_path: p }).eq('id', item.id)); onSaved()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  async function del() {
    if (!confirm(`Delete "${item.title}"? Learner work on it will be deleted too.`)) return
    if (item.file_path) await sb.storage.from('lms').remove([item.file_path])
    await sb.from('lms_items').delete().eq('id', item.id); onDeleted()
  }
  return (
    <form className="panel" onSubmit={save}>
      <div className="panel-h">
        <h3>{KIND_LABEL[item.kind]}</h3>
        {can && <span className="actions"><button type="button" className="btn link" onClick={() => onMove(-1)}>↑</button><button type="button" className="btn link" onClick={() => onMove(1)}>↓</button></span>}
      </div>
      <div className="panel-b">
        <ErrorBox error={err} />{msg && <div className="ok-note">{msg}</div>}
        <fieldset disabled={!can} style={{ border: 0, padding: 0, margin: 0 }}>
          <Field label="Title"><input required value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
          <Field label={item.kind === 'page' ? 'Content (Markdown)' : 'Instructions (Markdown)'}>
            {preview ? <div style={{ border: '1px solid var(--line)', padding: 12, borderRadius: 4, minHeight: 120 }}><Markdown md={f.body_md} /></div>
              : <textarea value={f.body_md ?? ''} onChange={(e) => set('body_md', e.target.value)} style={{ minHeight: item.kind === 'page' ? 280 : 140 }} />}
          </Field>
          <button type="button" className="btn link" onClick={() => setPreview(!preview)} style={{ marginBottom: 12 }}>{preview ? 'Edit' : 'Preview'}</button>
          {item.kind === 'link' && <Field label="URL" hint="YouTube and Vimeo links play inside the page."><input type="url" placeholder="https://" value={f.url ?? ''} onChange={(e) => set('url', e.target.value)} /></Field>}
          {item.kind === 'file' && (
            <Field label="File" hint={f.file_path ? `Current: ${f.file_path.split('/').pop()!.replace(/^\d+_/, '')}` : 'Up to 50 MB'}>
              <input type="file" disabled={busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </Field>
          )}
          {item.kind === 'live_session' && <Field label="Duration (minutes)"><input type="number" min={0} value={f.duration_min ?? ''} onChange={(e) => set('duration_min', e.target.value)} /></Field>}
          {['assignment', 'discussion'].includes(item.kind) && <Field label="Points"><input type="number" min={0} value={f.points} onChange={(e) => set('points', e.target.value)} /></Field>}
          {item.kind === 'quiz' && <Field label="Attempts allowed"><input type="number" min={1} max={10} value={f.max_attempts} onChange={(e) => set('max_attempts', e.target.value)} /></Field>}
          <div className="actions" style={{ marginBottom: 14 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={f.published} onChange={(e) => set('published', e.target.checked)} /> Published</label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={f.required} onChange={(e) => set('required', e.target.checked)} /> Required for completion</label>
          </div>
        </fieldset>
        {can && <div className="actions"><button className="btn">Save</button><button type="button" className="btn danger" onClick={del}>Delete</button></div>}
        {item.kind === 'quiz' && <QuizEditor item={item} can={can} onPoints={(p: number) => sb.from('lms_items').update({ points: p }).eq('id', item.id).then(onSaved)} />}
      </div>
    </form>
  )
}

function QuizEditor({ item, can, onPoints }: any) {
  const { data, reload } = useAsync(async () => {
    const qs: any[] = await must(sb.from('lms_quiz_questions').select('*').eq('item_id', item.id).order('position'))
    const keys: any[] = qs.length ? await must(sb.from('lms_quiz_keys').select('*').in('question_id', qs.map((q) => q.id))) : []
    return qs.map((q) => ({ ...q, correct: keys.find((k) => k.question_id === q.id)?.correct ?? [] }))
  }, [item.id])
  const [err, setErr] = useState<string | null>(null)
  async function sync(qs: any[]) {
    await onPoints(qs.reduce((s, q) => s + Number(q.points || 0), 0))
  }
  async function add() {
    try {
      const q: any = await must(sb.from('lms_quiz_questions').insert({ item_id: item.id, prompt: 'New question', options: ['Option A', 'Option B'], position: (data?.length ?? 0) + 1 }).select('*').single())
      await must(sb.from('lms_quiz_keys').insert({ question_id: q.id, correct: ['0'] }))
      reload(); sync([...(data ?? []), q])
    } catch (e: any) { setErr(e.message) }
  }
  return (
    <div style={{ marginTop: 22, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
      <div className="actions" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>Questions</h3>{can && <button type="button" className="btn secondary small" onClick={add}>Add question</button>}</div>
      <ErrorBox error={err} />
      {data?.map((q: any, n: number) => <QuestionRow key={q.id} q={q} n={n} can={can} onChanged={() => { reload(); }} onPoints={() => reload()} />)}
      {data && <small>Total points: {data.reduce((s: number, q: any) => s + Number(q.points), 0)}. Answer keys are never sent to learners; grading runs on the server.</small>}
      {data && can && <div><button type="button" className="btn link" onClick={() => sync(data)}>Update item points from questions</button></div>}
    </div>
  )
}

function QuestionRow({ q, n, can, onChanged }: any) {
  const [f, setF] = useState({ prompt: q.prompt, qtype: q.qtype, options: (q.options as string[]).join('\n'), points: q.points, correct: (q.correct as string[]) })
  const [saved, setSaved] = useState(false)
  const opts = f.options.split('\n').map((s: string) => s.trim()).filter(Boolean)
  async function save() {
    await sb.from('lms_quiz_questions').update({ prompt: f.prompt, qtype: f.qtype, options: f.qtype === 'text' ? [] : opts, points: Number(f.points) || 0 }).eq('id', q.id)
    await sb.from('lms_quiz_keys').upsert({ question_id: q.id, correct: f.qtype === 'text' ? [] : f.correct.filter((c: string) => Number(c) < opts.length) })
    setSaved(true); setTimeout(() => setSaved(false), 1500); onChanged()
  }
  async function del() { if (confirm('Delete this question?')) { await sb.from('lms_quiz_questions').delete().eq('id', q.id); onChanged() } }
  const toggle = (k: number) => setF({ ...f, correct: f.qtype === 'multi' ? (f.correct.includes(String(k)) ? f.correct.filter((c: string) => c !== String(k)) : [...f.correct, String(k)]) : [String(k)] })
  return (
    <fieldset disabled={!can} style={{ border: '1px solid var(--line-2)', borderRadius: 4, padding: 12, margin: '12px 0' }}>
      <legend style={{ fontSize: 13, color: 'var(--muted)' }}>Question {n + 1}</legend>
      <Field label="Prompt"><textarea value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} style={{ minHeight: 60 }} /></Field>
      <div className="row">
        <Field label="Type"><select value={f.qtype} onChange={(e) => setF({ ...f, qtype: e.target.value })}><option value="single">One answer</option><option value="multi">Several answers</option><option value="text">Written (graded by facilitator)</option></select></Field>
        <Field label="Points"><input type="number" min={0} value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></Field>
      </div>
      {f.qtype !== 'text' && <>
        <Field label="Options, one per line"><textarea value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} style={{ minHeight: 80 }} /></Field>
        <div style={{ fontSize: 13, marginBottom: 10 }}>Correct: {opts.map((o: string, k: number) => (
          <label key={k} style={{ marginRight: 12, whiteSpace: 'nowrap' }}><input type={f.qtype === 'multi' ? 'checkbox' : 'radio'} checked={f.correct.includes(String(k))} onChange={() => toggle(k)} /> {o.slice(0, 30)}</label>
        ))}</div>
      </>}
      {can && <div className="actions"><button type="button" className="btn small" onClick={save}>{saved ? 'Saved' : 'Save question'}</button><button type="button" className="btn link" style={{ color: 'var(--bad)' }} onClick={del}>Delete</button></div>}
    </fieldset>
  )
}

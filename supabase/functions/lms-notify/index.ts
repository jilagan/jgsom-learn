// Signed-in staff only: emails enrollment notices or announcements to a cohort.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, esc, sendMail, APP_URL } from '../_shared/mail.ts'

const URL_ = Deno.env.get('SUPABASE_URL')!
const db = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

Deno.serve(async (req) => {
  const h = { ...cors(req), 'Content-Type': 'application/json' }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h })
  const fail = (s: number, m: string) => new Response(JSON.stringify({ error: m }), { status: s, headers: h })
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return fail(401, 'Sign in first')
  const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })

  let body: { type?: string; cohort_id?: string; person_ids?: string[]; announcement_id?: string }
  try { body = await req.json() } catch { return fail(400, 'Bad request') }
  const cohortId = body.cohort_id ?? ''
  const { data: allowed } = await user.rpc('lms_teaches', { c: cohortId })
  if (allowed !== true) return fail(403, 'Not allowed for this cohort')

  const { data: cohort } = await db.from('lms_cohorts').select('id, name, status, starts_on, lms_programs(title)').eq('id', cohortId).single()
  if (!cohort) return fail(404, 'Cohort not found')
  const programTitle = (cohort as any).lms_programs?.title ?? ''

  let q = db.from('lms_enrollments').select('role, person_id, lms_people(email, full_name, active)').eq('cohort_id', cohortId).neq('status', 'withdrawn')
  if (body.person_ids?.length) q = q.in('person_id', body.person_ids.slice(0, 300))
  const { data: rows } = await q
  const recipients = (rows ?? []).map((r: any) => ({ role: r.role, ...r.lms_people })).filter((p: any) => p.active && p.email)

  let subject = ''
  let html = (p: any) => ''
  if (body.type === 'enrollment') {
    subject = `You're enrolled: ${programTitle}`
    html = (p) => `<p>Hi ${esc((p.full_name || '').split(' ')[0] || 'there')},</p>
<p>You have been added to <b>${esc(programTitle)}</b> (${esc(cohort.name)}) as ${p.role === 'observer' ? 'an observer' : 'a ' + esc(p.role)}.</p>
<p>To sign in, open <a href="${APP_URL}">${APP_URL}</a> and enter this email address. We will send you a 6-digit code. No password is needed.</p>`
  } else if (body.type === 'announcement') {
    const { data: a } = await db.from('lms_announcements').select('title, body').eq('id', body.announcement_id ?? '').eq('cohort_id', cohortId).single()
    if (!a) return fail(404, 'Announcement not found')
    subject = `[${programTitle}] ${a.title}`
    html = () => `<p><b>${esc(a.title)}</b></p><div style="white-space:pre-wrap">${esc(a.body)}</div>
<p><a href="${APP_URL}#/c/${cohortId}">Open the course</a></p>`
  } else return fail(400, 'Unknown type')

  let sent = 0
  const failed: string[] = []
  for (const p of recipients) {
    try { await sendMail(db, p.email, subject, html(p)); sent++ } catch { failed.push(p.email) }
  }
  return new Response(JSON.stringify({ sent, failed }), { headers: h })
})

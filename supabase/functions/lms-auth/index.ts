// Public endpoint: emails a 6-digit sign-in code to people registered in the LMS.
// Always answers the same way so it can't be used to find out who is enrolled.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, esc, sendMail, APP_URL } from '../_shared/mail.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

Deno.serve(async (req) => {
  const h = { ...cors(req), 'Content-Type': 'application/json' }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h })
  if (req.method !== 'POST') return new Response('{}', { status: 405, headers: h })
  const ok = () => new Response(JSON.stringify({ ok: true }), { headers: h })

  let email = ''
  try { email = String((await req.json()).email ?? '').trim().toLowerCase() } catch { /* ignore */ }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return new Response(JSON.stringify({ error: 'Enter a valid email address.' }), { status: 400, headers: h })
  }
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null

  const since15 = new Date(Date.now() - 15 * 60_000).toISOString()
  const since60 = new Date(Date.now() - 60 * 60_000).toISOString()
  const [{ count: perEmail }, { count: perIp }] = await Promise.all([
    db.from('lms_login_requests').select('id', { count: 'exact', head: true }).eq('email', email).gte('at', since15),
    ip ? db.from('lms_login_requests').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('at', since60)
       : Promise.resolve({ count: 0 }),
  ])
  if ((perIp ?? 0) >= 30) return new Response(JSON.stringify({ error: 'Too many requests. Try again later.' }), { status: 429, headers: h })
  await db.from('lms_login_requests').insert({ email, ip })
  if ((perEmail ?? 0) >= 3) return ok()

  const { data: person } = await db.from('lms_people').select('id, full_name, user_id').eq('email', email).eq('active', true).maybeSingle()
  if (!person) return ok()

  try {
    if (!person.user_id) {
      const { error } = await db.auth.admin.createUser({ email, email_confirm: true })
      if (error && !/already/i.test(error.message)) throw error
    }
    const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email })
    if (error) throw error
    const code = data.properties?.email_otp
    if (!code) throw new Error('No code generated')
    const name = person.full_name ? esc(person.full_name.split(' ')[0]) : 'there'
    await sendMail(db, email, `Your sign-in code: ${code}`, `
<p>Hi ${name},</p>
<p>Your sign-in code for JGSOM Executive Learning is:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:bold;font-family:Consolas,Menlo,monospace;margin:16px 0">${esc(code)}</p>
<p>It expires in 60 minutes and works once. Enter it on the sign-in page at <a href="${APP_URL}">${APP_URL}</a>.</p>
<p>If you did not ask for this code, you can ignore this email.</p>`)
  } catch (e) {
    console.error('lms-auth', email, e instanceof Error ? e.message : e)
  }
  return ok()
})

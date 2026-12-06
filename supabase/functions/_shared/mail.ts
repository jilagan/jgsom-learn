// Sends mail through the Gmail account already connected to this Supabase project (settings.id = 1).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

const CLIENT_ID = Deno.env.get('GMAIL_CLIENT_ID') ?? ''
const CLIENT_SECRET = Deno.env.get('GMAIL_CLIENT_SECRET') ?? ''
export const SENDER_NAME = 'JGSOM Executive Learning'
export const APP_URL = Deno.env.get('LMS_APP_URL') ?? 'https://jobenilagan.com/jgsom-learn/'

let token: string | null = null
let expiry = 0

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

function b64url(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function subjectHeader(s: string): string {
  if (!/[^\x00-\x7F]/.test(s)) return s
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return `=?UTF-8?B?${btoa(bin)}?=`
}

export async function sendMail(db: SupabaseClient, to: string, subject: string, bodyHtml: string) {
  const { data: settings, error } = await db.from('settings').select('gmail_refresh_token, gmail_connected_email').eq('id', 1).single()
  if (error || !settings?.gmail_refresh_token) throw new Error('Mail sender not configured')
  if (!token || Date.now() > expiry - 60_000) {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: settings.gmail_refresh_token, client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
    })
    const j = await r.json()
    if (!j.access_token) throw new Error('Mail token exchange failed')
    token = j.access_token
    expiry = Date.now() + (j.expires_in ?? 3600) * 1000
  }
  const from = settings.gmail_connected_email
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1a1a1a;max-width:560px">
${bodyHtml}
<p style="color:#6b6b6b;font-size:12px;margin-top:28px;border-top:1px solid #e3e3e3;padding-top:12px">JGSOM Executive Learning · John Gokongwei School of Management, Ateneo de Manila University</p></div>`
  const raw = [
    `From: ${SENDER_NAME} <${from}>`,
    `To: ${to}`,
    `Subject: ${subjectHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8',
    '',
    html,
  ].join('\r\n')
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: b64url(raw) }),
  })
  if (!res.ok) throw new Error(`Mail send failed (${res.status})`)
}

const ORIGINS = (Deno.env.get('LMS_ORIGINS') ?? 'https://jobenilagan.com,https://jilagan.github.io,http://localhost:5173').split(',')
export function cors(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

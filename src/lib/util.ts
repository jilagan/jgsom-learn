import { marked } from 'marked'
import DOMPurify from 'dompurify'

marked.setOptions({ gfm: true, breaks: false })
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer') }
})

export function mdToHtml(md?: string | null) {
  return DOMPurify.sanitize(marked.parse(md ?? '', { async: false }) as string, { FORBID_TAGS: ['style', 'iframe', 'form', 'input'] })
}

const TZ = 'Asia/Manila'
export const fmtDate = (s?: string | null) => s ? new Date(s).toLocaleDateString('en-PH', { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric' }) : ''
export const fmtDateTime = (s?: string | null) => s ? new Date(s).toLocaleString('en-PH', { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''

// <input type="datetime-local"> works in local time; we store UTC and show Manila time
export function toLocalInput(s?: string | null) {
  if (!s) return ''
  const d = new Date(s)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)
  const g = (t: string) => parts.find((p) => p.type === t)?.value
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`
}
export function fromLocalInput(v: string) {
  if (!v) return null
  return new Date(v + ':00+08:00').toISOString()
}

export const KIND_LABEL: Record<string, string> = {
  page: 'Reading', file: 'File', link: 'Link', live_session: 'Session', quiz: 'Quiz', assignment: 'Assignment', discussion: 'Discussion',
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const cell = (v: any) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s   // stop spreadsheet formula injection
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const blob = new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

export function embedUrl(url?: string | null) {
  if (!url) return null
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`
  const vm = url.match(/vimeo\.com\/(\d+)/)
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`
  return null
}

import type { Matter } from './db'
import { fmt, addDays } from './dates'

export function caseLine(m: Matter): string {
  return [m.caseType, m.caseNo].filter(Boolean).join(' ')
}

export function matterSummary(m: Matter): string {
  return [
    m.title,
    caseLine(m) && `Case: ${caseLine(m)}`,
    m.cnr && `CNR: ${m.cnr}`,
    (m.court || m.judge) && `Court: ${[m.court, m.judge].filter(Boolean).join(', ')}`,
    m.stage && `Stage: ${m.stage}`,
    `Next date: ${m.nextDate ? fmt(m.nextDate, { weekday: true }) : 'not fixed'}`
  ]
    .filter(Boolean)
    .join('\n')
}

export function dayBoard(date: string, matters: Matter[]): string {
  const lines = [`Cause list ${fmt(date, { weekday: true })} (${matters.length})`, '']
  matters.forEach((m, i) => {
    lines.push(`${i + 1}. ${m.title}${caseLine(m) ? ` (${caseLine(m)})` : ''}`)
    const where = [m.court, m.judge].filter(Boolean).join(', ')
    if (where) lines.push(`   ${where}`)
    if (m.stage) lines.push(`   ${m.stage}`)
  })
  return lines.join('\n')
}

/** Native share sheet on iPhone/Mac Safari; WhatsApp link elsewhere. */
export async function shareText(text: string, phone?: string) {
  if (!phone && (navigator as any).share) {
    try {
      await (navigator as any).share({ text })
      return
    } catch (e: any) {
      if (e?.name === 'AbortError') return
    }
  }
  const p = (phone || '').replace(/\D/g, '')
  const num = p.length === 10 ? '91' + p : p
  window.open(`https://wa.me/${num}?text=${encodeURIComponent(text)}`, '_blank')
}

export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

const esc = (s: string) => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n')

/** One all-day calendar event for the next hearing, for Apple/Google Calendar. */
export function downloadIcs(m: Matter) {
  if (!m.nextDate) return
  const d = m.nextDate.replace(/-/g, '')
  const end = addDays(m.nextDate, 1).replace(/-/g, '')
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Case Diary//EN',
    'BEGIN:VEVENT',
    `UID:${m.id}-${d}@case-diary`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${esc(`Hearing: ${m.title}`)}`,
    `DESCRIPTION:${esc(matterSummary(m))}`,
    m.court ? `LOCATION:${esc(m.court)}` : '',
    'BEGIN:VALARM',
    'TRIGGER:-PT15H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Hearing tomorrow',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ]
    .filter(Boolean)
    .join('\r\n')
  download(`hearing-${m.nextDate}.ics`, ics, 'text/calendar')
}

export function download(name: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const pad = (n: number) => String(n).padStart(2, '0')

/** Local date as YYYY-MM-DD (not UTC, so it matches the advocate's day in India). */
export function iso(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const today = () => iso()

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return iso(new Date(y, m - 1, d + days))
}

export function toDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function valid(y: number, m: number, d: number): string | undefined {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1950 || y > 2100) return undefined
  const dt = new Date(y, m - 1, d)
  if (dt.getMonth() !== m - 1) return undefined
  return `${y}-${pad(m)}-${pad(d)}`
}

/**
 * Parse the date styles used on eCourts and typed by people:
 * "15th December 2026", "15-12-2026", "15/12/2026", "15.12.26", "2026-12-15", "December 15, 2026".
 * Indian order (day first) is assumed for numeric dates.
 */
export function parseDate(text?: string | null): string | undefined {
  if (!text) return undefined
  const s = text.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ')
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/)
  if (m) return valid(+m[3], +m[2], +m[1])
  m = s.match(/(\d{1,2})[\s-]+([a-z]{3,9})[\s-]+(\d{2,4})/)
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3))
    if (mi >= 0) return valid(+m[3], mi + 1, +m[1])
  }
  m = s.match(/([a-z]{3,9})\s+(\d{1,2})\s+(\d{4})/)
  if (m) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3))
    if (mi >= 0) return valid(+m[3], mi + 1, +m[2])
  }
  return undefined
}

export function fmt(isoDate?: string, opts: { weekday?: boolean } = {}): string {
  if (!isoDate) return '—'
  const d = toDate(isoDate)
  return d.toLocaleDateString('en-IN', {
    weekday: opts.weekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
}

/** "Today", "Tomorrow", "Yesterday", "in 5 days", "3 days ago". */
export function relative(isoDate?: string): string {
  if (!isoDate) return ''
  const diff = Math.round((toDate(isoDate).getTime() - toDate(today()).getTime()) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`
}

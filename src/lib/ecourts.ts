import { parseDate } from './dates'

export const ECOURTS_URL = 'https://services.ecourts.gov.in/ecourtindia_v6/'
export const CNR_RE = /^[A-Z]{4}\d{12}$/

export const cleanCnr = (s?: string) => (s || '').replace(/[\s-]/g, '').toUpperCase()
export const isCnr = (s?: string) => CNR_RE.test(cleanCnr(s))

/** What we pull out of an eCourts case page, from any source. */
export interface EcourtsCase {
  cnr?: string
  caseType?: string
  caseNo?: string
  filingNo?: string
  firstDate?: string
  nextDate?: string
  decisionDate?: string
  stage?: string
  judge?: string
  court?: string
  lastDate?: string
  petitioner?: string
  respondent?: string
  disposed: boolean
  history: { businessDate?: string; hearingDate?: string; purpose?: string }[]
  fields: Record<string, string>
}

// Labels as they appear on the eCourts v6 case status page.
const LABELS: [keyof EcourtsCase | string, string[]][] = [
  ['caseType', ['case type']],
  ['filingNo', ['filing number']],
  ['caseNo', ['registration number']],
  ['cnr', ['cnr number']],
  ['firstDate', ['first hearing date']],
  ['nextDate', ['next hearing date']],
  ['decisionDate', ['decision date']],
  ['stage', ['case stage', 'stage of case']],
  ['status', ['case status']],
  ['disposal', ['nature of disposal']],
  ['judge', ['court number and judge', 'coram']]
]

const ALL_LABELS = LABELS.flatMap(([, l]) => l).concat([
  'filing date',
  'registration date',
  'petitioner and advocate',
  'respondent and advocate',
  'acts',
  'case history',
  'interim orders',
  'final orders'
])

function cut(value: string): string {
  // A value runs until the next known label on the same line.
  let v = value
  for (const l of ALL_LABELS) {
    const i = v.toLowerCase().indexOf(l)
    if (i > 0) v = v.slice(0, i)
  }
  return v.replace(/^[\s:–-]+/, '').replace(/\s+/g, ' ').trim()
}

function fromFields(fields: Record<string, string>): EcourtsCase {
  const lower: Record<string, string> = {}
  for (const [k, v] of Object.entries(fields)) lower[k.toLowerCase().replace(/\s+/g, ' ').trim()] = v
  const get = (keys: string[]) => {
    for (const [k, v] of Object.entries(lower)) if (keys.some(x => k.startsWith(x)) && v) return cut(v)
    return undefined
  }
  const out: EcourtsCase = { disposed: false, history: [], fields }
  for (const [key, labels] of LABELS) {
    const v = get(labels)
    if (v) (out as any)[key] = v
  }
  for (const k of ['firstDate', 'nextDate', 'decisionDate'] as const) {
    if (out[k]) out[k] = parseDate(out[k]) || undefined
  }
  if (out.caseNo) out.caseNo = out.caseNo.replace(/registration date.*$/i, '').trim()
  if (out.cnr) out.cnr = cleanCnr(out.cnr.split(/\s/)[0])
  const status = `${(out as any).status || ''} ${(out as any).disposal || ''}`.toLowerCase()
  out.disposed = !!out.decisionDate || /dispos|decided/.test(status)
  out.petitioner = lower['petitioner and advocate']
  out.respondent = lower['respondent and advocate']
  return out
}

/**
 * Parse text copied from the eCourts case status page (select all → copy → paste).
 * Works with the official site, the eCourts Services app share text, and our Mac fetcher's case.txt.
 */
export function parseEcourtsText(text: string): EcourtsCase {
  const fields: Record<string, string> = {}
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.replace(/\t/g, ' ').trim())
  const joined = lines.join('\n')
  for (const label of ALL_LABELS) {
    const re = new RegExp(label.replace(/ /g, '\\s+') + '\\s*:?\\s*([^\\n]*)', 'i')
    const m = joined.match(re)
    if (m && m[1] && !/^(and advocate)/i.test(m[1])) fields[label] = m[1]
  }
  // Party blocks: lines after the heading until the next heading.
  const block = (heading: RegExp) => {
    const i = lines.findIndex(l => heading.test(l))
    if (i < 0) return undefined
    const out: string[] = []
    for (let j = i + 1; j < lines.length && out.length < 8; j++) {
      const l = lines[j]
      if (!l) continue
      if (/^(respondent and advocate|acts|under act|case history|interim orders|final orders|fir details|category details)/i.test(l)) break
      out.push(l)
    }
    return out.join(' ').replace(/\s+/g, ' ').trim() || undefined
  }
  const pet = block(/^petitioner and advocate/i)
  const res = block(/^respondent and advocate/i)
  if (pet) fields['petitioner and advocate'] = pet
  if (res) fields['respondent and advocate'] = res
  // Fall back to a raw CNR anywhere in the text.
  if (!fields['cnr number']) {
    const m = joined.toUpperCase().match(/\b[A-Z]{4}\d{12}\b/)
    if (m) fields['cnr number'] = m[0]
  }
  const out = fromFields(fields)
  // Case history rows: "<judge> <business date> <hearing date> <purpose>"
  const dateRe = /(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})/g
  const hi = lines.findIndex(l => /^case history/i.test(l))
  if (hi >= 0) {
    for (const l of lines.slice(hi + 1)) {
      if (/^(interim orders|final orders|order number)/i.test(l)) break
      const ds = l.match(dateRe)
      if (!ds) continue
      const purpose = l.slice(l.lastIndexOf(ds[ds.length - 1]) + ds[ds.length - 1].length).trim()
      out.history.push({
        businessDate: parseDate(ds[0]),
        hearingDate: ds[1] ? parseDate(ds[1]) : undefined,
        purpose: purpose || undefined
      })
    }
  }
  return out
}

/** Parse a case.json saved by the free Mac fetcher (ecourts-free-fetcher/fetch_case.py). */
export function parseFetcherJson(json: any): EcourtsCase {
  const out = fromFields(json?.fields || {})
  if (!out.cnr && json?.cnr) out.cnr = cleanCnr(json.cnr)
  // Case history table: rows of [judge, business on date, hearing date, purpose]
  for (const table of json?.tables || []) {
    const head = (table[0] || []).join(' ').toLowerCase()
    if (head.includes('hearing date') && head.includes('purpose')) {
      for (const row of table.slice(1)) {
        out.history.push({
          businessDate: parseDate(row[1]),
          hearingDate: parseDate(row[2]),
          purpose: row[3] || undefined
        })
      }
    }
  }
  return out
}

/** Parse the summary CSV the Mac fetcher writes (one row per CNR). */
export function parseFetcherCsv(text: string): EcourtsCase[] {
  const rows = parseCsv(text)
  if (rows.length < 2) return []
  const head = rows[0]
  return rows.slice(1).map(r => {
    const fields: Record<string, string> = {}
    head.forEach((h, i) => (fields[h] = r[i] || ''))
    const c = fromFields({
      'case type': fields['Case Type'],
      'filing number': fields['Filing Number'],
      'registration number': fields['Registration Number'],
      'cnr number': fields['CNR'],
      'first hearing date': fields['First Hearing Date'],
      'next hearing date': fields['Next Hearing Date'],
      'decision date': fields['Decision Date'],
      'case stage': fields['Case Stage / Status'],
      'court number and judge': fields['Court Number and Judge'],
      'petitioner and advocate': fields['Petitioner'],
      'respondent and advocate': fields['Respondent']
    })
    if (/not fetched/i.test(fields['Case Stage / Status'] || '')) c.stage = undefined
    return c
  })
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++
      else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') row.push(cell), (cell = '')
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell), rows.push(row), (row = []), (cell = '')
    } else cell += ch
  }
  if (cell || row.length) row.push(cell), rows.push(row)
  return rows.filter(r => r.some(c => c.trim()))
}

/** A short title from the party blocks, e.g. "Ramesh Sharma v. State of UP". */
export function titleFromParties(pet?: string, res?: string): string | undefined {
  const first = (s?: string) =>
    s
      ?.replace(/^1\)\s*/, '')
      .split(/\s+advocate\b|\s2\)|\s*,/i)[0]
      .trim()
  const p = first(pet)
  const r = first(res)
  if (p && r) return `${p} v. ${r}`
  return p || r
}

/** "AMAN KUMAR" → "Aman Kumar"; in mixed text only long all-capital words ("DEEPAK alias Manji"). Short ones like HUF stay. */
export const nameCase = (s?: string) => {
  if (!s) return s
  const all = s === s.toUpperCase()
  return s
    .replace(/\p{L}+/gu, w => (w === w.toUpperCase() && (all || w.length > 3) ? w[0] + w.slice(1).toLowerCase() : w))
    .replace(/\bM\/S\b/gi, 'M/s')
}

const masked = (s?: string) => !s || /^x+$/i.test(s.trim())

/**
 * Parse the "My Cases" list exported from the eCourts Services app (myCases.txt):
 * a JSON array of cases, each a JSON object or a JSON string, with cino, type_name, reg_no, ...
 */
export function parseMyCases(text: string): EcourtsCase[] | undefined {
  let arr: unknown
  try {
    arr = JSON.parse(text.trim()) // trim() also drops a byte-order mark
  } catch {
    return undefined
  }
  if (!Array.isArray(arr)) return undefined
  const rows = arr.map(x => (typeof x === 'string' ? (() => { try { return JSON.parse(x) } catch { return undefined } })() : x)).filter(r => r && typeof r === 'object' && r.cino)
  if (!rows.length) return undefined
  const d = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined)
  return rows.map((r: Record<string, any>) => {
    const pet = masked(r.petparty_name) ? undefined : nameCase(String(r.petparty_name).trim())
    const res = masked(r.resparty_name) ? undefined : nameCase(String(r.resparty_name).trim())
    const fields: Record<string, string> = {}
    for (const [k, v] of Object.entries(r)) if (v !== null && v !== '' && typeof v !== 'object') fields[k] = String(v)
    const decided = d(r.date_of_decision)
    return {
      cnr: cleanCnr(r.cino),
      caseType: r.type_name?.trim() || undefined,
      caseNo: r.reg_no && Number(r.reg_no) ? `${Number(r.reg_no)}/${r.reg_year}` : undefined,
      filingNo: r.fil_no && Number(r.fil_no) ? `${Number(r.fil_no)}/${r.fil_year}` : undefined,
      nextDate: decided ? undefined : d(r.date_next_list),
      lastDate: d(r.date_last_list),
      decisionDate: decided,
      court: r.establishment_name?.trim() || undefined,
      petitioner: pet,
      respondent: res,
      disposed: !!decided,
      history: [],
      fields
    }
  })
}

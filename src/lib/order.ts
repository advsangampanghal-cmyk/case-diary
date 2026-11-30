import { parseDate } from './dates'

/**
 * Read a court's daily order (the PDF or text from the court website / eCourts "Orders"),
 * e.g. a Delhi district court order:
 *
 *   13 CC NI ACT 1234/2022
 *   RAMESH GUPTA Vs. SURESH
 *   (Model Town)
 *   21.11.2026
 *   Present: ...
 *   ... referred to Mediation Cell for 01.12.2026 ... put up before Court on 10.02.2027.
 *   (ANIL MEHRA)
 *   JMFC/NI ACT COURT
 *   NORTH DISTRICT ROHINI
 */
export interface OrderDate {
  date: string // ISO
  purpose: string // e.g. "Mediation", "Before court"
  text: string // the sentence it came from
}

export interface CourtOrder {
  caseType?: string
  caseNo?: string
  title?: string
  petitioner?: string
  respondent?: string
  policeStation?: string
  orderDate?: string
  present: string[]
  judge?: string
  court?: string
  dates: OrderDate[] // dates after the order date, soonest first
  directions: string[] // the operative lines worth keeping as notes
  text: string
}

const DATE_RE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/g

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b([a-z])/g, c => c.toUpperCase())
    .replace(/\b(Vs?|And|Of|Through)\b/g, w => w.toLowerCase())
    .trim()

const PURPOSES: [RegExp, string][] = [
  [/mediation/i, 'Mediation'],
  [/lok adalat/i, 'Lok Adalat'],
  [/final argument/i, 'Final arguments'],
  [/argument/i, 'Arguments'],
  [/cross[- ]?exam/i, 'Cross-examination'],
  [/\b(PE|CE|DE|evidence)\b/, 'Evidence'],
  [/framing of (charge|notice)|charge/i, 'Charge / Notice'],
  [/\bnotice\b|\bservice\b|summon/i, 'Notice / Service'],
  [/reply|written statement|\bWS\b/i, 'Reply / WS'],
  [/judgment|orders?\b(?! of)/i, 'Orders'],
  [/settle/i, 'Settlement'],
  [/put up|ndoh|next date|for (further )?proceedings/i, 'Before court']
]

function purposeOf(before: string): string {
  // The words closest to the date decide ("…not settled, put up before Court on 10.02.2027").
  let best = 'Next date'
  let at = -1
  for (const [re, label] of PURPOSES) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
    for (const m of before.matchAll(g)) if (m.index! > at) (at = m.index!), (best = label)
  }
  return best
}

/** Split into sentences without breaking on "Ld." / "Mr." / "Rs." / "Vs." or dates. */
function sentences(text: string): string[] {
  const protectedText = text
    .replace(/\b(Ld|Mr|Mrs|Ms|Dr|Sh|Smt|Rs|Vs|No|Hon'ble|St|Ct)\./gi, '$1§')
    .replace(/(\d)\.(\d)/g, '$1§$2')
    .replace(/\bP\.M\./gi, 'P§M§')
    .replace(/\bA\.M\./gi, 'A§M§')
  return protectedText
    .split(/(?<=[.!?])\s+/)
    .map(s => s.replace(/§/g, '.').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

export function parseOrder(raw: string): CourtOrder {
  const text = raw.replace(/\r/g, '').replace(/[ \t]+/g, ' ')
  const lines = text
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
  const out: CourtOrder = { present: [], dates: [], directions: [], text: raw }

  // Heading: "[item no] CASE TYPE number/year" within the first few lines.
  for (const l of lines.slice(0, 6)) {
    const m = l.match(/^(?:\d{1,3}\s+)?([A-Za-z][A-Za-z.()&/ -]*?)\s*(?:No\.?\s*)?(\d{1,7}\s*\/\s*\d{2,4})\s*$/)
    if (m) {
      out.caseType = m[1].replace(/\s+/g, ' ').trim().toUpperCase()
      out.caseNo = m[2].replace(/\s+/g, '')
      break
    }
  }
  // Parties: "A Vs. B" / "A versus B" / "State v. B".
  for (const l of lines.slice(0, 8)) {
    const m = l.match(/^(.+?)\s+(?:vs?\.?|versus)\s+(.+)$/i)
    if (m && !/present/i.test(l)) {
      out.petitioner = titleCase(m[1])
      out.respondent = titleCase(m[2])
      out.title = `${out.petitioner} v. ${out.respondent}`
      break
    }
  }
  // Police station in brackets under the parties, e.g. "(Adarsh Nagar)" or "PS: Adarsh Nagar".
  const ps = lines.slice(0, 8).find(l => /^\(([^)]+)\)$/.test(l))
  if (ps) out.policeStation = ps.slice(1, -1).trim()
  const psLine = text.match(/\bP\.?S\.?\s*[:-]?\s*([A-Za-z ]{3,40})/)
  if (!out.policeStation && psLine) out.policeStation = psLine[1].trim()

  // Order date: first date on a line of its own (or "Dated:"), else the first date.
  const dLine = lines.find(l => /^(dated?:?\s*)?\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/i.test(l))
  out.orderDate = parseDate(dLine || (text.match(DATE_RE) || [])[0])

  // Who appeared.
  const pi = lines.findIndex(l => /^present\s*:/i.test(l))
  if (pi >= 0) {
    const first = lines[pi].replace(/^present\s*:\s*/i, '')
    const block = [first, ...lines.slice(pi + 1, pi + 6)]
    for (const l of block) {
      if (!l || /^(accused has|perusal|heard|it is|in view|the |at this stage)/i.test(l) || l.length > 120) break
      out.present.push(l)
    }
  }

  // Judge and court: a bracketed name near the end, followed by designation and place.
  const ji = lines.map((l, i) => [l, i] as const).filter(([l]) => /^\(\s*[A-Z][A-Z .]+\s*\)$/.test(l)).pop()
  if (ji) {
    out.judge = titleCase(ji[0].replace(/[()]/g, ''))
    const rest = lines.slice(ji[1] + 1, ji[1] + 4).filter(l => !/\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/.test(l) && !/digitally|signed|date:/i.test(l))
    out.court = rest.slice(0, 2).join(', ')
  }

  // Future dates with what they are for.
  const seen = new Set<string>()
  for (const s of sentences(text)) {
    for (const m of s.matchAll(DATE_RE)) {
      const iso = parseDate(m[0])
      if (!iso || (out.orderDate && iso <= out.orderDate) || seen.has(iso)) continue
      seen.add(iso)
      const before = s.slice(0, m.index)
      out.dates.push({ date: iso, purpose: purposeOf(before.slice(-80)), text: s })
    }
  }
  out.dates.sort((a, b) => a.date.localeCompare(b.date))

  // Directions worth remembering: costs, bail/bonds, appearances, documents to file.
  for (const s of sentences(text)) {
    if (/\b(cost|Rs\.?|bail|bond|surety|directed|furnish|file|pay|warrant|BW|NBW|appear|referred)\b/i.test(s) && s.length < 400) {
      if (/^present/i.test(s)) continue
      out.directions.push(s)
    }
  }
  return out
}

/** One-paragraph summary for the hearing record. */
export function orderSummary(o: CourtOrder): string {
  const parts = o.directions.slice(0, 8)
  return parts.join(' ')
}

/** Read the text out of a PDF in the browser (pdf.js is loaded only when needed). */
export async function pdfText(file: File): Promise<string> {
  const pdfjs: any = await import('pdfjs-dist')
  const worker: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const pages: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    let line = ''
    let lastY: number | undefined
    const rows: string[] = []
    for (const it of content.items as any[]) {
      const y = it.transform?.[5]
      if (lastY !== undefined && y !== undefined && Math.abs(y - lastY) > 2) {
        if (line.trim()) rows.push(line)
        line = ''
      }
      line += it.str
      if (it.hasEOL) {
        if (line.trim()) rows.push(line)
        line = ''
        lastY = undefined
        continue
      }
      lastY = y
    }
    if (line) rows.push(line)
    pages.push(rows.join('\n'))
  }
  return pages.join('\n\n')
}

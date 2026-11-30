import type { Matter } from './db'
import { parseDate } from './dates'
import { cleanCnr, isCnr, parseCsv } from './ecourts'

/**
 * Bring in an existing case list (Excel saved as CSV, or another diary app's export).
 * Columns are matched by common header names, so the file doesn't need a fixed layout.
 */
const COLS: [keyof Matter, RegExp][] = [
  ['cnr', /^cnr|cnr no|cnr number/i],
  ['title', /^(title|case title|matter|parties|case name|party name|cause title)/i],
  ['caseType', /^(case type|type)$/i],
  ['caseNo', /^(case no|case number|registration|reg\.? no|case no\.?\/year|number)/i],
  ['court', /^(court|court name|forum|court complex|establishment)/i],
  ['judge', /^(judge|court no|bench|court number)/i],
  ['district', /^(district|city)/i],
  ['client', /^(client|client name|party|my client)/i],
  ['clientPhone', /^(phone|mobile|contact|client phone|client mobile)/i],
  ['opponent', /^(opponent|opposite party|respondent|other side)/i],
  ['stage', /^(stage|purpose|status|case stage)/i],
  ['nextDate', /^(next date|next hearing|ndoh|next hearing date|date)/i],
  ['lastDate', /^(last date|previous date|prev date|last hearing)/i],
  ['notes', /^(notes|remarks|remark|comments)/i]
]

export interface CsvPreview {
  mapping: Record<number, keyof Matter>
  headers: string[]
  matters: (Partial<Matter> & { title: string })[]
}

export function previewCsv(text: string): CsvPreview {
  const rows = parseCsv(text.replace(/^﻿/, ''))
  const headers = rows[0] || []
  const mapping: Record<number, keyof Matter> = {}
  const used = new Set<string>()
  headers.forEach((h, i) => {
    const hit = COLS.find(([k, re]) => !used.has(k) && re.test(h.trim()))
    if (hit) (mapping[i] = hit[0]), used.add(hit[0])
  })
  const matters = rows.slice(1).map(r => {
    const m: any = { status: 'active' }
    for (const [i, k] of Object.entries(mapping)) {
      const v = (r[+i] || '').trim()
      if (!v) continue
      if (k === 'nextDate' || k === 'lastDate') m[k] = parseDate(v)
      else if (k === 'cnr') m[k] = isCnr(v) ? cleanCnr(v) : undefined
      else m[k] = v
    }
    if (/dispos|decided|closed/i.test(m.stage || '')) m.status = 'disposed'
    m.title = m.title || [m.client, m.opponent].filter(Boolean).join(' v. ') || [m.caseType, m.caseNo].filter(Boolean).join(' ') || m.cnr || 'Untitled matter'
    return m
  })
  return { mapping, headers, matters: matters.filter(m => m.title !== 'Untitled matter' || m.cnr) }
}

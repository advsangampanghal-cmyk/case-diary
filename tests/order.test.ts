import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseOrder } from '../src/lib/order'

// A typical Delhi NI Act court order as pdf.js reads it (names changed).
const TEXT = readFileSync(new URL('./fixtures/order-ni-act.txt', import.meta.url), 'utf8')

describe('parseOrder', () => {
  const o = parseOrder(TEXT)
  it('reads the heading', () => {
    expect(o.caseType).toBe('CC NI ACT')
    expect(o.caseNo).toBe('1234/2022')
    expect(o.title).toBe('Ramesh Gupta v. Suresh')
    expect(o.policeStation).toBe('Model Town')
    expect(o.orderDate).toBe('2026-11-21')
  })
  it('reads the judge and court', () => {
    expect(o.judge).toBe('Anil Mehra')
    expect(o.court).toBe('JMFC/NI ACT COURT, NORTH DISTRICT ROHINI')
    expect(o.present).toHaveLength(3)
  })
  it('finds the next dates and what they are for', () => {
    expect(o.dates.map(d => [d.date, d.purpose])).toEqual([
      ['2026-12-01', 'Mediation'],
      ['2027-02-10', 'Before court']
    ])
  })
  it('keeps the directions', () => {
    const d = o.directions.join(' ')
    expect(d).toContain('Rs. 5,000/-')
    expect(d).toContain('surety bond')
  })
})

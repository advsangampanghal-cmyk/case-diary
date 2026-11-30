import { describe, expect, it } from 'vitest'
import { parseMyCases } from '../src/lib/ecourts'

// Shape of the eCourts Services app "My Cases" export (names and numbers changed).
const row = (o: Record<string, unknown>) =>
  JSON.stringify({
    cino: 'DLNT020012342022',
    type_name: 'CC NI ACT',
    reg_no: '1234',
    reg_year: '2022',
    fil_no: '0',
    fil_year: '0',
    petparty_name: 'RAMESH GUPTA',
    resparty_name: 'M/S SURESH TRADERS',
    establishment_name: 'Chief Metropolitan Magistrate, North, RHC',
    date_next_list: '2027-02-10',
    date_last_list: '2026-11-21',
    date_of_decision: null,
    ...o
  })
const TEXT = JSON.stringify([row({}), row({ cino: 'DLET030000062024', type_name: 'HMA', reg_no: '6', reg_year: '2024', petparty_name: 'XXXXXXX', resparty_name: 'XXXXXXX', date_of_decision: '2024-01-09', date_next_list: '2024-01-09' })])

describe('parseMyCases', () => {
  const cs = parseMyCases(TEXT)!
  it('reads a pending case', () => {
    expect(cs).toHaveLength(2)
    expect(cs[0]).toMatchObject({
      cnr: 'DLNT020012342022',
      caseType: 'CC NI ACT',
      caseNo: '1234/2022',
      filingNo: undefined,
      court: 'Chief Metropolitan Magistrate, North, RHC',
      petitioner: 'Ramesh Gupta',
      respondent: 'M/s Suresh Traders',
      nextDate: '2027-02-10',
      lastDate: '2026-11-21',
      disposed: false
    })
  })
  it('marks decided cases and drops masked parties', () => {
    expect(cs[1]).toMatchObject({ disposed: true, decisionDate: '2024-01-09', nextDate: undefined, petitioner: undefined })
  })
  it('ignores other text', () => {
    expect(parseMyCases('hello')).toBeUndefined()
    expect(parseMyCases('[1,2]')).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import { parseDate, addDays } from '../src/lib/dates'
import { parseEcourtsText, parseFetcherCsv, parseFetcherJson, titleFromParties, isCnr } from '../src/lib/ecourts'
import { previewCsv } from '../src/lib/csvImport'

describe('parseDate', () => {
  it.each([
    ['15th December 2026', '2026-12-15'],
    ['15-12-2026', '2026-12-15'],
    ['05/01/2027', '2027-01-05'],
    ['5.1.27', '2027-01-05'],
    ['2026-12-15', '2026-12-15'],
    ['December 15, 2026', '2026-12-15'],
    ['01st March 2025', '2025-03-01'],
    ['31-02-2026', undefined],
    ['', undefined]
  ])('%s', (s, want) => expect(parseDate(s)).toBe(want))
  it('adds days across months', () => expect(addDays('2026-12-25', 10)).toBe('2027-01-04'))
})

const PAGE = `Case Details
Case Type : CS - Civil Suit
Filing Number : 1234/2023 Filing Date: 01-02-2023
Registration Number : 567/2023 Registration Date: 03-02-2023
CNR Number : DLND010012342023 (Note the CNR number for future reference)
Case Status
First Hearing Date : 10th March 2023
Next Hearing Date : 15th December 2026
Case Stage : Evidence
Court Number and Judge : 12-Civil Judge Senior Division
Petitioner and Advocate
1) Ramesh Sharma
Advocate- A K Verma
Respondent and Advocate
1) State of NCT Delhi
Acts
Under Act(s) Under Section(s)
Case History
Judge Business on Date Hearing Date Purpose of hearing
Civil Judge 10-03-2023 12-05-2023 Appearance
Civil Judge 12-05-2023 20-09-2023 Evidence
Interim Orders`

describe('parseEcourtsText', () => {
  const c = parseEcourtsText(PAGE)
  it('reads the main fields', () => {
    expect(c.cnr).toBe('DLND010012342023')
    expect(c.caseType).toBe('CS - Civil Suit')
    expect(c.caseNo).toBe('567/2023')
    expect(c.nextDate).toBe('2026-12-15')
    expect(c.firstDate).toBe('2023-03-10')
    expect(c.stage).toBe('Evidence')
    expect(c.judge).toBe('12-Civil Judge Senior Division')
    expect(c.disposed).toBe(false)
  })
  it('reads parties and history', () => {
    expect(c.petitioner).toContain('Ramesh Sharma')
    expect(c.respondent).toContain('State of NCT Delhi')
    expect(c.history).toHaveLength(2)
    expect(c.history[1]).toEqual({ businessDate: '2023-05-12', hearingDate: '2023-09-20', purpose: 'Evidence' })
    expect(titleFromParties(c.petitioner, c.respondent)).toBe('Ramesh Sharma v. State of NCT Delhi')
  })
  it('spots disposed cases', () => {
    const d = parseEcourtsText('CNR Number : DLND010012342023\nDecision Date : 02nd November 2026\nCase Status : Case disposed\nNature of Disposal : Contested--DISMISSED')
    expect(d.disposed).toBe(true)
    expect(d.decisionDate).toBe('2026-11-02')
  })
})

describe('Mac fetcher formats', () => {
  it('reads case.json', () => {
    const c = parseFetcherJson({
      cnr: 'UPGB020004562022',
      fields: { 'Case Type': 'MACT', 'Next Hearing Date': '04th January 2027', 'Case Stage': 'Arguments', 'Registration Number': '45/2022' },
      tables: [[['Judge', 'Business on Date', 'Hearing Date', 'Purpose of hearing'], ['MACT', '01-11-2026', '04-01-2027', 'Arguments']]]
    })
    expect(c.cnr).toBe('UPGB020004562022')
    expect(c.nextDate).toBe('2027-01-04')
    expect(c.history[0].hearingDate).toBe('2027-01-04')
  })
  it('reads summary csv', () => {
    const rows = parseFetcherCsv(
      'CNR,Fetched On,Case Type,Filing Number,Registration Number,First Hearing Date,Next Hearing Date,Decision Date,Case Stage / Status,Court Number and Judge,Petitioner,Respondent\n' +
        'DLND010012342023,2026-11-30,CS,1/2023,567/2023,10th March 2023,15th December 2026,,Evidence,"12-Civil Judge, Saket",Ramesh,State\n'
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].nextDate).toBe('2026-12-15')
    expect(rows[0].judge).toBe('12-Civil Judge, Saket')
  })
})

describe('Excel/CSV import', () => {
  it('guesses columns', () => {
    const pv = previewCsv('﻿S.No,Case Title,CNR No,Court,Next Date,Stage,Client\n1,A v. B,DLND010012342023,Saket,15/12/2026,Evidence,Mr A\n2,C v. D,,Tis Hazari,,Disposed,\n')
    expect(pv.matters).toHaveLength(2)
    expect(pv.matters[0]).toMatchObject({ title: 'A v. B', cnr: 'DLND010012342023', court: 'Saket', nextDate: '2026-12-15', client: 'Mr A' })
    expect(pv.matters[1].status).toBe('disposed')
  })
  it('validates CNRs', () => {
    expect(isCnr('dlnd-0100-1234-2023')).toBe(true)
    expect(isCnr('DLND01001234')).toBe(false)
  })
})

import { db, saveMatter, uid, type Hearing, type Matter } from './db'
import { titleFromParties, type EcourtsCase } from './ecourts'

export interface ApplyResult {
  matter: Matter
  created: boolean
  changes: string[]
}

/**
 * Merge eCourts data into a matter (found by CNR, or created).
 * Our own notes, client and fee details are never overwritten.
 */
export async function applyEcourts(c: EcourtsCase, target?: Matter): Promise<ApplyResult> {
  let m = target || (c.cnr ? (await db.matters.where('cnr').equals(c.cnr).toArray()).find(x => !x.deleted) : undefined)
  const created = !m
  const changes: string[] = []
  const base: Partial<Matter> & { title: string } = m
    ? { ...m }
    : { title: titleFromParties(c.petitioner, c.respondent) || c.cnr || 'New matter', status: 'active' }

  const set = <K extends keyof Matter>(k: K, v: Matter[K] | undefined, label: string) => {
    if (v === undefined || v === '' || (base as any)[k] === v) return
    if ((base as any)[k]) changes.push(`${label}: ${(base as any)[k]} → ${v}`)
    else if (!created) changes.push(`${label}: ${v}`)
    ;(base as any)[k] = v
  }
  set('cnr', c.cnr, 'CNR')
  set('caseType', c.caseType, 'Case type')
  set('caseNo', c.caseNo, 'Case no.')
  set('judge', c.judge, 'Court')
  set('stage', c.stage, 'Stage')
  if (!c.disposed) set('nextDate', c.nextDate, 'Next date')
  if (c.disposed && base.status !== 'disposed') {
    changes.push('Status: disposed')
    base.status = 'disposed'
    base.nextDate = undefined
  }
  if (!base.opponent && c.respondent && base.side !== 'respondent') base.opponent = c.respondent.slice(0, 200)
  base.ecourts = { fetchedAt: new Date().toISOString(), fields: c.fields }

  const saved = await saveMatter(base)

  // Add eCourts hearing history rows we don't already have (matched by date).
  if (c.history.length) {
    const have = new Set((await db.hearings.where('matterId').equals(saved.id).toArray()).filter(h => !h.deleted).map(h => h.date))
    const now = new Date().toISOString()
    const rows: Hearing[] = []
    for (const r of c.history) {
      const date = r.businessDate || r.hearingDate
      if (!date || have.has(date)) continue
      have.add(date)
      rows.push({
        id: uid(),
        matterId: saved.id,
        date,
        stage: r.purpose,
        nextDate: r.hearingDate && r.hearingDate !== date ? r.hearingDate : undefined,
        source: 'ecourts',
        createdAt: now,
        updatedAt: now
      })
    }
    if (rows.length) {
      await db.hearings.bulkPut(rows)
      await db.outbox.bulkPut(rows.map(h => ({ key: `hearing:${h.id}`, kind: 'hearing' as const, id: h.id })))
      changes.push(`${rows.length} hearing${rows.length > 1 ? 's' : ''} added from eCourts history`)
      const latest = rows.map(r => r.date).sort().pop()!
      if (!saved.lastDate || latest > saved.lastDate) await saveMatter({ ...saved, lastDate: latest })
    }
  }
  return { matter: saved, created, changes }
}

import Dexie, { type Table } from 'dexie'

/** A case / matter the advocate is handling. Dates are ISO "YYYY-MM-DD" strings. */
export interface Matter {
  id: string
  title: string // e.g. "Sharma v. State of UP"
  cnr?: string // 16-char eCourts CNR
  caseType?: string // e.g. "CS", "Crl. Misc", "MACT"
  caseNo?: string // registration number, e.g. "123/2024"
  court?: string // court / court complex
  judge?: string // court number and judge
  district?: string
  side?: 'petitioner' | 'respondent' | 'other'
  client?: string
  clientPhone?: string
  opponent?: string
  opponentAdvocate?: string
  stage?: string
  nextDate?: string
  lastDate?: string
  status: 'active' | 'disposed'
  tags?: string[]
  feesAgreed?: number
  feesReceived?: number
  notes?: string
  ecourts?: { fetchedAt: string; fields: Record<string, string> }
  createdAt: string
  updatedAt: string
  deleted?: boolean
}

/** One hearing in a matter's history. */
export interface Hearing {
  id: string
  matterId: string
  date: string // date of the hearing
  stage?: string // stage / purpose on that date
  outcome?: string // what happened
  nextDate?: string // date given
  source?: 'manual' | 'ecourts'
  createdAt: string
  updatedAt: string
  deleted?: boolean
}

export interface Outbox {
  key: string // `${kind}:${id}`
  kind: 'matter' | 'hearing'
  id: string
}

class CaseDB extends Dexie {
  matters!: Table<Matter, string>
  hearings!: Table<Hearing, string>
  outbox!: Table<Outbox, string>
  constructor() {
    super('case-diary')
    this.version(1).stores({
      matters: 'id, nextDate, status, client, court, cnr, updatedAt',
      hearings: 'id, matterId, date, updatedAt',
      outbox: 'key'
    })
  }
}

export const db = new CaseDB()

export const uid = () =>
  (crypto as any).randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)

const now = () => new Date().toISOString()

async function queue(kind: Outbox['kind'], id: string) {
  await db.outbox.put({ key: `${kind}:${id}`, kind, id })
  window.dispatchEvent(new Event('cd-changed'))
}

export async function saveMatter(m: Partial<Matter> & { title: string }): Promise<Matter> {
  const existing = m.id ? await db.matters.get(m.id) : undefined
  const rec: Matter = {
    status: 'active',
    ...existing,
    ...m,
    id: m.id || uid(),
    createdAt: existing?.createdAt || now(),
    updatedAt: now()
  } as Matter
  if (rec.cnr) rec.cnr = rec.cnr.replace(/[\s-]/g, '').toUpperCase()
  await db.matters.put(rec)
  await queue('matter', rec.id)
  return rec
}

export async function deleteMatter(id: string) {
  const m = await db.matters.get(id)
  if (!m) return
  await db.matters.put({ ...m, deleted: true, updatedAt: now() })
  await queue('matter', id)
  const hs = await db.hearings.where('matterId').equals(id).toArray()
  for (const h of hs) {
    await db.hearings.put({ ...h, deleted: true, updatedAt: now() })
    await queue('hearing', h.id)
  }
}

/**
 * Record what happened on a hearing date and move the matter to its next date.
 * This is the main "after court" action.
 */
export async function recordHearing(
  matter: Matter,
  h: { date: string; stage?: string; outcome?: string; nextDate?: string; disposed?: boolean; source?: Hearing['source'] }
) {
  const hearing: Hearing = {
    id: uid(),
    matterId: matter.id,
    date: h.date,
    stage: h.stage,
    outcome: h.outcome,
    nextDate: h.nextDate,
    source: h.source || 'manual',
    createdAt: now(),
    updatedAt: now()
  }
  await db.hearings.put(hearing)
  await queue('hearing', hearing.id)
  const lastDate = !matter.lastDate || h.date >= matter.lastDate ? h.date : matter.lastDate
  await saveMatter({
    ...matter,
    lastDate,
    nextDate: h.disposed ? undefined : h.nextDate || matter.nextDate,
    stage: h.stage || matter.stage,
    status: h.disposed ? 'disposed' : matter.status
  })
  return hearing
}

export async function deleteHearing(id: string) {
  const h = await db.hearings.get(id)
  if (!h) return
  await db.hearings.put({ ...h, deleted: true, updatedAt: now() })
  await queue('hearing', id)
}

export async function exportBackup() {
  return {
    app: 'case-diary',
    version: 1,
    exportedAt: now(),
    matters: await db.matters.toArray(),
    hearings: await db.hearings.toArray()
  }
}

export async function importBackup(data: any) {
  if (data?.app !== 'case-diary') throw new Error('This is not a Case Diary backup file.')
  let n = 0
  for (const m of data.matters || []) {
    const cur = await db.matters.get(m.id)
    if (!cur || cur.updatedAt < m.updatedAt) {
      await db.matters.put(m)
      await queue('matter', m.id)
      n++
    }
  }
  for (const h of data.hearings || []) {
    const cur = await db.hearings.get(h.id)
    if (!cur || cur.updatedAt < h.updatedAt) {
      await db.hearings.put(h)
      await queue('hearing', h.id)
    }
  }
  return n
}

import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Matter } from '../lib/db'
import { today } from '../lib/dates'
import { useT } from '../lib/prefs'
import { Empty, go, Header, MatterCard } from '../ui'

type Filter = 'active' | 'nodate' | 'disposed' | 'all'

export default function Matters() {
  const t = useT()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('active')
  const [court, setCourt] = useState('')
  const all = useLiveQuery(async () => (await db.matters.toArray()).filter(m => !m.deleted), [])

  const courts = useMemo(() => [...new Set((all || []).map(m => m.court).filter(Boolean) as string[])].sort(), [all])

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const hay = (m: Matter) =>
      [m.title, m.cnr, m.caseType, m.caseNo, m.court, m.judge, m.client, m.clientPhone, m.opponent, m.stage, m.notes, ...(m.tags || [])]
        .join(' ')
        .toLowerCase()
    return (all || [])
      .filter(m =>
        filter === 'all'
          ? true
          : filter === 'disposed'
            ? m.status === 'disposed'
            : filter === 'nodate'
              ? m.status === 'active' && !m.nextDate
              : m.status === 'active'
      )
      .filter(m => !court || m.court === court)
      .filter(m => words.every(w => hay(m).includes(w)))
      .sort((a, b) => {
        // Overdue first, then soonest date, then no date, then by name.
        const ka = a.nextDate ? (a.nextDate < today() ? '0' : '1') + a.nextDate : '2'
        const kb = b.nextDate ? (b.nextDate < today() ? '0' : '1') + b.nextDate : '2'
        return ka.localeCompare(kb) || a.title.localeCompare(b.title)
      })
  }, [all, q, filter, court])

  const count = (f: Filter) =>
    (all || []).filter(m =>
      f === 'all' ? true : f === 'disposed' ? m.status === 'disposed' : f === 'nodate' ? m.status === 'active' && !m.nextDate : m.status === 'active'
    ).length

  return (
    <>
      <Header
        title={t('Matters')}
        right={
          <button className="btn small primary" onClick={() => go('/new')}>
            + {t('Add matter')}
          </button>
        }
      />
      <main>
        <input
          className="search"
          type="search"
          placeholder={`${t('Search')}: name, CNR, case no., client, court…`}
          value={q}
          onChange={e => setQ(e.target.value)}
        />
        <div className="chips">
          {(
            [
              ['active', t('Active')],
              ['nodate', 'No next date'],
              ['disposed', t('Disposed')],
              ['all', t('All')]
            ] as [Filter, string][]
          ).map(([k, label]) => (
            <button key={k} className={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>
              {label} <span className="chip-count">{count(k)}</span>
            </button>
          ))}
        </div>
        {courts.length > 1 && (
          <select className="select" value={court} onChange={e => setCourt(e.target.value)} aria-label="Filter by court">
            <option value="">All courts</option>
            {courts.map(c => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        {all && list.length === 0 && <Empty>{all.length ? 'No matters match.' : 'No matters yet. Tap “Add matter” to start.'}</Empty>}
        {list.map(m => (
          <MatterCard key={m.id} m={m} />
        ))}
      </main>
    </>
  )
}

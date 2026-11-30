import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Matter } from '../lib/db'
import { today } from '../lib/dates'
import { useT } from '../lib/prefs'
import { Empty, go, Header, MatterCard, query } from '../ui'

type Filter = 'all' | 'active' | 'undated' | 'disposed'
type View = 'folders' | 'list'

const NO_CLIENT = 'No client'
const VIEW_KEY = 'cd-matters-view'

const isUndated = (m: Matter) => m.status === 'active' && !m.nextDate
const pass = (f: Filter) => (m: Matter) =>
  f === 'all' ? true : f === 'disposed' ? m.status === 'disposed' : f === 'undated' ? isUndated(m) : m.status === 'active'

export const initials = (name: string) => {
  const w = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '#').slice(0, 2)).toUpperCase()
}

const byDate = (a: Matter, b: Matter) => {
  // Overdue first, then soonest date, then no date, then by name.
  const ka = a.nextDate ? (a.nextDate < today() ? '0' : '1') + a.nextDate : '2'
  const kb = b.nextDate ? (b.nextDate < today() ? '0' : '1') + b.nextDate : '2'
  return ka.localeCompare(kb) || a.title.localeCompare(b.title)
}

export default function Matters() {
  const t = useT()
  const client = query('client')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [court, setCourt] = useState('')
  const [view, setViewState] = useState<View>(() => {
    try {
      return (localStorage.getItem(VIEW_KEY) as View) || 'folders'
    } catch {
      return 'folders'
    }
  })
  const setView = (v: View) => {
    setViewState(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {}
  }
  const all = useLiveQuery(async () => (await db.matters.toArray()).filter(m => !m.deleted), [])

  // When a folder is open, everything on the screen is about that client.
  const scope = useMemo(
    () => (all || []).filter(m => client === null || (m.client?.trim() || NO_CLIENT) === client),
    [all, client]
  )
  const courts = useMemo(() => [...new Set(scope.map(m => m.court).filter(Boolean) as string[])].sort(), [scope])
  const count = (f: Filter) => scope.filter(pass(f)).length

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = (m: Matter) =>
    [m.title, m.cnr, m.caseType, m.caseNo, m.court, m.judge, m.client, m.clientPhone, m.opponent, m.stage, m.notes, ...(m.tags || [])]
      .join(' ')
      .toLowerCase()

  const list = useMemo(
    () =>
      scope
        .filter(pass(filter))
        .filter(m => !court || m.court === court)
        .filter(m => words.every(w => hay(m).includes(w)))
        .sort(byDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scope, q, filter, court]
  )

  const folders = useMemo(() => {
    const map = new Map<string, Matter[]>()
    for (const m of scope.filter(pass(filter))) {
      const k = m.client?.trim() || NO_CLIENT
      map.set(k, [...(map.get(k) || []), m])
    }
    return [...map.entries()]
      .map(([name, ms]) => ({
        name,
        total: ms.length,
        active: ms.filter(m => m.status === 'active').length,
        undated: ms.filter(isUndated).length,
        next: ms.map(m => m.nextDate).filter((d): d is string => !!d && d >= today()).sort()[0]
      }))
      .sort((a, b) => (a.name === NO_CLIENT ? 1 : b.name === NO_CLIENT ? -1 : a.name.localeCompare(b.name)))
  }, [scope, filter])

  // Searching always shows matching matters; folders only when browsing.
  // With no clients filled in yet, one "No client" folder would hide everything, so show the list.
  const hasClients = scope.some(m => m.client?.trim())
  const showFolders = client === null && view === 'folders' && !words.length && hasClients

  const stats: [Filter, string, string][] = [
    ['all', 'Total', 'total'],
    ['active', t('Active'), 'active'],
    ['undated', 'Undated', 'undated']
  ]

  return (
    <>
      <Header
        title={client ?? t('Matters')}
        onBack={client !== null}
        right={
          <button
            className="btn small primary"
            aria-label={t('Add matter')}
            onClick={() => go('/new' + (client && client !== NO_CLIENT ? '?client=' + encodeURIComponent(client) : ''))}
          >
            + Add
          </button>
        }
      />
      <main>
        <input
          className="search"
          type="search"
          placeholder={client ? `${t('Search')} in ${client}…` : 'Filter cases… (case no., party, CNR, client, court)'}
          value={q}
          onChange={e => setQ(e.target.value)}
        />
        <div className="stats" role="group" aria-label="Show">
          {stats.map(([k, label, cls]) => (
            <button key={k} className={'stat ' + cls + (filter === k ? ' on' : '')} onClick={() => setFilter(k)} aria-pressed={filter === k}>
              <span>{label}</span>
              <b>{count(k)}</b>
            </button>
          ))}
        </div>
        <div className="row between">
          {client === null && hasClients ? (
            <div className="seg" role="group" aria-label="View">
              <button className={view === 'folders' ? 'on' : ''} onClick={() => setView('folders')} aria-pressed={view === 'folders'}>
                Folders
              </button>
              <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} aria-pressed={view === 'list'}>
                All matters
              </button>
            </div>
          ) : (
            <span />
          )}
          <button className={'chip' + (filter === 'disposed' ? ' on' : '')} onClick={() => setFilter(filter === 'disposed' ? 'all' : 'disposed')} aria-pressed={filter === 'disposed'}>
            {t('Disposed')} <span className="chip-count">{count('disposed')}</span>
          </button>
          {courts.length > 1 && !showFolders && (
            <select className="select compact" value={court} onChange={e => setCourt(e.target.value)} aria-label="Filter by court">
              <option value="">All courts</option>
              {courts.map(c => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </div>

        {all && all.length === 0 && <Empty>No matters yet. Tap “Add matter” to start, or bring in a list from Settings → Import.</Empty>}

        {showFolders ? (
          <div className="folders">
            {all && all.length > 0 && folders.length === 0 && <Empty>No client has matters in this group.</Empty>}
            {folders.map(f => (
              <button key={f.name} className="folder" onClick={() => go('/matters?client=' + encodeURIComponent(f.name))}>
                <span className={'folder-icon' + (f.name === NO_CLIENT ? ' none' : '')} aria-hidden>
                  {f.name === NO_CLIENT ? '…' : initials(f.name)}
                </span>
                <span className="folder-text">
                  <span className="folder-name">{f.name}</span>
                  <span className="folder-meta">
                    Total: {f.total} &nbsp; Active: {f.active}
                    {f.undated > 0 && <span className="undated-text"> &nbsp; Undated: {f.undated}</span>}
                  </span>
                </span>
                <span className="chev" aria-hidden>
                  ›
                </span>
              </button>
            ))}
          </div>
        ) : (
          <>
            {all && all.length > 0 && list.length === 0 && <Empty>No matters match.</Empty>}
            {list.map(m => (
              <MatterCard key={m.id} m={m} />
            ))}
          </>
        )}
      </main>
    </>
  )
}

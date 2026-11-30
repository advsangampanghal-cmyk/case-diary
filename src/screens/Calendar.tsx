import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { iso, today } from '../lib/dates'
import { useT } from '../lib/prefs'
import { go, Header } from '../ui'

export default function Calendar() {
  const t = useT()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const first = new Date(ym.y, ym.m, 1)
  const days = new Date(ym.y, ym.m + 1, 0).getDate()
  const start = iso(first)
  const end = iso(new Date(ym.y, ym.m, days))
  // Monday-first grid, as in Indian court diaries.
  const lead = (first.getDay() + 6) % 7

  const counts = useLiveQuery(async () => {
    const list = await db.matters.where('nextDate').between(start, end, true, true).toArray()
    const c: Record<string, number> = {}
    for (const m of list) if (!m.deleted && m.status === 'active') c[m.nextDate!] = (c[m.nextDate!] || 0) + 1
    return c
  }, [start, end])

  const max = Math.max(1, ...Object.values(counts || {}))
  const shift = (d: number) => setYm(({ y, m }) => ({ y: m + d < 0 ? y - 1 : m + d > 11 ? y + 1 : y, m: (m + d + 12) % 12 }))
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => iso(new Date(ym.y, ym.m, i + 1)))]

  return (
    <>
      <Header title={t('Calendar')} />
      <main>
        <div className="date-nav">
          <button className="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}>
            ‹
          </button>
          <div className="date-center">
            <div className="date-big">{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</div>
          </div>
          <button className="icon-btn" aria-label="Next month" onClick={() => shift(1)}>
            ›
          </button>
        </div>
        <div className="cal">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
            <div key={d} className="cal-head">
              {d}
            </div>
          ))}
          {cells.map((d, i) =>
            d ? (
              <button
                key={d}
                className={'cal-day' + (d === today() ? ' today' : '') + (new Date(d).getDay() === 0 ? ' sun' : '')}
                onClick={() => go('/diary?d=' + d)}
                aria-label={`${d}: ${counts?.[d] || 0} hearings`}
              >
                <span className="cal-num">{+d.slice(8)}</span>
                {!!counts?.[d] && (
                  <span className="cal-count" style={{ opacity: 0.45 + 0.55 * (counts[d] / max) }}>
                    {counts[d]}
                  </span>
                )}
              </button>
            ) : (
              <div key={'e' + i} />
            )
          )}
        </div>
        <p className="muted small center">The number on a day is how many hearings you have. Tap a day to open it.</p>
      </main>
    </>
  )
}

import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { addDays, fmt, relative, today } from '../lib/dates'
import { dayBoard, shareText } from '../lib/share'
import { useT } from '../lib/prefs'
import { Empty, go, Header, MatterCard, query } from '../ui'

export default function Diary() {
  const t = useT()
  const date = query('d') || today()
  const isToday = date === today()
  const setDate = (d: string) => go('/diary' + (d === today() ? '' : '?d=' + d))

  const onDate = useLiveQuery(
    async () => (await db.matters.where('nextDate').equals(date).toArray()).filter(m => !m.deleted && m.status === 'active'),
    [date]
  )
  const pending = useLiveQuery(
    async () =>
      (await db.matters.where('nextDate').below(today()).toArray())
        .filter(m => !m.deleted && m.status === 'active')
        .sort((a, b) => (a.nextDate! < b.nextDate! ? 1 : -1)),
    []
  )
  const upcoming = useLiveQuery(async () => {
    const list = await db.matters.where('nextDate').between(addDays(today(), 1), addDays(today(), 7), true, true).toArray()
    return list.filter(m => !m.deleted && m.status === 'active').length
  }, [])
  const total = useLiveQuery(async () => (await db.matters.toArray()).filter(m => !m.deleted && m.status === 'active').length, [])

  // Group the day's matters by court so the day can be planned court by court.
  const groups = new Map<string, typeof onDate>()
  for (const m of (onDate || []).sort((a, b) => (a.court || '').localeCompare(b.court || '') || (a.judge || '').localeCompare(b.judge || ''))) {
    const k = m.court || 'Court not set'
    groups.set(k, [...(groups.get(k) || []), m])
  }

  return (
    <>
      <Header
        title={t('Diary')}
        right={
          <button className="btn small primary" onClick={() => go('/new')}>
            + {t('Add matter')}
          </button>
        }
      />
      <main>
        <div className="date-nav">
          <button className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
            ‹
          </button>
          <div className="date-center">
            <div className="date-big">{fmt(date, { weekday: true })}</div>
            <div className="muted">{isToday ? t('Today') : relative(date)}</div>
          </div>
          <button className="icon-btn" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
            ›
          </button>
        </div>
        <div className="row gap center">
          {!isToday && (
            <button className="chip" onClick={() => setDate(today())}>
              {t('Today')}
            </button>
          )}
          <button className="chip" onClick={() => setDate(addDays(today(), 1))}>
            {t('Tomorrow')}
          </button>
          <input className="chip date-input" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Pick a date" />
        </div>

        {isToday && total !== undefined && (
          <div className="stats">
            <div>
              <b>{onDate?.length ?? 0}</b>
              <span>today</span>
            </div>
            <div>
              <b>{upcoming ?? 0}</b>
              <span>next 7 days</span>
            </div>
            <div className={pending?.length ? 'warn' : ''}>
              <b>{pending?.length ?? 0}</b>
              <span>need update</span>
            </div>
            <div>
              <b>{total}</b>
              <span>active</span>
            </div>
          </div>
        )}

        <section>
          <div className="section-head">
            <h2>
              {t('Hearings')} · {onDate?.length ?? 0}
            </h2>
            {!!onDate?.length && (
              <button className="btn small ghost" onClick={() => shareText(dayBoard(date, onDate))}>
                {t('Share')}
              </button>
            )}
          </div>
          {onDate && onDate.length === 0 && <Empty>{t('No hearings on this day')}</Empty>}
          {[...groups.entries()].map(([court, list]) => (
            <div key={court} className="group">
              <div className="group-title">
                {court} <span className="muted">({list!.length})</span>
              </div>
              {list!.map(m => (
                <MatterCard key={m.id} m={m} showDate={false} onUpdate={() => go('/update/' + m.id)} />
              ))}
            </div>
          ))}
        </section>

        {isToday && !!pending?.length && (
          <section>
            <div className="section-head">
              <h2 className="warn-text">
                {t('Pending update')} · {pending.length}
              </h2>
            </div>
            <p className="muted small">These dates have passed. Enter what happened and the next date.</p>
            {pending.map(m => (
              <MatterCard key={m.id} m={m} onUpdate={() => go('/update/' + m.id)} />
            ))}
          </section>
        )}

        {total === 0 && (
          <div className="card welcome">
            <h2>Welcome to Case Diary</h2>
            <p>Start by adding your matters. You can:</p>
            <ul>
              <li>Add one matter by hand, with or without its CNR</li>
              <li>Paste a list of CNR numbers to add many at once</li>
              <li>Bring in your old case list from Excel (save it as CSV)</li>
            </ul>
            <div className="row gap wrap">
              <button className="btn primary" onClick={() => go('/new')}>
                + {t('Add matter')}
              </button>
              <button className="btn" onClick={() => go('/import')}>
                {t('Import')}
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  )
}

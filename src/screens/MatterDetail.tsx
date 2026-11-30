import { useLiveQuery } from 'dexie-react-hooks'
import { db, deleteHearing, deleteMatter, saveMatter } from '../lib/db'
import { fmt, relative, today } from '../lib/dates'
import { ECOURTS_URL } from '../lib/ecourts'
import { caseLine, copy, downloadIcs, matterSummary, shareText } from '../lib/share'
import { useT } from '../lib/prefs'
import { back, Empty, go, Header, toast } from '../ui'

export default function MatterDetail({ id }: { id: string }) {
  const t = useT()
  const m = useLiveQuery(() => db.matters.get(id), [id])
  const hearings = useLiveQuery(
    async () => (await db.hearings.where('matterId').equals(id).toArray()).filter(h => !h.deleted).sort((a, b) => (a.date < b.date ? 1 : -1)),
    [id]
  )
  if (m === undefined) return <Header title="…" onBack />
  if (!m || m.deleted)
    return (
      <>
        <Header title="Not found" onBack />
        <Empty>This matter was deleted.</Empty>
      </>
    )

  const overdue = m.status === 'active' && m.nextDate && m.nextDate < today()

  const openEcourts = async () => {
    if (m.cnr) {
      const ok = await copy(m.cnr)
      toast(ok ? 'CNR copied. Paste it on eCourts.' : `CNR: ${m.cnr}`)
    }
    window.open(ECOURTS_URL, '_blank', 'noopener')
  }

  const remove = async () => {
    if (!confirm(`Delete "${m.title}" and its hearing history?`)) return
    await deleteMatter(m.id)
    toast('Deleted')
    back()
  }

  const rows: [string, string | undefined][] = [
    ['CNR', m.cnr],
    ['Case', caseLine(m)],
    [t('Court'), m.court],
    ['Court no. / judge', m.judge],
    ['District', m.district],
    ['We appear for', m.side === 'respondent' ? 'Respondent / Defendant' : m.side === 'other' ? 'Other' : 'Petitioner / Plaintiff'],
    [t('Client'), [m.client, m.clientPhone].filter(Boolean).join(' · ')],
    ['Opposite party', m.opponent],
    ['Opposite counsel', m.opponentAdvocate],
    ['Last date', m.lastDate && fmt(m.lastDate)],
    ['Tags', (m.tags || []).join(', ')],
    ['eCourts checked', m.ecourts?.fetchedAt && fmt(m.ecourts.fetchedAt.slice(0, 10))]
  ]

  return (
    <>
      <Header
        title={m.title}
        onBack
        right={
          <button className="btn small ghost" onClick={() => go('/edit/' + m.id)}>
            {t('Edit')}
          </button>
        }
      />
      <main>
        <div className={'card hero' + (overdue ? ' overdue' : '')}>
          <div className="muted small">{m.status === 'disposed' ? t('Disposed') : t('Next date')}</div>
          {m.status === 'active' && (
            <div className="hero-date">
              {m.nextDate ? fmt(m.nextDate, { weekday: true }) : 'Not fixed'}
              {m.nextDate && <span className={overdue ? 'overdue-text' : 'muted'}> · {relative(m.nextDate)}</span>}
            </div>
          )}
          {m.stage && <div className="pill">{m.stage}</div>}
          {overdue && <div className="warn-text small">This date has passed. Update what happened.</div>}
          <div className="row gap wrap">
            {m.status === 'active' ? (
              <button className="btn primary" onClick={() => go('/update/' + m.id)}>
                {t('Update after hearing')}
              </button>
            ) : (
              <button className="btn" onClick={() => saveMatter({ ...m, status: 'active' }).then(() => toast('Re-opened'))}>
                Re-open matter
              </button>
            )}
          </div>
        </div>

        <div className="actions-grid">
          <button className="action" onClick={() => go('/import?matter=' + m.id)}>
            <span>⟳</span>
            {t('Update from eCourts')}
          </button>
          <button className="action" onClick={() => go('/import?tab=order&matter=' + m.id)}>
            <span>📄</span>
            Add court order
          </button>
          <button className="action" onClick={openEcourts}>
            <span>⚖︎</span>
            {t('Open on eCourts')}
          </button>
          <button className="action" onClick={() => shareText(matterSummary(m), m.clientPhone)}>
            <span>✉︎</span>
            {m.clientPhone ? 'WhatsApp client' : t('Share')}
          </button>
          <button className="action" disabled={!m.nextDate} onClick={() => downloadIcs(m)}>
            <span>📅</span>
            Add to calendar
          </button>
        </div>

        <section>
          <h2>Details</h2>
          <dl className="details">
            {rows
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          {m.notes && (
            <>
              <h3>{t('Notes')}</h3>
              <p className="notes">{m.notes}</p>
            </>
          )}
        </section>

        <section>
          <h2>
            {t('History')} · {hearings?.length ?? 0}
          </h2>
          {hearings?.length === 0 && <Empty>No hearings recorded yet.</Empty>}
          <ol className="timeline">
            {hearings?.map(h => (
              <li key={h.id}>
                <div className="tl-date">
                  {fmt(h.date)}
                  {h.source === 'ecourts' && <span className="pill tiny">eCourts</span>}
                </div>
                {h.outcome && <div>{h.outcome}</div>}
                {h.stage && <div className="muted">{h.stage}</div>}
                {h.nextDate && <div className="small">→ next {fmt(h.nextDate)}</div>}
                <button
                  className="link small"
                  onClick={() => confirm('Remove this entry from the history?') && deleteHearing(h.id)}
                  aria-label="Remove entry"
                >
                  remove
                </button>
              </li>
            ))}
          </ol>
        </section>

        <button className="btn danger ghost" onClick={remove}>
          Delete matter
        </button>
      </main>
    </>
  )
}

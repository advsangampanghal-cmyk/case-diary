import { useEffect, useState } from 'react'
import { db, recordHearing, type Matter } from '../lib/db'
import { addDays, fmt, today } from '../lib/dates'
import { useT } from '../lib/prefs'
import { back, Chips, Field, Header, OUTCOMES, STAGES, toast } from '../ui'

/** The "after court" screen: what happened, the stage, and the next date. Built for one hand on a phone. */
export default function UpdateHearing({ id }: { id: string }) {
  const t = useT()
  const [m, setM] = useState<Matter>()
  const [date, setDate] = useState(today())
  const [outcome, setOutcome] = useState('')
  const [stage, setStage] = useState('')
  const [nextDate, setNextDate] = useState('')
  const [disposed, setDisposed] = useState(false)

  useEffect(() => {
    db.matters.get(id).then(x => {
      if (!x) return
      setM(x)
      // Default to the date the matter was listed for, if that has come.
      setDate(x.nextDate && x.nextDate <= today() ? x.nextDate : today())
      setStage(x.stage || '')
    })
  }, [id])

  if (!m) return <Header title="…" onBack />

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!disposed && !nextDate && !confirm('No next date entered. Save without a next date?')) return
    await recordHearing(m, { date, stage: stage || undefined, outcome: outcome || undefined, nextDate: nextDate || undefined, disposed })
    toast(disposed ? 'Marked disposed' : nextDate ? `Next date ${fmt(nextDate)}` : 'Saved')
    back()
  }

  return (
    <>
      <Header title={t('Update after hearing')} onBack />
      <main>
        <div className="card soft">
          <div className="matter-title">{m.title}</div>
          <div className="muted">{[m.caseType, m.caseNo, m.court].filter(Boolean).join(' · ')}</div>
        </div>
        <form className="form" onSubmit={save}>
          <Field label="Hearing date">
            <input type="date" value={date} onChange={e => setDate(e.target.value)} required />
          </Field>
          <Field label={t('What happened')}>
            <textarea rows={2} value={outcome} onChange={e => setOutcome(e.target.value)} placeholder="Short note, e.g. ‘Adjourned at request of other side’" />
          </Field>
          <Chips
            options={OUTCOMES}
            value={outcome}
            onChange={v => {
              setOutcome(v)
              setDisposed(v === 'Disposed')
            }}
          />
          <Field label={`${t('Stage')} (for next date)`}>
            <input value={stage} onChange={e => setStage(e.target.value)} />
          </Field>
          <Chips options={STAGES} value={stage} onChange={setStage} />

          <label className="check">
            <input type="checkbox" checked={disposed} onChange={e => setDisposed(e.target.checked)} />
            Matter is disposed / finished
          </label>

          {!disposed && (
            <>
              <Field label={t('Next date')} hint={nextDate ? fmt(nextDate, { weekday: true }) : undefined}>
                <input type="date" value={nextDate} min={date} onChange={e => setNextDate(e.target.value)} />
              </Field>
              <div className="chips">
                {[7, 14, 21, 30, 60].map(d => (
                  <button type="button" key={d} className="chip" onClick={() => setNextDate(addDays(date, d))}>
                    +{d} days
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="sticky-actions">
            <button type="button" className="btn" onClick={back}>
              {t('Cancel')}
            </button>
            <button className="btn primary grow">{t('Save')}</button>
          </div>
        </form>
      </main>
    </>
  )
}

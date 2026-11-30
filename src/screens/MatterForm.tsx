import { useEffect, useState } from 'react'
import { db, saveMatter, type Matter } from '../lib/db'
import { cleanCnr, isCnr } from '../lib/ecourts'
import { useT } from '../lib/prefs'
import { back, Chips, Field, go, Header, query, STAGES, toast } from '../ui'

export default function MatterForm({ id }: { id?: string }) {
  const t = useT()
  const [m, setM] = useState<Partial<Matter>>(() => ({ status: 'active', side: 'petitioner', client: query('client') || undefined }))
  const [more, setMore] = useState(false)
  useEffect(() => {
    if (id) db.matters.get(id).then(x => x && (setM(x), setMore(true)))
  }, [id])
  const set = (k: keyof Matter) => (e: { target: { value: string } }) => setM(p => ({ ...p, [k]: e.target.value }))
  const cnrBad = !!m.cnr && !isCnr(m.cnr)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const title = (m.title || '').trim() || (m.cnr ? cleanCnr(m.cnr) : '')
    if (!title) return toast('Give the matter a name or a CNR.')
    if (cnrBad) return toast('Fix the CNR: 4 letters and 12 digits, or leave it empty.')
    if (m.cnr && !cnrBad) {
      const dup = (await db.matters.where('cnr').equals(cleanCnr(m.cnr)).toArray()).find(x => !x.deleted && x.id !== m.id)
      if (dup && !confirm(`"${dup.title}" already has this CNR. Save anyway?`)) return
    }
    const saved = await saveMatter({
      ...m,
      title,
      tags: typeof (m as any).tagsText === 'string' ? (m as any).tagsText.split(',').map((s: string) => s.trim()).filter(Boolean) : m.tags
    } as Matter)
    toast('Saved')
    if (id) back()
    else location.replace('#/matter/' + saved.id)
  }

  return (
    <>
      <Header title={id ? t('Edit') : t('Add matter')} onBack />
      <main>
        <form className="form" onSubmit={save}>
          <Field label="Matter name" hint="As you call it, e.g. “Sharma v. State” or “Gupta property suit”">
            <input value={m.title || ''} onChange={set('title')} autoFocus={!id} />
          </Field>
          <Field
            label="CNR number (from eCourts)"
            hint={cnrBad ? <span className="warn-text">A CNR is 4 letters and 12 digits, e.g. DLND010012342023</span> : 'Optional. Lets you update this matter from eCourts.'}
          >
            <input value={m.cnr || ''} onChange={set('cnr')} autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
          </Field>
          <div className="two">
            <Field label="Case type">
              <input value={m.caseType || ''} onChange={set('caseType')} placeholder="CS, CRL, MACT…" />
            </Field>
            <Field label="Case no. / year">
              <input value={m.caseNo || ''} onChange={set('caseNo')} placeholder="123/2024" />
            </Field>
          </div>
          <Field label={t('Court')}>
            <input value={m.court || ''} onChange={set('court')} placeholder="e.g. Saket District Court" list="courts" />
          </Field>
          <Field label={t('Next date')}>
            <input type="date" value={m.nextDate || ''} onChange={set('nextDate')} />
          </Field>
          <Field label={t('Stage')}>
            <input value={m.stage || ''} onChange={set('stage')} />
          </Field>
          <Chips options={STAGES} value={m.stage} onChange={v => setM(p => ({ ...p, stage: v }))} />
          <div className="two">
            <Field label={t('Client')}>
              <input value={m.client || ''} onChange={set('client')} />
            </Field>
            <Field label="Client phone">
              <input type="tel" value={m.clientPhone || ''} onChange={set('clientPhone')} inputMode="tel" />
            </Field>
          </div>

          {!more ? (
            <button type="button" className="btn ghost" onClick={() => setMore(true)}>
              More details ▾
            </button>
          ) : (
            <>
              <Field label="Court no. and judge">
                <input value={m.judge || ''} onChange={set('judge')} />
              </Field>
              <div className="two">
                <Field label="We appear for">
                  <select value={m.side || 'petitioner'} onChange={set('side')}>
                    <option value="petitioner">Petitioner / Plaintiff</option>
                    <option value="respondent">Respondent / Defendant</option>
                    <option value="other">Other</option>
                  </select>
                </Field>
                <Field label="District">
                  <input value={m.district || ''} onChange={set('district')} />
                </Field>
              </div>
              <Field label="Opposite party">
                <input value={m.opponent || ''} onChange={set('opponent')} />
              </Field>
              <Field label="Opposite counsel">
                <input value={m.opponentAdvocate || ''} onChange={set('opponentAdvocate')} />
              </Field>
              <Field label="Tags" hint="Separate with commas, e.g. urgent, senior's matter">
                <input defaultValue={(m.tags || []).join(', ')} onChange={e => setM(p => ({ ...p, tagsText: e.target.value }) as any)} />
              </Field>
              <Field label={t('Notes')}>
                <textarea rows={4} value={m.notes || ''} onChange={set('notes')} />
              </Field>
              <Field label="Status">
                <select value={m.status} onChange={set('status')}>
                  <option value="active">{t('Active')}</option>
                  <option value="disposed">{t('Disposed')}</option>
                </select>
              </Field>
            </>
          )}

          <div className="sticky-actions">
            <button type="button" className="btn" onClick={() => (id ? back() : go('/diary'))}>
              {t('Cancel')}
            </button>
            <button className="btn primary grow">{t('Save')}</button>
          </div>
        </form>
      </main>
    </>
  )
}

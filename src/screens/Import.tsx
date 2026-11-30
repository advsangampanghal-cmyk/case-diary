import { useEffect, useState } from 'react'
import { db, recordHearing, saveMatter, type Matter } from '../lib/db'
import { orderSummary, parseOrder, pdfText, type CourtOrder } from '../lib/order'
import { applyEcourts, type ApplyResult } from '../lib/apply'
import { cleanCnr, ECOURTS_URL, isCnr, parseEcourtsText, parseFetcherCsv, parseFetcherJson, parseMyCases, type EcourtsCase } from '../lib/ecourts'
import { previewCsv, type CsvPreview } from '../lib/csvImport'
import { fmt } from '../lib/dates'
import { copy } from '../lib/share'
import { useT } from '../lib/prefs'
import { Field, go, Header, query, toast } from '../ui'

type Tab = 'order' | 'app' | 'paste' | 'mac' | 'cnrs' | 'csv'

export default function Import() {
  const t = useT()
  const matterId = query('matter')
  const [target, setTarget] = useState<Matter>()
  const [tab, setTab] = useState<Tab>((query('tab') as Tab) || (matterId ? 'paste' : 'order'))
  const [results, setResults] = useState<ApplyResult[]>([])

  useEffect(() => {
    if (matterId) db.matters.get(matterId).then(setTarget)
  }, [matterId])

  return (
    <>
      <Header title={target ? (tab === 'order' ? 'Add court order' : t('Update from eCourts')) : t('Import')} onBack />
      <main>
        {target && (
          <div className="card soft">
            <div className="matter-title">{target.title}</div>
            <div className="muted">{target.cnr ? `CNR ${target.cnr}` : 'No CNR saved yet'}</div>
          </div>
        )}
        {!target && (
          <div className="chips">
            {(
              [
                ['order', 'Court order (PDF)'],
                ['app', 'eCourts app (My Cases)'],
                ['paste', 'Paste from eCourts'],
                ['mac', 'From Mac fetcher'],
                ['cnrs', 'Add many CNRs'],
                ['csv', 'Excel / CSV list']
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button key={k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => (setTab(k), setResults([]))}>
                {l}
              </button>
            ))}
          </div>
        )}
        {tab === 'order' && <OrderTab target={target} />}
        {tab !== 'order' && (target || tab === 'paste') && <PasteTab target={target} onDone={setResults} />}
        {!target && tab === 'app' && <AppTab onDone={setResults} />}
        {!target && tab === 'mac' && <MacTab onDone={setResults} />}
        {!target && tab === 'cnrs' && <CnrTab />}
        {!target && tab === 'csv' && <CsvTab />}
        <Results results={results} />
      </main>
    </>
  )
}

function Results({ results }: { results: ApplyResult[] }) {
  if (!results.length) return null
  return (
    <section>
      <h2>
        {results.length} matter{results.length === 1 ? '' : 's'}
      </h2>
      {results.map(r => (
        <button key={r.matter.id} className="card result" onClick={() => go('/matter/' + r.matter.id)}>
          <div className="matter-title">
            {r.matter.title} {r.created && <span className="pill tiny">new</span>}
          </div>
          <div className="small">
            {r.matter.status === 'disposed' ? 'Disposed' : `Next date: ${r.matter.nextDate ? fmt(r.matter.nextDate) : '—'}`}
          </div>
          <ul className="small muted">
            {(r.changes.length ? r.changes : [r.created ? 'Added to your diary' : 'No changes since the last check']).map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </button>
      ))}
    </section>
  )
}

function PasteTab({ target, onDone }: { target?: Matter; onDone: (r: ApplyResult[]) => void }) {
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<EcourtsCase>()

  const open = async () => {
    if (target?.cnr) {
      const ok = await copy(target.cnr)
      toast(ok ? 'CNR copied. Paste it on eCourts.' : `CNR: ${target.cnr}`)
    }
    window.open(ECOURTS_URL, '_blank', 'noopener')
  }

  const read = (v: string) => {
    setText(v)
    const p = v.trim().length > 40 ? parseEcourtsText(v) : undefined
    setParsed(p && (p.cnr || p.nextDate || p.stage || p.caseNo) ? p : undefined)
  }

  const apply = async () => {
    if (!parsed) return
    if (target?.cnr && parsed.cnr && parsed.cnr !== target.cnr && !confirm(`The pasted page is for CNR ${parsed.cnr}, not ${target.cnr}. Use it anyway?`)) return
    const r = await applyEcourts(parsed, target)
    onDone([r])
    setText('')
    setParsed(undefined)
    toast('Matter updated from eCourts')
  }

  return (
    <div className="form">
      <ol className="steps">
        <li>
          <button className="link" onClick={open}>
            Open eCourts
          </button>{' '}
          {target?.cnr ? '(the CNR is copied for you)' : ''} and search the case by CNR. Type the captcha there.
        </li>
        <li>On the result page, select all the text (⌘A on Mac, or long-press → Select All on iPhone) and copy it.</li>
        <li>Paste it below. The app picks out the next date, stage, court and hearing history.</li>
      </ol>
      <Field label="Paste the eCourts case page here">
        <textarea rows={6} value={text} onChange={e => read(e.target.value)} placeholder="Case Details … Next Hearing Date … Case Stage …" />
      </Field>
      {text.trim().length > 40 && !parsed && <p className="warn-text small">Couldn't find case details in that text. Copy the whole result page.</p>}
      {parsed && (
        <div className="card soft">
          <b>Found</b>
          <dl className="details compact">
            {(
              [
                ['CNR', parsed.cnr],
                ['Case', [parsed.caseType, parsed.caseNo].filter(Boolean).join(' ')],
                ['Next date', parsed.nextDate && fmt(parsed.nextDate)],
                ['Stage', parsed.stage],
                ['Court', parsed.judge],
                ['Status', parsed.disposed ? 'Disposed' : 'Pending'],
                ['History', parsed.history.length ? `${parsed.history.length} hearings` : undefined]
              ] as [string, string | undefined][]
            )
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          <button className="btn primary" onClick={apply}>
            {target ? 'Update this matter' : 'Save to my matters'}
          </button>
        </div>
      )}
    </div>
  )
}

function MacTab({ onDone }: { onDone: (r: ApplyResult[]) => void }) {
  const [busy, setBusy] = useState(false)
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    const cases: EcourtsCase[] = []
    let bad = 0
    for (const f of Array.from(files)) {
      const text = await f.text()
      try {
        if (f.name.endsWith('.json')) cases.push(parseFetcherJson(JSON.parse(text)))
        else if (f.name.endsWith('.csv')) cases.push(...parseFetcherCsv(text))
        else cases.push(...(parseMyCases(text) || [parseEcourtsText(text)]))
      } catch {
        bad++
      }
    }
    const out: ApplyResult[] = []
    for (const c of cases) if (c.cnr) out.push(await applyEcourts(c))
    setBusy(false)
    onDone(out)
    toast(`${out.length} matter${out.length === 1 ? '' : 's'} updated${bad ? `, ${bad} file(s) unreadable` : ''}`)
  }
  return (
    <div className="form">
      <p>
        On your Mac, the free fetcher in <b>JARVIS LAB › ecourts-free-fetcher</b> opens eCourts for each CNR in <code>cnrs.txt</code>. You type each captcha and it
        saves the results in <b>JARVIS LAB › My cases › _eCourts fetched</b>.
      </p>
      <p>Choose the <code>summary_….csv</code> file, or any <code>case.json</code> files, from that folder. Matters are matched by CNR, and new ones are added.</p>
      <label className="btn primary file-btn">
        {busy ? 'Reading…' : 'Choose files'}
        <input type="file" multiple accept=".json,.csv,.txt" onChange={e => onFiles(e.target.files)} hidden />
      </label>
    </div>
  )
}

/** The case list saved from the eCourts Services app (My Cases → export, usually myCases.txt). */
function AppTab({ onDone }: { onDone: (r: ApplyResult[]) => void }) {
  const [busy, setBusy] = useState(false)
  const onFile = async (f?: File) => {
    if (!f) return
    setBusy(true)
    try {
      const cases = parseMyCases(await f.text())
      if (!cases) return toast("This doesn't look like the eCourts app's case list.")
      const out: ApplyResult[] = []
      for (const c of cases) out.push(await applyEcourts(c))
      onDone(out)
      const added = out.filter(r => r.created).length
      toast(`${added} added, ${out.length - added} updated`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="form">
      <p>
        In the <b>eCourts Services</b> app, export <b>My Cases</b> (it saves a file such as <code>myCases.txt</code>). Choose that file here. Every case is added
        to your diary with its court, parties and next date. Cases already in the diary are matched by CNR or case number and updated; your own notes, client and
        fees are kept.
      </p>
      <label className="btn primary file-btn">
        {busy ? 'Reading…' : 'Choose myCases.txt'}
        <input type="file" accept=".txt,.json,text/plain,application/json" onChange={e => onFile(e.target.files?.[0])} hidden />
      </label>
    </div>
  )
}

function CnrTab() {
  const [text, setText] = useState('')
  const cnrs = [...new Set((text.toUpperCase().match(/[A-Z]{4}[\s-]?\d{12}/g) || []).map(cleanCnr))].filter(isCnr)
  const add = async () => {
    const existing = new Set((await db.matters.toArray()).filter(m => !m.deleted).map(m => m.cnr))
    let n = 0
    for (const c of cnrs) {
      if (existing.has(c)) continue
      await saveMatter({ title: c, cnr: c, status: 'active' })
      n++
    }
    toast(`${n} matter${n === 1 ? '' : 's'} added${cnrs.length - n ? `, ${cnrs.length - n} already there` : ''}`)
    setText('')
    go('/matters')
  }
  return (
    <div className="form">
      <p>Paste CNR numbers (one per line, or straight from a message). Each becomes a matter you can then fill from eCourts.</p>
      <Field label="CNR numbers" hint={`${cnrs.length} valid CNR${cnrs.length === 1 ? '' : 's'} found`}>
        <textarea rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={'DLND010012342023\nUPGB020004562022'} />
      </Field>
      <button className="btn primary" disabled={!cnrs.length} onClick={add}>
        Add {cnrs.length || ''} matters
      </button>
    </div>
  )
}

function CsvTab() {
  const [pv, setPv] = useState<CsvPreview>()
  const onFile = async (f?: File) => f && setPv(previewCsv(await f.text()))
  const save = async () => {
    if (!pv) return
    for (const m of pv.matters) await saveMatter(m)
    toast(`${pv.matters.length} matters imported`)
    go('/matters')
  }
  return (
    <div className="form">
      <p>
        Moving from another diary app or Excel? Save your case list as <b>CSV</b> (Excel: File → Save As → CSV). Columns like Title, CNR, Case No, Court, Client, Stage
        and Next Date are recognised automatically.
      </p>
      <label className="btn primary file-btn">
        Choose CSV file
        <input type="file" accept=".csv,text/csv" onChange={e => onFile(e.target.files?.[0])} hidden />
      </label>
      {pv && (
        <div className="card soft">
          <p>
            <b>{pv.matters.length}</b> matters found. Columns used:{' '}
            {Object.entries(pv.mapping)
              .map(([i, k]) => `${pv.headers[+i]} → ${k}`)
              .join(', ') || 'none recognised'}
          </p>
          <ul className="small">
            {pv.matters.slice(0, 5).map((m, i) => (
              <li key={i}>
                {m.title} {m.nextDate ? `· ${fmt(m.nextDate)}` : ''}
              </li>
            ))}
            {pv.matters.length > 5 && <li>…and {pv.matters.length - 5} more</li>}
          </ul>
          <button className="btn primary" disabled={!pv.matters.length} onClick={save}>
            Import {pv.matters.length} matters
          </button>
        </div>
      )}
    </div>
  )
}

/** Add or update a matter from a court's daily order: PDF from the court website, or its text. */
function OrderTab({ target }: { target?: Matter }) {
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [o, setO] = useState<CourtOrder>()
  const [f, setF] = useState<Record<string, string>>({})
  const set = (k: string) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }))

  const read = async (raw: string) => {
    const p = parseOrder(raw)
    if (!p.caseNo && !p.title && !p.dates.length) {
      setO(undefined)
      return toast("Couldn't read a case number, parties or dates from this order.")
    }
    const next = p.dates[0]
    // Find the matter this order belongs to: the one we came from, else same case type + number.
    const existing =
      target ||
      (await db.matters.toArray()).find(
        m => !m.deleted && p.caseNo && m.caseNo?.replace(/\s+/g, '') === p.caseNo && (!m.caseType || !p.caseType || m.caseType.toUpperCase() === p.caseType)
      )
    setO(p)
    setF({
      id: existing?.id || '',
      title: existing?.title || p.title || [p.caseType, p.caseNo].filter(Boolean).join(' '),
      caseType: existing?.caseType || p.caseType || '',
      caseNo: existing?.caseNo || p.caseNo || '',
      court: existing?.court || p.court || '',
      judge: existing?.judge || p.judge || '',
      client: existing?.client || '',
      side: existing?.side || 'respondent',
      date: p.orderDate || '',
      outcome: orderSummary(p),
      nextDate: next?.date || '',
      stage: next?.purpose === 'Before court' ? existing?.stage || '' : next?.purpose || ''
    })
  }

  const onFile = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const raw = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') ? await pdfText(file) : await file.text()
      setText(raw)
      await read(raw)
    } catch {
      toast("Couldn't open that file. If it is a scanned image, paste the order's text instead.")
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    if (!o) return
    if (!f.title.trim()) return toast('Give the matter a name.')
    const later = o.dates.filter(d => d.date !== f.nextDate)
    const notes = [
      o.policeStation && `PS: ${o.policeStation}`,
      ...later.map(d => `${d.purpose} on ${fmt(d.date)}: ${d.text}`)
    ].filter(Boolean) as string[]
    const old = f.id ? await db.matters.get(f.id) : undefined
    const mergedNotes = [old?.notes, ...notes.filter(n => !old?.notes?.includes(n))].filter(Boolean).join('\n')
    const matter = await saveMatter({
      ...old,
      id: f.id || undefined,
      title: f.title.trim(),
      caseType: f.caseType || undefined,
      caseNo: f.caseNo || undefined,
      court: f.court || undefined,
      judge: f.judge || undefined,
      client: f.client.trim() || undefined,
      side: f.side as Matter['side'],
      notes: mergedNotes || undefined,
      status: old?.status || 'active'
    } as Matter)
    if (f.date) {
      const dup = (await db.hearings.where('matterId').equals(matter.id).toArray()).find(h => !h.deleted && h.date === f.date)
      if (dup) await saveMatter({ ...matter, nextDate: f.nextDate || matter.nextDate, stage: f.stage || matter.stage })
      else await recordHearing(matter, { date: f.date, outcome: f.outcome, nextDate: f.nextDate || undefined, stage: f.stage || undefined })
    } else if (f.nextDate) {
      await saveMatter({ ...matter, nextDate: f.nextDate, stage: f.stage || matter.stage })
    }
    toast(old ? 'Matter updated from the order' : 'Matter added from the order')
    location.replace('#/matter/' + matter.id)
  }

  return (
    <div className="form">
      <p>
        Choose the order PDF (from the court website or eCourts → Orders), or paste its text. The app reads the case number, parties, court, the date and the next
        dates, and adds the hearing to the matter.
      </p>
      <label className="btn primary file-btn">
        {busy ? 'Reading…' : 'Choose order PDF'}
        <input type="file" accept="application/pdf,.pdf,.txt" onChange={e => onFile(e.target.files?.[0])} hidden />
      </label>
      {!o && (
        <Field label="…or paste the order text">
          <textarea
            rows={5}
            value={text}
            onChange={e => setText(e.target.value)}
            onBlur={() => text.trim().length > 40 && read(text)}
            placeholder={'CC NI ACT 1234/2022\nA Vs. B\n21.11.2026\nPresent: …'}
          />
        </Field>
      )}
      {!o && text.trim().length > 40 && (
        <button className="btn" onClick={() => read(text)}>
          Read this order
        </button>
      )}
      {o && (
        <div className="card soft form">
          <b>{f.id ? 'Adds this hearing to your existing matter' : 'New matter from this order'}</b>
          <Field label="Matter name">
            <input value={f.title} onChange={set('title')} />
          </Field>
          <div className="two">
            <Field label="Case type">
              <input value={f.caseType} onChange={set('caseType')} />
            </Field>
            <Field label="Case no. / year">
              <input value={f.caseNo} onChange={set('caseNo')} />
            </Field>
          </div>
          <Field label="Court">
            <input value={f.court} onChange={set('court')} />
          </Field>
          <div className="two">
            <Field label="Judge">
              <input value={f.judge} onChange={set('judge')} />
            </Field>
            <Field label="Client">
              <input value={f.client} onChange={set('client')} placeholder={f.side === 'respondent' ? o.respondent : o.petitioner} />
            </Field>
          </div>
          <Field label="We appear for">
            <select value={f.side} onChange={set('side')}>
              <option value="petitioner">Petitioner / complainant{o.petitioner ? ` (${o.petitioner})` : ''}</option>
              <option value="respondent">Respondent / accused{o.respondent ? ` (${o.respondent})` : ''}</option>
              <option value="other">Other</option>
            </select>
          </Field>
          <Field label="Hearing date (date of the order)">
            <input type="date" value={f.date} onChange={set('date')} />
          </Field>
          <Field label="What happened" hint="Taken from the order. Edit it as you like.">
            <textarea rows={5} value={f.outcome} onChange={set('outcome')} />
          </Field>
          {o.dates.length > 1 && (
            <div className="chips">
              {o.dates.map(d => (
                <button
                  key={d.date}
                  type="button"
                  className={'chip' + (f.nextDate === d.date ? ' on' : '')}
                  onClick={() => setF(p => ({ ...p, nextDate: d.date, stage: d.purpose === 'Before court' ? '' : d.purpose }))}
                >
                  {d.purpose} · {fmt(d.date)}
                </button>
              ))}
            </div>
          )}
          <div className="two">
            <Field label="Next date">
              <input type="date" value={f.nextDate} onChange={set('nextDate')} />
            </Field>
            <Field label="Next date is for">
              <input value={f.stage} onChange={set('stage')} placeholder="e.g. Mediation, Evidence" />
            </Field>
          </div>
          {o.dates.length > 1 && <p className="hint">The other date is saved in the matter's notes.</p>}
          <button className="btn primary" onClick={save}>
            {f.id ? 'Update matter' : 'Add matter'}
          </button>
          <button className="btn ghost" onClick={() => (setO(undefined), setText(''))}>
            Start again
          </button>
        </div>
      )}
    </div>
  )
}

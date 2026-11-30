import { useEffect, useState } from 'react'
import { db, saveMatter, type Matter } from '../lib/db'
import { applyEcourts, type ApplyResult } from '../lib/apply'
import { cleanCnr, ECOURTS_URL, isCnr, parseEcourtsText, parseFetcherCsv, parseFetcherJson, type EcourtsCase } from '../lib/ecourts'
import { previewCsv, type CsvPreview } from '../lib/csvImport'
import { fmt } from '../lib/dates'
import { copy } from '../lib/share'
import { useT } from '../lib/prefs'
import { Field, go, Header, query, toast } from '../ui'

type Tab = 'paste' | 'mac' | 'cnrs' | 'csv'

export default function Import() {
  const t = useT()
  const matterId = query('matter')
  const [target, setTarget] = useState<Matter>()
  const [tab, setTab] = useState<Tab>('paste')
  const [results, setResults] = useState<ApplyResult[]>([])

  useEffect(() => {
    if (matterId) db.matters.get(matterId).then(setTarget)
  }, [matterId])

  return (
    <>
      <Header title={target ? t('Update from eCourts') : t('Import')} onBack />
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
        {(target || tab === 'paste') && <PasteTab target={target} onDone={setResults} />}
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
      <h2>Updated {results.length}</h2>
      {results.map(r => (
        <button key={r.matter.id} className="card result" onClick={() => go('/matter/' + r.matter.id)}>
          <div className="matter-title">
            {r.matter.title} {r.created && <span className="pill tiny">new</span>}
          </div>
          <div className="small">
            {r.matter.status === 'disposed' ? 'Disposed' : `Next date: ${r.matter.nextDate ? fmt(r.matter.nextDate) : '—'}`}
          </div>
          <ul className="small muted">
            {(r.changes.length ? r.changes : ['No changes since the last check']).map((c, i) => (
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
        else cases.push(parseEcourtsText(text))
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

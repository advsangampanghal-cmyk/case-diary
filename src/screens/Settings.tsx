import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { exportBackup, importBackup } from '../lib/db'
import { getConfig, getSession, onSync, setConfig, SETUP_SQL, signInWithGoogle, signInWithPassword, signOut, syncNow, type SyncState } from '../lib/sync'
import { copy, download } from '../lib/share'
import { today } from '../lib/dates'
import { usePrefs, useT } from '../lib/prefs'
import { Field, go, Header, toast } from '../ui'

export default function Settings() {
  const t = useT()
  const [prefs, setPrefs] = usePrefs()
  return (
    <>
      <Header title={t('Settings')} />
      <main>
        <section className="card">
          <h2>Sync between Mac and iPhone</h2>
          <SyncPanel />
        </section>

        <section className="card">
          <h2>Easy reading</h2>
          <Field label="Text size">
            <div className="seg">
              {(['normal', 'large', 'xl'] as const).map(s => (
                <button key={s} className={prefs.size === s ? 'on' : ''} onClick={() => setPrefs({ size: s })}>
                  {s === 'normal' ? 'Normal' : s === 'large' ? 'Large' : 'Extra large'}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Theme">
            <div className="seg">
              {(['auto', 'light', 'dark'] as const).map(s => (
                <button key={s} className={prefs.theme === s ? 'on' : ''} onClick={() => setPrefs({ theme: s })}>
                  {s === 'auto' ? 'Auto' : s === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Language / भाषा">
            <div className="seg">
              <button className={prefs.lang === 'en' ? 'on' : ''} onClick={() => setPrefs({ lang: 'en' })}>
                English
              </button>
              <button className={prefs.lang === 'hi' ? 'on' : ''} onClick={() => setPrefs({ lang: 'hi' })}>
                हिंदी
              </button>
            </div>
          </Field>
        </section>

        <section className="card">
          <h2>Bring in matters</h2>
          <button className="btn" onClick={() => go('/import')}>
            Import from eCourts, CNR list or Excel
          </button>
        </section>

        <section className="card">
          <h2>Backup</h2>
          <p className="muted small">Save a copy of all matters and hearings as a file. Keep one even with sync on.</p>
          <div className="row gap wrap">
            <button className="btn" onClick={async () => download(`case-diary-backup-${today()}.json`, JSON.stringify(await exportBackup(), null, 1))}>
              Download backup
            </button>
            <label className="btn file-btn">
              Restore from backup
              <input
                type="file"
                accept=".json,application/json"
                hidden
                onChange={async e => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  try {
                    const n = await importBackup(JSON.parse(await f.text()))
                    toast(`${n} matters restored`)
                  } catch (err: any) {
                    toast(err.message || 'Could not read that file')
                  }
                }}
              />
            </label>
          </div>
        </section>

        <section className="card">
          <h2>Install on your devices</h2>
          <p className="small">
            <b>iPhone:</b> open this page in Safari, tap the Share button, then <b>Add to Home Screen</b>.
          </p>
          <p className="small">
            <b>Mac:</b> in Safari choose <b>File → Add to Dock</b>. In Chrome, click the install icon at the right of the address bar.
          </p>
          <p className="muted small">It then opens like a normal app, works offline, and your data stays on the device until it syncs.</p>
        </section>
        <p className="muted small center">Case Diary v{__APP_VERSION__}</p>
      </main>
    </>
  )
}

function SyncPanel() {
  const [cfg, setCfg] = useState(getConfig())
  const [url, setUrl] = useState(cfg?.url || '')
  const [key, setKey] = useState(cfg?.key || '')
  const [session, setSession] = useState<Session | null>(null)
  const [state, setState] = useState<SyncState>({ status: 'off' })
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [showSql, setShowSql] = useState(false)

  useEffect(() => onSync(setState), [])
  useEffect(() => {
    getSession().then(setSession)
  }, [cfg, state.status])

  if (!cfg)
    return (
      <div className="form">
        <p className="small">
          Right now your matters are saved only on this device. To use the same matters on your Mac and iPhone, connect your free Supabase project once on each
          device.
        </p>
        <Field label="Project URL">
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" autoCapitalize="off" autoCorrect="off" />
        </Field>
        <Field label="Anon / publishable key">
          <input value={key} onChange={e => setKey(e.target.value)} placeholder="eyJ… or sb_publishable_…" autoCapitalize="off" autoCorrect="off" />
        </Field>
        <button
          className="btn primary"
          disabled={!/^https:\/\/.+/.test(url.trim()) || key.trim().length < 20}
          onClick={() => {
            setConfig({ url: url.trim(), key: key.trim() })
            setCfg(getConfig())
          }}
        >
          Connect
        </button>
      </div>
    )

  if (!session)
    return (
      <div className="form">
        <p className="small">Log in with the same account on every device. Your matters sync automatically after that.</p>
        <button className="btn primary google" onClick={() => signInWithGoogle().catch(e => toast(e.message))}>
          <b>G</b> Login with Google
        </button>
        <details>
          <summary className="small">Or use email and password</summary>
          <Field label="Email">
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoCapitalize="off" />
          </Field>
          <Field label="Password">
            <input type="password" value={pw} onChange={e => setPw(e.target.value)} />
          </Field>
          <div className="row gap">
            <button className="btn" onClick={() => signInWithPassword(email, pw, false).then(() => (toast('Logged in'), syncNow())).catch(e => toast(e.message))}>
              Log in
            </button>
            <button
              className="btn ghost"
              onClick={() =>
                signInWithPassword(email, pw, true)
                  .then(() => toast('Account created. Check your email if Supabase asks you to confirm.'))
                  .catch(e => toast(e.message))
              }
            >
              Create account
            </button>
          </div>
        </details>
        <button
          className="link small"
          onClick={() => {
            setConfig(null)
            setCfg(null)
          }}
        >
          Change Supabase project
        </button>
      </div>
    )

  return (
    <div className="form">
      <p>
        Logged in as <b>{session.user.email}</b>
      </p>
      <p className={'small ' + (state.status === 'error' ? 'warn-text' : 'muted')}>
        {state.status === 'syncing'
          ? 'Syncing…'
          : state.status === 'ok'
            ? `Synced at ${new Date(state.at!).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
            : state.status === 'error'
              ? state.message
              : ''}
      </p>
      <div className="row gap wrap">
        <button className="btn primary" onClick={() => syncNow()}>
          Sync now
        </button>
        <button className="btn ghost" onClick={() => signOut()}>
          Log out
        </button>
      </div>
      <button className="link small" onClick={() => setShowSql(s => !s)}>
        {showSql ? 'Hide' : 'Show'} one-time database setup
      </button>
      {showSql && (
        <div>
          <p className="small">In Supabase, open SQL Editor → New query, paste this, and click Run. You only do this once.</p>
          <pre className="sql">{SETUP_SQL}</pre>
          <button className="btn small" onClick={() => copy(SETUP_SQL).then(ok => toast(ok ? 'Copied' : 'Select and copy the text above'))}>
            Copy SQL
          </button>
        </div>
      )}
    </div>
  )
}

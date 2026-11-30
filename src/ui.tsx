import { useEffect, useState, type ReactNode } from 'react'
import type { Matter } from './lib/db'
import { fmt, relative, today } from './lib/dates'
import { caseLine } from './lib/share'
import { useT } from './lib/prefs'

export const go = (path: string) => (location.hash = '#' + path)
export const back = () => (history.length > 1 ? history.back() : go('/diary'))

export function useRoute(): string[] {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'diary').split('?')[0].split('/')
  const [r, setR] = useState(read)
  useEffect(() => {
    const h = () => (setR(read()), window.scrollTo(0, 0))
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  return r
}

export function query(name: string): string | null {
  const q = location.hash.split('?')[1]
  return q ? new URLSearchParams(q).get(name) : null
}

export function Header({ title, onBack, right }: { title: ReactNode; onBack?: boolean; right?: ReactNode }) {
  return (
    <header className="top">
      {onBack ? (
        <button className="icon-btn" onClick={back} aria-label="Back">
          ‹
        </button>
      ) : (
        <span className="brand-dot" aria-hidden />
      )}
      <h1>{title}</h1>
      <div className="top-right">{right}</div>
    </header>
  )
}

export function MatterCard({ m, showDate = true, onUpdate }: { m: Matter; showDate?: boolean; onUpdate?: () => void }) {
  const t = useT()
  const overdue = m.status === 'active' && m.nextDate && m.nextDate < today()
  return (
    <div className={'card matter' + (overdue ? ' overdue' : '')}>
      <button className="matter-main" onClick={() => go('/matter/' + m.id)}>
        <div className="matter-title">{m.title}</div>
        <div className="matter-sub">
          {[caseLine(m), m.court, m.judge].filter(Boolean).join(' · ') || m.cnr || ' '}
        </div>
        <div className="matter-meta">
          {m.stage && <span className="pill">{m.stage}</span>}
          {m.client && <span className="muted">👤 {m.client}</span>}
          {showDate && m.status === 'active' && (
            <span className={overdue ? 'date overdue-text' : 'date'}>
              {m.nextDate ? `${fmt(m.nextDate)} · ${relative(m.nextDate)}` : 'No next date'}
            </span>
          )}
          {m.status === 'disposed' && <span className="pill grey">{t('Disposed')}</span>}
        </div>
      </button>
      {onUpdate && m.status === 'active' && (
        <button className="btn small" onClick={onUpdate}>
          {t('Update')}
        </button>
      )}
    </div>
  )
}

export function Chips({ options, value, onChange }: { options: string[]; value?: string; onChange: (v: string) => void }) {
  return (
    <div className="chips">
      {options.map(o => (
        <button type="button" key={o} className={'chip' + (value === o ? ' on' : '')} onClick={() => onChange(value === o ? '' : o)}>
          {o}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

let toastTimer: any
export function toast(msg: string) {
  let el = document.getElementById('toast')
  if (!el) {
    el = document.createElement('div')
    el.id = 'toast'
    el.setAttribute('role', 'status')
    document.body.appendChild(el)
  }
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el!.classList.remove('show'), 2800)
}

export const STAGES = [
  'Appearance',
  'Notice / Service',
  'Written statement / Reply',
  'Framing of issues',
  'Evidence',
  'Cross-examination',
  'Arguments',
  'Orders',
  'Judgment',
  'Bail',
  'Charge',
  'Mediation'
]

export const OUTCOMES = ['Adjourned', 'Not reached', 'Arguments heard', 'Evidence recorded', 'Reply filed', 'Order reserved', 'Judge on leave', 'Disposed']

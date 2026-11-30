import { useEffect, useState } from 'react'
import { onSync, type SyncState } from './lib/sync'
import { useT } from './lib/prefs'
import { useRoute } from './ui'
import Diary from './screens/Diary'
import Calendar from './screens/Calendar'
import Matters from './screens/Matters'
import MatterDetail from './screens/MatterDetail'
import MatterForm from './screens/MatterForm'
import UpdateHearing from './screens/UpdateHearing'
import Import from './screens/Import'
import Settings from './screens/Settings'

// Simple line icons (24×24, drawn with the current text colour).
const ICONS: Record<string, string> = {
  diary: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h6M8 11h6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2M8 17h2',
  matters: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'
}

const TABS = [
  ['diary', 'Diary'],
  ['calendar', 'Calendar'],
  ['matters', 'Matters'],
  ['settings', 'Settings']
] as const

export default function App() {
  const t = useT()
  const [r0, r1] = useRoute()
  const [sync, setSync] = useState<SyncState>({ status: 'off' })
  useEffect(() => onSync(setSync), [])

  let screen
  switch (r0) {
    case 'calendar':
      screen = <Calendar />
      break
    case 'matters':
      screen = <Matters />
      break
    case 'matter':
      screen = <MatterDetail id={r1} key={r1} />
      break
    case 'new':
      screen = <MatterForm key="new" />
      break
    case 'edit':
      screen = <MatterForm id={r1} key={r1} />
      break
    case 'update':
      screen = <UpdateHearing id={r1} key={r1} />
      break
    case 'import':
      screen = <Import />
      break
    case 'settings':
      screen = <Settings />
      break
    default:
      screen = <Diary />
  }
  const active = ['matter', 'new', 'edit', 'update'].includes(r0) ? 'matters' : r0 === 'import' ? 'settings' : r0 || 'diary'

  return (
    <div className="app">
      {sync.status === 'error' && (
        <a className="banner" href="#/settings">
          Sync problem: {sync.message}
        </a>
      )}
      {sync.status === 'signed-out' && (
        <a className="banner soft" href="#/settings">
          Log in to sync your matters between devices →
        </a>
      )}
      {screen}
      <nav className="tabs" aria-label="Main">
        {TABS.map(([k, label]) => (
          <a key={k} href={'#/' + k} className={active === k ? 'on' : ''} aria-current={active === k ? 'page' : undefined}>
            <svg className="tab-icon" viewBox="0 0 24 24" aria-hidden>
              <path d={ICONS[k]} />
            </svg>
            <span>{t(label)}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}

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

const TABS = [
  ['diary', 'Diary', '📖'],
  ['calendar', 'Calendar', '🗓'],
  ['matters', 'Matters', '⚖︎'],
  ['settings', 'Settings', '⚙︎']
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
        {TABS.map(([k, label, icon]) => (
          <a key={k} href={'#/' + k} className={active === k ? 'on' : ''} aria-current={active === k ? 'page' : undefined}>
            <span className="tab-icon" aria-hidden>
              {icon}
            </span>
            <span>{t(label)}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}

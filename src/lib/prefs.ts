import { useEffect, useState } from 'react'

export interface Prefs {
  lang: 'en' | 'hi'
  size: 'normal' | 'large' | 'xl'
  theme: 'auto' | 'light' | 'dark'
}

const KEY = 'cd-prefs'
const DEFAULT: Prefs = { lang: 'en', size: 'normal', theme: 'auto' }

export function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return DEFAULT
  }
}

export function applyPrefs(p: Prefs) {
  const root = document.documentElement
  root.dataset.size = p.size
  if (p.theme === 'auto') delete root.dataset.theme
  else root.dataset.theme = p.theme
  root.lang = p.lang
}

export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState(loadPrefs)
  useEffect(() => {
    const h = () => setPrefs(loadPrefs())
    window.addEventListener('cd-prefs', h)
    return () => window.removeEventListener('cd-prefs', h)
  }, [])
  const update = (p: Partial<Prefs>) => {
    const next = { ...loadPrefs(), ...p }
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {}
    applyPrefs(next)
    window.dispatchEvent(new Event('cd-prefs'))
  }
  return [prefs, update]
}

// Hindi labels for the words used most. Anything not listed stays in English.
const HI: Record<string, string> = {
  Diary: 'डायरी',
  Calendar: 'कैलेंडर',
  Matters: 'मामले',
  Settings: 'सेटिंग्स',
  Today: 'आज',
  Tomorrow: 'कल',
  'Add matter': 'मामला जोड़ें',
  'Update after hearing': 'सुनवाई के बाद अपडेट',
  Update: 'अपडेट',
  'Next date': 'अगली तारीख',
  Stage: 'स्टेज',
  Court: 'न्यायालय',
  Client: 'मुवक्किल',
  'Pending update': 'अपडेट बाकी',
  'No hearings on this day': 'इस दिन कोई सुनवाई नहीं',
  Search: 'खोजें',
  Active: 'चालू',
  Disposed: 'निपटाए गए',
  All: 'सभी',
  Save: 'सेव करें',
  Cancel: 'रद्द करें',
  Edit: 'बदलें',
  'Open on eCourts': 'eCourts पर खोलें',
  'Update from eCourts': 'eCourts से अपडेट',
  History: 'इतिहास',
  'What happened': 'क्या हुआ',
  Share: 'शेयर',
  Notes: 'नोट्स',
  Import: 'इम्पोर्ट',
  Hearings: 'सुनवाई'
}

export function useT() {
  const [p] = usePrefs()
  return (s: string) => (p.lang === 'hi' && HI[s] ? HI[s] : s)
}

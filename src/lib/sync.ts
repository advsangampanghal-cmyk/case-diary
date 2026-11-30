import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js'
import { db } from './db'

/**
 * Optional cloud sync through the user's own free Supabase project.
 * The app works fully offline without it; every change goes into an outbox and is
 * pushed when sync is set up. Conflicts: the most recently edited copy wins.
 */

export const SETUP_SQL = `-- Run once in Supabase → SQL Editor
create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);
create index if not exists records_synced on public.records (user_id, synced_at);
alter table public.records enable row level security;
grant select, insert, update, delete on public.records to authenticated;
drop policy if exists "own records" on public.records;
create policy "own records" on public.records for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create or replace function public.touch_synced() returns trigger language plpgsql as $$
begin new.synced_at := now(); return new; end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.touch_synced();`

const CFG_KEY = 'cd-supabase'
const PULL_KEY = 'cd-last-pull'

export interface SyncConfig {
  url: string
  key: string
}

export function getConfig(): SyncConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null')
    if (c?.url && c?.key) return c
  } catch {}
  // Built-in project (set at build time), so a fresh device only needs to log in.
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined
  return url && key ? { url, key } : null
}

let client: SupabaseClient | null = null

export function setConfig(c: SyncConfig | null) {
  try {
    if (c) localStorage.setItem(CFG_KEY, JSON.stringify(c))
    else localStorage.removeItem(CFG_KEY)
    localStorage.removeItem(PULL_KEY)
  } catch {
    /* private mode */
  }
  client = null
}

export function supa(): SupabaseClient | null {
  if (client) return client
  const c = getConfig()
  if (!c) return null
  client = createClient(c.url.trim(), c.key.trim(), {
    auth: { persistSession: true, storageKey: 'cd-auth', flowType: 'pkce', detectSessionInUrl: true }
  })
  return client
}

export async function getSession(): Promise<Session | null> {
  const s = supa()
  if (!s) return null
  const { data } = await s.auth.getSession()
  return data.session
}

export type SyncState = { status: 'off' | 'signed-out' | 'syncing' | 'ok' | 'error'; message?: string; at?: string }

let state: SyncState = { status: 'off' }
const listeners = new Set<(s: SyncState) => void>()
export const onSync = (fn: (s: SyncState) => void) => {
  listeners.add(fn)
  fn(state)
  return () => {
    listeners.delete(fn)
  }
}
const emit = (s: SyncState) => ((state = s), listeners.forEach(f => f(s)))

let running: Promise<void> | null = null

export function syncNow(): Promise<void> {
  if (!running) running = doSync().finally(() => (running = null))
  return running
}

async function doSync() {
  const s = supa()
  if (!s) return emit({ status: 'off' })
  const session = await getSession()
  if (!session) return emit({ status: 'signed-out' })
  if (!navigator.onLine) return emit({ ...state, status: 'error', message: 'Offline. Changes are saved on this device.' })
  emit({ status: 'syncing' })
  try {
    // 1. Pull everything changed on the server since the last pull.
    let since = ''
    try {
      since = localStorage.getItem(PULL_KEY) || ''
    } catch {}
    let maxSynced = since
    for (let page = 0; ; page++) {
      let q = s.from('records').select('kind,id,data,updated_at,synced_at').order('synced_at').range(page * 1000, page * 1000 + 999)
      if (since) q = q.gt('synced_at', since)
      const { data, error } = await q
      if (error) throw error
      for (const r of data || []) {
        const table = r.kind === 'matter' ? db.matters : r.kind === 'hearing' ? db.hearings : null
        if (!table) continue
        const local: any = await (table as any).get(r.id)
        if (!local || local.updatedAt <= r.data.updatedAt) {
          await (table as any).put(r.data)
          await db.outbox.delete(`${r.kind}:${r.id}`)
        }
        if (r.synced_at > maxSynced) maxSynced = r.synced_at
      }
      if (!data || data.length < 1000) break
    }
    // 2. Push local changes.
    const out = await db.outbox.toArray()
    for (let i = 0; i < out.length; i += 200) {
      const chunk = out.slice(i, i + 200)
      const rows = []
      for (const o of chunk) {
        const rec: any = o.kind === 'matter' ? await db.matters.get(o.id) : await db.hearings.get(o.id)
        if (rec) rows.push({ kind: o.kind, id: o.id, data: rec, updated_at: rec.updatedAt })
      }
      if (rows.length) {
        const { error } = await s.from('records').upsert(rows, { onConflict: 'user_id,kind,id' })
        if (error) throw error
      }
      await db.outbox.bulkDelete(chunk.map(c => c.key))
    }
    try {
      if (maxSynced) localStorage.setItem(PULL_KEY, maxSynced)
    } catch {}
    emit({ status: 'ok', at: new Date().toISOString() })
    window.dispatchEvent(new Event('cd-synced'))
  } catch (e: any) {
    const msg = e?.message || String(e)
    emit({
      status: 'error',
      message: /relation .*records.* does not exist|Could not find the table/i.test(msg)
        ? 'The records table is missing. Run the setup SQL in Supabase (Settings → Sync).'
        : /permission denied/i.test(msg)
          ? 'Database permission missing. Run the setup SQL again in Supabase (Settings → Sync).'
          : msg
    })
  }
}

/** Sync on start, when the app comes back to the foreground, after edits, and every 2 minutes. */
export function startAutoSync() {
  let t: any
  const soon = () => (clearTimeout(t), (t = setTimeout(syncNow, 2500)))
  window.addEventListener('cd-changed', soon)
  window.addEventListener('online', () => syncNow())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncNow())
  setInterval(() => document.visibilityState === 'visible' && syncNow(), 120000)
  syncNow()
}

/** "Login with Google": same Gmail on Mac and iPhone = same data. */
export async function signInWithGoogle() {
  const s = supa()
  if (!s) throw new Error('Set up sync first.')
  const redirectTo = location.origin + location.pathname
  const { error } = await s.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
  if (error) throw error
}

export async function signInWithPassword(email: string, password: string, create: boolean) {
  const s = supa()
  if (!s) throw new Error('Set up sync first.')
  const { error } = create
    ? await s.auth.signUp({ email, password })
    : await s.auth.signInWithPassword({ email, password })
  if (error) throw error
}

export async function signOut() {
  await supa()?.auth.signOut()
  emit({ status: 'signed-out' })
}

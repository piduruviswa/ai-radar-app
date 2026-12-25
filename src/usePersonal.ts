// What you've read, tried and saved. The phone's copy always works offline. When you're signed in,
// each change is also queued and sent to your account, and your other devices' changes come back.
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, API_URL, ApiError, Session, User } from './api';
import type { Bookmark, Item } from './items';
import { loadSession, saveSession } from './session';
import { getBookmarks, getRead, getSync, getTried, Op, ReadMap, saveBookmarks, saveRead, saveSync, saveTried, SyncState } from './store';

type Data = { read: ReadMap; tried: Record<string, boolean>; bookmarks: Bookmark[] };
type ServerState = { read: ReadMap; tried: string[]; bookmarks: Bookmark[] };
const EMPTY: Data = { read: {}, tried: {}, bookmarks: [] };
const BATCH = 200;
const op = (type: Op['type'], more: Partial<Op> = {}): Op => ({ id: Crypto.randomUUID(), type, at: new Date().toISOString(), ...more });
const itemOp = (type: Op['type'], { key, kind, title, url, source, day }: Item, more: Partial<Op> = {}) => op(type, { key, kind, title, url, source, day, ...more });

export function usePersonal() {
  const [data, setData] = useState<Data>(EMPTY);
  const [user, setUser] = useState<User | null>(null);
  const [expired, setExpired] = useState(false);
  const [ready, setReady] = useState(false);
  // Refs hold the live values, so quick taps and an in-flight sync never work from a stale render.
  const live = useRef<Data>(EMPTY);
  const session = useRef<Session | null>(null);
  const sync = useRef<SyncState>({ owner: null, queue: [] });
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commit = useCallback((next: Partial<Data>) => {
    live.current = { ...live.current, ...next }; setData(live.current);
    if (next.read) saveRead(next.read); if (next.tried) saveTried(next.tried); if (next.bookmarks) saveBookmarks(next.bookmarks);
  }, []);

  const flush = useCallback((): Promise<void> => {
    if (running.current) return running.current;
    const s = session.current;
    if (!s) return Promise.resolve();
    clearTimeout(timer.current);
    running.current = (async () => {
      try {
        for (;;) {
          const sent = sync.current.queue.slice(0, BATCH);
          const r = await api<{ state: ServerState }>('POST', '/v1/me/sync', { token: s.token, body: { ops: sent } });
          if (session.current?.token !== s.token) return; // signed out while this was on its way
          const ids = new Set(sent.map(o => o.id));
          sync.current.queue = sync.current.queue.filter(o => !ids.has(o.id));
          saveSync(sync.current);
          // Take the account's copy only once it includes everything done on this phone.
          if (sync.current.queue.length) continue;
          commit({ read: r.state.read, tried: Object.fromEntries(r.state.tried.map(k => [k, true])), bookmarks: r.state.bookmarks });
          return;
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401 && session.current?.token === s.token) {
          session.current = null; setUser(null); setExpired(true); await saveSession(null);
        } else {
          // The queue is safe on the phone. Try again shortly.
          clearTimeout(timer.current); timer.current = setTimeout(flush, 30000);
        }
      } finally { running.current = null; }
    })();
    return running.current;
  }, [commit]);

  // Only an account's activity is recorded. Signed out, nothing is logged.
  const record = useCallback((ops: Op[]) => {
    if (!sync.current.owner) return;
    sync.current.queue = [...sync.current.queue, ...ops]; saveSync(sync.current);
    clearTimeout(timer.current); timer.current = setTimeout(flush, 1500);
  }, [flush]);

  useEffect(() => {
    let gone = false;
    (async () => {
      const [read, tried, bookmarks, sy, se] = await Promise.all([getRead(), getTried(), getBookmarks(), getSync(), API_URL ? loadSession() : null]);
      if (gone) return;
      live.current = { read, tried, bookmarks }; setData(live.current); sync.current = sy;
      // The Keychain outlives a reinstall but the rest of the app's data doesn't, so adopt the account again.
      if (se) { session.current = se; setUser(se.user); if (sync.current.owner !== se.user.email) sync.current = { owner: se.user.email, queue: [] }; }
      else if (sy.owner) setExpired(true);
      setReady(true);
      record([op('open_app')]); flush();
    })();
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') { record([op('open_app')]); flush(); } else if (s === 'background') flush();
    });
    return () => { gone = true; sub.remove(); clearTimeout(timer.current); };
  }, [flush, record]);

  const clearPhone = async () => {
    session.current = null; sync.current = { owner: null, queue: [] };
    setUser(null); setExpired(false); commit(EMPTY);
    await Promise.all([saveSession(null), saveSync(sync.current)]);
  };

  const signedIn = async (s: Session) => {
    const owner = sync.current.owner;
    if (owner && owner !== s.user.email) { commit(EMPTY); sync.current = { owner: null, queue: [] }; } // someone else's data
    if (!sync.current.owner) {
      // First sign-in on this phone: bring along what was saved before there was an account.
      const { read, tried, bookmarks } = live.current;
      sync.current = { owner: s.user.email, queue: [
        ...Object.entries(read).flatMap(([day, keys]) => keys.map(key => op('read', { day, key, on: true }))),
        ...Object.keys(tried).map(key => op('tried', { key, on: true })),
        ...bookmarks.map(b => itemOp('bookmark', b, { on: true, at: b.at })),
      ] };
    }
    session.current = s; setUser(s.user); setExpired(false);
    await Promise.all([saveSession(s), saveSync(sync.current)]);
    await flush();
  };

  // Returns false when changes couldn't be sent and would be lost. Call again with force to sign out anyway.
  const signOut = async (force = false): Promise<boolean> => {
    if (!force) { await flush(); if (session.current && sync.current.queue.length) return false; }
    const t = session.current?.token;
    await clearPhone();
    if (t) api('POST', '/v1/me/logout', { token: t }).catch(() => {});
    return true;
  };
  const deleteAccount = async () => { await api('DELETE', '/v1/me', { token: session.current?.token }); await clearPhone(); };
  const updateUser = (u: User) => { if (session.current) { session.current = { ...session.current, user: u }; setUser(u); saveSession(session.current); } };

  const setRead = (day: string, items: Item[], on: boolean) => {
    const s = new Set(live.current.read[day] || []);
    const changed = items.filter(i => s.has(i.key) !== on);
    if (!changed.length) return;
    changed.forEach(i => (on ? s.add(i.key) : s.delete(i.key)));
    commit({ read: { ...live.current.read, [day]: [...s] } });
    record(changed.map(i => itemOp('read', { ...i, day }, { on })));
  };
  const setTried = (key: string, on: boolean) => {
    const t = { ...live.current.tried }; if (on) t[key] = true; else delete t[key];
    commit({ tried: t }); record([op('tried', { key, on })]);
  };
  const toggleSaved = (item: Item) => {
    const had = live.current.bookmarks.some(b => b.key === item.key);
    const o = itemOp('bookmark', item, { on: !had });
    commit({ bookmarks: had ? live.current.bookmarks.filter(b => b.key !== item.key) : [{ ...item, at: o.at }, ...live.current.bookmarks] });
    record([o]);
  };

  return {
    ...data, ready, user, expired, savedKeys: useMemo(() => new Set(data.bookmarks.map(b => b.key)), [data.bookmarks]),
    token: () => session.current?.token || null, refresh: flush,
    setRead, setTried, toggleSaved, signedIn, signOut, deleteAccount, updateUser,
    logOpen: (item: Item) => record([itemOp('open_item', item)]), logDay: (day: string) => record([op('view_day', { day })]),
  };
}
export type Personal = ReturnType<typeof usePersonal>;

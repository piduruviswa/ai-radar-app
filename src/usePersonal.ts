// What you've read, tried and saved. The phone's copy always works offline. When you're signed in,
// each change is also queued and sent to your account, and your other devices' changes come back.
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, API_URL, ApiError, Session, User } from './api';
import type { Bookmark, Item } from './items';
import { loadSession, saveSession } from './session';
import { getBookmarks, getRead, getSync, getTried, LOG_ONLY, Op, ReadMap, saveBookmarks, saveRead, saveSync, saveTried, SyncState } from './store';

type Data = { read: ReadMap; tried: Record<string, boolean>; bookmarks: Bookmark[] };
type ServerState = { read: ReadMap; tried: string[]; bookmarks: Bookmark[] };
const EMPTY: Data = { read: {}, tried: {}, bookmarks: [] };
const BATCH = 200;
export const AWAY_MS = 30 * 60_000; // gone longer than this counts as opening the app again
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
  const deleting = useRef(false); // asked to delete the account, but no answer came back
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commit = useCallback((next: Partial<Data>) => {
    live.current = { ...live.current, ...next }; setData(live.current);
    if (next.read) saveRead(next.read); if (next.tried) saveTried(next.tried); if (next.bookmarks) saveBookmarks(next.bookmarks);
  }, []);

  const clearPhone = useCallback(async () => {
    session.current = null; sync.current = { owner: null, queue: [] }; deleting.current = false;
    setUser(null); setExpired(false); commit(EMPTY);
    await Promise.all([saveSession(null), saveSync(sync.current)]);
  }, [commit]);

  const updateUser = useCallback((u: User) => {
    if (!session.current || JSON.stringify(u) === JSON.stringify(session.current.user)) return;
    session.current = { ...session.current, user: u }; setUser(u); saveSession(session.current).catch(() => {});
  }, []);

  const flush = useCallback((): Promise<void> => {
    if (running.current) return running.current;
    const s = session.current;
    if (!s) return Promise.resolve();
    clearTimeout(timer.current);
    running.current = (async () => {
      let size = BATCH; let accepted = false; const refused = new Set<string>();
      try {
        for (;;) {
          const waiting = sync.current.queue.filter(o => !refused.has(o.id));
          if (refused.size && (!waiting.length || refused.size > 2) && !accepted) throw new Error('Everything was refused'); // the server's fault, so keep it all
          if (refused.size && !waiting.length) { sync.current.queue = sync.current.queue.filter(o => !refused.has(o.id)); refused.clear(); saveSync(sync.current); }
          const sent = waiting.slice(0, size);
          const r = await api<{ state: ServerState; user?: User }>('POST', '/v1/me/sync', { token: s.token, body: { ops: sent } }).catch(e => {
            // A batch the server won't take: send smaller ones. A change that fails alone is dropped once others get through.
            if (!(e instanceof ApiError) || !['too_large', 'bad_request'].includes(e.code) || !sent.length) throw e;
            if (sent.length > 1) size = Math.ceil(sent.length / 2);
            return null;
          });
          if (session.current?.token !== s.token) return; // signed out while this was on its way
          if (!r) { if (sent.length === 1) { refused.add(sent[0].id); size = BATCH; } continue; }
          if (sent.length) { accepted = true; size = Math.min(BATCH, size * 2); }
          deleting.current = false;
          const ids = new Set(sent.map(o => o.id));
          sync.current.queue = sync.current.queue.filter(o => !ids.has(o.id));
          saveSync(sync.current);
          // Take the account's copy only once it includes everything done on this phone.
          if (sync.current.queue.length) continue;
          if (r.user) { updateUser(r.user); if (sync.current.owner !== r.user.id) { sync.current = { ...sync.current, owner: r.user.id, email: r.user.email }; saveSync(sync.current); } }
          commit({ read: r.state.read, tried: Object.fromEntries(r.state.tried.map(k => [k, true])), bookmarks: r.state.bookmarks });
          return;
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401 && session.current?.token === s.token) {
          if (deleting.current) return await clearPhone(); // the deletion went through after all
          session.current = null; setUser(null); setExpired(true); await saveSession(null);
        } else {
          // The queue is safe on the phone. Try again shortly.
          clearTimeout(timer.current); timer.current = setTimeout(flush, 30000);
        }
      } finally { running.current = null; }
    })();
    return running.current;
  }, [commit, clearPhone, updateUser]);

  // Signed in, changes to saved, read and tried items go to the account. If the sign-in has expired they wait for the
  // next one. What you open is recorded only while signed in, and only if you agreed.
  const record = useCallback((ops: Op[]) => {
    const keep = ops.filter(o => !LOG_ONLY.has(o.type) || session.current?.user.activity);
    if (!sync.current.owner || !keep.length) return;
    sync.current.queue = [...sync.current.queue, ...keep]; saveSync(sync.current);
    clearTimeout(timer.current); timer.current = setTimeout(flush, 1500);
  }, [flush]);

  useEffect(() => {
    let gone = false;
    (async () => {
      const [read, tried, bookmarks, sy, se] = await Promise.all([getRead(), getTried(), getBookmarks(), getSync(), API_URL ? loadSession() : null]);
      if (gone) return;
      live.current = { read, tried, bookmarks }; setData(live.current); sync.current = sy;
      // The Keychain outlives a reinstall but the rest of the app's data doesn't, so adopt the account again.
      if (se) { session.current = se; setUser(se.user); if (sy.owner !== se.user.id && sy.owner !== se.user.email) sync.current = { owner: se.user.id || se.user.email, email: se.user.email, queue: [] }; }
      else if (sy.owner) setExpired(true);
      setReady(true);
      record([op('open_app')]); flush();
    })();
    let left = 0;
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') { if (left && Date.now() - left > AWAY_MS) record([op('open_app')]); left = 0; flush(); } else if (s === 'background') { left = Date.now(); flush(); }
    });
    return () => { gone = true; sub.remove(); clearTimeout(timer.current); };
  }, [flush, record]);

  // Someone else is signing in while this phone still holds changes the last account never got.
  const wouldLose = (s: Session) => { const { owner, email = owner, queue } = sync.current; return !!owner && owner !== s.user.id && email !== s.user.email && queue.length > 0; };

  const signedIn = async (s: Session) => {
    const { owner, email = owner } = sync.current;
    if (owner && owner !== s.user.id) {
      if (email !== s.user.email) commit(EMPTY); // someone else's data
      // Same person, new account: the old one was deleted. What's on this phone goes into the new one below.
      if (sync.current.email || email !== s.user.email) sync.current = { owner: null, queue: [] };
    }
    if (!sync.current.owner) {
      // First sign-in on this phone: bring along what was saved before there was an account.
      const { read, tried, bookmarks } = live.current;
      sync.current = { owner: s.user.id, email: s.user.email, queue: [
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
    if (!force) { await flush(); if (sync.current.queue.length) return false; }
    const t = session.current?.token;
    await clearPhone();
    if (t) api('POST', '/v1/me/logout', { token: t }).catch(() => {});
    return true;
  };
  const deleteAccount = async () => {
    try { await api('DELETE', '/v1/me', { token: session.current?.token }); } catch (e) {
      // If an earlier try got no answer and now the account is unknown, that try worked.
      if (!(deleting.current && e instanceof ApiError && e.status === 401)) { if (e instanceof ApiError && e.code === 'offline') deleting.current = true; throw e; }
    }
    await clearPhone();
  };
  const setActivity = async (on: boolean) => {
    await flush(); // so nothing from before the choice is recorded, and no older answer lands after it
    updateUser((await api<{ user: User }>('POST', '/v1/me/activity', { token: session.current?.token, body: { on } })).user);
    if (!on) { sync.current.queue = sync.current.queue.filter(o => !LOG_ONLY.has(o.type)); saveSync(sync.current); }
  };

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
    setRead, setTried, toggleSaved, wouldLose, signedIn, signOut, deleteAccount, updateUser, setActivity,
    logOpen: (item: Item) => record([itemOp('open_item', item)]), logDay: (day: string) => record([op('view_day', { day })]),
  };
}
export type Personal = ReturnType<typeof usePersonal>;

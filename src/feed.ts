import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanFeed } from './clean';
import type { Feed } from './types';

// Public feed written by the 6:37 AM ET refresh. Holds public news summaries only.
export const FEED_URL = process.env.EXPO_PUBLIC_FEED_URL || 'https://raw.githubusercontent.com/piduruviswa/ai-radar-app/main/feed/feed.json';
const CACHE = 'airadar.feed.v1';
const USE_SAMPLE = process.env.EXPO_PUBLIC_USE_SAMPLE === '1';

export type FeedState = { feed: Feed | null; source: 'network' | 'cache' | 'sample' | 'none'; error?: string; fetchedAt?: number };

const sample = () => cleanFeed(require('../assets/data/sample-feed.json'));
export const clearCache = () => AsyncStorage.removeItem(CACHE).catch(() => {});

export async function loadCached(): Promise<FeedState> {
  try {
    const raw = await AsyncStorage.getItem(CACHE);
    if (raw) { const o = JSON.parse(raw); const feed = cleanFeed(o.feed); if (feed) return { feed, source: 'cache', fetchedAt: o.at }; }
  } catch {}
  if (USE_SAMPLE) return { feed: sample(), source: 'sample' };
  return { feed: null, source: 'none' };
}

export async function fetchFeed(): Promise<FeedState> {
  if (USE_SAMPLE) return { feed: sample(), source: 'sample', fetchedAt: Date.now() };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${FEED_URL}?t=${Math.floor(Date.now() / 300000)}`, { signal: ctrl.signal, headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const feed = cleanFeed(await res.json());
    if (!feed) throw new Error('Unexpected feed format');
    const at = Date.now();
    await AsyncStorage.setItem(CACHE, JSON.stringify({ feed, at })).catch(() => {}); // a full phone can still show it
    return { feed, source: 'network', fetchedAt: at };
  } catch (e: any) {
    const cached = await loadCached();
    return { ...cached, error: e?.name === 'AbortError' ? 'timeout' : String(e?.message || e) };
  } finally { clearTimeout(t); }
}

export const storyKey = (n: { url?: string; title: string }) => n.url || n.title;
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayLabel = (id: string, o: Intl.DateTimeFormatOptions) => { try { return new Date(id + 'T12:00:00').toLocaleDateString(undefined, o); } catch { return id; } };

// Briefings are dated and published on US Eastern time, around 6:40 AM, wherever the reader is.
const eastern = (now: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, mins: +p.hour * 60 + +p.minute };
};
// The newest briefing that should be out by now, with some minutes to spare.
export function dueDay(now = new Date()): string {
  try { const e = eastern(now); return e.mins >= 7 * 60 ? e.day : new Date(Date.parse(e.day) - 864e5).toISOString().slice(0, 10); } catch { return ymd(now); }
}
export function refreshTime(now = new Date()): string {
  try { return new Date(+now + (6 * 60 + 40 - eastern(now).mins) * 60000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); } catch { return '6:40 AM Eastern'; }
}
export const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : null);
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const fmtNum = (n?: number) => (n == null || isNaN(+n) ? '' : +n >= 1e6 ? (+n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : +n >= 1e3 ? Math.round(+n / 1e3) + 'K' : String(n));

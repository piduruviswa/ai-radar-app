import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Feed } from './types';

// Public feed written by the 6:37 AM ET refresh. Holds public news summaries only.
export const FEED_URL = process.env.EXPO_PUBLIC_FEED_URL || 'https://raw.githubusercontent.com/piduruviswa/ai-radar-app/main/feed/feed.json';
const CACHE = 'airadar.feed.v1';
const USE_SAMPLE = process.env.EXPO_PUBLIC_USE_SAMPLE === '1';

export type FeedState = { feed: Feed | null; source: 'network' | 'cache' | 'sample' | 'none'; error?: string; fetchedAt?: number };

function valid(f: any): f is Feed { return f && Array.isArray(f.days) && typeof f.glossary === 'object'; }

export async function loadCached(): Promise<FeedState> {
  try {
    const raw = await AsyncStorage.getItem(CACHE);
    if (raw) { const o = JSON.parse(raw); if (valid(o.feed)) return { feed: o.feed, source: 'cache', fetchedAt: o.at }; }
  } catch {}
  if (USE_SAMPLE) return { feed: require('../assets/data/sample-feed.json'), source: 'sample' };
  return { feed: null, source: 'none' };
}

export async function fetchFeed(): Promise<FeedState> {
  if (USE_SAMPLE) return { feed: require('../assets/data/sample-feed.json'), source: 'sample', fetchedAt: Date.now() };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${FEED_URL}?t=${Math.floor(Date.now() / 300000)}`, { signal: ctrl.signal, headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const feed = await res.json();
    if (!valid(feed)) throw new Error('Unexpected feed format');
    feed.days.sort((a: any, b: any) => (a.date < b.date ? 1 : -1));
    const at = Date.now();
    await AsyncStorage.setItem(CACHE, JSON.stringify({ feed, at }));
    return { feed, source: 'network', fetchedAt: at };
  } catch (e: any) {
    const cached = await loadCached();
    return { ...cached, error: e?.name === 'AbortError' ? 'timeout' : String(e?.message || e) };
  } finally { clearTimeout(t); }
}

export const storyKey = (n: { url?: string; title: string }) => n.url || n.title;
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayLabel = (id: string, o: Intl.DateTimeFormatOptions) => { try { return new Date(id + 'T12:00:00').toLocaleDateString(undefined, o); } catch { return id; } };
export const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : null);
export const fmtNum = (n?: number) => (n == null || isNaN(+n) ? '' : +n >= 1e6 ? (+n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : +n >= 1e3 ? Math.round(+n / 1e3) + 'K' : String(n));

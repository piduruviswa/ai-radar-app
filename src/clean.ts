// The feed is written by a machine, so one slip in it must not break the app. This keeps what's usable,
// drops what isn't, and guarantees the shapes in types.ts. scripts/make_feed.py applies the same rules.
import type { Day, Feed, MavenEvent, Tip, Word } from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' ? v.trim() || undefined : typeof v === 'number' && isFinite(v) ? String(v) : undefined);
const num = (v: unknown) => (v == null || v === '' || typeof v === 'object' || !isFinite(+(v as any)) ? undefined : +(v as any));

// Coerces the named fields and leaves out any that don't fit. Null when a required one is missing.
function pick(v: unknown, need: string[], texts: string[], nums: string[] = []): any {
  if (!isObj(v)) return null;
  const o: Obj = {};
  for (const k of [...need, ...texts]) { const t = text(v[k]); if (t !== undefined) o[k] = t; }
  for (const k of nums) { const n = num(v[k]); if (n !== undefined) o[k] = n; }
  return need.every(k => k in o) ? o : null;
}
const rows = (v: unknown, need: string[], texts: string[], nums?: string[]) => (Array.isArray(v) ? v : []).map(x => pick(x, need, texts, nums)).filter(Boolean);
const names = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && !!x);
const realDay = (s: unknown): s is string => typeof s === 'string' && /^[12]\d{3}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const time = (v: unknown) => { const t = text(v); return t && !isNaN(Date.parse(t)) ? t : undefined; };

export function cleanDay(d: unknown): Day | null {
  if (!isObj(d) || !realDay(d.date)) return null;
  const video = (v: unknown) => rows(v, ['id', 'title', 'url'], ['channel', 'ago', 'tint'], ['views', 'perHour', 'outlier']);
  return {
    date: d.date, updatedAt: time(d.updatedAt), headline: text(d.headline),
    news: rows(d.news, ['title'], ['url', 'source', 'date', 'cat', 'summary', 'why']),
    papers: rows(d.papers, ['title'], ['summary', 'url']),
    x: rows(d.x, ['text'], ['name', 'handle', 'date', 'url', 'views', 'via']),
    competitors: video(d.competitors), takingOff: video(d.takingOff),
    hn: rows(d.hn, ['title'], ['url', 'discuss'], ['points', 'comments']),
    launches: rows(d.launches, ['name'], ['desc', 'url']),
    openModels: rows(d.openModels, ['name'], ['org', 'country', 'cc', 'date', 'size', 'license', 'kind', 'why', 'url']),
    reads: rows(d.reads, ['title'], ['source', 'summary', 'url']),
    terms: names(d.terms), tips: names(d.tips),
  };
}

function table<V>(v: unknown, need: string[], texts: string[], nums?: string[]): Record<string, V> {
  return Object.fromEntries(Object.entries(isObj(v) ? v : {}).map(([k, x]) => [k, pick(x, need, texts, nums)]).filter(([, x]) => x));
}

// Null when there isn't a single usable day.
export function cleanFeed(f: unknown): Feed | null {
  if (!isObj(f) || !Array.isArray(f.days)) return null;
  const days = f.days.map(cleanDay).filter(d => d !== null).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!days.length) return null;
  const ev = isObj(f.events) ? f.events : {};
  return {
    version: num(f.version) ?? 1, generatedAt: time(f.generatedAt), days,
    glossary: table<Word>(f.glossary, ['term'], ['cat', 'simple', 'example']),
    tips: table<Tip>(f.tips, ['tool', 'title'], ['kind', 'plan', 'how', 'try', 'why', 'source', 'url', 'added'], ['order']),
    events: { updatedAt: time(ev.updatedAt), items: rows(ev.items, ['title', 'start', 'url'], ['who', 'about'], ['mins']) as MavenEvent[] },
  };
}

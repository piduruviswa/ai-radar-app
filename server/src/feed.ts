import type { Db } from './db.ts';

const DAY = /^[12]\d{3}-\d{2}-\d{2}$/;
export const isDay = (s: unknown): s is string => typeof s === 'string' && DAY.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

// The morning refresh publishes a 14-day window. Copying it in, and never deleting, is what builds the full history.
export async function storeFeed(db: Db, feed: any): Promise<number> {
  if (!feed || !Array.isArray(feed.days)) throw new Error('Unexpected feed format');
  const days = feed.days.filter((d: any) => isDay(d?.date)).map((d: any) => ({
    day: d.date, headline: String(d.headline || d.news?.[0]?.title || ''), doc: d,
    updated_at: isNaN(Date.parse(d.updatedAt)) ? `${d.date}T12:00:00Z` : d.updatedAt,
  }));
  const saved = await db.query(
    `INSERT INTO feed_days (day, headline, doc, updated_at)
     SELECT day::DATE, headline, doc, updated_at::TIMESTAMPTZ
     FROM jsonb_to_recordset($1::JSONB) AS t(day TEXT, headline TEXT, doc JSONB, updated_at TEXT)
     ON CONFLICT (day) DO UPDATE SET headline = excluded.headline, doc = excluded.doc, updated_at = excluded.updated_at
     WHERE excluded.updated_at >= feed_days.updated_at AND excluded.doc <> feed_days.doc`, [JSON.stringify(days)]);

  const lib = [
    ...Object.entries(feed.glossary || {}).map(([key, doc]) => ({ kind: 'word', key, doc })),
    ...Object.entries(feed.tips || {}).map(([key, doc]) => ({ kind: 'tip', key, doc })),
    ...[...new Map((feed.events?.items || []).filter((e: any) => e?.url).map((e: any) => [e.url, e])).entries()].map(([key, doc]) => ({ kind: 'webinar', key, doc })),
  ];
  await db.query(
    `INSERT INTO feed_library (kind, key, doc)
     SELECT kind, key, doc FROM jsonb_to_recordset($1::JSONB) AS t(kind TEXT, key TEXT, doc JSONB)
     ON CONFLICT (kind, key) DO UPDATE SET doc = excluded.doc WHERE excluded.doc <> feed_library.doc`, [JSON.stringify(lib)]);
  return saved.rowCount ?? 0;
}

export async function fetchFeed(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Feed returned HTTP ${res.status}`);
  return res.json();
}

// Refreshes at most once every few minutes, whenever someone asks for history. A host that sleeps
// between visits still catches up, because each feed carries the last 14 days.
export function feedSyncer(db: Db, url: string, everyMs = 10 * 60_000) {
  let last = 0;
  let running: Promise<void> | null = null;
  return (): Promise<void> => {
    if (running) return running;
    if (Date.now() - last < everyMs) return Promise.resolve();
    running = fetchFeed(url).then(f => storeFeed(db, f)).then(() => { last = Date.now(); })
      .catch(e => { last = Date.now() - everyMs + 60_000; console.error('feed sync failed:', e.message); })
      .finally(() => { running = null; });
    return running;
  };
}

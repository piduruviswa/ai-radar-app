import { tx, type Db } from './db.ts';
import { isDay } from './feed.ts';

export const TYPES = ['open_app', 'view_day', 'open_item', 'read', 'tried', 'bookmark'] as const;
export const KINDS = ['story', 'video', 'post', 'read', 'model', 'paper', 'launch', 'hn', 'tip', 'word', 'webinar'] as const;
const TOGGLES = new Set(['read', 'tried', 'bookmark']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_OPS = 200;
// Far past what anyone reads or saves. It stops one account from filling the database.
export const KEEP = { activity: 5000, bookmarks: 5000, reads: 20_000, tips: 5000 };

type Op = {
  id: string; type: string; at: string; key: string | null; kind: string | null; title: string | null;
  url: string | null; source: string | null; day: string | null; on: boolean | null;
};

// NUL and half an emoji are legal in JSON but not in a database string. Cutting to length can leave half an emoji.
const str = (v: unknown, max: number) => (typeof v === 'string' && v ? v.replaceAll('\0', '').slice(0, max).toWellFormed() : null);

// Returns null for anything malformed. One bad entry is skipped so it can't block a phone's whole queue.
export function parseOp(o: any, now = Date.now()): Op | null {
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !UUID.test(o.id) || !TYPES.includes(o.type)) return null;
  const at = typeof o.at === 'string' ? Date.parse(o.at) : NaN;
  if (isNaN(at) || at < Date.UTC(2020, 0, 1)) return null;
  const op: Op = {
    id: o.id.toLowerCase(), type: o.type,
    at: new Date(Math.min(at, now)).toISOString(), // a fast phone clock must not beat every later change
    key: str(o.key, 2000), kind: KINDS.includes(o.kind) ? o.kind : null, title: str(o.title, 500),
    url: typeof o.url === 'string' && /^https?:\/\//i.test(o.url) ? str(o.url, 2000) : null,
    source: str(o.source, 200), day: isDay(o.day) ? o.day : null, on: typeof o.on === 'boolean' ? o.on : null,
  };
  if (TOGGLES.has(op.type) && (op.on === null || !op.key)) return null;
  if (op.type === 'read' && !op.day) return null;
  if (op.type === 'bookmark' && (!op.kind || !op.title)) return null;
  if (op.type === 'open_item' && !op.key) return null;
  return op;
}

// Keep only the newest change per item: one upsert can't touch the same row twice.
function newest(ops: Op[], type: string, id: (o: Op) => string): string {
  const m = new Map<string, Op>();
  for (const o of ops) if (o.type === type) { const had = m.get(id(o)); if (!had || o.at >= had.at) m.set(id(o), o); }
  return JSON.stringify([...m.values()]);
}

export async function applyOps(db: Db, userId: string, ops: Op[]) {
  if (!ops.length) return;
  const rows = '(id TEXT, type TEXT, at TEXT, key TEXT, kind TEXT, title TEXT, url TEXT, source TEXT, day TEXT, "on" BOOL)';
  const unique = [...new Map(ops.map(o => [o.id, o])).values()];
  await tx(db, async q => {
    // Locks the row, so turning recording off can't be overtaken by a batch already on its way.
    const who = (await q.query('SELECT activity, activity_since FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0];
    const agreed = who?.activity ? unique.filter(o => who.activity_since && Date.parse(o.at) >= +who.activity_since) : [];
    if (agreed.length) await q.query(
      `INSERT INTO activity_events (user_id, id, type, item_key, item_kind, item_title, day, turned_on, occurred_at)
       SELECT $1::UUID, id::UUID, type, key, kind, title, day::DATE, "on", at::TIMESTAMPTZ FROM jsonb_to_recordset($2::JSONB) AS t${rows}
       ON CONFLICT (user_id, id) DO NOTHING`, [userId, JSON.stringify(agreed)]);
    await q.query(
      `INSERT INTO bookmarks (user_id, item_key, kind, title, url, source, day, saved, updated_at)
       SELECT $1::UUID, key, kind, title, url, source, day::DATE, "on", at::TIMESTAMPTZ FROM jsonb_to_recordset($2::JSONB) AS t${rows}
       ON CONFLICT (user_id, item_key) DO UPDATE SET kind = excluded.kind, title = excluded.title, url = excluded.url,
         source = excluded.source, day = excluded.day, saved = excluded.saved, updated_at = excluded.updated_at
       WHERE excluded.updated_at >= bookmarks.updated_at`, [userId, newest(ops, 'bookmark', o => o.key!)]);
    await q.query(
      `INSERT INTO story_reads (user_id, day, item_key, is_read, updated_at)
       SELECT $1::UUID, day::DATE, key, "on", at::TIMESTAMPTZ FROM jsonb_to_recordset($2::JSONB) AS t${rows}
       ON CONFLICT (user_id, day, item_key) DO UPDATE SET is_read = excluded.is_read, updated_at = excluded.updated_at
       WHERE excluded.updated_at >= story_reads.updated_at`, [userId, newest(ops, 'read', o => `${o.day} ${o.key}`)]);
    await q.query(
      `INSERT INTO tips_tried (user_id, tip_key, tried, updated_at)
       SELECT $1::UUID, key, "on", at::TIMESTAMPTZ FROM jsonb_to_recordset($2::JSONB) AS t${rows}
       ON CONFLICT (user_id, tip_key) DO UPDATE SET tried = excluded.tried, updated_at = excluded.updated_at
       WHERE excluded.updated_at >= tips_tried.updated_at`, [userId, newest(ops, 'tried', o => o.key!)]);
    // Removed items go before kept ones, then the oldest go first.
    const trim = (table: string, id: string, order: string, keep: number) =>
      q.query(`DELETE FROM ${table} WHERE user_id = $1 AND (${id}) IN (SELECT ${id} FROM ${table} WHERE user_id = $1 ORDER BY ${order}, ${id} OFFSET ${keep})`, [userId]);
    const has = (type: string) => ops.some(o => o.type === type);
    if (agreed.length) await trim('activity_events', 'id', 'occurred_at DESC', KEEP.activity);
    if (has('bookmark')) await trim('bookmarks', 'item_key', 'saved DESC, updated_at DESC', KEEP.bookmarks);
    if (has('read')) await trim('story_reads', 'day, item_key', 'is_read DESC, updated_at DESC', KEEP.reads);
    if (has('tried')) await trim('tips_tried', 'tip_key', 'tried DESC, updated_at DESC', KEEP.tips);
  });
}

export async function readState(db: Db, userId: string) {
  const [b, r, t] = await Promise.all([
    db.query('SELECT item_key AS key, kind, title, url, source, day, updated_at AS at FROM bookmarks WHERE user_id = $1 AND saved ORDER BY updated_at DESC', [userId]),
    db.query('SELECT day, item_key FROM story_reads WHERE user_id = $1 AND is_read', [userId]),
    db.query('SELECT tip_key FROM tips_tried WHERE user_id = $1 AND tried', [userId]),
  ]);
  const read: Record<string, string[]> = {};
  for (const x of r.rows) (read[x.day] ??= []).push(x.item_key);
  return { bookmarks: b.rows, read, tried: t.rows.map(x => x.tip_key as string) };
}

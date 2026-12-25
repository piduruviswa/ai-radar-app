// Loads days that have already dropped out of the 14-day feed, from the feed's own git history.
// Pass other feed URLs as arguments to load those instead.
import { connect } from './db.ts';
import { fetchFeed, storeFeed } from './feed.ts';

const RAW = 'https://raw.githubusercontent.com/piduruviswa/ai-radar-app';
const urls = process.argv.slice(2);
if (!urls.length) urls.push(`${RAW}/3e4e9d4/feed/feed.json`, `${RAW}/main/feed/feed.json`);

const db = connect(process.env.DATABASE_URL);
try {
  for (const u of urls) console.log(`${u}: ${await storeFeed(db, await fetchFeed(u))} days saved`);
  const r = await db.query('SELECT count(*)::INT AS n, min(day) AS a, max(day) AS b FROM feed_days');
  console.log(`History now holds ${r.rows[0].n} days, ${r.rows[0].a} to ${r.rows[0].b}`);
} finally { await db.end(); }

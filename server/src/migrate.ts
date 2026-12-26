import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { connect, type Db } from './db.ts';

const DIR = new URL('../migrations/', import.meta.url);

export async function migrate(db: Db): Promise<string[]> {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
  const ran: string[] = [];
  for (const name of (await readdir(DIR)).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    const sql = (await readFile(new URL(name, DIR), 'utf8')).replace(/^\s*--.*$/gm, '');
    // Statements run one at a time: CockroachDB limits schema changes inside a transaction.
    for (const s of sql.split(';').map(x => x.trim()).filter(Boolean)) await db.query(s);
    await db.query('INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [name]);
    ran.push(name);
  }
  return ran;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const db = connect(process.env.DATABASE_URL);
  try {
    const ran = await migrate(db);
    const t = await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
    console.log(ran.length ? `Applied ${ran.join(', ')}` : 'Database is up to date');
    console.log(`Tables: ${t.rows.map(r => r.table_name).join(', ')}`);
  } finally { await db.end(); }
}

import pg from 'pg';

// Return DATE columns as plain YYYY-MM-DD strings instead of local-time Date objects.
pg.types.setTypeParser(1082, v => v);
// CockroachDB's INT is 64-bit, which pg hands back as a string. Nothing here counts past 2^53.
pg.types.setTypeParser(20, Number);

export type Db = pg.Pool;
export type Queryable = Pick<pg.ClientBase, 'query'>;

export function connect(url: string | undefined): Db {
  if (!url) throw new Error('DATABASE_URL is not set');
  const pool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  // An idle connection dropped by the database must not take the server down.
  pool.on('error', e => console.error('database connection lost:', e.message));
  return pool;
}

// CockroachDB asks clients to retry a transaction that lost a race (SQLSTATE 40001).
export async function tx<T>(db: Db, run: (q: Queryable) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const c = await db.connect();
    let broken: Error | undefined;
    try {
      await c.query('BEGIN');
      const out = await run(c);
      await c.query('COMMIT');
      return out;
    } catch (e: any) {
      await c.query('ROLLBACK').catch(err => { broken = err; });
      if (e?.code !== '40001' || attempt >= 5) throw e;
    } finally {
      c.release(broken);
    }
    await new Promise(r => setTimeout(r, 20 * 2 ** attempt * (0.5 + Math.random())));
  }
}

import fs from 'node:fs';

let impl;

export async function getDb() {
  if (impl) return impl;
  const url = process.env.DATABASE_URL;

  if (url) {
    const { default: pg } = await import('pg');
    const u = new URL(url);
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    u.searchParams.delete('sslmode');
    const pool = new pg.Pool({
      connectionString: u.toString(),
      max: 3,
      ssl: local ? false : { rejectUnauthorized: false },
    });
    impl = {
      query: (text, params) => pool.query(text, params),
      tx: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const out = await fn({ query: (t, p) => client.query(t, p) });
          await client.query('commit');
          return out;
        } catch (e) {
          try { await client.query('rollback'); } catch { /* ignore */ }
          throw e;
        } finally {
          client.release();
        }
      },
    };
    return impl;
  }

  if (process.env.VERCEL) throw new Error('DATABASE_URL is not set. Add a Postgres connection string in the Vercel project settings.');

  // Local development: an embedded Postgres (PGlite), no setup needed.
  const moduleName = '@electric-sql/pglite';
  const { PGlite } = await import(/* @vite-ignore */ moduleName);
  const dir = process.env.PGLITE_DIR || '.data/pglite';
  const db = new PGlite(dir === 'memory' ? undefined : dir);
  await db.exec(fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  impl = {
    query: (text, params) => db.query(text, params),
    tx: (fn) => db.transaction((t) => fn({ query: (x, p) => t.query(x, p) })),
  };
  return impl;
}

export async function query(text, params) {
  const db = await getDb();
  return db.query(text, params);
}
export async function one(text, params) {
  const { rows } = await query(text, params);
  return rows[0] || null;
}
export async function tx(fn) {
  const db = await getDb();
  return db.tx(fn);
}

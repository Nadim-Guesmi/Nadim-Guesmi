import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
}

type Queryable = { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> };

function wrapPglite(q: PGlite | Parameters<Parameters<PGlite['transaction']>[0]>[0], root: PGlite, inTx: boolean): Db {
  return {
    query: async (sql, params) => ({ rows: (await (q as Queryable).query(sql, params)).rows as never[] }),
    tx: (fn) => (inTx ? fn(wrapPglite(q, root, true)) : root.transaction((t) => fn(wrapPglite(t, root, true)))),
    exec: async (sql) => { await (q as PGlite).exec(sql); },
  };
}

function wrapPg(pool: pg.Pool, client?: pg.PoolClient): Db {
  const q = client ?? pool;
  return {
    query: async (sql, params) => ({ rows: (await q.query(sql, params as unknown[])).rows }),
    tx: async (fn) => {
      if (client) return fn(wrapPg(pool, client));
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const out = await fn(wrapPg(pool, c));
        await c.query('COMMIT');
        return out;
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      } finally {
        c.release();
      }
    },
    exec: async (sql) => { await q.query(sql); },
  };
}

/** In-memory PGlite when url is empty or memory://, PGlite on disk for file://path, otherwise a Postgres URL. */
export async function createDb(url?: string): Promise<Db> {
  if (!url || url.startsWith('memory://')) {
    const p = new PGlite();
    return wrapPglite(p, p, false);
  }
  if (url.startsWith('file://')) {
    const p = new PGlite(url.slice('file://'.length));
    return wrapPglite(p, p, false);
  }
  return wrapPg(new pg.Pool({ connectionString: url }));
}

export async function migrate(db: Db): Promise<void> {
  await db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
}

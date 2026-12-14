/**
 * Same-origin API for single-project deployments (Vercel): the Fastify app from @edoctour/api, served through
 * Next.js. Without DATABASE_URL it runs on in-memory PGlite, seeded with sample data: a demo that resets whenever
 * the server instance restarts. Locally, `npm run dev:e2e` still runs the API as its own process.
 */
import { ready } from '@edoctour/crypto';
import { buildServer, createDb, migrate } from '@edoctour/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type App = Awaited<ReturnType<typeof buildServer>>;
let appPromise: Promise<App> | null = null;

function getApp(): Promise<App> {
  appPromise ??= (async () => {
    await ready();
    const db = await createDb(process.env.DATABASE_URL);
    await migrate(db);
    const seeded = (await db.query('SELECT 1 FROM organization LIMIT 1')).rows.length > 0;
    const app = await buildServer({ db, seed: !seeded });
    await app.ready();
    return app;
  })().catch((e) => { appPromise = null; throw e; });
  return appPromise;
}

async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const app = await getApp();
  const { path } = await ctx.params;
  const url = new URL(req.url);
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { if (k !== 'host' && k !== 'content-length') headers[k] = v; });
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text();
  const res = await app.inject({
    method: req.method as 'GET', url: '/' + path.map(encodeURIComponent).join('/') + url.search, headers, payload: body || undefined,
  });
  const out = new Headers();
  for (const [k, v] of Object.entries(res.headers)) {
    if (v === undefined || k === 'content-length' || k === 'connection' || k === 'transfer-encoding') continue;
    out.set(k, Array.isArray(v) ? v.join(', ') : String(v));
  }
  return new Response(res.statusCode === 204 ? null : res.rawPayload, { status: res.statusCode, headers: out });
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;

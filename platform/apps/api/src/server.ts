import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { Db } from './db';
import { authRoutes } from './auth';
import { HttpError, type Clock } from './util';

export type ServerOptions = { db: Db; clock?: Clock; seed?: boolean; webOrigin?: string };
export type Module = (app: FastifyInstance, db: Db, clock: Clock) => void | Promise<void>;
const modules: Module[] = [];
/** Feature modules register here (directory, booking, payments, consent, records, prescriptions). */
export const registerModule = (m: Module) => { modules.push(m); };

export async function buildServer({ db, clock = () => new Date(), seed = false, webOrigin }: ServerOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 2 * 1024 * 1024 });
  await app.register(cors, { origin: webOrigin ?? true, methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE'] });
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.code, message: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.status(status).send({ error: 'bad_request', message: err.message });
    app.log.error(err);
    return reply.status(500).send({ error: 'internal' });
  });
  authRoutes(app, db, clock);
  await import('./modules');
  for (const m of modules) await m(app, db, clock);
  if (seed) await (await import('./seed')).seed(db, clock());
  return app;
}

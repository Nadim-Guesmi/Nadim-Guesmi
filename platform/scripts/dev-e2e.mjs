// Starts the built web app on port 3100 with the API inside it at /api (in-memory PGlite, seeded): the same shape
// as the Vercel deployment. Pass --split to also run the API as its own process on port 4100, --dev for next dev.
// Run `npm -w @edoctour/web run build` first (unless --dev).
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const split = process.argv.includes('--split');
const env = { ...process.env, PORT: '4100', WEB_ORIGIN: 'http://localhost:3100', ...(split ? { NEXT_PUBLIC_API_URL: 'http://localhost:4100' } : {}) };
const procs = [
  ...(split ? [spawn('npx', ['tsx', 'src/main.ts'], { cwd: join(root, 'apps/api'), env, stdio: 'inherit', detached: true })] : []),
  spawn('npx', ['next', dev ? 'dev' : 'start', '-p', '3100'], { cwd: join(root, 'apps/web'), env, stdio: 'inherit', detached: true }),
];
// Each server runs in its own process group so npx and its children (next-server) are stopped together.
const stop = () => { for (const p of procs) { try { process.kill(-p.pid, 'SIGTERM'); } catch { /* gone */ } } process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code) { console.error('a server exited with', code); stop(); } });

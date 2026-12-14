// Starts the API (port 4100, in-memory PGlite, seeded) and the built web app (port 3100) for demos and e2e.
// Usage: node scripts/dev-e2e.mjs   (run `npm -w @edoctour/web run build` first, or pass --dev for next dev)
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const env = { ...process.env, PORT: '4100', WEB_ORIGIN: 'http://localhost:3100', NEXT_PUBLIC_API_URL: 'http://localhost:4100' };
const procs = [
  spawn('npx', ['tsx', 'src/main.ts'], { cwd: join(root, 'apps/api'), env, stdio: 'inherit', detached: true }),
  spawn('npx', ['next', dev ? 'dev' : 'start', '-p', '3100'], { cwd: join(root, 'apps/web'), env, stdio: 'inherit', detached: true }),
];
// Each server runs in its own process group so npx and its children (next-server) are stopped together.
const stop = () => { for (const p of procs) { try { process.kill(-p.pid, 'SIGTERM'); } catch { /* gone */ } } process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code) { console.error('a server exited with', code); stop(); } });

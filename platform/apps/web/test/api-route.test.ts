import { describe, expect, it } from 'vitest';
import { GET, POST } from '../app/api/[...path]/route';

const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });

describe('same-origin API route (Vercel)', () => {
  it('serves the seeded directory at /api/directory', async () => {
    const r = await GET(new Request('http://demo.test/api/directory?sector=private'), ctx(['directory']));
    expect(r.status).toBe(200);
    const list = await r.json();
    expect(list.some((d: { displayName: string }) => d.displayName === 'Dr Leila Ben Salah')).toBe(true);
  });

  it('passes bodies, status codes and query strings through', async () => {
    const bad = await POST(new Request('http://demo.test/api/auth/otp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: 'x' }) }), ctx(['auth', 'otp']));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe('invalid_phone');
    const ok = await POST(new Request('http://demo.test/api/auth/otp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '+21620001111' }) }), ctx(['auth', 'otp']));
    expect(ok.status).toBe(200);
    expect((await ok.json()).devCode).toMatch(/^\d{6}$/);
  });
});

import { describe, expect, it } from 'vitest';
import { makeApp, register, auth } from './helpers';

describe('auth', () => {
  it('register patient stores public keys and returns token', async () => {
    const { app, db } = await makeApp();
    const r = await register(app, 'patient', '+21620000001', 'Amel');
    expect(r.token).toMatch(/.{40,}/);
    expect(r.patientId).toMatch(/^pat_/);
    const { rows } = await db.query<{ sign_public: string }>('SELECT sign_public FROM app_user WHERE user_id=$1', [r.userId]);
    expect(rows[0].sign_public).toBe(r.keys.signPublic);
    const me = await app.inject({ method: 'GET', url: '/me', headers: auth(r.token) });
    expect(me.json()).toMatchObject({ role: 'patient', patientId: r.patientId });
  });
  it('wrong OTP is rejected with 401', async () => {
    const { app } = await makeApp();
    await app.inject({ method: 'POST', url: '/auth/otp', payload: { phone: '+21620000002' } });
    const res = await app.inject({ method: 'POST', url: '/auth/register', payload: { phone: '+21620000002', code: '000000', role: 'patient', displayName: 'X', signPublic: 'a', boxPublic: 'b' } });
    expect(res.statusCode).toBe(401);
  });
  it('OTP is single use', async () => {
    const { app } = await makeApp();
    const r = await register(app, 'patient', '+21620000003');
    const again = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '+21620000003', code: '123456' } });
    expect(again.statusCode).toBe(401);
    expect(r.token).toBeTruthy();
  });
  it('GET /me without token is 401', async () => {
    const { app } = await makeApp();
    expect((await app.inject({ method: 'GET', url: '/me' })).statusCode).toBe(401);
  });
});

describe('cors', () => {
  it('preflight allows the methods the web app uses (PUT for key backups)', async () => {
    const { makeApp } = await import('./helpers');
    const { app } = await makeApp();
    const r = await app.inject({ method: 'OPTIONS', url: '/patients/p/keys/envelopes', headers: { origin: 'http://localhost:3100', 'access-control-request-method': 'PUT' } });
    expect(String(r.headers['access-control-allow-methods'])).toContain('PUT');
  });
});

describe('device keys', () => {
  it('registered keys cannot be silently replaced', async () => {
    const { makeApp, loginDoctor, auth } = await import('./helpers');
    const { generateIdentity } = await import('@edoctour/crypto');
    const { app } = await makeApp({ seed: true });
    const d = await loginDoctor(app, '+21650000001');
    const other = generateIdentity();
    const r = await app.inject({ method: 'POST', url: '/me/keys', headers: auth(d.token), payload: { signPublic: other.signPublic, boxPublic: other.boxPublic } });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('keys_already_registered');
    expect((await app.inject({ method: 'GET', url: '/me', headers: auth(d.token) })).json().signPublic).toBe(d.keys.signPublic);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { ready, canonicalJson, generateIdentity, fingerprint, signDetached, verifyDetached, seal, openSealed, CryptoError } from '../src/index';

beforeAll(ready);

describe('keys', () => {
  it('canonicalJson sorts keys recursively', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { f: 1, e: 0 }] } })).toBe('{"a":{"c":[3,{"e":0,"f":1}],"d":2},"b":1}');
  });
  it('sign then verify round-trips; altered message fails', () => {
    const k = generateIdentity();
    const sig = signDetached('hello', k.signSecret);
    expect(verifyDetached('hello', sig, k.signPublic)).toBe(true);
    expect(verifyDetached('hellO', sig, k.signPublic)).toBe(false);
  });
  it('seal then open round-trips; wrong secret throws CryptoError', () => {
    const a = generateIdentity(), b = generateIdentity();
    const ct = seal(new TextEncoder().encode('secret'), a.boxPublic);
    expect(new TextDecoder().decode(openSealed(ct, a.boxPublic, a.boxSecret))).toBe('secret');
    expect(() => openSealed(ct, b.boxPublic, b.boxSecret)).toThrow(CryptoError);
  });
  it('fingerprint is stable and prefixed', () => {
    const k = generateIdentity();
    expect(fingerprint(k.signPublic)).toMatch(/^ed25519:[0-9a-f]{16}$/);
    expect(fingerprint(k.signPublic)).toBe(fingerprint(k.signPublic));
  });
});

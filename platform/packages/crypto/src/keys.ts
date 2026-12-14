import { sodium, toB64, fromB64, utf8, CryptoError } from './sodium';

/** All values are base64url (no padding). */
export type IdentityKeys = { signPublic: string; signSecret: string; boxPublic: string; boxSecret: string };

export function generateIdentity(): IdentityKeys {
  const s = sodium.crypto_sign_keypair();
  const b = sodium.crypto_box_keypair();
  return { signPublic: toB64(s.publicKey), signSecret: toB64(s.privateKey), boxPublic: toB64(b.publicKey), boxSecret: toB64(b.privateKey) };
}

export function fingerprint(signPublic: string): string {
  return 'ed25519:' + sodium.to_hex(sodium.crypto_generichash(32, fromB64(signPublic))).slice(0, 16);
}

export function signDetached(msg: string, signSecret: string): string {
  return toB64(sodium.crypto_sign_detached(utf8(msg), fromB64(signSecret)));
}

export function verifyDetached(msg: string, sig: string, signPublic: string): boolean {
  try {
    return sodium.crypto_sign_verify_detached(fromB64(sig), utf8(msg), fromB64(signPublic));
  } catch {
    return false;
  }
}

/** Anonymous sealed box to an X25519 public key. */
export function seal(plain: Uint8Array, boxPublic: string): string {
  return toB64(sodium.crypto_box_seal(plain, fromB64(boxPublic)));
}

export function openSealed(ct: string, boxPublic: string, boxSecret: string): Uint8Array {
  try {
    return sodium.crypto_box_seal_open(fromB64(ct), fromB64(boxPublic), fromB64(boxSecret));
  } catch {
    throw new CryptoError('cannot open sealed box');
  }
}

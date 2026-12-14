import _sodium from 'libsodium-wrappers-sumo';

export const sodium = _sodium;
let isReady = false;

/** Must be awaited once before any other crypto call. */
export async function ready(): Promise<void> {
  if (isReady) return;
  await _sodium.ready;
  isReady = true;
}

export class CryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CryptoError';
  }
}

const B64 = () => sodium.base64_variants.URLSAFE_NO_PADDING;
export const toB64 = (b: Uint8Array): string => sodium.to_base64(b, B64());
export const fromB64 = (s: string): Uint8Array => {
  try {
    return sodium.from_base64(s, B64());
  } catch {
    throw new CryptoError('invalid base64url');
  }
};
export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
export const fromUtf8 = (b: Uint8Array): string => new TextDecoder().decode(b);

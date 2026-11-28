import { secp256k1 } from '@noble/curves/secp256k1';
import { ZyvaError } from '@/types';

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string): Uint8Array => {
  const s = h.replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]*$/.test(s) || s.length % 2) throw new ZyvaError('INVALID_SIGNATURE', 'Signature is not valid hex', 422);
  return Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
};
export const concat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };

/**
 * Privy hands back an ECDSA signature for a hash as r||s (64 bytes) or r||s||v (65). We never trust v: we try both recovery ids
 * and keep the public key that `isOurs` accepts (it checks the key hashes to the wallet's own address). A signature that
 * does not recover to the wallet's key is refused, so a wrong or swapped signature can never be broadcast.
 */
export function recoverOwner(hash: Uint8Array, sigHex: string, isOurs: (compressedPub: Uint8Array) => boolean): { sig: InstanceType<typeof secp256k1.Signature>; pub: Uint8Array; recovery: number } {
  const raw = fromHex(sigHex);
  if (raw.length !== 64 && raw.length !== 65) throw new ZyvaError('INVALID_SIGNATURE', 'Unexpected signature length', 422);
  const base = secp256k1.Signature.fromCompact(toHex(raw.subarray(0, 64)));
  for (const rec of [0, 1]) {
    try {
      const pub = base.addRecoveryBit(rec).recoverPublicKey(hash).toRawBytes(true);
      if (isOurs(pub)) return { sig: base, pub, recovery: rec };
    } catch { /* try the other id */ }
  }
  throw new ZyvaError('INVALID_SIGNATURE', 'Signature does not belong to your wallet', 422);
}

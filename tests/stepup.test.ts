import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import bs58 from 'bs58';

// Verifies the exact DER construction used by /auth/step-up against a real ed25519 keypair.
const PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
describe('step-up signature verification', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const raw = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  const address = bs58.encode(raw);
  const msg = Buffer.from('Zyva security check\nNonce: abc');
  const sig = crypto.sign(null, msg, privateKey);
  const verify = (m: Buffer, s: Buffer) => {
    const pub = crypto.createPublicKey({ key: Buffer.concat([PREFIX, Buffer.from(bs58.decode(address))]), format: 'der', type: 'spki' });
    return crypto.verify(null, m, pub, s);
  };
  it('accepts a valid signature', () => expect(verify(msg, sig)).toBe(true));
  it('rejects a tampered message', () => expect(verify(Buffer.from('other'), sig)).toBe(false));
  it('rejects a wrong signature', () => expect(verify(msg, Buffer.alloc(64))).toBe(false));
});

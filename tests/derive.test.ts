import { describe, it, expect } from 'vitest';
import { bech32, createBase58check } from '@scure/base';
import { sha256 } from '@noble/hashes/sha256';
import { segwitAddress, litecoinAddress, dogecoinAddress, cardanoAddress, compressSecp256k1, hexToBytes } from '@/lib/wallet/derive';

// The secp256k1 generator point, the standard test key from BIP-173.
const G = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
const G_UNCOMPRESSED = '0479be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8';

describe('address derivation', () => {
  it('matches the official Bitcoin SegWit vector, so the Litecoin version is built the same way', () => {
    expect(segwitAddress('bc', G)).toBe('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4');
  });
  it('Litecoin: bech32 "ltc1q…" with the same key hash as Bitcoin', () => {
    const a = litecoinAddress(G);
    expect(a.startsWith('ltc1q')).toBe(true);
    const d = bech32.decode(a as `ltc1${string}`);
    const b = bech32.decode('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4');
    expect(d.prefix).toBe('ltc');
    expect(d.words).toEqual(b.words);
  });
  it('Dogecoin: starts with D, valid checksum, 20 byte key hash', () => {
    const a = dogecoinAddress(G);
    expect(a[0]).toBe('D');
    const raw = createBase58check(sha256).decode(a);
    expect(raw.length).toBe(21);
    expect(raw[0]).toBe(0x1e);
    expect(Buffer.from(raw.slice(1)).toString('hex')).toBe('751e76e8199196d454941c45d1b3a323f1433bd6');
  });
  it('uncompressed keys give the same addresses as compressed ones', () => {
    expect(compressSecp256k1(hexToBytes(G_UNCOMPRESSED))).toEqual(hexToBytes(G));
    expect(dogecoinAddress(G_UNCOMPRESSED)).toBe(dogecoinAddress(G));
    expect(litecoinAddress(`0x${G}`)).toBe(litecoinAddress(G));
  });
  it('Cardano: mainnet enterprise address, addr1v…, 28 byte hash', () => {
    const a = cardanoAddress('11'.repeat(32));
    expect(a.startsWith('addr1v')).toBe(true);
    const d = bech32.decode(a as `addr1${string}`, 120);
    const bytes = bech32.fromWords(d.words);
    expect(bytes.length).toBe(29);
    expect(bytes[0]).toBe(0x61);
  });
  it('rejects keys of the wrong kind', () => {
    expect(() => dogecoinAddress('02' + '11'.repeat(10))).toThrow();
    expect(() => cardanoAddress('11'.repeat(31))).toThrow();
    expect(() => litecoinAddress('zz')).toThrow();
  });
});

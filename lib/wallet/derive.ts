import { sha256 } from '@noble/hashes/sha256';
import { ripemd160 } from '@noble/hashes/ripemd160';
import { blake2b } from '@noble/hashes/blake2b';
import { bech32, createBase58check } from '@scure/base';

/**
 * Addresses for chains Privy does not offer a wallet for, worked out from a public key Privy already holds for the user.
 *  - Litecoin and Dogecoin use the same secp256k1 curve as Bitcoin: same key, different address format.
 *  - Cardano uses ed25519 (like TON/Sui/Aptos): an "enterprise" address (payment key only, no staking part).
 * We never see a private key. Signing for these chains goes through Privy's raw-hash signing on the source wallet.
 */
const b58c = createBase58check(sha256);
const hash160 = (b: Uint8Array) => ripemd160(sha256(b));

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]*$/.test(h) || h.length % 2) throw new Error('Public key is not valid hex');
  return Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
}

/** Accepts a compressed (33 byte) or uncompressed (65 byte) secp256k1 key and returns the compressed form. */
export function compressSecp256k1(pub: Uint8Array): Uint8Array {
  if (pub.length === 33 && (pub[0] === 2 || pub[0] === 3)) return pub;
  if (pub.length === 65 && pub[0] === 4) {
    const out = new Uint8Array(33);
    out[0] = pub[64] & 1 ? 3 : 2;
    out.set(pub.subarray(1, 33), 1);
    return out;
  }
  throw new Error('Not a secp256k1 public key');
}

/** Native SegWit (bech32, version 0) pay-to-key-hash address for any chain that uses it: 'bc' = Bitcoin, 'ltc' = Litecoin. */
export function segwitAddress(hrp: string, pubkeyHex: string): string {
  const h = hash160(compressSecp256k1(hexToBytes(pubkeyHex)));
  return bech32.encode(hrp, [0, ...bech32.toWords(h)]);
}
export const litecoinAddress = (pubkeyHex: string) => segwitAddress('ltc', pubkeyHex);

/** Dogecoin has no SegWit: classic pay-to-key-hash, version byte 0x1e, starts with "D". */
export function dogecoinAddress(pubkeyHex: string): string {
  const h = hash160(compressSecp256k1(hexToBytes(pubkeyHex)));
  return b58c.encode(Uint8Array.from([0x1e, ...h]));
}

/** Cardano mainnet enterprise address (header 0x61 + 28-byte blake2b hash of the ed25519 key), starts with "addr1v". */
export function cardanoAddress(ed25519PubkeyHex: string): string {
  const pk = hexToBytes(ed25519PubkeyHex);
  if (pk.length !== 32) throw new Error('Not an ed25519 public key');
  const bytes = Uint8Array.from([0x61, ...blake2b(pk, { dkLen: 28 })]);
  return bech32.encode('addr', bech32.toWords(bytes), 120);
}

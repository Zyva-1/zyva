import { describe, it, expect } from 'vitest';
import { ed25519 } from '@noble/curves/ed25519';
import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { sha512 } from '@noble/hashes/sha512';
import { decode, encode } from 'ripple-binary-codec';
import { WalletContractV4, WalletContractV5R1 } from '@ton/ton';
import { toHex, fromHex } from '@/lib/chains/send/sig';
import { xrpAddressFromPub, xrpSigningHashes } from '@/lib/chains/send/xrp';
import { tonContractFor, transferBody } from '@/lib/chains/send/ton';
import { planAda, adaTxBytes, adaAddressBytes } from '@/lib/chains/send/cardano';
import { cardanoAddress } from '@/lib/wallet/derive';
import { suiAddressFromPub, suiSignature, suiDigest } from '@/lib/chains/send/sui';
import { aptosAddressFromPub } from '@/lib/chains/send/aptos';
import { parsePub } from '@/lib/chains/send/ed';

const edPriv = sha256(new TextEncoder().encode('ed-test'));
const edPub = ed25519.getPublicKey(edPriv);
const spPriv = sha256(new TextEncoder().encode('sp-test'));
const spPub = secp256k1.getPublicKey(spPriv, true);

describe('XRP', () => {
  it('signing digest verifies and the submitted blob carries a valid signature', () => {
    const from = xrpAddressFromPub(spPub);
    const to = xrpAddressFromPub(secp256k1.getPublicKey(sha256(new Uint8Array([2])), true));
    const tx = { TransactionType: 'Payment', Account: from, Destination: to, Amount: '1000000', Fee: '12', Sequence: 5, LastLedgerSequence: 100, SigningPubKey: toHex(spPub).toUpperCase(), DestinationTag: 77 };
    const [h] = xrpSigningHashes(tx, false);
    expect(h).toHaveLength(64);
    const sig = secp256k1.sign(fromHex(h), spPriv).normalizeS();
    const blob = encode({ ...tx, TxnSignature: toHex(sig.toDERRawBytes()).toUpperCase() } as any);
    const back = decode(blob) as any;
    expect(back.DestinationTag).toBe(77);
    expect(secp256k1.verify(fromHex(back.TxnSignature), fromHex(h), spPub)).toBe(true);
    expect(sha512(new Uint8Array(1)).length).toBe(64);
  });
});

describe('TON', () => {
  it('finds the right wallet contract version for an address, refuses a stranger', () => {
    const v4 = WalletContractV4.create({ workchain: 0, publicKey: Buffer.from(edPub) }).address.toString();
    const v5 = WalletContractV5R1.create({ workchain: 0, publicKey: Buffer.from(edPub) }).address.toString();
    expect(tonContractFor(edPub, v4).v).toBe('v4r2');
    expect(tonContractFor(edPub, v5).v).toBe('v5r1');
    const other = WalletContractV4.create({ workchain: 0, publicKey: Buffer.from(ed25519.getPublicKey(sha256(new Uint8Array([3])))) }).address.toString();
    expect(() => tonContractFor(edPub, other)).toThrow();
  });
  it('signs the same message it prepared, and the signature verifies', async () => {
    const addr = WalletContractV4.create({ workchain: 0, publicKey: Buffer.from(edPub) }).address.toString();
    const { c } = tonContractFor(edPub, addr);
    const validUntil = Math.floor(Date.now() / 1000) + 300;
    const a = { seqno: 3, to: addr, amount: 1_000_000_000n, memo: 'hi', validUntil };
    let d1 = '';
    await transferBody(c, a, async (m) => { d1 = toHex(m.hash()); return Buffer.alloc(64); });
    let d2 = '';
    const real = Buffer.from(ed25519.sign(fromHex(d1), edPriv));
    await transferBody(c, a, async (m) => { d2 = toHex(m.hash()); return real; });
    expect(d2).toBe(d1);
    expect(ed25519.verify(real, fromHex(d1), edPub)).toBe(true);
  });
});

describe('Cardano', () => {
  it('builds a payment whose fee covers the real size', () => {
    const from = cardanoAddress(toHex(edPub));
    const to = cardanoAddress(toHex(ed25519.getPublicKey(sha256(new Uint8Array([4])))));
    const utxos = [{ tx_hash: 'ab'.repeat(32), tx_index: 0, value: '30000000' }, { tx_hash: 'cd'.repeat(32), tx_index: 2, value: '9000000', asset_list: [{ x: 1 }] }];
    const plan = planAda({ from, to, amount: 5_000_000n, publicKey: toHex(edPub), utxos, feeA: 44, feeB: 155381, tip: 1000 });
    const sig = ed25519.sign(fromHex(plan.hashes[0]), edPriv);
    const tx = adaTxBytes(fromHex(plan.body), edPub, sig);
    expect(tx[0]).toBe(0x84);
    expect(BigInt(plan.fee)).toBeGreaterThanOrEqual(155381n + 44n * BigInt(tx.length));
    expect(ed25519.verify(sig, fromHex(plan.hashes[0]), edPub)).toBe(true);
    expect(adaAddressBytes(to)[0]).toBe(0x61);
  });
  it('refuses wrong key, tiny amounts, and funds that hold tokens', () => {
    const from = cardanoAddress(toHex(edPub));
    const u = [{ tx_hash: 'ab'.repeat(32), tx_index: 0, value: '30000000' }];
    const base = { from, to: from, amount: 5_000_000n, utxos: u, feeA: 44, feeB: 155381, tip: 1 };
    expect(() => planAda({ ...base, publicKey: toHex(ed25519.getPublicKey(sha256(new Uint8Array([8])))) })).toThrow(/public key/);
    expect(() => planAda({ ...base, publicKey: toHex(edPub), amount: 10n })).toThrow(/1 ADA/);
    expect(() => planAda({ ...base, publicKey: toHex(edPub), utxos: [{ ...u[0], asset_list: [{}] }] })).toThrow(/Not enough/);
  });
});

describe('Sui / Aptos helpers', () => {
  it('addresses are 32 bytes and signatures are flag||sig||key', () => {
    expect(suiAddressFromPub(edPub)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(aptosAddressFromPub(edPub)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(Buffer.from(suiSignature(new Uint8Array(64), edPub), 'base64')).toHaveLength(97);
    expect(suiDigest(new Uint8Array(10))).toHaveLength(32);
  });
  it('public key parsing accepts hex and base64, rejects junk', () => {
    expect(parsePub(toHex(edPub), 32)).toHaveLength(32);
    expect(parsePub('0x' + toHex(edPub), 32)).toHaveLength(32);
    expect(parsePub(Buffer.from(edPub).toString('base64'), 32)).toHaveLength(32);
    expect(() => parsePub('abcd', 32)).toThrow();
    expect(() => parsePub(undefined, 32)).toThrow();
  });
});

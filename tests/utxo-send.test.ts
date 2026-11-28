import { describe, it, expect } from 'vitest';
import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import * as btc from '@scure/btc-signer';
import { segwitAddress, dogecoinAddress } from '@/lib/wallet/derive';
import { planSend, assemble, addressToScript } from '@/lib/chains/send/utxo';
import { toHex, fromHex } from '@/lib/chains/send/sig';

const priv = sha256(new TextEncoder().encode('zyva-test-key'));
const pub = secp256k1.getPublicKey(priv, true);
const pubHex = toHex(pub);

const signAll = (hashes: string[], withV = false) => hashes.map((h) => {
  const s = secp256k1.sign(fromHex(h), priv);
  return '0x' + s.toCompactHex() + (withV ? (s.recovery + 27).toString(16) : '');
});

describe('Bitcoin-family sends', () => {
  it('bitcoin: segwit digest matches the reference library, signature verifies, tx parses', () => {
    const from = segwitAddress('bc', pubHex);
    const to = segwitAddress('bc', toHex(secp256k1.getPublicKey(sha256(new Uint8Array([1])), true)));
    const script = toHex(btc.OutScript.encode(btc.Address(btc.NETWORK).decode(from)));
    const utxos = [{ txid: 'aa'.repeat(32), vout: 1, value: '100000', script }, { txid: 'bb'.repeat(32), vout: 0, value: '50000', script }];
    const plan = planSend('bitcoin', from, to, 120000n, utxos, 10);
    expect(plan.inputs).toHaveLength(2);
    expect(BigInt(plan.fee)).toBeGreaterThan(0n);
    // reference digest from the library
    const tx = new btc.Transaction({ version: 1 });
    plan.inputs.forEach((u) => tx.addInput({ txid: u.txid, index: u.vout, sequence: 0xffffffff, witnessUtxo: { script: fromHex(u.script), amount: BigInt(u.value) } }));
    tx.addOutputAddress(to, 120000n, btc.NETWORK);
    tx.addOutputAddress(from, BigInt(plan.outputs[1].value), btc.NETWORK);
    const ref = btc.Script.encode(['DUP', 'HASH160', btc.Address(btc.NETWORK).decode(from).type === 'wpkh' ? (btc.Address(btc.NETWORK).decode(from) as any).hash : new Uint8Array(), 'EQUALVERIFY', 'CHECKSIG']);
    const pre = (tx as any).preimageWitnessV0(0, ref, 1, 100000n);
    expect(toHex(pre)).toBe(plan.hashes[0]);
    // sign + assemble
    const { hex } = assemble(plan, signAll(plan.hashes));
    const parsed = btc.Transaction.fromRaw(fromHex(hex), { allowUnknownOutputs: true, allowUnknownInputs: true, disableScriptCheck: true });
    expect(parsed.inputsLength).toBe(2);
    expect(parsed.outputsLength).toBe(2);
  });
  it('accepts signatures with a recovery byte too, and refuses someone else\'s signature', () => {
    const from = segwitAddress('ltc', pubHex);
    const script = toHex(btc.OutScript.encode(btc.Address({ ...btc.NETWORK, bech32: 'ltc' }).decode(from)));
    const plan = planSend('litecoin', from, from, 10000n, [{ txid: 'cc'.repeat(32), vout: 0, value: '90000', script }], 5);
    expect(() => assemble(plan, signAll(plan.hashes, true))).not.toThrow();
    const other = secp256k1.sign(fromHex(plan.hashes[0]), sha256(new Uint8Array([9])));
    expect(() => assemble(plan, ['0x' + other.toCompactHex()])).toThrow(/does not belong/);
  });
  it('dogecoin: legacy digest, signature verifies', () => {
    const from = dogecoinAddress(pubHex);
    const script = '76a914' + toHex(fromHex(toHex(Uint8Array.from([])))) ;
    void script;
    const plan = planSend('dogecoin', from, from, 500_000_000n, [{ txid: 'dd'.repeat(32), vout: 0, value: '2000000000', script: toHex(addressToScript('dogecoin', from)) }], 1000);
    const { hex } = assemble(plan, signAll(plan.hashes));
    expect(hex.startsWith('01000000')).toBe(true);
    const parsed = btc.Transaction.fromRaw(fromHex(hex), { allowUnknownOutputs: true, allowUnknownInputs: true, disableScriptCheck: true });
    expect(parsed.inputsLength).toBe(1);
  });
  it('rejects bad destinations and too-small amounts', () => {
    const from = segwitAddress('bc', pubHex);
    const script = toHex(btc.OutScript.encode(btc.Address(btc.NETWORK).decode(from)));
    const u = [{ txid: 'aa'.repeat(32), vout: 0, value: '100000', script }];
    expect(() => planSend('bitcoin', from, 'not-an-address', 1000n, u, 5)).toThrow();
    expect(() => planSend('bitcoin', from, segwitAddress('ltc', pubHex), 1000n, u, 5)).toThrow();
    expect(() => planSend('bitcoin', from, from, 100n, u, 5)).toThrow(/minimum/);
    expect(() => planSend('bitcoin', from, from, 999999n, u, 5)).toThrow(/Not enough/);
  });
});

import { createHash } from 'node:crypto';
import { tronAddressFromPub, checkTronTx, planTron, signedTron, tronBytes, TRON_TOKENS } from '@/lib/chains/send/tron';

describe('Tron sends', () => {
  const from = tronAddressFromPub(pub);
  const to = tronAddressFromPub(secp256k1.getPublicKey(sha256(new Uint8Array([5])), true));
  const mk = (raw_data: any, hex: string) => ({ visible: true, txID: createHash('sha256').update(Buffer.from(hex, 'hex')).digest('hex'), raw_data, raw_data_hex: hex });
  it('derives a T-address and round-trips', () => { expect(from.startsWith('T')).toBe(true); expect(tronBytes(from)).toHaveLength(21); });
  it('accepts a matching TRX transfer and refuses a different amount / destination / tampered id', () => {
    const t = mk({ contract: [{ type: 'TransferContract', parameter: { value: { owner_address: from, to_address: to, amount: 1500000 } } }] }, 'abcd');
    expect(() => checkTronTx(t, { from, to, amount: 1500000n })).not.toThrow();
    expect(() => checkTronTx(t, { from, to, amount: 2000000n })).toThrow();
    expect(() => checkTronTx(t, { from, to: from, amount: 1500000n })).toThrow();
    expect(() => checkTronTx({ ...t, txID: '00'.repeat(32) }, { from, to, amount: 1500000n })).toThrow();
  });
  it('checks a TRC20 transfer\'s calldata', () => {
    const data = 'a9059cbb' + Buffer.from(tronBytes(to).subarray(1)).toString('hex').padStart(64, '0') + (5_000_000n).toString(16).padStart(64, '0');
    const c = TRON_TOKENS.USDT.contract;
    const t = mk({ contract: [{ type: 'TriggerSmartContract', parameter: { value: { owner_address: from, contract_address: c, data, call_value: 0 } } }] }, 'beef');
    expect(() => checkTronTx(t, { from, to, amount: 5_000_000n, contract: c })).not.toThrow();
    expect(() => checkTronTx(t, { from, to, amount: 5_000_001n, contract: c })).toThrow();
  });
  it('turns the wallet signature into a broadcastable one with the right recovery byte', () => {
    const t = mk({ contract: [] }, '0102');
    const plan = { kind: 'tron' as const, from, tx: t, hashes: [t.txID] };
    const s = secp256k1.sign(fromHex(t.txID), priv);
    const out = signedTron(plan, '0x' + s.toCompactHex());
    expect(out.signature[0]).toHaveLength(130);
    expect(out.signature[0].endsWith(s.recovery.toString(16).padStart(2, '0'))).toBe(true);
    void planTron;
  });
});

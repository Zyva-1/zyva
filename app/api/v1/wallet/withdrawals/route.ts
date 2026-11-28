import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { withIdempotency } from '@/lib/api/idempotency';
import { one } from '@/lib/db';
import { kv } from '@/lib/redis';
import { env } from '@/lib/env';
import { assertFeatureOn } from '@/lib/killswitch';
import { DEPOSIT_ASSETS, WSOL_MINT } from '@/lib/solana/constants';
import { getUsdPrice } from '@/lib/market-data/dexscreener';
import { chainBalances } from '@/lib/portfolio';
import { toBaseUnits } from '@/lib/units';
import { buildWithdrawalTx, holdFor, holdLabel, validateDestination, withinDailyLimit, isMintAddress, mintDecimals, type WithdrawAsset } from '@/lib/wallet/withdraw';
import { finishOther } from '@/lib/wallet/record';
import { ZyvaError } from '@/types';

import { EVM_EXPLORER, buildEvmTransfer, evmAsset, isEvmChain, nativeBalance, tokenBalance, validateEvmAddress } from '@/lib/chains/evm';
import { pricesUsd } from '@/lib/chains/balances';
import { canBridge, quoteBridge, sourceOf, verifyBridgeTx, MIN_SOL_TO_BRIDGE_LAMPORTS } from '@/lib/chains/bridge';

const Body = z.object({ chain: z.string().default('solana'), asset: z.string().min(2).max(10), amount: z.string(), toAddress: z.string().min(20).max(120), publicKey: z.string().max(200).optional(), memo: z.string().max(100).optional() });
const SOL_HEADROOM = 5_000n + 2_039_280n; // base fee + possible destination ATA rent

export const POST = route({ ratePerSec: 2, name: 'withdrawals' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  const key = req.headers.get('idempotency-key');
  const out = await withIdempotency<Record<string, unknown>>(user.id, key, 'POST /wallet/withdrawals', b, async () => {
    await assertFeatureOn('withdrawals');
    if (!(await kv().get(`stepup:${user.id}`))) throw new ZyvaError('STEP_UP_REQUIRED', 'Verify with 2FA to continue', 401);

    // attempts that were never signed (closed the window, took too long) must not count against the daily limit
    await one(`UPDATE withdrawals SET status='cancelled' WHERE user_id=$1 AND status='pending' AND tx_hash IS NULL AND created_at < now() - interval '3 minutes' RETURNING id`, [user.id]);
    if (b.chain !== 'solana') return withdrawOtherChain(user.id, b);
    const isMintAsset = !['SOL', 'USDC', 'USDT'].includes(b.asset);
    if (isMintAsset && !isMintAddress(b.asset)) throw new ZyvaError('UNSUPPORTED_ASSET', 'Unsupported asset', 422);
    const w = await one<{ id: string; address: string }>(`SELECT id, address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [user.id]);
    if (!w) throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
    const asset = b.asset as WithdrawAsset;
    const cfg = isMintAsset ? { mint: b.asset, decimals: await mintDecimals(b.asset) } : DEPOSIT_ASSETS[asset];
    const amount = toBaseUnits(b.amount, cfg.decimals);
    if (amount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive', 400);
    await validateDestination(b.toAddress, w.address);

    const bal = await chainBalances(w.address);
    const have = asset === 'SOL' ? bal.sol : bal.byMint.get(cfg.mint) ?? 0n;
    const need = asset === 'SOL' ? amount + SOL_HEADROOM : amount;
    if (have < need) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (SOL is kept for network fees)', 409);
    if (asset !== 'SOL' && bal.sol < SOL_HEADROOM) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You need a little SOL to pay the network fee', 409);

    const price = asset === 'SOL' ? await getUsdPrice(WSOL_MINT) : isMintAsset ? await getUsdPrice(b.asset).catch(() => 0) : 1;
    const usd = (Number(amount) / 10 ** cfg.decimals) * price;
    const used = await one<{ s: string | null }>(
      `SELECT COALESCE(SUM(usd_value),0) AS s FROM withdrawals WHERE user_id=$1 AND status NOT IN ('failed','cancelled') AND created_at > now() - interval '24 hours'`, [user.id]);
    if (!withinDailyLimit(Number(used?.s ?? 0), usd)) throw new ZyvaError('DAILY_LIMIT', 'Daily withdrawal limit reached', 429);

    const known = await one('SELECT 1 FROM known_withdrawal_addresses WHERE user_id=$1 AND address=$2', [user.id, b.toAddress]);
    // Zyva's own fee wallet is trusted (set by us, not the user), so topping it up needs no 24h hold. Step-up still applies.
    const hold = holdFor(Boolean(known) || (!!env.feeAccount && b.toAddress === env.feeAccount));
    const row = await one<{ id: string }>(
      `INSERT INTO withdrawals (user_id, wallet_id, to_address, asset, amount, status, release_at, usd_value, contract, decimals)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [user.id, w.id, b.toAddress, asset, amount.toString(), hold.held ? 'held' : 'pending', hold.releaseAt, usd.toFixed(8), isMintAsset ? b.asset : null, isMintAsset ? cfg.decimals : null]);
    if (hold.held) {
      return { status: 202, data: { id: row!.id, status: 'held', releaseAt: hold.releaseAt!.toISOString(),
        message: `First withdrawal to a new address is held for ${holdLabel()} for your security.` } };
    }
    const built = await buildWithdrawalTx(asset, w.address, b.toAddress, amount, isMintAsset ? { mint: b.asset, decimals: cfg.decimals } : undefined);
    await one(`UPDATE withdrawals SET message_b64=$2, blockhash=$3, last_valid_block_height=$4 WHERE id=$1`,
      [row!.id, built.messageB64, built.blockhash, built.lastValidBlockHeight]);
    return { status: 201, data: { id: row!.id, status: 'pending', unsignedTx: built.unsignedB64 } };
  });
  return json(out.data, { status: out.status });
});


type Req = z.infer<typeof Body>;
/** Every chain except Solana. EVM networks are built here; the rest are added in lib/chains/send.ts. */
async function withdrawOtherChain(userId: string, b: Req): Promise<{ status: number; data: Record<string, unknown> }> {
  const w = await one<{ id: string; address: string }>(`SELECT id, address FROM wallets WHERE user_id=$1 AND chain_id=$2 AND type='embedded'`, [userId, b.chain]);
  if (!w) throw new ZyvaError('WALLET_NOT_READY', `You have no ${b.chain} wallet yet`, 409);
  if (!isEvmChain(b.chain)) return (await import('@/lib/chains/send')).withdrawNonEvm(userId, w, b);

  const asset = evmAsset(b.chain, b.asset);
  const to = validateEvmAddress(b.toAddress, w.address);
  const amount = toBaseUnits(b.amount, asset.decimals);
  if (amount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive', 400);
  const [native, have] = await Promise.all([nativeBalance(b.chain, w.address), asset.contract ? tokenBalance(b.chain, asset.contract, w.address) : null]);
  // Not enough of this coin on that network, but enough on Solana: carry it across (the user picks a network and presses Withdraw).
  if (asset.contract && (have ?? 0n) < amount && canBridge(b.chain, b.asset)) {
    const viaSolana = await withdrawViaBridge(userId, b, to);
    if (viaSolana) return viaSolana;
  }
  if (asset.contract) { if ((have ?? 0n) < amount) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance', 409); }
  else if (native <= amount) throw new ZyvaError('INSUFFICIENT_BALANCE', 'Insufficient balance (some is kept to pay the network fee)', 409);
  if (asset.contract && native === 0n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You need a little of the network coin to pay the fee', 409);

  const px = (await pricesUsd([asset.symbol]))[asset.symbol] ?? 0;
  const usd = (Number(amount) / 10 ** asset.decimals) * px;
  return finishOther(userId, w, b, to, amount, usd, asset.decimals, asset.contract, buildEvmTransfer(b.chain, asset, to, amount));
}

void EVM_EXPLORER;

/** Returns null when the Solana wallet cannot cover it either (the normal "insufficient balance" error then applies). */
async function withdrawViaBridge(userId: string, b: Req, to: string): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const sw = await one<{ id: string; address: string }>(`SELECT id, address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [userId]);
  if (!sw) return null;
  const src = sourceOf(b.asset);
  const amount = toBaseUnits(b.amount, src.decimals); // Solana-side amount (6 decimals), not the destination coin's decimals
  if (amount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive', 400);
  const bal = await chainBalances(sw.address);
  if ((bal.byMint.get(src.mint) ?? 0n) < amount) return null;
  if (bal.sol < MIN_SOL_TO_BRIDGE_LAMPORTS) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You need a little SOL (about $0.50) in your wallet to pay the network fee for this transfer', 409);

  const q = await quoteBridge({ owner: sw.address, toChain: b.chain, symbol: b.asset, amount, toAddress: to });
  const message = await verifyBridgeTx(q.unsignedB64, sw.address, b.asset, amount);
  const usd = q.usdIn || Number(amount) / 10 ** src.decimals;
  const used = await one<{ s: string | null }>(
    `SELECT COALESCE(SUM(usd_value),0) AS s FROM withdrawals WHERE user_id=$1 AND status NOT IN ('failed','cancelled') AND created_at > now() - interval '24 hours'`, [userId]);
  if (!withinDailyLimit(Number(used?.s ?? 0), usd)) throw new ZyvaError('DAILY_LIMIT', 'Daily withdrawal limit reached', 429);

  // A hold that has run its 24 hours counts as released, so the user can come back and press Withdraw again.
  const known = await one(
    `SELECT 1 FROM known_withdrawal_addresses WHERE user_id=$1 AND address=$2
     UNION ALL SELECT 1 FROM withdrawals WHERE user_id=$1 AND to_address=$2 AND chain_id=$3 AND status='held' AND release_at <= now() LIMIT 1`, [userId, to, b.chain]);
  const hold = holdFor(Boolean(known));
  const info = { bridge: true, fromChain: 'solana', toChain: b.chain, symbol: b.asset };
  const row = await one<{ id: string }>(
    `INSERT INTO withdrawals (user_id, wallet_id, to_address, asset, amount, status, release_at, usd_value, chain_id, contract, decimals, tx_request, message_b64)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [userId, sw.id, to, b.asset, amount.toString(), hold.held ? 'held' : 'pending', hold.releaseAt, usd.toFixed(8), b.chain, src.mint, src.decimals, JSON.stringify(info), hold.held ? null : message]);
  if (hold.held) {
    return { status: 202, data: { id: row!.id, status: 'held', releaseAt: hold.releaseAt!.toISOString(),
      message: `First withdrawal to a new address is held for ${holdLabel()} for your security. Come back after that and press Withdraw again with the same address.` } };
  }
  return { status: 201, data: { id: row!.id, status: 'pending', bridge: summary(q), unsignedTx: q.unsignedB64 } };
}

const summary = (q: Awaited<ReturnType<typeof quoteBridge>>) => ({ toAmount: q.toAmount, toAmountMin: q.toAmountMin, toDecimals: q.toDecimals, costUsd: q.costUsd, etaSec: q.etaSec, tool: q.tool });

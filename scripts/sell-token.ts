/**
 * Sell ALL of a token you hold back to SOL from the terminal, using the same quote -> execute path as the app (fees, safety checks, simulation).
 *
 *   MIN_TRADE_USD=0.5 npx tsx scripts/sell-token.ts --symbol WIF            # dry run: shows the quote, sends nothing
 *   MIN_TRADE_USD=0.5 npx tsx scripts/sell-token.ts --symbol WIF --yes      # really sells
 *
 * Options: --symbol <SYMBOL or mint>  --slippage <bps, default 300>  --wallet <your Zyva Solana address, only if several wallets hold it>
 */
import '../worker/load-env';
import { query } from '../lib/db';
import { chainBalances } from '../lib/portfolio';
import { createQuote } from '../lib/orders/quote';
import { executeQuote } from '../lib/orders/execute';
import { pollOrder } from '../lib/orders/track';
import { getTokenPair } from '../lib/market-data/dexscreener';
import { mintDecimals, isMintAddress } from '../lib/wallet/withdraw';

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const sym = arg('--symbol') ?? 'WIF';
const yes = process.argv.includes('--yes');
const slippageBps = Number(arg('--slippage') ?? 300);
const onlyWallet = arg('--wallet');

async function main() {
  const toks = await query<{ address: string; symbol: string; name: string; decimals: number }>(
    `SELECT address, symbol, name, decimals FROM tokens WHERE chain_id='solana' AND (symbol ILIKE $1 OR symbol ILIKE $2 OR address=$3)`, [sym, `$${sym}`, sym]);
  const wallets = await query<{ user_id: string; address: string }>(`SELECT user_id, address FROM wallets WHERE chain_id='solana' AND type='embedded'`);
  const hits: { userId: string; wallet: string; token: (typeof toks)[number]; held: bigint }[] = [];
  for (const w of wallets) {
    if (onlyWallet && w.address !== onlyWallet) continue;
    const bal = await chainBalances(w.address);
    for (const t of toks) { const held = bal.byMint.get(t.address) ?? 0n; if (held > 0n) hits.push({ userId: w.user_id, wallet: w.address, token: t, held }); }
    // Not in our token table (a token bought straight from the market): look at what the wallet really holds and match on the mint or the market symbol.
    if (!hits.some((h) => h.wallet === w.address)) {
      for (const [mint, held] of bal.byMint) {
        if (held <= 0n || toks.some((t) => t.address === mint)) continue;
        let symbol = '', name = '';
        if (isMintAddress(sym)) { if (mint !== sym) continue; }
        else { const p: any = await getTokenPair(mint).catch(() => null); symbol = String(p?.symbol ?? ''); name = String(p?.name ?? ''); const n = (x: string) => x.replace(/[^a-z0-9]/gi, '').toLowerCase(); if (n(symbol) !== n(sym) && n(name) !== n(sym)) continue; }
        const decimals = await mintDecimals(mint).catch(() => null);
        if (decimals == null) continue;
        hits.push({ userId: w.user_id, wallet: w.address, token: { address: mint, symbol: symbol || mint.slice(0, 4), name: name || symbol || mint, decimals }, held });
      }
    }
  }
  if (!hits.length) {
    console.log(`No wallet holds ${sym}. (Looked at ${wallets.length} wallet(s).) Here is what they hold:`);
    for (const w of wallets) {
      const b = await chainBalances(w.address).catch((e: any) => { console.log(`  ${w.address}: could not read balances (${e?.message ?? e})`); return null; });
      if (!b) continue;
      console.log(`  ${w.address}  SOL ${(Number(b.sol) / 1e9).toFixed(4)}`);
      for (const [mint, amt] of b.byMint) { if (amt <= 0n) continue; const p: any = await getTokenPair(mint).catch(() => null); console.log(`     ${p?.symbol ?? '?'}  ${p?.name ?? ''}  mint ${mint}  raw amount ${amt}`); }
    }
    return;
  }
  if (hits.length > 1) { console.log('Several matches. Re-run with --wallet <address>:'); for (const h of hits) console.log(`  ${h.wallet}  ${h.token.symbol} ${h.token.address}`); return; }
  const h = hits[0];
  const human = Number(h.held) / 10 ** h.token.decimals;
  console.log(`Wallet ${h.wallet}\nHolds ${human} ${h.token.symbol} (${h.token.name})\nMint   ${h.token.address}`);

  const q = await createQuote({ userId: h.userId, walletAddress: h.wallet, mint: h.token.address, side: 'sell', quoteAsset: 'SOL', amount: h.held, slippageBps });
  const out = Number(q.estOut) / 1e9;
  console.log(`\nQuote: sell ${human} ${h.token.symbol} -> about ${out.toFixed(6)} SOL (minimum ${(Number(q.minOut) / 1e9).toFixed(6)})`);
  console.log(`  worth about $${q.disclosure.notionalUsd}, Zyva fee ${(q.disclosure.zyvaFee.rateBps / 100).toFixed(2)}% = $${q.disclosure.zyvaFee.usd}, price impact ${(Number(q.disclosure.priceImpactPct) * 100).toFixed(2)}%`);
  if (!yes) { console.log('\nDry run only: nothing was sent. Add --yes to sell for real.'); return; }

  const ex = await executeQuote(h.userId, q.quoteId);
  console.log(`\nSubmitted. Order ${ex.orderId}\nhttps://solscan.io/tx/${ex.txHash}\nWaiting for confirmation...`);
  await pollOrder(ex.orderId);
  const [o] = await query<{ status: string; error_detail: string | null }>('SELECT status, error_detail FROM orders WHERE id=$1', [ex.orderId]);
  console.log(`Result: ${o?.status}${o?.error_detail ? ` (${o.error_detail})` : ''}`);
}
main().then(() => process.exit(0)).catch((e) => { console.error('Failed:', e?.code ? `${e.code}: ${e.message}` : e?.message ?? e); process.exit(1); });

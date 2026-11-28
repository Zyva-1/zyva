import '../worker/load-env';
import { env } from '../lib/env';
import { markets, candles, clearinghouse } from '../lib/perps/hl';

/** npm run perps:check: read-only health check of the perps setup. Moves no money. */
(async () => {
  const ok = (b: boolean) => (b ? 'OK ' : 'FIX');
  console.log(`${ok(env.perpsKeySecret.length >= 24)} PERPS_KEY_SECRET ${env.perpsKeySecret ? 'set' : 'missing (run: npm run perps:secret)'}`);
  console.log(`${ok(/^0x[0-9a-fA-F]{40}$/.test(env.perpsBuilder))} ZYVA_PERPS_BUILDER_ADDRESS ${env.perpsBuilder || 'missing'}`);
  console.log(`    network: ${env.hlMainnet ? 'MAINNET' : 'testnet'} (${env.hlUrl}) · Zyva fee ${(env.perpsBuilderFee / 1000).toFixed(3)}% · max leverage ${env.perpsMaxLeverage}x`);
  const t = Date.now();
  const m = await markets();
  console.log(`${ok(m.length > 50)} markets: ${m.length} (${Date.now() - t} ms). Top: ${m.slice(0, 4).map((x) => `${x.coin} $${x.markPx}`).join(', ')}`);
  const c = await candles('BTC', '15m', 40);
  console.log(`${ok(c.length > 10)} candles: ${c.length} BTC 15m`);
  if (/^0x[0-9a-fA-F]{40}$/.test(env.perpsBuilder)) {
    const b = await clearinghouse(env.perpsBuilder);
    const v = Number(b.marginSummary.accountValue);
    console.log(`${ok(v >= 100)} builder account holds $${v.toFixed(2)} on Hyperliquid perps. Hyperliquid needs at least $100 there before it pays you Zyva's fee.`);
  }
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });

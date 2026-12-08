import { route, json } from '@/lib/api/http';
import { ZyvaError } from '@/types';
import { EVM_ADDRESS, isEvmTradeChain } from '@/lib/market-data/dexscreener';
import { buyBlocker, enabledTradeChains, evmPairOrThrow, securityCheck, CHAIN_NAME, MIN_BUY_LIQUIDITY_USD } from '@/lib/chains/evm-trade';

/** One coin on Base, Ethereum or BNB Chain: market info, whether it can be bought, and the scam check. Public, like Solana token pages. */
export const GET = route<{ chain: string; address: string }>({ auth: false, ratePerSec: 5, name: 'evm-token' }, async ({ params }) => {
  const { chain, address } = params;
  if (!isEvmTradeChain(chain) || !EVM_ADDRESS.test(address)) throw new ZyvaError('TOKEN_NOT_FOUND', 'We could not find that coin.', 404);
  const enabled = (await enabledTradeChains()).includes(chain);
  const [pair, sec] = await Promise.all([evmPairOrThrow(chain, address), securityCheck(chain, address)]);
  if (!pair) throw new ZyvaError('TOKEN_NOT_FOUND', 'We could not find this coin on ' + CHAIN_NAME[chain] + '. Check the address.', 404);
  return json({ chain, chainName: CHAIN_NAME[chain], enabled, pair, security: sec, buyBlocked: buyBlocker(pair, sec), minLiquidityUsd: MIN_BUY_LIQUIDITY_USD });
});

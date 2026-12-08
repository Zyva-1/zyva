import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { ZyvaError } from '@/types';
import { EVM_ADDRESS, isEvmTradeChain } from '@/lib/market-data/dexscreener';
import { erc20Balance, erc20Meta, nativeBalance } from '@/lib/chains/evm-trade';
import { EVM } from '@/lib/chains/balances';

/** What this user's wallet on that network holds of one coin, plus its own coin (for the network fee). */
export const GET = route<{ chain: string; address: string }>({ ratePerSec: 5, name: 'evm-balance' }, async ({ user, params }) => {
  const { chain, address } = params;
  if (!isEvmTradeChain(chain) || !EVM_ADDRESS.test(address)) throw new ZyvaError('TOKEN_NOT_FOUND', 'We could not find that coin.', 404);
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id=$2 AND type='embedded'`, [user.id, chain]);
  if (!w) throw new ZyvaError('WALLET_NOT_READY', 'Your wallet for this network is not ready yet. Open Wallet and try again in a moment.', 409);
  const [meta, token, native] = await Promise.all([erc20Meta(chain, address), erc20Balance(chain, address, w.address), nativeBalance(chain, w.address)]);
  return json({ wallet: w.address, decimals: meta.decimals, symbol: meta.symbol, tokenRaw: token.toString(), nativeRaw: native.toString(), nativeSymbol: EVM[chain].native });
});

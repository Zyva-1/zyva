import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { CHAINS, COINS, isMint } from '@/lib/wallet/assets';
import { SUPPORTED_BALANCE_CHAINS } from '@/lib/chains/balances';
import { coinNetworks } from '@/lib/wallet/catalog';
import { ZyvaError } from '@/types';

/**
 * Deposit address for any coin or token on any listed network.
 * - Solana: your embedded Solana wallet. Works for SOL, USDC, USDT and ANY SPL token (pass a mint address as `asset`).
 * - Other networks: returns the user's wallet on that chain if one exists; otherwise `comingSoon: true`
 *   (nothing is invented, and no address is shown that we cannot watch for deposits).
 */
export const GET = route({}, async ({ req, user }) => {
  const raw = req.nextUrl.searchParams.get('asset') ?? '';
  const chain = (req.nextUrl.searchParams.get('chain') ?? 'solana').toLowerCase();
  const asset = isMint(raw) ? raw : raw.toUpperCase();
  let coin = COINS.find((c) => c.symbol === asset);
  const cgId = req.nextUrl.searchParams.get('cg');
  if (!coin && cgId && !isMint(raw)) {
    const c = await coinNetworks(cgId).catch(() => null);
    if (!c || !c.networks.length) throw new ZyvaError('UNSUPPORTED_ASSET', 'This coin is not available on a network Zyva supports yet', 422);
    coin = { symbol: c.symbol, name: c.name, networks: c.networks.map((n) => n.chain) };
  }
  if (!coin && !isMint(raw)) throw new ZyvaError('UNSUPPORTED_ASSET', 'Unsupported asset', 422);
  if (!(chain in CHAINS)) throw new ZyvaError('UNSUPPORTED_NETWORK', 'Unknown network', 422);
  if (coin && !coin.networks.includes(chain)) throw new ZyvaError('UNSUPPORTED_NETWORK', `${asset} is not available on ${CHAINS[chain].label}`, 422);
  if (!coin && chain !== 'solana') throw new ZyvaError('UNSUPPORTED_NETWORK', 'Token addresses are Solana only', 422);
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id=$2 AND type='embedded'`, [user.id, chain]);
  const label = CHAINS[chain].label;
  if (!w) {
    if (chain === 'solana') throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
    return json({ asset, chain, network: label, address: null, comingSoon: true, availableNetworks: coin?.networks ?? ['solana'] });
  }
  return json({
    asset, chain, network: label, address: w.address, comingSoon: false, minDeposit: null,
    warning: `Only send ${coin?.symbol ?? 'this token'} on the ${label} network to this address. Sending anything else, or using another network, may result in permanent loss of funds.`,
    // Only Solana balances are read and shown inside Zyva so far. Coins sent to an EVM address do arrive in the user's own wallet.
    note: chain === 'solana' ? null : SUPPORTED_BALANCE_CHAINS.includes(chain)
      ? 'Funds sent here show up in your balance shortly after they confirm on this network. Coins not on our list yet are still safe in your wallet.'
      : 'Funds sent here reach your own wallet on-chain. Showing this network’s balance inside Zyva is coming soon.',
    availableNetworks: coin?.networks ?? ['solana'],
  });
});

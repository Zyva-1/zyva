import { EVM_EXPLORER } from '@/lib/chains/evm';

const OTHER: Record<string, string> = {
  solana: 'https://solscan.io/tx/', bitcoin: 'https://mempool.space/tx/', litecoin: 'https://litecoinspace.org/tx/', dogecoin: 'https://dogechain.info/tx/',
  tron: 'https://tronscan.org/#/transaction/', xrp: 'https://livenet.xrpl.org/transactions/', sui: 'https://suivision.xyz/txblock/', aptos: 'https://explorer.aptoslabs.com/txn/',
  ton: 'https://tonviewer.com/transaction/', cardano: 'https://cardanoscan.io/transaction/',
};
export const explorerFor = (chain: string, hash: string) => (EVM_EXPLORER[chain] ?? OTHER[chain] ?? OTHER.solana) + hash;

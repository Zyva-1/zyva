import { EVM } from '@/lib/chains/balances';
import { evmReceiptStatus } from '@/lib/chains/evm';
import { adapterFor } from '@/lib/chains/send';

export async function chainTxStatus(chain: string, hash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  if (chain in EVM) return evmReceiptStatus(chain, hash);
  return adapterFor(chain).status(hash);
}

import { PublicKey } from '@solana/web3.js';
import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { env } from '@/lib/env';
import { connection } from '@/lib/solana/connection';
import { USDC_MINT } from '@/lib/solana/constants';

/** What the platform fee wallet holds on-chain right now (this is where trading fees land). */
export const GET = adminRoute('support', async () => {
  const address = env.feeAccount;
  if (!address) return json({ configured: false });
  try {
    const owner = new PublicKey(address);
    const conn = connection();
    const [lamports, tokens] = await Promise.all([
      conn.getBalance(owner),
      conn.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(USDC_MINT) }),
    ]);
    const usdc = tokens.value.reduce((a, t: any) => a + Number(t.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
    return json({ configured: true, address, sol: Number(lamports) / 1e9, usdc });
  } catch (e: any) {
    return json({ configured: true, address, error: 'Could not read the fee wallet right now' });
  }
});

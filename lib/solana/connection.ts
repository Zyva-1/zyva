import { Connection } from '@solana/web3.js';
import { env } from '@/lib/env';

const g = globalThis as unknown as { __conn?: Connection };
export function connection(): Connection {
  if (!g.__conn) g.__conn = new Connection(env.solanaRpcUrl, { commitment: 'confirmed' });
  return g.__conn;
}

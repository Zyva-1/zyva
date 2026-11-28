import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import { env } from '@/lib/env';
import { ZyvaError } from '@/types';

/**
 * Jupiter Swap API client. We use /quote and /swap-instructions so we can add our own fee leg
 * (exactly the tier fee we quoted) into the same atomic transaction.
 * Base URL is configurable (JUPITER_API_URL); optionally set JUPITER_API_KEY for the keyed endpoint.
 */
export interface JupiterQuote {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: unknown[];
  [k: string]: unknown;
}

interface RawIx {
  programId: string;
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string;
}

export interface JupiterSwapIxs {
  computeBudgetInstructions: RawIx[];
  setupInstructions: RawIx[];
  swapInstruction: RawIx;
  cleanupInstruction?: RawIx | null;
  addressLookupTableAddresses: string[];
}

function headers() {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (process.env.JUPITER_API_KEY) h['x-api-key'] = process.env.JUPITER_API_KEY;
  return h;
}

/** Network failure (DNS, timeout, offline): a clear 503 instead of an unhandled crash. */
function unreachable(e: any): never {
  console.error('[jupiter] unreachable:', e?.cause?.code ?? e?.name ?? e?.message);
  throw new ZyvaError('ROUTER_UNAVAILABLE', 'Swap router unreachable, try again in a moment', 503);
}

function base() {
  return env.jupiterUrl.replace(/\/$/, '');
}

export async function getQuote(p: {
  inputMint: string;
  outputMint: string;
  amount: bigint;
  slippageBps: number;
}): Promise<JupiterQuote> {
  const u = new URL(`${base()}/quote`);
  u.searchParams.set('inputMint', p.inputMint);
  u.searchParams.set('outputMint', p.outputMint);
  u.searchParams.set('amount', p.amount.toString());
  u.searchParams.set('slippageBps', String(p.slippageBps));
  u.searchParams.set('swapMode', 'ExactIn');
  const res = await fetch(u, { headers: headers(), signal: AbortSignal.timeout(4000) }).catch(unreachable);
  if (!res.ok) {
    const t = await res.text();
    if (res.status === 400 || /no route|COULD_NOT_FIND_ANY_ROUTE|TOKEN_NOT_TRADABLE/i.test(t)) {
      throw new ZyvaError('NO_ROUTE', 'No route found for this token and size', 422);
    }
    throw new ZyvaError('ROUTER_UNAVAILABLE', 'Swap router unavailable, try again', 503);
  }
  return (await res.json()) as JupiterQuote;
}

const toIx = (r: RawIx) =>
  new TransactionInstruction({
    programId: new PublicKey(r.programId),
    keys: r.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(r.data, 'base64'),
  });

export interface SwapInstructions {
  computeBudget: TransactionInstruction[];
  setup: TransactionInstruction[];
  swap: TransactionInstruction;
  cleanup: TransactionInstruction | null;
  lookupTables: string[];
}

export async function getSwapInstructions(p: {
  quote: JupiterQuote;
  userPublicKey: string;
  maxPriorityLamports: number;
  priorityLevel?: 'medium' | 'high' | 'veryHigh';
}): Promise<SwapInstructions> {
  const res = await fetch(`${base()}/swap-instructions`, {
    method: 'POST',
    headers: headers(),
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      quoteResponse: p.quote,
      userPublicKey: p.userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: p.maxPriorityLamports, priorityLevel: p.priorityLevel ?? 'high' } },
    }),
  }).catch(unreachable);
  if (!res.ok) throw new ZyvaError('ROUTER_UNAVAILABLE', 'Could not build swap, try again', 503);
  const j = (await res.json()) as JupiterSwapIxs;
  return {
    computeBudget: (j.computeBudgetInstructions ?? []).map(toIx),
    setup: (j.setupInstructions ?? []).map(toIx),
    swap: toIx(j.swapInstruction),
    cleanup: j.cleanupInstruction ? toIx(j.cleanupInstruction) : null,
    lookupTables: j.addressLookupTableAddresses ?? [],
  };
}

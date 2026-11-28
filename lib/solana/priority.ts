import { connection } from '@/lib/solana/connection';

export type PriorityLevel = 'medium' | 'high' | 'veryHigh';
export interface PriorityPlan { level: PriorityLevel; maxLamports: number }

const FLOOR = () => Number(process.env.PRIORITY_FEE_FLOOR_LAMPORTS ?? 20_000);
const ASSUMED_CU = 300_000;

/** Pure: pick a priority level and lamport ceiling from recent per-CU fees (micro-lamports). `cap` is the hard ceiling the user is ever charged. */
export function planPriority(recentMicroPerCu: number[], cap: number, floor = FLOOR()): PriorityPlan {
  const xs = recentMicroPerCu.filter((n) => n > 0).sort((a, b) => a - b);
  if (xs.length < 5) return { level: 'high', maxLamports: cap };
  const at = (p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
  const p75 = at(0.75), p95 = at(0.95);
  // congested network: pay for the top tier; quiet network: stay cheap but still ahead of the median
  const level: PriorityLevel = p75 > 100_000 ? 'veryHigh' : p75 > 5_000 ? 'high' : 'medium';
  const wanted = Math.ceil((p95 * ASSUMED_CU) / 1_000_000);
  return { level, maxLamports: Math.max(floor, Math.min(cap, wanted)) };
}

let cache: { at: number; xs: number[] } | null = null;

/** Live plan from the RPC's recent prioritization fees (cached 5s). Never throws: falls back to the capped 'high' default. */
export async function currentPriority(cap: number): Promise<PriorityPlan> {
  try {
    if (!cache || Date.now() - cache.at > 5_000) {
      const r = await connection().getRecentPrioritizationFees();
      cache = { at: Date.now(), xs: r.map((x) => Number(x.prioritizationFee)) };
    }
    return planPriority(cache!.xs, cap);
  } catch {
    return { level: 'high', maxLamports: cap };
  }
}

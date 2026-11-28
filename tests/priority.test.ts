import { describe, it, expect } from 'vitest';
import { planPriority } from '@/lib/solana/priority';

describe('planPriority', () => {
  const cap = 1_000_000;
  it('falls back to capped high with too little data', () => expect(planPriority([1, 2], cap)).toEqual({ level: 'high', maxLamports: cap }));
  it('quiet network stays cheap', () => {
    const p = planPriority(Array(20).fill(1000), cap, 20_000);
    expect(p.level).toBe('medium'); expect(p.maxLamports).toBe(20_000);
  });
  it('congested network escalates to veryHigh', () => {
    const p = planPriority(Array(20).fill(500_000), cap, 20_000);
    expect(p.level).toBe('veryHigh'); expect(p.maxLamports).toBe(150_000);
  });
  it('never exceeds the cap', () => expect(planPriority(Array(20).fill(50_000_000), cap).maxLamports).toBe(cap));
});

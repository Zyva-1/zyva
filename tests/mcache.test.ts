import { describe, it, expect, vi } from 'vitest';
import { memo } from '@/lib/mcache';

describe('memo (stale while revalidate)', () => {
  it('answers instantly from the old value while refreshing in the background', async () => {
    vi.useFakeTimers();
    let n = 0;
    const slow = () => new Promise<number>((r) => setTimeout(() => r(++n), 800));   // an outside service taking 800 ms
    const first = memo('k1', 1000, slow, 60_000);
    await vi.advanceTimersByTimeAsync(800);
    expect(await first).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);                       // now older than ttl, still inside the stale window
    const t0 = Date.now();
    expect(await memo('k1', 1000, slow, 60_000)).toBe(1);          // instant, old value
    expect(Date.now() - t0).toBe(0);
    await vi.advanceTimersByTimeAsync(800);                        // the background refresh finishes
    expect(await memo('k1', 1000, slow, 60_000)).toBe(2);          // fresh value, still instant
    vi.useRealTimers();
  });
  it('shares one in-flight request and does not keep failures', async () => {
    let calls = 0;
    const bad = () => { calls++; return Promise.reject(new Error('down')); };
    await Promise.allSettled([memo('k2', 1000, bad), memo('k2', 1000, bad)]);
    expect(calls).toBe(1);
    await expect(memo('k2', 1000, async () => 5)).resolves.toBe(5);
  });
});

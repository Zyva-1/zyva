import { describe, expect, it } from 'vitest';
import { scoreRisk, type RiskInputs } from '@/lib/safety/risk';

const clean: RiskInputs = { mintAuthority: false, freezeAuthority: false, topHolderPct: 5, rugcheckScore: 5, rugged: false, sellRoute: true, goplusHoneypot: false, liquidityUsd: 500_000 };

describe('risk scoring', () => {
  it('clean token is low', () => expect(scoreRisk(clean).level).toBe('low'));
  it('rugged / honeypot are hard blocked', () => {
    expect(scoreRisk({ ...clean, rugged: true }).level).toBe('blocked');
    expect(scoreRisk({ ...clean, goplusHoneypot: true }).level).toBe('blocked');
  });
  it('no sell route with real liquidity is blocked, but not on dust pools', () => {
    expect(scoreRisk({ ...clean, sellRoute: false }).level).toBe('blocked');
    expect(scoreRisk({ ...clean, sellRoute: false, liquidityUsd: 100 }).level).not.toBe('blocked');
  });
  it('active authorities raise the badge', () => {
    expect(scoreRisk({ ...clean, mintAuthority: true }).level).toBe('medium');
    expect(scoreRisk({ ...clean, mintAuthority: true, freezeAuthority: true, liquidityUsd: 5000 }).level).toBe('high');
  });
  it('unknown signals are not treated as safe', () => {
    expect(scoreRisk({ ...clean, sellRoute: null }).reasons).toContain('Sell route not verified');
  });
});

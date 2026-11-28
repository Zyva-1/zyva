import { describe, expect, it } from 'vitest';
import { effectiveDatabaseUrl } from '@/lib/db';

const direct = 'postgresql://u:p@ep-dry-mud-bd28nvm1.c-8.us-east-2.aws.neon.tech/neondb?sslmode=require';
describe('Neon pooled address', () => {
  it('adds -pooler for the website', () => {
    expect(effectiveDatabaseUrl(direct, false)).toBe('postgresql://u:p@ep-dry-mud-bd28nvm1-pooler.c-8.us-east-2.aws.neon.tech/neondb?sslmode=require');
  });
  it('leaves an already pooled address, the worker, and other hosts alone', () => {
    const pooled = direct.replace('bd28nvm1.', 'bd28nvm1-pooler.');
    expect(effectiveDatabaseUrl(pooled, false)).toBe(pooled);
    expect(effectiveDatabaseUrl(direct, true)).toBe(direct);
    expect(effectiveDatabaseUrl('postgresql://u:p@localhost:5432/zyva', false)).toBe('postgresql://u:p@localhost:5432/zyva');
  });
});

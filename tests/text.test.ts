import { describe, it, expect } from 'vitest';
import { decodeEntities } from '@/lib/text';
describe('decodeEntities', () => {
  it('turns HTML codes into text', () => {
    expect(decodeEntities('Jason &amp; Lucy')).toBe('Jason & Lucy');
    expect(decodeEntities('A &lt;b&gt; &quot;x&quot; &#39;y&#39;')).toBe('A <b> "x" \'y\'');
    expect(decodeEntities('plain')).toBe('plain');
    expect(decodeEntities('&#128512;')).toBe('😀');
  });
});

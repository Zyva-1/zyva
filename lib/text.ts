/** Some data sources send names with HTML codes in them ("Jason &amp; Lucy"). This turns them back into plain text. React escapes text itself, so this is safe to show. */
export function decodeEntities(s: string): string {
  return String(s ?? '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => { const c = Number(n); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : ''; })
    .replace(/&amp;/g, '&');
}

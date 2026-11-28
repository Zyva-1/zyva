import crypto from 'node:crypto';
import { env } from '@/lib/env';

/** AES-256-GCM for the trading key. PERPS_KEY_SECRET is any long random string; we stretch it with scrypt. */
function key(): Buffer {
  const s = env.perpsKeySecret;
  if (s.length < 24) throw new Error('PERPS_KEY_SECRET must be a long random string (run: npm run perps:secret)');
  return crypto.scryptSync(s, 'zyva-perps-agent-v1', 32);
}
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString('base64')).join('.');
}
export function decryptSecret(blob: string): string {
  const [iv, tag, ct] = blob.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

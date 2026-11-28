import { readFileSync } from 'node:fs';
import { join } from 'node:path';

process.env.ZYVA_PROCESS = 'worker'; // the worker needs the direct database address (LISTEN/NOTIFY does not work through the pooler)

// The website (Next.js) reads .env.local by itself; this separate program does not, so load it here (silently), same as `npm run migrate`.
for (const f of ['.env.local', '.env']) {
  try {
    for (const line of readFileSync(join(process.cwd(), f), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch { /* file not there: fine, real environment variables are used (e.g. on a server) */ }
}

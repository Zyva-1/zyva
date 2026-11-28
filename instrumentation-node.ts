/** Server start-up work. Node.js only (imported from instrumentation.ts behind a runtime check), so the database and Redis libraries never get bundled for the edge. */
export async function registerNode() {
  (await import('./lib/monitor')).initMonitor('web');
  // Open the database and Redis connections now, at start-up, so the first visitor does not wait 2+ seconds for them.
  // Never blocks start-up and never throws: if they are unreachable the app still starts and retries on the first request.
  void (async () => {
    try { const { pool } = await import('./lib/db'); await pool().query('SELECT 1'); } catch { /* retried on first use */ }
    try { const { kv } = await import('./lib/redis'); await kv().get('warmup'); } catch { /* retried on first use */ }
  })();
}

export async function captureNode(err: unknown, request: { path: string; method: string }) {
  (await import('./lib/monitor')).captureError(err, { path: request.path, method: request.method });
}

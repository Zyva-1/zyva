import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Integration test: needs a migrated Postgres (migration 021). Skipped unless DATABASE_URL is set.
const run = process.env.DATABASE_URL ? describe : describe.skip;

run('transaction PIN', () => {
  let query: any, pool: any, pin: typeof import('@/lib/auth/pin');
  const tag = Date.now().toString(36);
  const mk = async (label: string) => (await query(
    `INSERT INTO users (handle,email,privy_did,referral_code) VALUES ($1,$2,$3,$4) RETURNING id`,
    [`pin_${label}_${tag}`, `pin${label}${tag}@x.io`, `did:pin${label}${tag}`, `pn${label}${tag}`.slice(0, 12)]))[0].id as string;
  const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e: any) => e.code as string);

  beforeAll(async () => { ({ query, pool } = await import('@/lib/db')); pin = await import('@/lib/auth/pin'); });
  afterAll(async () => { await query(`DELETE FROM users WHERE handle LIKE $1`, [`pin\\_%\\_${tag}`]).catch(() => undefined); await pool().end(); });

  it('rejects PINs that are not 4 digits or are too easy', () => {
    for (const bad of ['123', '12345', 'abcd', '1234', '4321', '0000', '7777', '0123', '']) expect(pin.pinProblem(bad), bad).toBeTruthy();
    for (const good of ['2580', '1357', '9041']) expect(pin.pinProblem(good), good).toBeNull();
  });

  it('stores only a hash, and only one PIN per user', async () => {
    const u = await mk('a');
    expect((await pin.pinStatus(u)).set).toBe(false);
    await pin.setPin(u, '2580');
    expect((await pin.pinStatus(u)).set).toBe(true);
    const row = (await query('SELECT hash, salt FROM user_pins WHERE user_id=$1', [u]))[0];
    expect(JSON.stringify(row)).not.toContain('2580');
    expect(await code(pin.setPin(u, '1357'))).toBe('PIN_EXISTS');
    await expect(pin.setPin(await mk('weak'), '1111')).rejects.toMatchObject({ code: 'PIN_INVALID' });
  });

  it('accepts the right PIN, counts wrong ones and locks after 5', async () => {
    const u = await mk('b');
    await pin.setPin(u, '2580');
    await expect(pin.verifyPin(u, '2580')).resolves.toBeUndefined();
    await expect(pin.verifyPin(u, '1111')).rejects.toMatchObject({ code: 'PIN_WRONG', message: expect.stringContaining('4 tries left') });
    await pin.verifyPin(u, '2580');                                                           // a correct entry clears the count
    for (let i = 0; i < 4; i++) expect(await code(pin.verifyPin(u, '9999'))).toBe('PIN_WRONG');
    expect(await code(pin.verifyPin(u, '9999'))).toBe('PIN_LOCKED');                          // 5th miss locks
    expect(await code(pin.verifyPin(u, '2580'))).toBe('PIN_LOCKED');                          // even the right PIN is refused while locked
    expect((await pin.pinStatus(u)).lockedUntil).toBeTruthy();
    const note = await query(`SELECT 1 FROM notifications WHERE user_id=$1`, [u]);
    expect(note.length).toBeGreaterThan(0);                                                   // the owner is told
    await query(`UPDATE user_pins SET locked_until = now() - interval '1 second' WHERE user_id=$1`, [u]);
    await expect(pin.verifyPin(u, '2580')).resolves.toBeUndefined();                          // lock expires
  });

  it('needs a PIN to exist before verifying', async () => {
    expect(await code(pin.verifyPin(await mk('c'), '2580'))).toBe('PIN_NOT_SET');
  });

  it('changes the PIN only with the current one, and reset replaces it', async () => {
    const u = await mk('d');
    await pin.setPin(u, '2580');
    expect(await code(pin.changePin(u, '1357', '9041'))).toBe('PIN_WRONG');
    expect(await code(pin.changePin(u, '2580', '1111'))).toBe('PIN_INVALID');
    await pin.changePin(u, '2580', '9041');
    expect(await code(pin.verifyPin(u, '2580'))).toBe('PIN_WRONG');
    await pin.verifyPin(u, '9041');
    await pin.resetPin(u, '1357');
    await pin.verifyPin(u, '1357');
  });

  it('a correct PIN opens exactly one step-up window', async () => {
    const u = await mk('e');
    expect(await pin.pinWindowOpen(u)).toBe(false);
    await pin.openPinWindow(u);
    expect(await pin.pinWindowOpen(u)).toBe(true);
    await pin.closePinWindow(u);
    expect(await pin.pinWindowOpen(u)).toBe(false);
  });
});

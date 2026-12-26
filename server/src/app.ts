import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { appleClient, type AppleConfig } from './apple.ts';
import { checkPassword, hashPassword, sha256, sixDigits, token } from './crypto.ts';
import { tx, type Db, type Queryable } from './db.ts';
import { isDay } from './feed.ts';
import type { Mailer } from './mail.ts';
import { privacyPage } from './privacy.ts';
import { applyOps, MAX_OPS, parseOp, readState } from './sync.ts';

export type Config = {
  db: Db; publicUrl: string; appRedirects: string[]; supportEmail: string; mail: Mailer | null; syncFeed: () => Promise<void>;
  google: { clientId: string; clientSecret: string; authUrl: string; tokenUrl: string; jwksUrl: string } | null;
  apple: AppleConfig | null;
  clientIpHeader: string; // set only to a header the host overwrites. Empty means the connection's own address.
};
type User = { id: string; email: string; name: string | null; email_verified_at: Date | null; activity: boolean };
type Env = { Bindings: { incoming?: { socket?: { remoteAddress?: string } } }; Variables: { user: User; session: string } };

const SESSION_DAYS = 90;
const fail = (status: 400 | 401 | 404 | 409 | 413 | 429 | 502 | 503, code: string, message: string): never => {
  throw new HTTPException(status, { message, cause: code });
};
const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, emailVerified: !!u.email_verified_at, activity: u.activity });
const USER = 'users.id, users.email, users.name, users.email_verified_at, users.activity';

function emailOf(v: unknown): string {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (e.length > 254 || !/^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/.test(e)) fail(400, 'bad_email', 'Enter a valid email address.');
  return e;
}
function newPassword(v: unknown): string {
  if (typeof v !== 'string' || v.length < 8) fail(400, 'weak_password', 'Use at least 8 characters for your password.');
  if ((v as string).length > 200) fail(400, 'weak_password', 'Use at most 200 characters for your password.');
  return v as string;
}
const nameOf = (v: unknown) => (typeof v === 'string' ? v.replaceAll('\0', '').trim().slice(0, 80).toWellFormed() || null : null);

// "airadar://" allows any path on that scheme. "exp://host:8081" also has to match the host.
export function redirectAllowed(uri: string, allowed: string[]): boolean {
  let u: URL;
  try { u = new URL(uri); } catch { return false; }
  return allowed.some(a => {
    const m = /^([a-z][a-z0-9+.-]*:)\/\/([^/]*)/i.exec(a.trim());
    if (!m || m[1].toLowerCase() !== u.protocol) return false;
    return m[2] ? m[2].toLowerCase() === u.host : !/^https?:$/.test(u.protocol);
  });
}

// Database and network errors can quote what they were given, such as a saved title or an email address.
// Log the error's code, or its type and the line it came from, never its message.
const why = (e: any): string => String(e?.code ?? `${e?.name ?? 'Error'}${String(e?.stack ?? '').split('\n').filter(l => /^\s+at /.test(l)).slice(0, 2).map(l => ` ${l.trim()}`).join('')}`);

export function createApp(cfg: Config) {
  const { db } = cfg;
  const app = new Hono<Env>();
  const jwks = cfg.google && createRemoteJWKSet(new URL(cfg.google.jwksUrl));
  const apple = cfg.apple && appleClient(cfg.apple);
  const callbackUrl = `${cfg.publicUrl}/v1/auth/google/callback`;

  app.use(cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'DELETE'] }));
  app.use(bodyLimit({ maxSize: 512 * 1024, onError: () => fail(413, 'too_large', 'That request is too large.') }));
  app.use('/v1/auth/*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); });
  app.use('/v1/me/*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); });

  app.onError((e, c) => {
    if (e instanceof HTTPException) return c.json({ error: typeof e.cause === 'string' ? e.cause : 'bad_request', message: e.message || 'Bad request' }, e.status);
    console.error(`${c.req.method} ${c.req.path} failed:`, why(e));
    return c.json({ error: 'server_error', message: 'Something went wrong on our side. Please try again.' }, 500);
  });
  app.notFound(c => c.json({ error: 'not_found', message: 'Not found' }, 404));

  const body = async (c: Context): Promise<Record<string, unknown>> => {
    const b = await c.req.json().catch(e => { if (e instanceof HTTPException) throw e; return null; });
    if (!b || typeof b !== 'object' || Array.isArray(b)) return fail(400, 'bad_request', 'Expected a JSON object.');
    return b as Record<string, unknown>;
  };
  const clientIp = (c: Context) => (cfg.clientIpHeader && c.req.header(cfg.clientIpHeader)?.split(',')[0].trim()) || c.env?.incoming?.socket?.remoteAddress || 'direct';

  async function limit(key: string, max: number, minutes: number) {
    const r = await db.query(
      `INSERT INTO rate_limits (key, hits, resets_at) VALUES ($1, 1, now() + $2::INT * INTERVAL '1 minute')
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN rate_limits.resets_at < now() THEN 1 ELSE rate_limits.hits + 1 END,
         resets_at = CASE WHEN rate_limits.resets_at < now() THEN excluded.resets_at ELSE rate_limits.resets_at END
       RETURNING hits`, [sha256(key), minutes]);
    if (r.rows[0].hits > max) fail(429, 'slow_down', `Too many tries. Wait ${minutes} minutes and try again.`);
  }

  async function startSession(q: Queryable, user: User) {
    const t = token();
    await q.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + $3::INT * INTERVAL '1 day')`, [sha256(t), user.id, SESSION_DAYS]);
    return { token: t, user: publicUser(user) };
  }

  async function sendCode(user: User, purpose: 'verify' | 'reset') {
    if (!cfg.mail) fail(503, 'mail_off', "Email codes aren't set up yet.");
    const code = sixDigits();
    await db.query(
      `INSERT INTO email_codes (user_id, purpose, code_hash, expires_at) VALUES ($1, $2, $3, now() + INTERVAL '15 minutes')
       ON CONFLICT (user_id, purpose) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`,
      [user.id, purpose, sha256(user.id + code)]);
    const what = purpose === 'verify' ? 'confirm your email address' : 'reset your password';
    await cfg.mail!(user.email, `${code} is your AI Radar code`, `Enter ${code} in AI Radar to ${what}.\n\nThe code works for 15 minutes. If you didn't ask for it, you can ignore this email.`);
  }

  async function useCode(userId: string, purpose: string, code: unknown) {
    const bad = () => fail(400, 'bad_code', "That code isn't right or has expired. Ask for a new one.");
    // Counting the attempt in the same statement that reads the hash stops parallel guesses getting extra tries.
    const r = await db.query(
      'UPDATE email_codes SET attempts = attempts + 1 WHERE user_id = $1 AND purpose = $2 AND expires_at > now() AND attempts < 5 RETURNING code_hash', [userId, purpose]);
    if (!r.rowCount || typeof code !== 'string' || r.rows[0].code_hash !== sha256(userId + code.trim())) bad();
    const used = await db.query('DELETE FROM email_codes WHERE user_id = $1 AND purpose = $2 AND code_hash = $3', [userId, purpose, r.rows[0].code_hash]);
    if (!used.rowCount) bad();
  }

  app.get('/', c => c.text('AI Radar server'));
  // Checks the database too. Hosts should poll / instead, so health checks don't use up database quota.
  app.get('/healthz', async c => { await db.query('SELECT 1'); return c.json({ ok: true }); });
  app.get('/privacy', c => c.html(privacyPage(cfg.supportEmail)));
  app.get('/v1/config', c => c.json({ google: !!cfg.google, apple: !!apple, emailCodes: !!cfg.mail }));

  // ---- History: public, like the feed itself ----
  app.get('/v1/days', async c => {
    await cfg.syncFeed();
    const before = c.req.query('before');
    if (before !== undefined && !isDay(before)) fail(400, 'bad_day', 'Use a date like 2026-12-25.');
    const r = await db.query('SELECT day AS date, headline FROM feed_days WHERE ($1::DATE IS NULL OR day < $1::DATE) ORDER BY day DESC LIMIT 60', [before ?? null]);
    return c.json({ days: r.rows });
  });
  app.get('/v1/days/:day', async c => {
    const day = c.req.param('day');
    if (!isDay(day)) fail(400, 'bad_day', 'Use a date like 2026-12-25.');
    const r = await db.query('SELECT doc FROM feed_days WHERE day = $1', [day]);
    if (!r.rowCount) fail(404, 'no_day', 'There is no briefing for that day.');
    return c.json(r.rows[0].doc);
  });

  // ---- Accounts ----
  app.post('/v1/auth/register', async c => {
    const b = await body(c);
    const email = emailOf(b.email); const pw = newPassword(b.password);
    await limit(`register:${clientIp(c)}`, 20, 60);
    const hash = await hashPassword(pw);
    const out = await tx(db, async q => {
      const r = await q.query<User>(`INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING ${USER}`, [email, nameOf(b.name), hash]);
      if (!r.rowCount) fail(409, 'email_taken', 'That email already has an account. Sign in instead.');
      return { user: r.rows[0], reply: await startSession(q, r.rows[0]) };
    });
    // The account is usable either way. The app offers to send the code again.
    if (cfg.mail) await sendCode(out.user, 'verify').catch(e => console.error('verify email failed:', why(e)));
    return c.json(out.reply, 201);
  });

  app.post('/v1/auth/login', async c => {
    const b = await body(c);
    const email = emailOf(b.email);
    await limit(`login:${clientIp(c)}`, 100, 15);
    await limit(`login:${email}`, 10, 15);
    const r = await db.query(`SELECT ${USER}, password_hash FROM users WHERE email = $1`, [email]);
    const pw = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
    if (!(await checkPassword(pw, r.rows[0]?.password_hash))) fail(401, 'bad_login', 'That email and password don\'t match.');
    await db.query('DELETE FROM rate_limits WHERE key = $1', [sha256(`login:${email}`)]);
    return c.json(await startSession(db, r.rows[0]));
  });

  // Always answers the same way, so it can't be used to find out who has an account.
  app.post('/v1/auth/forgot', async c => {
    const email = emailOf((await body(c)).email);
    if (!cfg.mail) fail(503, 'mail_off', "Password reset by email isn't set up yet.");
    await limit(`forgot:${clientIp(c)}`, 20, 60);
    await limit(`forgot:${email}`, 5, 60);
    const r = await db.query<User>(`SELECT ${USER} FROM users WHERE email = $1`, [email]);
    if (r.rowCount) sendCode(r.rows[0], 'reset').catch(e => console.error('reset email failed:', why(e)));
    return c.json({ ok: true });
  });

  app.post('/v1/auth/reset', async c => {
    const b = await body(c);
    const email = emailOf(b.email); const pw = newPassword(b.password);
    await limit(`reset:${email}`, 10, 15);
    const r = await db.query<User>(`SELECT ${USER} FROM users WHERE email = $1`, [email]);
    await useCode(r.rows[0]?.id ?? '00000000-0000-0000-0000-000000000000', 'reset', b.code);
    const hash = await hashPassword(pw);
    return c.json(await tx(db, async q => {
      const u = await q.query<User>(`UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1 RETURNING ${USER}`, [r.rows[0].id, hash]);
      await q.query('DELETE FROM sessions WHERE user_id = $1', [r.rows[0].id]);
      await q.query('DELETE FROM rate_limits WHERE key = $1', [sha256(`login:${email}`)]);
      return startSession(q, u.rows[0]);
    }));
  });

  // ---- Google: the phone opens /start in a browser, and gets back a one-time code only it can redeem ----
  app.get('/v1/auth/google/start', async c => {
    const g = cfg.google ?? fail(503, 'google_off', "Google sign-in isn't set up yet.");
    const redirect = c.req.query('redirect') ?? ''; const challenge = c.req.query('challenge') ?? '';
    if (!redirectAllowed(redirect, cfg.appRedirects)) fail(400, 'bad_redirect', 'This app address is not allowed to sign in.');
    if (!/^[\w-]{43}$/.test(challenge)) fail(400, 'bad_challenge', 'Missing sign-in challenge.');
    await limit(`google:${clientIp(c)}`, 60, 15);
    const state = token();
    await db.query(`INSERT INTO auth_flows (id_hash, redirect_uri, challenge, expires_at) VALUES ($1, $2, $3, now() + INTERVAL '10 minutes')`, [sha256(state), redirect, challenge]);
    const u = new URL(g.authUrl);
    u.search = new URLSearchParams({ client_id: g.clientId, redirect_uri: callbackUrl, response_type: 'code', scope: 'openid email profile', state, nonce: sha256(state), prompt: 'select_account' }).toString();
    return c.redirect(u.href);
  });

  app.get('/v1/auth/google/callback', async c => {
    const g = cfg.google ?? fail(503, 'google_off', "Google sign-in isn't set up yet.");
    const state = c.req.query('state') ?? '';
    const flow = (await db.query('DELETE FROM auth_flows WHERE id_hash = $1 AND redirect_uri <> \'apple\' AND user_id IS NULL AND expires_at > now() RETURNING redirect_uri, challenge', [sha256(state)])).rows[0];
    if (!flow) return c.text('This sign-in link has expired. Go back to AI Radar and try again.', 400);
    const back = (p: Record<string, string>) => { const u = new URL(flow.redirect_uri); for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v); return c.redirect(u.href); };
    const code = c.req.query('code');
    if (!code) return back({ error: c.req.query('error') === 'access_denied' ? 'cancelled' : 'google_failed' });
    try {
      const res = await fetch(g.tokenUrl, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({ code, client_id: g.clientId, client_secret: g.clientSecret, redirect_uri: callbackUrl, grant_type: 'authorization_code' }),
      });
      if (!res.ok) throw Object.assign(new Error('Google refused'), { code: `HTTP ${res.status}` });
      const { id_token } = await res.json() as { id_token: string };
      const { payload: p } = await jwtVerify(id_token, jwks!, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: g.clientId });
      if (p.nonce !== sha256(state)) throw new Error('Google nonce mismatch');
      if (p.email_verified !== true || !p.sub) return back({ error: 'google_unverified' });
      const user = await outsideUser('google', p.sub, emailOf(p.email), nameOf(p.name));
      const once = token();
      await db.query(`INSERT INTO auth_flows (id_hash, redirect_uri, challenge, user_id, expires_at) VALUES ($1, $2, $3, $4, now() + INTERVAL '5 minutes')`, [sha256(once), flow.redirect_uri, flow.challenge, user.id]);
      return back({ code: once });
    } catch (e: any) {
      console.error('google sign-in failed:', why(e));
      return back({ error: 'google_failed' });
    }
  });

  // The caller has checked that Google or Apple vouches for the email. It's only needed the first time.
  const outsideUser = (provider: 'google' | 'apple', subject: string, email: string | null, name: string | null) => tx(db, async q => {
    const known = await q.query<User>(`SELECT ${USER} FROM identities JOIN users ON users.id = identities.user_id WHERE provider = $1 AND subject = $2`, [provider, subject]);
    if (known.rowCount) return known.rows[0];
    // Checked here, inside the transaction, because the account may have been deleted a moment ago.
    if (!email) return fail(400, 'apple_no_email', "Apple didn't share a confirmed email address. In iOS Settings, open your Apple Account, then Sign in with Apple, remove AI Radar and try again.");
    let user = (await q.query<User>(`SELECT ${USER} FROM users WHERE email = $1`, [email])).rows[0];
    if (user && !user.email_verified_at) {
      // Whoever made this account never proved they own the address, and Google or Apple just proved this person does.
      // Drop the old password and sign-ins so the first person can't share the account.
      // Their agreement to recording isn't this person's either.
      await q.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
      await q.query('DELETE FROM activity_events WHERE user_id = $1', [user.id]);
      user = (await q.query<User>(`UPDATE users SET password_hash = NULL, activity = false, activity_since = NULL, email_verified_at = now(), name = COALESCE($2, name) WHERE id = $1 RETURNING ${USER}`, [user.id, name])).rows[0];
    } else if (!user) {
      user = (await q.query<User>(`INSERT INTO users (email, name, email_verified_at) VALUES ($1, $2, now()) RETURNING ${USER}`, [email, name])).rows[0];
    }
    await q.query(`INSERT INTO identities (provider, subject, user_id) VALUES ($1, $2, $3)`, [provider, subject, user.id]);
    return user;
  });

  app.post('/v1/auth/google/exchange', async c => {
    const b = await body(c);
    if (typeof b.code !== 'string' || typeof b.verifier !== 'string') fail(400, 'bad_request', 'Missing sign-in code.');
    const f = (await db.query('DELETE FROM auth_flows WHERE id_hash = $1 AND user_id IS NOT NULL AND expires_at > now() RETURNING user_id, challenge', [sha256(b.code as string)])).rows[0];
    if (!f || f.challenge !== sha256(b.verifier as string)) fail(400, 'bad_code', 'That sign-in has expired. Please try again.');
    const u = await db.query<User>(`SELECT ${USER} FROM users WHERE id = $1`, [f.user_id]);
    return c.json(await startSession(db, u.rows[0]));
  });

  // ---- Apple: the phone shows Apple's own sheet, then sends what Apple gave it ----
  // The state is single-use and only its hash reaches Apple, so an identity token is worthless without it.
  app.post('/v1/auth/apple/start', async c => {
    if (!apple) fail(503, 'apple_off', "Sign in with Apple isn't set up yet.");
    await limit(`apple:${clientIp(c)}`, 60, 15);
    const state = token();
    await db.query(`INSERT INTO auth_flows (id_hash, redirect_uri, challenge, expires_at) VALUES ($1, 'apple', '', now() + INTERVAL '10 minutes')`, [sha256(state)]);
    return c.json({ state, nonce: sha256(state) });
  });

  app.post('/v1/auth/apple', async c => {
    const a = apple ?? fail(503, 'apple_off', "Sign in with Apple isn't set up yet.");
    const b = await body(c);
    if (typeof b.state !== 'string' || typeof b.identityToken !== 'string' || typeof b.authorizationCode !== 'string') return fail(400, 'bad_request', 'Missing sign-in details.');
    const nonce = sha256(b.state);
    const flow = await db.query(`DELETE FROM auth_flows WHERE id_hash = $1 AND redirect_uri = 'apple' AND expires_at > now()`, [nonce]);
    if (!flow.rowCount) fail(400, 'bad_code', 'That sign-in has expired. Please try again.');
    let who; let sealed;
    try {
      who = await a.verify(b.identityToken, nonce);
      sealed = await a.sealedToken(b.authorizationCode, who.subject);
    } catch (e: any) {
      console.error('apple sign-in failed:', why(e));
      return fail(502, 'apple_failed', "Apple sign-in didn't finish. Please try again.");
    }
    const user = await outsideUser('apple', who.subject, who.email && who.emailVerified ? emailOf(who.email) : null, nameOf(b.name));
    await db.query(`UPDATE identities SET refresh_token = $2 WHERE provider = 'apple' AND subject = $1`, [who.subject, sealed]);
    return c.json(await startSession(db, user));
  });

  // ---- Signed-in only ----
  const signedIn = async (c: Context<Env>, next: () => Promise<void>) => {
    const t = /^Bearer ([\w-]{43})$/.exec(c.req.header('authorization') ?? '')?.[1] ?? fail(401, 'signed_out', 'Please sign in again.');
    const h = sha256(t);
    const r = await db.query(`SELECT ${USER}, sessions.last_used_at < now() - INTERVAL '1 day' AS stale FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = $1 AND expires_at > now()`, [h]);
    if (!r.rowCount) fail(401, 'signed_out', 'Please sign in again.');
    if (r.rows[0].stale) await db.query(`UPDATE sessions SET last_used_at = now(), expires_at = now() + $2::INT * INTERVAL '1 day' WHERE token_hash = $1`, [h, SESSION_DAYS]);
    c.set('user', r.rows[0]); c.set('session', h);
    await next();
  };
  app.use('/v1/me', signedIn);
  app.use('/v1/me/*', signedIn);

  app.get('/v1/me', c => c.json({ user: publicUser(c.get('user')) }));
  app.delete('/v1/me', async c => {
    const id = c.get('user').id;
    const links = await db.query("SELECT subject, refresh_token FROM identities WHERE user_id = $1 AND provider = 'apple' AND refresh_token IS NOT NULL", [id]);
    await db.query('DELETE FROM users WHERE id = $1', [id]);
    // The account is gone whether or not Apple answers, so don't keep the phone waiting long for it.
    const ended = Promise.all(links.rows.map(l => apple?.revoke(l.refresh_token, l.subject).catch(() => apple.revoke(l.refresh_token, l.subject)).catch(e => console.error('apple revoke failed:', why(e)))));
    let t; await Promise.race([ended, new Promise(r => { t = setTimeout(r, 3000); })]); clearTimeout(t);
    return c.json({ ok: true });
  });
  // Recording is opt-in. Turning it off also deletes what was recorded.
  app.post('/v1/me/activity', async c => {
    const { on } = await body(c); const id = c.get('user').id;
    if (typeof on !== 'boolean') return fail(400, 'bad_request', 'Say whether to turn it on or off.');
    await tx(db, async q => {
      await q.query('UPDATE users SET activity_since = CASE WHEN NOT $2 THEN NULL WHEN activity THEN activity_since ELSE now() END, activity = $2 WHERE id = $1', [id, on]);
      if (!on) await q.query('DELETE FROM activity_events WHERE user_id = $1', [id]);
    });
    return c.json({ user: { ...publicUser(c.get('user')), activity: on } });
  });
  app.post('/v1/me/logout', async c => { await db.query('DELETE FROM sessions WHERE token_hash = $1', [c.get('session')]); return c.json({ ok: true }); });

  app.post('/v1/me/verify/send', async c => {
    const u = c.get('user');
    if (u.email_verified_at) return c.json({ ok: true });
    await limit(`verify:${u.id}`, 5, 60);
    await sendCode(u, 'verify');
    return c.json({ ok: true });
  });
  app.post('/v1/me/verify', async c => {
    const u = c.get('user');
    if (!u.email_verified_at) {
      await useCode(u.id, 'verify', (await body(c)).code);
      await db.query('UPDATE users SET email_verified_at = now() WHERE id = $1', [u.id]);
    }
    return c.json({ user: { ...publicUser(u), emailVerified: true } });
  });

  app.get('/v1/me/state', async c => c.json(await readState(db, c.get('user').id)));
  app.post('/v1/me/sync', async c => {
    const { ops } = await body(c);
    if (!Array.isArray(ops) || ops.length > MAX_OPS) return fail(400, 'bad_request', `Send up to ${MAX_OPS} changes at a time.`);
    const good = ops.map(o => parseOp(o)).filter(o => o !== null);
    const id = c.get('user').id;
    await limit(`sync:${id}`, 300, 15);
    await applyOps(db, id, good);
    const u = await db.query<User>(`UPDATE users SET last_seen_at = now() WHERE id = $1 RETURNING ${USER}`, [id]);
    return c.json({ accepted: good.length, skipped: ops.length - good.length, user: publicUser(u.rows[0] ?? c.get('user')), state: await readState(db, id) });
  });

  return app;
}

export async function removeExpired(db: Db) {
  for (const t of ['sessions', 'email_codes', 'auth_flows']) await db.query(`DELETE FROM ${t} WHERE expires_at < now()`);
  await db.query('DELETE FROM rate_limits WHERE resets_at < now()');
  // Activity is kept for a year, and only for people who agreed to it.
  await db.query(`DELETE FROM activity_events WHERE occurred_at < now() - INTERVAL '365 days' OR user_id IN (SELECT id FROM users WHERE NOT activity)`);
}

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { decodeProtectedHeader, exportJWK, exportPKCS8, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { appleFromEnv } from '../src/apple.ts';
import { createApp, redirectAllowed, removeExpired } from '../src/app.ts';
import { connect, tx, type Db } from '../src/db.ts';
import { feedSyncer, isDay, storeFeed } from '../src/feed.ts';
import { migrate } from '../src/migrate.ts';
import { KEEP, parseOp } from '../src/sync.ts';

// Wipes the database it points at, so it refuses anything that isn't local.
const URL_ = process.env.TEST_DATABASE_URL || 'postgresql://root@127.0.0.1:26257/test?sslmode=disable';
if (!['127.0.0.1', 'localhost'].includes(new URL(URL_).hostname)) throw new Error('TEST_DATABASE_URL must be a local database');

const TABLES = ['users', 'identities', 'sessions', 'email_codes', 'auth_flows', 'rate_limits', 'feed_days', 'feed_library', 'bookmarks', 'story_reads', 'tips_tried', 'activity_events'];
const s256 = (s: string) => createHash('sha256').update(s).digest('base64url');
let db: Db; let google: Server; let base = '';
let app: ReturnType<typeof createApp>;
let mails: { to: string; text: string }[] = [];
// What the stand-in Google returns next.
let person = { sub: 'g1', email: 'ann@example.com', email_verified: true, name: 'Ann' };
let nonce = ''; let tokenOverrides: Record<string, unknown> = {}; let signer: 'good' | 'bad' = 'good';
// The stand-in Apple, on the same port.
let teamKey = ''; let appleCalls: { path: string; form: Record<string, string> }[] = []; let appleDown = false;
let appleToken: (claims?: object, key?: 'good' | 'bad') => Promise<string>;

before(async () => {
  db = connect(URL_);
  await migrate(db);
  const good = await generateKeyPair('RS256'); const bad = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(good.publicKey)), kid: 'k', alg: 'RS256' };
  const team = await generateKeyPair('ES256', { extractable: true }); teamKey = await exportPKCS8(team.privateKey);
  appleToken = (claims = {}, key = 'good') => new SignJWT({ iss: 'https://appleid.apple.com', aud: 'app.test', sub: 'a1', email: 'ann@example.com', email_verified: 'true', exp: Math.floor(Date.now() / 1000) + 300, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuedAt().sign((key === 'good' ? good : bad).privateKey);
  google = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/certs') return res.end(JSON.stringify({ keys: [jwk] }));
    let b = ''; for await (const x of req) b += x;
    if (req.url!.startsWith('/apple')) {
      const form = Object.fromEntries(new URLSearchParams(b)); appleCalls.push({ path: req.url!, form });
      const secret = await jwtVerify(form.client_secret, team.publicKey, { issuer: 'TEAM', audience: 'https://appleid.apple.com', subject: 'app.test' }).catch(() => null);
      if (!secret || decodeProtectedHeader(form.client_secret).kid !== 'KEY' || form.client_id !== 'app.test') { res.statusCode = 400; return res.end('{"error":"invalid_client"}'); }
      if (appleDown) { res.statusCode = 500; return res.end('{}'); }
      return res.end(req.url === '/apple/token' ? JSON.stringify({ refresh_token: 'apple-refresh-secret', id_token: 'x', access_token: 'y' }) : '');
    }
    if (new URLSearchParams(b).get('client_secret') !== 'shh') { res.statusCode = 401; return res.end('{}'); }
    const id_token = await new SignJWT({ ...person, nonce, iss: 'https://accounts.google.com', aud: 'client', ...tokenOverrides })
      .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuedAt().setExpirationTime('5m').sign((signer === 'good' ? good : bad).privateKey);
    res.end(JSON.stringify({ id_token }));
  });
  await new Promise<void>(r => google.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(google.address() as AddressInfo).port}`;
});
after(async () => { google.close(); google.closeAllConnections(); await db.end(); });

const make = (over: object = {}) => createApp({
  db, publicUrl: 'https://api.test', appRedirects: ['airadar://'], supportEmail: 'help@example.com', syncFeed: async () => {},
  mail: async (to, _s, text) => { mails.push({ to, text }); },
  google: { clientId: 'client', clientSecret: 'shh', authUrl: 'https://accounts.google.com/auth', tokenUrl: `${base}/token`, jwksUrl: `${base}/certs` },
  apple: { clientId: 'app.test', teamId: 'TEAM', keyId: 'KEY', privateKey: teamKey, tokenSecret: 'a server secret', tokenUrl: `${base}/apple/token`, revokeUrl: `${base}/apple/revoke`, jwksUrl: `${base}/certs` },
  clientIpHeader: '', ...over,
});
beforeEach(async () => {
  for (const t of TABLES) await db.query(`DELETE FROM ${t}`);
  mails = []; appleCalls = []; appleDown = false; tokenOverrides = {}; signer = 'good'; person = { sub: 'g1', email: 'ann@example.com', email_verified: true, name: 'Ann' };
  app = make();
});

async function call(method: string, path: string, o: { token?: string; body?: unknown; app?: typeof app } = {}) {
  const res = await (o.app ?? app).request(path, { method, headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  return { status: res.status, headers: res.headers, json: (res.headers.get('content-type') ?? '').includes('json') ? await res.json() as any : null };
}
const register = async (email = 'ann@example.com', password = 'correct horse') => (await call('POST', '/v1/auth/register', { body: { email, password, name: 'Ann' } })).json;
const code = () => /Enter (\d{6})/.exec(mails.at(-1)!.text)![1];
const agree = (token: string, on = true) => call('POST', '/v1/me/activity', { token, body: { on } });
const settle = () => new Promise(r => setTimeout(r, 100));
const op = (type: string, more: object = {}) => ({ id: randomUUID(), type, at: new Date().toISOString(), ...more });
const count = async (t: string) => (await db.query(`SELECT count(*)::INT AS n FROM ${t}`)).rows[0].n;

async function googleSignIn(o: { verifier?: string; redeemWith?: string } = {}) {
  const verifier = o.verifier ?? 'v'.repeat(43);
  const start = await app.request(`/v1/auth/google/start?redirect=${encodeURIComponent('airadar://auth')}&challenge=${s256(verifier)}`);
  assert.equal(start.status, 302);
  const to = new URL(start.headers.get('location')!); nonce = to.searchParams.get('nonce')!;
  assert.equal(to.searchParams.get('redirect_uri'), 'https://api.test/v1/auth/google/callback');
  const state = to.searchParams.get('state')!;
  const cb = await app.request(`/v1/auth/google/callback?state=${state}&code=abc`);
  const back = new URL(cb.headers.get('location')!);
  assert.equal(back.protocol, 'airadar:');
  const once = back.searchParams.get('code');
  if (!once) return { error: back.searchParams.get('error'), state, once, r: null };
  return { error: null, state, once, r: await call('POST', '/v1/auth/google/exchange', { body: { code: once, verifier: o.redeemWith ?? verifier } }) };
}

test('register, sign in, sign out', async () => {
  const r = await register(' Ann@Example.com ');
  assert.deepEqual({ ...r.user, id: 0 }, { id: 0, email: 'ann@example.com', name: 'Ann', emailVerified: false, activity: false });
  const again = await call('POST', '/v1/auth/register', { body: { email: 'ANN@example.com', password: 'something else' } });
  assert.equal(again.status, 409);
  const login = await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'correct horse' } });
  assert.equal(login.status, 200); assert.equal(login.headers.get('cache-control'), 'no-store');
  assert.equal((await call('GET', '/v1/me', { token: login.json.token })).json.user.email, 'ann@example.com');
  assert.equal((await call('POST', '/v1/me/logout', { token: login.json.token })).status, 200);
  assert.equal((await call('GET', '/v1/me', { token: login.json.token })).status, 401);
  assert.equal((await call('GET', '/v1/me', { token: r.token })).status, 200, 'other device stays signed in');
});

test('secrets are never stored in the clear or returned', async () => {
  const r = await register();
  const dump = JSON.stringify([(await db.query('SELECT * FROM users')).rows, (await db.query('SELECT * FROM sessions')).rows, (await db.query('SELECT * FROM email_codes')).rows]);
  for (const secret of ['correct horse', r.token, code()]) assert.ok(!dump.includes(secret));
  assert.ok(!JSON.stringify(r).includes('scrypt'));
});

test('rejects bad input', async () => {
  for (const b of [{}, { email: 'x', password: 'longenough' }, { email: 'a@b.co', password: 'short' }, { email: 'a@b.co' }, { email: ['a@b.co'], password: 'longenough' }, { email: 'a\0@b.co', password: 'longenough' }])
    assert.equal((await call('POST', '/v1/auth/register', { body: b })).status, 400, JSON.stringify(b));
  for (const raw of ['', 'nope', '[]', 'null']) assert.equal((await app.request('/v1/auth/login', { method: 'POST', body: raw })).status, 400);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'a@b.co', password: 'x'.repeat(600_000) } })).status, 413);
  assert.equal((await call('GET', '/v1/me/state')).status, 401);
  assert.equal((await call('GET', '/v1/me/state', { token: 'A'.repeat(43) })).status, 401);
  assert.equal((await call('GET', '/nope')).status, 404);
});

test('wrong password and unknown email look the same, and guessing is slowed down', async () => {
  await register();
  const wrong = await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'wrong' } });
  const unknown = await call('POST', '/v1/auth/login', { body: { email: 'bob@example.com', password: 'wrong' } });
  assert.equal(wrong.status, 401); assert.deepEqual(wrong.json, unknown.json);
  for (let i = 0; i < 9; i++) await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'wrong' } });
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'correct horse' } })).status, 429);
  await db.query(`UPDATE rate_limits SET resets_at = now() - INTERVAL '1 minute'`);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'correct horse' } })).status, 200);
});

test('confirm email with a code', async () => {
  const { token } = await register();
  const good = code();
  assert.equal((await call('POST', '/v1/me/verify', { token, body: { code: good === '000000' ? '111111' : '000000' } })).status, 400);
  const ok = await call('POST', '/v1/me/verify', { token, body: { code: good } });
  assert.equal(ok.json.user.emailVerified, true);
  assert.equal((await call('GET', '/v1/me', { token })).json.user.emailVerified, true);
});

test('a code dies after five wrong guesses, even in parallel, and after it expires', async () => {
  const { token } = await register();
  const good = code(); const bad = good === '000000' ? '111111' : '000000';
  await Promise.all(Array.from({ length: 5 }, () => call('POST', '/v1/me/verify', { token, body: { code: bad } })));
  assert.equal((await call('POST', '/v1/me/verify', { token, body: { code: good } })).status, 400);
  await call('POST', '/v1/me/verify/send', { token });
  await db.query(`UPDATE email_codes SET expires_at = now() - INTERVAL '1 minute'`);
  assert.equal((await call('POST', '/v1/me/verify', { token, body: { code: code() } })).status, 400);
});

test('reset a forgotten password', async () => {
  const old = await register(); mails = [];
  const nobody = await call('POST', '/v1/auth/forgot', { body: { email: 'bob@example.com' } });
  const real = await call('POST', '/v1/auth/forgot', { body: { email: 'ann@example.com' } });
  await settle();
  assert.deepEqual([nobody.status, nobody.json], [real.status, real.json]);
  assert.equal(mails.length, 1);
  assert.equal((await call('POST', '/v1/auth/reset', { body: { email: 'bob@example.com', code: '123456', password: 'brand new pass' } })).status, 400);
  const done = await call('POST', '/v1/auth/reset', { body: { email: 'ann@example.com', code: code(), password: 'brand new pass' } });
  assert.equal(done.status, 200); assert.equal(done.json.user.emailVerified, true);
  assert.equal((await call('GET', '/v1/me', { token: old.token })).status, 401, 'old sign-ins end');
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'correct horse' } })).status, 401);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'brand new pass' } })).status, 200);
  assert.equal((await call('POST', '/v1/auth/reset', { body: { email: 'ann@example.com', code: code(), password: 'another pass!' } })).status, 400, 'a code works once');
});

test('without mail or Google set up, accounts still work and say what is off', async () => {
  const a = make({ mail: null, google: null, apple: null });
  assert.deepEqual((await call('GET', '/v1/config', { app: a })).json, { google: false, apple: false, emailCodes: false });
  assert.equal((await call('POST', '/v1/auth/register', { app: a, body: { email: 'c@example.com', password: 'longenough' } })).status, 201);
  assert.equal((await call('POST', '/v1/auth/forgot', { app: a, body: { email: 'c@example.com' } })).status, 503);
  assert.equal((await call('GET', '/v1/auth/google/start', { app: a })).status, 503);
  assert.equal((await call('POST', '/v1/auth/apple/start', { app: a })).status, 503);
  assert.equal((await call('POST', '/v1/auth/apple', { app: a, body: {} })).status, 503);
});

test('a failing mail service does not break registration', async () => {
  const a = make({ mail: async () => { throw new Error('down'); } });
  assert.equal((await call('POST', '/v1/auth/register', { app: a, body: { email: 'c@example.com', password: 'longenough' } })).status, 201);
});

test('Google sign-in makes an account, then finds it again even if the email changes', async () => {
  const a = await googleSignIn();
  assert.equal(a.r!.status, 200); assert.deepEqual({ ...a.r!.json.user, id: 0 }, { id: 0, email: 'ann@example.com', name: 'Ann', emailVerified: true, activity: false });
  person = { ...person, email: 'ann.new@example.com' };
  const b = await googleSignIn();
  assert.equal(b.r!.json.user.email, 'ann@example.com');
  assert.equal(await count('users'), 1);
});

test('Google joins a confirmed email account and keeps its password', async () => {
  const { token } = await register();
  await call('POST', '/v1/me/verify', { token, body: { code: code() } });
  await googleSignIn();
  assert.equal(await count('users'), 1);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'correct horse' } })).status, 200);
});

test('Google takes over an unconfirmed account, so a squatter loses access', async () => {
  const squatter = await register('ann@example.com', 'squatter pass');
  const g = await googleSignIn();
  assert.equal(g.r!.status, 200);
  assert.equal((await call('GET', '/v1/me', { token: squatter.token })).status, 401);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'squatter pass' } })).status, 401);
});

test('Google sign-in refuses tampering', async () => {
  assert.equal((await googleSignIn({ redeemWith: 'x'.repeat(43) })).r!.status, 400, 'wrong verifier');
  const ok = await googleSignIn();
  assert.equal((await call('POST', '/v1/auth/google/exchange', { body: { code: ok.once, verifier: 'v'.repeat(43) } })).status, 400, 'code works once');
  assert.equal((await app.request(`/v1/auth/google/callback?state=${ok.state}&code=abc`)).status, 400, 'state works once');
  signer = 'bad'; assert.equal((await googleSignIn()).error, 'google_failed'); signer = 'good';
  tokenOverrides = { aud: 'someone-else' }; assert.equal((await googleSignIn()).error, 'google_failed');
  tokenOverrides = { nonce: 'other' }; assert.equal((await googleSignIn()).error, 'google_failed');
  tokenOverrides = {}; person.email_verified = false; assert.equal((await googleSignIn()).error, 'google_unverified');
  assert.equal((await app.request(`/v1/auth/google/start?redirect=https%3A%2F%2Fevil.example&challenge=${'a'.repeat(43)}`)).status, 400);
});

test('redirect rules', () => {
  const ok = (u: string, a: string[]) => redirectAllowed(u, a);
  assert.ok(ok('airadar://auth', ['airadar://'])); assert.ok(ok('exp://10.0.0.2:8081/--/auth', ['airadar://', 'exp://10.0.0.2:8081']));
  for (const u of ['exp://evil:8081/--/auth', 'exp://10.0.0.2:8081.evil.com/', 'exp://10.0.0.2:8081@evil.com/', 'javascript:alert(1)', 'https://airadar', '', 'airadarx://auth'])
    assert.ok(!ok(u, ['airadar://', 'exp://10.0.0.2:8081']), u);
  assert.ok(!ok('https://evil.example', ['https://']));
});

test('sync saves bookmarks, reads and tips, and logs activity once', async () => {
  const { token } = await register(); await agree(token);
  const ops = [op('open_app'), op('view_day', { day: '2026-12-25' }), op('open_item', { key: 'https://a.b/1', kind: 'story', title: 'One', day: '2026-12-25' }),
    op('read', { day: '2026-12-25', key: 'https://a.b/1', on: true }), op('tried', { key: 'tip-1', on: true }),
    op('bookmark', { key: 'https://a.b/1', kind: 'story', title: 'It’s "One" 🎉', url: 'https://a.b/1', source: 'Axios', day: '2026-12-25', on: true })];
  const a = await call('POST', '/v1/me/sync', { token, body: { ops } });
  await call('POST', '/v1/me/sync', { token, body: { ops } });
  assert.equal(a.json.accepted, 6); assert.equal(await count('activity_events'), 6);
  const s = (await call('GET', '/v1/me/state', { token })).json;
  assert.deepEqual(s.read, { '2026-12-25': ['https://a.b/1'] }); assert.deepEqual(s.tried, ['tip-1']);
  assert.equal(s.bookmarks.length, 1); assert.equal(s.bookmarks[0].title, 'It’s "One" 🎉'); assert.equal(s.bookmarks[0].day, '2026-12-25');
});

test('the newest change wins, whatever order phones report in', async () => {
  const { token } = await register();
  const mark = (on: boolean, at: string) => op('bookmark', { key: 'k', kind: 'story', title: 'T', on, at });
  const send = (ops: object[]) => call('POST', '/v1/me/sync', { token, body: { ops } });
  await send([mark(true, '2026-12-25T10:00:00Z'), mark(false, '2026-12-25T10:05:00Z')]);
  assert.equal((await send([mark(true, '2026-12-25T10:01:00Z')])).json.state.bookmarks.length, 0, 'late arrival of an older change');
  assert.equal((await send([mark(true, '2026-12-25T10:06:00Z')])).json.state.bookmarks.length, 1);
  await send([mark(true, '2099-01-01T00:00:00Z')]);
  assert.equal((await send([mark(false, new Date(Date.now() + 5).toISOString())])).json.state.bookmarks.length, 0, 'a fast clock does not win forever');
});

test('malformed changes are skipped, and a full batch works', async () => {
  const { token } = await register();
  const bad = [null, 5, {}, op('nope'), op('read', { key: 'k', on: true }), op('read', { key: 'k', on: true, day: '2026-02-31' }), op('bookmark', { key: 'k', on: true }), { ...op('open_app'), id: 'x' }, { ...op('open_app'), at: 'never' }];
  const r = await call('POST', '/v1/me/sync', { token, body: { ops: [...bad, op('tried', { key: 'a\0b', on: true })] } });
  assert.equal(r.json.accepted, 1); assert.equal(r.json.skipped, bad.length); assert.deepEqual(r.json.state.tried, ['ab']);
  assert.equal(parseOp(op('bookmark', { key: 'k', kind: 'story', title: 't', on: true, url: 'javascript:alert(1)' }))!.url, null);
  const many = Array.from({ length: 200 }, (_, i) => op('read', { day: '2026-12-25', key: `k${i}`, on: true }));
  assert.equal((await call('POST', '/v1/me/sync', { token, body: { ops: many } })).json.accepted, 200);
  assert.equal((await call('POST', '/v1/me/sync', { token, body: { ops: [...many, op('open_app')] } })).status, 400);
});

test('people only see their own data, and can delete all of it', async () => {
  const ann = await register(); const bob = await register('bob@example.com');
  await googleSignIn();
  const annToken = (await googleSignIn()).r!.json.token;
  const id = randomUUID(); await agree(annToken); await agree(bob.token);
  for (const t of [annToken, bob.token]) await call('POST', '/v1/me/sync', { token: t, body: { ops: [{ ...op('bookmark', { key: 'k', kind: 'tip', title: 'T', on: true }), id }, op('read', { key: 'k', day: '2026-12-25', on: true }), op('tried', { key: 'k', on: true })] } });
  assert.equal(await count('activity_events'), 6, 'same event id from two people is two events');
  await call('POST', '/v1/auth/forgot', { body: { email: 'ann@example.com' } }); await settle();
  assert.equal((await call('DELETE', '/v1/me', { token: annToken })).status, 200);
  for (const t of ['users', 'bookmarks', 'story_reads', 'tips_tried']) assert.equal(await count(t), 1, t);
  assert.equal(await count('activity_events'), 3); assert.equal(await count('identities'), 0); assert.equal(await count('email_codes'), 1);
  assert.equal((await call('GET', '/v1/me/state', { token: annToken })).status, 401);
  assert.equal((await call('GET', '/v1/me/state', { token: bob.token })).json.bookmarks.length, 1);
  assert.equal((await call('GET', '/v1/me', { token: ann.token })).status, 401);
});

test('sessions expire, get extended with use, and expired rows are cleaned up', async () => {
  const { token } = await register();
  await db.query(`UPDATE sessions SET last_used_at = now() - INTERVAL '2 days', expires_at = now() + INTERVAL '1 day'`);
  assert.equal((await call('GET', '/v1/me', { token })).status, 200);
  assert.ok(+(await db.query('SELECT expires_at FROM sessions')).rows[0].expires_at > Date.now() + 80 * 86_400_000);
  await db.query(`UPDATE sessions SET expires_at = now() - INTERVAL '1 second'`);
  assert.equal((await call('GET', '/v1/me', { token })).status, 401);
  await removeExpired(db);
  assert.equal(await count('sessions'), 0);
});

const feedOf = (...dates: string[]) => ({ version: 1, days: dates.map(date => ({ date, updatedAt: `${date}T11:40:00Z`, news: [{ title: `News ${date}`, url: 'https://a.b' }] })), glossary: { rag: { term: 'RAG' } }, tips: { t1: { tool: 'Claude', title: 'T' } }, events: { items: [{ title: 'W', start: 'x', url: 'https://maven.com/1' }] } });

test('history keeps days after they leave the feed, and never goes backwards', async () => {
  await storeFeed(db, feedOf('2026-12-01', '2026-12-02'));
  await storeFeed(db, feedOf('2026-12-02', '2026-12-03'));
  assert.deepEqual((await call('GET', '/v1/days')).json.days, [{ date: '2026-12-03', headline: 'News 2026-12-03' }, { date: '2026-12-02', headline: 'News 2026-12-02' }, { date: '2026-12-01', headline: 'News 2026-12-01' }]);
  assert.equal((await call('GET', '/v1/days?before=2026-12-02')).json.days.length, 1);
  assert.equal((await call('GET', '/v1/days/2026-12-01')).json.news[0].title, 'News 2026-12-01');
  assert.equal((await call('GET', '/v1/days/2026-11-01')).status, 404);
  for (const b of ['x', '2026-13-01', '2026-02-31']) assert.equal((await call('GET', `/v1/days/${b}`)).status, 400);
  const newer = feedOf('2026-12-03'); newer.days[0].updatedAt = '2026-12-03T15:00:00Z'; newer.days[0].news[0].title = 'Fixed';
  assert.equal(await storeFeed(db, newer), 1);
  assert.equal(await storeFeed(db, feedOf('2026-12-03')), 0, 'an older copy is ignored');
  assert.equal((await call('GET', '/v1/days')).json.days[0].headline, 'Fixed');
  assert.equal(await count('feed_library'), 3);
});

test('feed sync shares one fetch, waits between fetches, and survives a bad feed', async () => {
  let hits = 0; let reply = JSON.stringify(feedOf('2026-12-03'));
  const s = createServer((_q, r) => { hits++; r.end(reply); });
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  const sync = feedSyncer(db, url);
  await Promise.all([sync(), sync(), sync()]); await sync();
  assert.equal(hits, 1); assert.equal(await count('feed_days'), 1);
  reply = '{"oops":1}'; await feedSyncer(db, url)();
  assert.equal(await count('feed_days'), 1);
  s.close(); s.closeAllConnections();
});

test('two sign-ups for one email at once make one account', async () => {
  const r = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/v1/auth/register', { body: { email: 'z@example.com', password: 'longenough' } })));
  assert.deepEqual(r.map(x => x.status).sort(), [201, 409, 409, 409, 409]);
  assert.equal(await count('users'), 1); assert.equal(await count('sessions'), 1);
});

test('a transaction that lost a race is retried', async () => {
  let tries = 0;
  const out = await tx(db, async () => { if (++tries < 3) throw Object.assign(new Error('restart transaction'), { code: '40001' }); return 'ok'; });
  assert.equal(out, 'ok'); assert.equal(tries, 3);
});

test('privacy page and errors stay tidy', async () => {
  const p = await app.request('/privacy'); assert.equal(p.status, 200);
  const page = await p.text(); assert.match(page, /help@example\.com/); assert.ok(!/\*\*|\]\(|^#/m.test(page), 'all Markdown is rendered');
  assert.match(page, /<h2>Contact<\/h2>/); assert.match(page, /<a href="https:\/\/github\.com\/[^"]+\/issues">/);
  assert.equal(await readFile(new URL('../PRIVACY.md', import.meta.url), 'utf8'), await readFile(new URL('../../PRIVACY.md', import.meta.url), 'utf8'), 'copy PRIVACY.md to server/PRIVACY.md');
  const broken = make({ db: { query: async () => { throw new Error('password=hunter2'); } } as any });
  const e = await call('GET', '/healthz', { app: broken });
  assert.equal(e.status, 500); assert.ok(!JSON.stringify(e.json).includes('hunter2'));
});

async function appleSignIn(o: { claims?: object; key?: 'good' | 'bad'; name?: string; state?: string } = {}) {
  const st = (await call('POST', '/v1/auth/apple/start')).json;
  assert.equal(st.nonce, s256(st.state));
  const identityToken = await appleToken({ nonce: st.nonce, ...o.claims }, o.key);
  const body = { state: o.state ?? st.state, identityToken, authorizationCode: 'one-time', name: o.name };
  return { ...(await call('POST', '/v1/auth/apple', { body })), body };
}

test('Apple sign-in makes an account, keeps the first name, and works later without name or email', async () => {
  const a = await appleSignIn({ name: 'Ann Apple', claims: { email: 'x1y2@privaterelay.appleid.com', is_private_email: 'true' } });
  assert.equal(a.status, 200); assert.equal(a.headers.get('cache-control'), 'no-store');
  assert.deepEqual({ ...a.json.user, id: 0 }, { id: 0, email: 'x1y2@privaterelay.appleid.com', name: 'Ann Apple', emailVerified: true, activity: false });
  const b = await appleSignIn({ claims: { email: undefined, email_verified: undefined } });
  assert.equal(b.json.user.id, a.json.user.id); assert.equal(b.json.user.name, 'Ann Apple'); assert.equal(await count('users'), 1);
  assert.equal(appleCalls[0].form.grant_type, 'authorization_code'); assert.equal(appleCalls[0].form.code, 'one-time');
  assert.ok(!JSON.stringify((await db.query('SELECT * FROM identities')).rows).includes('apple-refresh-secret'), 'the refresh token is encrypted');
});

test('Apple joins a confirmed account, and takes over an unconfirmed one', async () => {
  const { token } = await register(); await call('POST', '/v1/me/verify', { token, body: { code: code() } });
  assert.equal((await appleSignIn()).status, 200); assert.equal(await count('users'), 1);
  assert.equal((await call('GET', '/v1/me', { token })).status, 200);
  const squatter = await register('eve@example.com', 'squatter pass');
  await agree(squatter.token); await call('POST', '/v1/me/sync', { token: squatter.token, body: { ops: [op('open_app')] } }); assert.equal(await count('activity_events'), 1);
  assert.equal((await appleSignIn({ claims: { sub: 'a2', email: 'eve@example.com' } })).status, 200);
  assert.equal(await count('activity_events'), 0); assert.equal((await db.query("SELECT activity FROM users WHERE email = 'eve@example.com'")).rows[0].activity, false);
  assert.equal((await call('GET', '/v1/me', { token: squatter.token })).status, 401);
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'eve@example.com', password: 'squatter pass' } })).status, 401);
});

test('Apple sign-in refuses tampering', async () => {
  const good = await appleSignIn(); assert.equal(good.status, 200);
  assert.equal((await call('POST', '/v1/auth/apple', { body: good.body })).status, 400, 'a sign-in works once');
  assert.equal((await appleSignIn({ state: 'x'.repeat(43) })).status, 400, 'made-up state');
  for (const [what, o] of Object.entries({
    'other app': { claims: { aud: 'other.app' } }, 'other issuer': { claims: { iss: 'https://evil.example' } }, 'other nonce': { claims: { nonce: 'other' } },
    'no nonce': { claims: { nonce: undefined } }, expired: { claims: { exp: 1 } }, 'wrong key': { key: 'bad' as const },
  })) assert.equal((await appleSignIn(o)).status, 502, what);
  assert.equal((await appleSignIn({ claims: { sub: 'new', email: 'n@example.com', email_verified: 'false' } })).json.error, 'apple_no_email');
  assert.equal((await appleSignIn({ claims: { sub: 'new', email: undefined } })).json.error, 'apple_no_email');
  const g = await call('POST', '/v1/auth/apple/start');
  assert.equal((await app.request(`/v1/auth/google/callback?state=${g.json.state}&code=abc`)).status, 400, "an Apple state can't be used for Google");
  appleDown = true; assert.equal((await appleSignIn()).status, 502);
  assert.equal(await count('users'), 1);
});

test('deleting an Apple account revokes it at Apple, and works when Apple is down', async (t) => {
  const a = (await appleSignIn()).json;
  assert.equal((await call('DELETE', '/v1/me', { token: a.token })).status, 200);
  const rev = appleCalls.filter(c => c.path === '/apple/revoke');
  assert.equal(rev.length, 1); assert.equal(rev[0].form.token, 'apple-refresh-secret'); assert.equal(rev[0].form.token_type_hint, 'refresh_token');
  const b = (await appleSignIn()).json; const log = t.mock.method(console, 'error', () => {});
  appleDown = true; assert.equal((await call('DELETE', '/v1/me', { token: b.token })).status, 200);
  assert.equal(await count('users'), 0); assert.equal(await count('identities'), 0);
  const said = JSON.stringify(log.mock.calls.map(c => c.arguments));
  assert.match(said, /apple revoke failed.*HTTP 500/); assert.ok(!/ann@|apple-refresh|a1"/.test(said));
});

test('Apple settings: all or nothing, and one-line keys', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(appleFromEnv({ TOKEN_SECRET: 's' }), null); assert.equal(warn.mock.callCount(), 0);
  assert.equal(appleFromEnv({ APPLE_TEAM_ID: 'T', TOKEN_SECRET: 's' }), null); assert.match(String(warn.mock.calls[0].arguments[0]), /APPLE_CLIENT_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY/);
  assert.equal(appleFromEnv({ APPLE_CLIENT_ID: 'a', APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K', APPLE_PRIVATE_KEY: 'a\\nb', TOKEN_SECRET: 's' })!.privateKey, 'a\nb');
});

test('nothing is recorded without consent, and withdrawing it deletes the record', async () => {
  const { token, user } = await register(); assert.equal(user.activity, false);
  const ops = () => [op('open_app'), op('view_day', { day: '2026-12-25' }), op('open_item', { key: 'k' }), op('read', { day: '2026-12-25', key: 'k', on: true }), op('tried', { key: 't', on: true }), op('bookmark', { key: 'k', kind: 'story', title: 'T', on: true })];
  const send = () => call('POST', '/v1/me/sync', { token, body: { ops: ops() } });
  const a = await send();
  assert.equal(await count('activity_events'), 0); assert.equal(a.json.user.activity, false);
  assert.equal(a.json.state.bookmarks.length, 1); assert.deepEqual(a.json.state.tried, ['t']); assert.deepEqual(a.json.state.read, { '2026-12-25': ['k'] });
  assert.equal((await agree(token)).json.user.activity, true);
  assert.equal((await send()).json.user.activity, true); assert.equal(await count('activity_events'), 6);
  assert.equal((await agree(token, false)).json.user.activity, false); assert.equal(await count('activity_events'), 0);
  await send(); assert.equal(await count('activity_events'), 0); assert.equal((await call('GET', '/v1/me/state', { token })).json.bookmarks.length, 1);
  for (const on of [undefined, 'yes', 1]) assert.equal((await call('POST', '/v1/me/activity', { token, body: { on } })).status, 400);
  assert.equal((await call('POST', '/v1/me/activity', { body: { on: true } })).status, 401);
});

test('changes made before agreeing are never recorded, however late they arrive', async () => {
  const { token } = await register();
  const late = [op('open_app'), op('bookmark', { key: 'k', kind: 'story', title: 'T', on: true })]; await settle();
  await agree(token); const r = await call('POST', '/v1/me/sync', { token, body: { ops: [...late, op('open_app')] } });
  assert.equal(await count('activity_events'), 1); assert.equal(r.json.state.bookmarks.length, 1);
  const off = op('open_app', { at: new Date().toISOString() }); await settle();
  await agree(token, false); await settle(); await agree(token);
  await call('POST', '/v1/me/sync', { token, body: { ops: [off] } }); assert.equal(await count('activity_events'), 0);
});

test('old activity, and activity nobody agreed to, is cleaned up', async () => {
  const a = await register(); await agree(a.token);
  await call('POST', '/v1/me/sync', { token: a.token, body: { ops: [op('open_app'), op('open_app', { at: '2021-01-01T00:00:00Z' })] } });
  await removeExpired(db); assert.equal(await count('activity_events'), 1);
  await db.query('UPDATE users SET activity = false'); await removeExpired(db); assert.equal(await count('activity_events'), 0);
});

test('half an emoji or an impossible day never blocks a batch', async () => {
  const { token } = await register();
  const b = (title: string) => op('bookmark', { key: title, kind: 'post', title, source: title, on: true });
  const r = await call('POST', '/v1/me/sync', { token, body: { ops: [b('a'.repeat(499) + '\u{1F600}'), b('half \ud83d'), op('read', { day: '0000-01-01', key: 'k', on: true }), b('fine')] } });
  assert.equal(r.status, 200); assert.equal(r.json.accepted, 3); assert.equal(r.json.state.bookmarks.length, 3);
  assert.ok(!isDay('0000-01-01')); assert.equal((await call('GET', '/v1/days/0000-01-01')).status, 400);
});

test('one account cannot fill the database', async () => {
  const { token, user } = await register(); await agree(token);
  await db.query(`INSERT INTO activity_events (user_id, id, type, occurred_at) SELECT $1, gen_random_uuid(), 'open_app', '2026-01-01' FROM generate_series(1, $2::INT)`, [user.id, KEEP.activity]);
  await db.query(`INSERT INTO bookmarks (user_id, item_key, kind, title, saved, updated_at) SELECT $1, 'old' || i::TEXT, 'story', 'T', i <> 7, '2026-01-01' FROM generate_series(1, $2::INT) AS g(i)`, [user.id, KEEP.bookmarks]);
  const r = await call('POST', '/v1/me/sync', { token, body: { ops: [op('open_app'), op('bookmark', { key: 'new', kind: 'story', title: 'N', on: true })] } });
  assert.equal(await count('activity_events'), KEEP.activity); assert.equal(await count('bookmarks'), KEEP.bookmarks);
  assert.equal(r.json.state.bookmarks[0].key, 'new'); assert.equal(r.json.state.bookmarks.length, KEEP.bookmarks, 'the removed one went first');
  await db.query(`UPDATE rate_limits SET hits = 300`); await db.query(`INSERT INTO rate_limits (key, hits, resets_at) VALUES ($1, 300, now() + INTERVAL '5 minutes') ON CONFLICT (key) DO UPDATE SET hits = 300`, [s256(`sync:${user.id}`)]);
  assert.equal((await call('POST', '/v1/me/sync', { token, body: { ops: [] } })).status, 429);
});

test('limits use the connection address, or only the header the host is trusted to set', async () => {
  const signUps = async (a: typeof app, header: string, ip: string) => {
    let ok = 0;
    for (let i = 0; i < 22; i++) {
      const res = await a.request('/v1/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', [header]: `10.0.0.${i}` }, body: JSON.stringify({ email: `${randomUUID()}@example.com`, password: 'longenough' }) }, { incoming: { socket: { remoteAddress: ip } } });
      if (res.status === 201) ok++;
    }
    return ok;
  };
  assert.equal(await signUps(app, 'X-Forwarded-For', '1.1.1.1'), 20); assert.equal(await signUps(app, 'CF-Connecting-IP', '2.2.2.2'), 20);
  const trusted = make({ clientIpHeader: 'cf-connecting-ip' });
  assert.equal(await signUps(trusted, 'X-Forwarded-For', '3.3.3.3'), 20); assert.equal(await signUps(trusted, 'CF-Connecting-IP', '4.4.4.4'), 22);
});

test('a reset lifts the lock from wrong guesses', async () => {
  await register();
  for (let i = 0; i < 11; i++) await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'wrong' } });
  await call('POST', '/v1/auth/forgot', { body: { email: 'ann@example.com' } }); await settle();
  await call('POST', '/v1/auth/reset', { body: { email: 'ann@example.com', code: code(), password: 'brand new pass' } });
  assert.equal((await call('POST', '/v1/auth/login', { body: { email: 'ann@example.com', password: 'brand new pass' } })).status, 200);
});

test('server logs never quote what a person saved', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const e = Object.assign(new Error('bad value "my private title" ann@example.com'), { detail: 'my private title' });
  const broken = make({ db: { query: async () => { throw e; } } as any });
  assert.equal((await call('GET', '/healthz', { app: broken })).status, 500);
  const said = JSON.stringify(log.mock.calls.map(c => c.arguments)); assert.match(said, /healthz failed/); assert.ok(!/private title|ann@/.test(said), said);
});

test('migrations can run twice', async () => {
  assert.deepEqual(await migrate(db), []);
  await db.query("DELETE FROM schema_migrations WHERE name LIKE '002%'"); assert.deepEqual(await migrate(db), ['002_apple_and_consent.sql']);
});

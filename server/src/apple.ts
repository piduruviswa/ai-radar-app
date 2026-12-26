// Sign in with Apple, for the iPhone app's native button. Apple's rules want the link ended when an account is
// deleted, which takes a refresh token, so the server keeps one per person, encrypted.
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from 'jose';
import { open, seal } from './crypto.ts';

export type AppleConfig = {
  clientId: string; // the app's bundle id
  teamId: string; keyId: string; privateKey: string; // the .p8 key from the Apple developer account
  tokenSecret: string; // encrypts the refresh tokens in the database
  tokenUrl: string; revokeUrl: string; jwksUrl: string;
};
export type AppleUser = { subject: string; email: string | null; emailVerified: boolean };
const ISSUER = 'https://appleid.apple.com';

export function appleClient(cfg: AppleConfig) {
  const jwks = createRemoteJWKSet(new URL(cfg.jwksUrl));

  const post = async (url: string, form: Record<string, string>) => {
    const secret = await new SignJWT().setProtectedHeader({ alg: 'ES256', kid: cfg.keyId }).setIssuer(cfg.teamId).setSubject(cfg.clientId)
      .setAudience(ISSUER).setIssuedAt().setExpirationTime('5m').sign(await importPKCS8(cfg.privateKey, 'ES256'));
    const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(8_000), body: new URLSearchParams({ client_id: cfg.clientId, client_secret: secret, ...form }) });
    if (!res.ok) { // Apple's one-word reason, such as invalid_client, is safe to log and says what to fix.
      const why = (await res.json().catch(() => null) as { error?: unknown } | null)?.error;
      throw Object.assign(new Error('Apple refused'), { code: `HTTP ${res.status}${typeof why === 'string' && /^\w{1,40}$/.test(why) ? ` ${why}` : ''}` });
    }
    return res;
  };

  return {
    async verify(identityToken: string, nonce: string): Promise<AppleUser> {
      const { payload: p } = await jwtVerify(identityToken, jwks, { issuer: ISSUER, audience: cfg.clientId, algorithms: ['RS256'], requiredClaims: ['sub', 'exp', 'iat'] });
      if (p.nonce !== nonce) throw new Error('Apple nonce mismatch');
      // Apple has sent this claim both as a boolean and as a string.
      return { subject: p.sub!, email: typeof p.email === 'string' ? p.email : null, emailVerified: String(p.email_verified) === 'true' };
    },
    // Swaps the one-time code for a refresh token, sealed so that only this person's row can hold it.
    async sealedToken(code: string, subject: string): Promise<string> {
      const { refresh_token } = await (await post(cfg.tokenUrl, { grant_type: 'authorization_code', code })).json() as { refresh_token?: unknown };
      if (typeof refresh_token !== 'string' || !refresh_token) throw new Error('Apple sent no refresh token');
      return seal(refresh_token, cfg.tokenSecret, subject);
    },
    async revoke(sealed: string, subject: string) {
      await post(cfg.revokeUrl, { token: open(sealed, cfg.tokenSecret, subject), token_type_hint: 'refresh_token' });
    },
  };
}

// All five settings are needed. Returns null, and names what's missing, when only some are there.
export function appleFromEnv(env: Record<string, string | undefined>): AppleConfig | null {
  const need = ['APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'TOKEN_SECRET'];
  const missing = need.filter(k => !env[k]);
  if (missing.length) {
    if (need.some(k => k.startsWith('APPLE_') && env[k])) console.warn(`Sign in with Apple is off. Missing: ${missing.join(', ')}`);
    return null;
  }
  return {
    clientId: env.APPLE_CLIENT_ID!, teamId: env.APPLE_TEAM_ID!, keyId: env.APPLE_KEY_ID!, tokenSecret: env.TOKEN_SECRET!,
    privateKey: env.APPLE_PRIVATE_KEY!.replaceAll('\\n', '\n'), // the key may be pasted on one line
    tokenUrl: `${ISSUER}/auth/token`, revokeUrl: `${ISSUER}/auth/revoke`, jwksUrl: `${ISSUER}/auth/keys`,
  };
}

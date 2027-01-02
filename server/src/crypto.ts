import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

const N = 2 ** 15, R = 8, P = 1, LEN = 32;
const derive = (pw: string, salt: Buffer, n = N, r = R, p = P) => new Promise<Buffer>((ok, no) =>
  scrypt(pw.normalize('NFKC'), salt, LEN, { N: n, r, p, maxmem: 256 * n * r }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return ['scrypt', N, R, P, salt.toString('base64url'), (await derive(pw, salt)).toString('base64url')].join('$');
}

const DUMMY = `scrypt$${N}$${R}$${P}$${'A'.repeat(22)}$${'A'.repeat(43)}`;
// With no stored hash this does the same work and fails, so timing doesn't reveal which emails exist.
export async function checkPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  const [, n, r, p, salt, hash] = (stored || DUMMY).split('$');
  const got = await derive(pw, Buffer.from(salt, 'base64url'), +n, +r, +p);
  return timingSafeEqual(got, Buffer.from(hash, 'base64url')) && !!stored;
}

export const token = () => randomBytes(32).toString('base64url');
export const sixDigits = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');

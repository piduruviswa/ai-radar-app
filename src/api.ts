// The AI Radar server (see /server). With no address set, the app hides accounts and works from the public feed alone.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '');

export type User = { id: string; email: string; name: string | null; emailVerified: boolean; activity: boolean };
export type Session = { token: string; user: User };

export class ApiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

export async function api<T>(method: 'GET' | 'POST' | 'DELETE', path: string, o: { token?: string | null; body?: unknown } = {}): Promise<T> {
  const ctrl = new AbortController();
  // Long enough for a sleeping server to wake up.
  const t = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(API_URL + path, {
      method, signal: ctrl.signal,
      headers: { ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}) },
      body: o.body ? JSON.stringify(o.body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) throw new ApiError(res.status, json?.error || 'server_error', json?.message || 'Something went wrong. Please try again.');
    return json;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'offline', "Couldn't reach AI Radar. Check your connection and try again.");
  } finally { clearTimeout(t); }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

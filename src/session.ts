import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Apple from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { api, API_URL, Session, User } from './api';

// The sign-in token lives in the iOS Keychain. The web preview has no equivalent, so it uses plain storage.
const KEY = 'airadar.session';
export async function loadSession(): Promise<Session | null> {
  try {
    const raw = Platform.OS === 'web' ? await AsyncStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    const s = raw && JSON.parse(raw); return s?.token && s?.user ? s : null;
  } catch { return null; }
}
export async function saveSession(s: Session | null) {
  if (Platform.OS === 'web') return s ? AsyncStorage.setItem(KEY, JSON.stringify(s)) : AsyncStorage.removeItem(KEY);
  // Readable after the first unlock, so a background refresh doesn't look like a sign-out.
  return s ? SecureStore.setItemAsync(KEY, JSON.stringify(s), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }) : SecureStore.deleteItemAsync(KEY);
}

export type ServerConfig = { google: boolean; apple?: boolean; emailCodes: boolean };
export const serverConfig = () => api<ServerConfig>('GET', '/v1/config');
export const register = (email: string, password: string, name: string) => api<Session>('POST', '/v1/auth/register', { body: { email, password, name } });
export const login = (email: string, password: string) => api<Session>('POST', '/v1/auth/login', { body: { email, password } });
export const logout = (token: string) => api('POST', '/v1/me/logout', { token }).catch(() => {});
export const forgot = (email: string) => api('POST', '/v1/auth/forgot', { body: { email } });
export const reset = (email: string, code: string, password: string) => api<Session>('POST', '/v1/auth/reset', { body: { email, code, password } });
export const sendVerify = (token: string) => api('POST', '/v1/me/verify/send', { token });
export const verify = (token: string, code: string) => api<{ user: User }>('POST', '/v1/me/verify', { token, body: { code } });

const base64url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const GOOGLE_ERRORS: Record<string, string> = {
  google_unverified: "Google hasn't confirmed that email address, so it can't be used here.",
  google_failed: "Google sign-in didn't finish. Please try again.",
};

// Opens Google in the system browser. The server talks to Google and hands back a one-time code
// that only this phone can redeem, because only this phone knows the verifier. Returns null if cancelled.
export async function googleSignIn(): Promise<Session | null> {
  const verifier = base64url(btoa(String.fromCharCode(...Crypto.getRandomBytes(32))));
  const challenge = base64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  const redirect = Linking.createURL('auth');
  const r = await WebBrowser.openAuthSessionAsync(`${API_URL}/v1/auth/google/start?redirect=${encodeURIComponent(redirect)}&challenge=${challenge}`, redirect);
  if (r.type !== 'success') return null;
  const q = Linking.parse(r.url).queryParams || {};
  if (q.error === 'cancelled') return null;
  if (typeof q.code !== 'string') throw new Error(GOOGLE_ERRORS[String(q.error)] || GOOGLE_ERRORS.google_failed);
  return api<Session>('POST', '/v1/auth/google/exchange', { body: { code: q.code, verifier } });
}

// Shows Apple's own sheet. The server hands out a one-time nonce, which Apple signs into its answer, so a
// copied answer can't be used again. Apple shares the name only the first time. Returns null if cancelled.
export async function appleSignIn(): Promise<Session | null> {
  const { state, nonce } = await api<{ state: string; nonce: string }>('POST', '/v1/auth/apple/start');
  let a: Apple.AppleAuthenticationCredential;
  try {
    a = await Apple.signInAsync({ nonce, requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL] });
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return null;
    throw new Error("Apple sign-in didn't finish. Please try again.");
  }
  const name = [a.fullName?.givenName, a.fullName?.familyName].filter(Boolean).join(' ');
  return api<Session>('POST', '/v1/auth/apple', { body: { state, identityToken: a.identityToken, authorizationCode: a.authorizationCode, name } });
}

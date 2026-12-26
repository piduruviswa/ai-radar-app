import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Bookmark } from './items';

const READ = 'airadar.read';
const PREFS = 'airadar.prefs';
export type ReadMap = Record<string, string[]>;
export type Prefs = { nudge: boolean; hour: number; minute: number; askedNudge: boolean; lastOpenDay?: string };
export const defaultPrefs: Prefs = { nudge: false, hour: 7, minute: 30, askedNudge: false };

export async function getRead(): Promise<ReadMap> { try { return JSON.parse((await AsyncStorage.getItem(READ)) || '{}'); } catch { return {}; } }
export async function saveRead(r: ReadMap) { await AsyncStorage.setItem(READ, JSON.stringify(r)); }
export async function getPrefs(): Promise<Prefs> { try { return { ...defaultPrefs, ...JSON.parse((await AsyncStorage.getItem(PREFS)) || '{}') }; } catch { return defaultPrefs; } }
export async function savePrefs(p: Prefs) { await AsyncStorage.setItem(PREFS, JSON.stringify(p)); }

const TRIED = 'airadar.tried';
export async function getTried(): Promise<Record<string, boolean>> { try { return JSON.parse((await AsyncStorage.getItem(TRIED)) || '{}'); } catch { return {}; } }
export async function saveTried(t: Record<string, boolean>) { await AsyncStorage.setItem(TRIED, JSON.stringify(t)); }

const SAVED = 'airadar.bookmarks';
export async function getBookmarks(): Promise<Bookmark[]> { try { const b = JSON.parse((await AsyncStorage.getItem(SAVED)) || '[]'); return Array.isArray(b) ? b.filter(x => x?.key && x.title) : []; } catch { return []; } }
export async function saveBookmarks(b: Bookmark[]) { await AsyncStorage.setItem(SAVED, JSON.stringify(b)); }

// What the signed-in account still has to send to the server, and whose data is on this phone.
const SYNC = 'airadar.sync';
export type Op = { id: string; type: 'open_app' | 'view_day' | 'open_item' | 'read' | 'tried' | 'bookmark'; at: string; key?: string; kind?: string; title?: string; url?: string; source?: string; day?: string; on?: boolean };
export const LOG_ONLY = new Set<Op['type']>(['open_app', 'view_day', 'open_item']); // recorded only for people who agreed
// owner is the account's id. The email tells a new account of the same person from someone else's.
export type SyncState = { owner: string | null; email?: string; queue: Op[] };
export async function getSync(): Promise<SyncState> { try { const s = JSON.parse((await AsyncStorage.getItem(SYNC)) || '{}'); return { owner: s.owner || null, email: s.email, queue: Array.isArray(s.queue) ? s.queue : [] }; } catch { return { owner: null, queue: [] }; } }
export async function saveSync(s: SyncState) { await AsyncStorage.setItem(SYNC, JSON.stringify(s)); }

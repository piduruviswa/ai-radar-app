import AsyncStorage from '@react-native-async-storage/async-storage';

const READ = 'airadar.read';
const PREFS = 'airadar.prefs';
export type ReadMap = Record<string, string[]>;
export type Prefs = { nudge: boolean; hour: number; minute: number; askedNudge: boolean; lastOpenDay?: string };
export const defaultPrefs: Prefs = { nudge: false, hour: 7, minute: 30, askedNudge: false };

export async function getRead(): Promise<ReadMap> { try { return JSON.parse((await AsyncStorage.getItem(READ)) || '{}'); } catch { return {}; } }
export async function saveRead(r: ReadMap, keepDays: string[]) {
  const keep = new Set(keepDays); const out: ReadMap = {};
  Object.keys(r).forEach(k => { if (keep.has(k)) out[k] = r[k]; });
  await AsyncStorage.setItem(READ, JSON.stringify(out));
}
export async function getPrefs(): Promise<Prefs> { try { return { ...defaultPrefs, ...JSON.parse((await AsyncStorage.getItem(PREFS)) || '{}') }; } catch { return defaultPrefs; } }
export async function savePrefs(p: Prefs) { await AsyncStorage.setItem(PREFS, JSON.stringify(p)); }

const TRIED = 'airadar.tried';
export async function getTried(): Promise<Record<string, boolean>> { try { return JSON.parse((await AsyncStorage.getItem(TRIED)) || '{}'); } catch { return {}; } }
export async function saveTried(t: Record<string, boolean>) { await AsyncStorage.setItem(TRIED, JSON.stringify(t)); }

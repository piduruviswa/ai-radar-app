import { Newsreader_500Medium, Newsreader_600SemiBold, Newsreader_700Bold } from '@expo-google-fonts/newsreader';
import { Roboto_400Regular, Roboto_500Medium, Roboto_700Bold } from '@expo-google-fonts/roboto';
import { useFonts } from 'expo-font';
import { isRunningInExpoGo } from 'expo';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerBackground } from './background';
import { T, openLink } from './components/ui';
import { dayLabel, fetchFeed, FeedState, loadCached, storyKey, ymd } from './feed';
import { readingLine } from './mood';
import { cancelNudges, permission, scheduleNudges } from './nudge';
import Settings from './screens/Settings';
import Today from './screens/Today';
import Library from './screens/Library';
import { defaultPrefs, getPrefs, getRead, getTried, Prefs, ReadMap, savePrefs, saveRead, saveTried } from './store';
import { space, useColors } from './theme';
import type { News } from './types';
import { syncWidget } from './widget/sync';

type Tab = 'today' | 'library' | 'settings';
const expoGo = isRunningInExpoGo();

function Shell() {
  const c = useColors(); const ins = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('today');
  const [st, setSt] = useState<FeedState>({ feed: null, source: 'none' });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dayId, setDayId] = useState<string | null>(null);
  const [read, setRead] = useState<ReadMap>({});
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [permDenied, setPermDenied] = useState(false);
  const [tried, setTriedMap] = useState<Record<string, boolean>>({});
  const pinnedDay = useRef(false);

  const days = st.feed?.days || [];
  const latestId = days[0]?.date || null;

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    const s = await fetchFeed();
    setSt(s); setLoading(false); setRefreshing(false);
    const newest = s.feed?.days?.[0]?.date || null;
    setDayId(cur => (!pinnedDay.current || !cur || !s.feed?.days.some(d => d.date === cur) ? newest : cur));
  }, []);

  // Startup: cached copy first so the app opens instantly, then the network.
  useEffect(() => {
    (async () => {
      const [cached, r, p, t] = await Promise.all([loadCached(), getRead(), getPrefs(), getTried()]);
      setRead(r); setPrefs(p); setTriedMap(t);
      if (cached.feed) { setSt(cached); setDayId(cached.feed.days[0]?.date || null); setLoading(false); }
      refresh();
      registerBackground();
      const perm = await permission(false); setPermDenied(p.nudge && perm === 'denied');
    })();
  }, []);

  // Back to the app: fetch again (the morning refresh may have landed) and go to the newest day.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active') { pinnedDay.current = false; refresh(); } });
    return () => sub.remove();
  }, [refresh]);

  // Tapping the nudge or the widget opens Today on the newest day.
  useEffect(() => {
    const go = () => { setTab('today'); pinnedDay.current = false; setDayId(latestId); };
    const n = Notifications.addNotificationResponseReceivedListener(go);
    const l = Linking.addEventListener('url', ({ url }) => { if (url.includes('today')) go(); });
    return () => { n.remove(); l.remove(); };
  }, [latestId]);

  // Opening the app counts as "seen today": reschedule so today's nudge is skipped.
  useEffect(() => {
    if (!latestId) return;
    const today = ymd(new Date());
    const p = { ...prefs, lastOpenDay: today };
    if (prefs.lastOpenDay !== today) { setPrefs(p); savePrefs(p); }
    scheduleNudges(p, true).catch(() => {});
  }, [latestId, prefs.nudge, prefs.hour, prefs.minute]);

  const day = days.find(d => d.date === dayId) || null;
  const news = day?.news || [];
  const readKeys = useMemo(() => new Set(read[dayId || ''] || []), [read, dayId]);
  const readCount = news.filter(n => readKeys.has(storyKey(n))).length;
  const line = readingLine({ total: news.length, read: readCount, latest: dayId === latestId, dayId, loading: loading && !days.length, failed: !!st.error && !days.length, empty: !days.length });

  // Keep the widget on the newest day, whatever day you're browsing.
  useEffect(() => { syncWidget(days[0], read[days[0]?.date || ''] || []); }, [st.feed, read]);

  const setKeys = (keys: string[], on: boolean) => {
    if (!dayId) return;
    const s = new Set(read[dayId] || []);
    keys.forEach(k => (on ? s.add(k) : s.delete(k)));
    const next = { ...read, [dayId]: [...s] };
    setRead(next); saveRead(next, days.map(d => d.date));
  };
  const openStory = (n: News) => { setKeys([storyKey(n)], true); openLink(n.url); };

  const setTried = (k: string, on: boolean) => { const n = { ...tried, [k]: on }; if (!on) delete n[k]; setTriedMap(n); saveTried(n); };
  const updatePrefs = async (p: Prefs) => { setPrefs(p); await savePrefs(p); };
  const setNudge = async (on: boolean) => {
    if (on) {
      const perm = await permission(true);
      setPermDenied(perm !== 'granted');
      await updatePrefs({ ...prefs, nudge: perm === 'granted', askedNudge: true });
    } else { await cancelNudges(); setPermDenied(false); await updatePrefs({ ...prefs, nudge: false, askedNudge: true }); }
  };

  const notes: string[] = [];
  if (st.error && days.length) notes.push(st.source === 'cache' ? "Couldn't reach the feed, so this is the copy saved on your phone. Pull down to try again." : "Couldn't reach the feed. Pull down to try again.");
  if (latestId && dayId === latestId && latestId < ymd(new Date())) notes.push(`Today's refresh hasn't landed yet. It usually arrives around 6:40 AM ET, so this is ${dayLabel(latestId, { weekday: 'long' })}'s briefing.`);

  const tabs: [Tab, string][] = [['today', 'Today'], ['library', 'Library'], ['settings', 'Settings']];
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <StatusBar style="auto" />
      <View style={{ flex: 1 }}>
        {tab === 'today' && (
          <Today feed={st.feed} day={day} dayId={dayId} setDay={id => { pinnedDay.current = id !== latestId; setDayId(id); }}
            readKeys={readKeys} toggleRead={(k, on) => setKeys([k], on)} openStory={openStory} markAll={() => setKeys(news.map(storyKey), true)}
            line={line} notes={notes} tried={tried} setTried={setTried} refreshing={refreshing} onRefresh={() => refresh(true)}
            showNudgeAsk={!prefs.askedNudge && !prefs.nudge && readCount > 0} onNudge={yes => (yes ? setNudge(true) : updatePrefs({ ...prefs, askedNudge: true }))} />
        )}
        {tab === 'library' && <Library feed={st.feed} tried={tried} />}
        {tab === 'settings' && <Settings prefs={prefs} setNudge={setNudge} setTime={(h, m) => updatePrefs({ ...prefs, hour: h, minute: m })} permDenied={permDenied} fetchedAt={st.fetchedAt} source={st.source} isExpoGo={expoGo} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 3, borderTopColor: c.rule, backgroundColor: c.canvas, paddingBottom: ins.bottom }}>
        {tabs.map(([k, l]) => {
          const on = tab === k;
          return (
            <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ paddingHorizontal: space.s2, paddingVertical: space.s1, borderBottomWidth: 3, borderBottomColor: on ? c.red : 'transparent' }}>
                <T w={on ? 'bold' : 'medium'} size={15} color={on ? c.ink : c.muted}>{l}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  const [ok] = useFonts({ Newsreader_500Medium, Newsreader_600SemiBold, Newsreader_700Bold, Roboto_400Regular, Roboto_500Medium, Roboto_700Bold });
  if (!ok) return <View style={{ flex: 1, backgroundColor: '#ffffff' }} />;
  return <SafeAreaProvider><Shell /></SafeAreaProvider>;
}

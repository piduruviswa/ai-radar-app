import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, API_URL, messageOf } from '../api';
import { Button, Empty, Note, SaveButton, T } from '../components/ui';
import { dayLabel, safeUrl } from '../feed';
import { Item, KIND_LABEL, tipItem, wordItem } from '../items';
import { font, radius, space, useColors } from '../theme';
import type { Feed } from '../types';
import type { Personal } from '../usePersonal';

type Row = { k: string; title: string; label: string; body?: string; extra?: string; item?: Item; day?: string };
type Mode = 'saved' | 'days' | 'words' | 'tips';
type PastDay = { date: string; headline: string };
const MODES: [Mode, string][] = [['saved', 'Saved'], ['days', 'Past days'], ['words', 'AI words'], ['tips', 'Tips']];
const SEARCH: Record<Mode, string> = { saved: 'Search what you saved', days: 'Search headlines', words: 'Search words', tips: 'Search tips or a tool name' };
const PAGE = 60; // the server sends this many days at a time
const unq = (s?: string) => String(s || '').replace(/^["“]+|["”]+$/g, '');
const short = (d: string) => dayLabel(d, { month: 'short', day: 'numeric' });

export default function Library({ feed, me, open, openPast, onSignIn }: {
  feed: Feed | null; me: Personal; open: (i: Item) => void; openPast: (day: string) => Promise<string | null>; onSignIn?: () => void;
}) {
  const c = useColors(); const ins = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('saved');
  const [q, setQ] = useState('');
  const [older, setOlder] = useState<PastDay[]>([]);
  const [more, setMore] = useState(!!API_URL);
  const [loading, setLoading] = useState(false); // the list of older days
  const [opening, setOpening] = useState<string | null>(null); // the day being opened
  const [err, setErr] = useState('');
  const { bookmarks, tried, savedKeys, toggleSaved } = me;

  const loadOlder = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const last = older[older.length - 1]?.date;
      const { days } = await api<{ days: PastDay[] }>('GET', `/v1/days${last ? `?before=${last}` : ''}`);
      setOlder(o => [...o, ...days]); setMore(days.length === PAGE);
    } catch (e) { setErr(messageOf(e)); }
    setLoading(false);
  }, [older]);
  useEffect(() => { if (mode === 'days' && API_URL && !older.length) loadOlder(); }, [mode]);

  const openDay = async (day: string) => {
    if (opening) return;
    setOpening(day); setErr('');
    const e = await openPast(day);
    if (e) { setErr(e); setOpening(null); } // on success this screen is gone
  };

  const saved: Row[] = useMemo(() => bookmarks.map(b => {
    const id = b.key.slice(b.key.indexOf(':') + 1);
    const body = b.kind === 'word' ? feed?.glossary?.[id]?.simple : b.kind === 'tip' ? feed?.tips?.[id]?.how : undefined;
    return { k: b.key, title: b.title, label: [KIND_LABEL[b.kind], b.source, b.day ? short(b.day) : ''].filter(Boolean).join(', '), body, item: b };
  }), [bookmarks, feed]);
  const days: Row[] = useMemo(() => {
    const m = new Map<string, string>(older.map(d => [d.date, d.headline]));
    (feed?.days || []).forEach(d => m.set(d.date, d.headline || d.news?.[0]?.title || ''));
    return [...m].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, title]) => ({ k: day, day, title, label: dayLabel(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) }));
  }, [older, feed]);
  const words: Row[] = useMemo(() => Object.entries(feed?.glossary || {}).map(([k, v]) => ({ k, title: v.term, label: v.cat || '', body: v.simple || '', extra: v.example ? `“${unq(v.example)}”` : undefined, item: wordItem(k, v) }))
    .sort((a, b) => String(a.title).localeCompare(String(b.title))), [feed]);
  const tips: Row[] = useMemo(() => Object.entries(feed?.tips || {}).sort((a, b) => (+(b[1].order || 0)) - (+(a[1].order || 0)))
    .map(([k, t]) => ({ k, title: t.title, label: [t.tool, t.kind, t.added ? short(t.added) : '', tried[k] ? 'tried' : ''].filter(Boolean).join(', '), body: t.how || '', extra: t.try ? `Try this: ${t.try}` : undefined, item: tipItem(k, t, t.added) })), [feed, tried]);

  const all = { saved, days, words, tips }[mode];
  const s = q.trim().toLowerCase();
  const list = all.filter(r => !s || `${r.title} ${r.body || ''} ${r.label}`.toLowerCase().includes(s));
  const empty = all.length ? (mode === 'days' && more ? 'No match in the days loaded so far.' : 'No match. Try a shorter word.') : {
    saved: 'Nothing saved yet. Tap Save on any story, video or tip and it will wait for you here.',
    days: loading ? 'Getting past briefings…' : 'Past briefings show up here.',
    words: 'The library fills up as the morning refresh adds more.', tips: 'The library fills up as the morning refresh adds more.',
  }[mode];

  return (
    <View style={{ flex: 1, backgroundColor: c.canvas, paddingTop: ins.top + space.s3 }}>
      <View>
        <T w="bold" size={28} accessibilityRole="header" style={{ paddingHorizontal: space.s3 }}>Library</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: c.line }} contentContainerStyle={{ paddingHorizontal: space.s2 }}>
          {MODES.map(([k, l]) => (
            <Pressable key={k} onPress={() => { setMode(k); setQ(''); setErr(''); }} accessibilityRole="tab" accessibilityState={{ selected: mode === k }}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space.s2, marginRight: space.s2, borderBottomWidth: 2, borderBottomColor: mode === k ? c.ink : 'transparent' }}>
              <T w={mode === k ? 'bold' : 'medium'} size={15} color={mode === k ? c.ink : c.muted}>{l}</T>
            </Pressable>
          ))}
        </ScrollView>
        <TextInput maxFontSizeMultiplier={1.8} value={q} onChangeText={setQ} placeholder={SEARCH[mode]} placeholderTextColor={c.muted} clearButtonMode="while-editing" autoCorrect={false} accessibilityLabel={SEARCH[mode]}
          style={{ marginTop: space.s3, marginHorizontal: space.s3, minHeight: 44, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: space.s3, color: c.ink, fontFamily: font.regular, fontSize: 16 }} />
      </View>
      <FlatList key={mode} data={list} keyExtractor={r => r.k} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.s3, paddingBottom: space.s5 }}
        ListHeaderComponent={<>
          {err ? <Note>{err}</Note> : null}
          {mode === 'saved' && onSignIn && saved.length > 0 && (
            <Pressable onPress={onSignIn} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><T size={15} color={c.muted}>Saved on this phone only. <T w="semi" size={15} color={c.link}>Sign in to keep them everywhere</T></T></Pressable>
          )}
        </>}
        ListEmptyComponent={<Empty>{empty}</Empty>}
        ListFooterComponent={mode === 'days' && more && (older.length > 0 || err) ? <View style={{ paddingTop: space.s3 }}><Button kind="secondary" title={loading ? 'Loading…' : err ? 'Try again' : 'Show older days'} disabled={loading} onPress={loadOlder} /></View> : undefined}
        renderItem={({ item: r, index }) => {
          const it = r.item; const link = !!it && !!safeUrl(it.url);
          const text = (<>
            <T size={13} color={c.muted}>{r.label}</T>
            <T w="semi" size={17} lines={mode === 'saved' ? 3 : undefined}>{r.title}</T>
            {r.body ? <T size={15} color={c.body} style={{ marginTop: 2 }}>{r.body}</T> : null}
            {r.extra ? <T size={14} color={c.muted} style={{ marginTop: space.s1, fontStyle: mode === 'words' ? 'italic' : 'normal' }}>{r.extra}</T> : null}
          </>);
          return (
            <View style={{ paddingVertical: space.s3, borderTopWidth: index ? 1 : 0, borderTopColor: c.line, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
              {/* Not pressable when there's nothing to open, or VoiceOver calls the entry "dimmed". */}
              {link || r.day ? <Pressable onPress={() => (r.day ? openDay(r.day) : open(it!))} accessibilityRole={link ? 'link' : 'button'} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}>{text}</Pressable>
                : <View accessible style={{ flex: 1 }}>{text}</View>}
              {it ? <SaveButton on={savedKeys.has(it.key)} onPress={() => toggleSaved(it)} title={r.title} /> : opening && opening === r.day ? <ActivityIndicator color={c.muted} /> : null}
            </View>
          );
        }} />
    </View>
  );
}

import { useMemo, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Empty, T, openLink } from '../components/ui';
import { dayLabel, safeUrl } from '../feed';
import { font, radius, space, useColors } from '../theme';
import type { Feed } from '../types';

type Row = { k: string; title: string; label: string; body: string; extra?: string; url?: string };
const unq = (s?: string) => String(s || '').replace(/^["“]+|["”]+$/g, '');

export default function Library({ feed, tried }: { feed: Feed | null; tried: Record<string, boolean> }) {
  const c = useColors(); const ins = useSafeAreaInsets();
  const [mode, setMode] = useState<'words' | 'tips'>('words');
  const [q, setQ] = useState('');
  const words: Row[] = useMemo(() => Object.entries(feed?.glossary || {}).map(([k, v]) => ({ k, title: v.term, label: v.cat || '', body: v.simple || '', extra: v.example ? `“${unq(v.example)}”` : undefined }))
    .sort((a, b) => String(a.title).localeCompare(String(b.title))), [feed]);
  const tips: Row[] = useMemo(() => Object.entries(feed?.tips || {}).sort((a, b) => (+(b[1].order || 0)) - (+(a[1].order || 0)))
    .map(([k, t]) => ({ k, title: t.title, label: [t.tool, t.kind, t.added ? dayLabel(t.added, { month: 'short', day: 'numeric' }) : '', tried[k] ? 'tried' : ''].filter(Boolean).join(' · '), body: t.how || '', extra: t.try ? `Try this: ${t.try}` : undefined, url: t.url })), [feed, tried]);
  const all = mode === 'words' ? words : tips;
  const s = q.trim().toLowerCase();
  const list = all.filter(r => !s || `${r.title} ${r.body} ${r.label}`.toLowerCase().includes(s));
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas, paddingTop: ins.top + space.s3 }}>
      <View style={{ paddingHorizontal: space.s3 }}>
        <View style={{ borderBottomWidth: 3, borderBottomColor: c.rule, paddingBottom: space.s2 }}>
          <T w="serifBold" size={32} lh={1.1} accessibilityRole="header">Library</T>
        </View>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.line }}>
          {([['words', `AI words · ${words.length}`], ['tips', `Tips · ${tips.length}`]] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => { setMode(k); setQ(''); }} accessibilityRole="tab" accessibilityState={{ selected: mode === k }}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space.s2, marginRight: space.s3, borderBottomWidth: 3, borderBottomColor: mode === k ? c.red : 'transparent' }}>
              <T w={mode === k ? 'bold' : 'medium'} size={15} color={mode === k ? c.ink : c.muted}>{l}</T>
            </Pressable>
          ))}
        </View>
        <TextInput value={q} onChangeText={setQ} placeholder={mode === 'words' ? 'Search words' : 'Search tips or a tool name'} placeholderTextColor={c.muted} clearButtonMode="while-editing" autoCorrect={false}
          accessibilityLabel={mode === 'words' ? 'Search words' : 'Search tips'}
          style={{ marginTop: space.s3, minHeight: 44, borderRadius: radius, borderWidth: 1, borderColor: c.line, paddingHorizontal: space.s3, color: c.ink, fontFamily: font.regular, fontSize: 16 }} />
      </View>
      <FlatList data={list} keyExtractor={r => r.k} keyboardDismissMode="on-drag" contentContainerStyle={{ padding: space.s3, paddingBottom: space.s5 }}
        ListEmptyComponent={<Empty>{all.length ? (mode === 'words' ? 'No match. Try a shorter word.' : 'No match. Try a tool name.') : 'The library fills up as the morning refresh adds more.'}</Empty>}
        renderItem={({ item: r, index }) => (
          <Pressable disabled={!safeUrl(r.url)} onPress={() => openLink(r.url)} accessibilityRole={safeUrl(r.url) ? 'link' : undefined}
            style={{ paddingVertical: space.s3, borderTopWidth: index ? 1 : 0, borderTopColor: c.line }}>
            <T w="bold" size={12} color={c.red}>{r.label}</T>
            <T w="serifSemi" size={19}>{r.title}</T>
            <T size={15} style={{ marginTop: 2 }}>{r.body}</T>
            {r.extra ? <T size={14} color={c.muted} style={{ marginTop: space.s1, fontStyle: mode === 'words' ? 'italic' : 'normal' }}>{r.extra}</T> : null}
          </Pressable>
        )} />
    </View>
  );
}

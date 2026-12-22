import { useRef, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TipCard from '../components/TipCard';
import { Button, Check, Chip, Empty, LinkRow, Note, Panel, Section, T, openLink } from '../components/ui';
import { dayLabel, fmtNum, safeUrl, storyKey, ymd } from '../feed';
import { space, useColors } from '../theme';
import type { Day, Feed, News } from '../types';

type Props = {
  feed: Feed | null; day: Day | null; dayId: string | null; setDay: (id: string) => void;
  readKeys: Set<string>; toggleRead: (k: string, on: boolean) => void; openStory: (n: News) => void; markAll: () => void;
  line: string; notes: string[]; refreshing: boolean; onRefresh: () => void;
  tried: Record<string, boolean>; setTried: (k: string, on: boolean) => void;
  showNudgeAsk: boolean; onNudge: (yes: boolean) => void;
};

const same = (a?: any[], b?: any[]) => !!(a && b && a.length && JSON.stringify(a) === JSON.stringify(b));
const SAME = 'Same as the day before. These sources could not be checked that morning.';
const KINDS: [string, string][] = [['all', 'All'], ['Assistants', 'Assistants'], ['Images', 'Images'], ['Video', 'Video']];
const unq = (s?: string) => String(s || '').replace(/^["“]+|["”]+$/g, '');

export default function Today(p: Props) {
  const c = useColors();
  const ins = useSafeAreaInsets();
  const stripRef = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const [tipF, setTipF] = useState('all');
  const days = p.feed?.days || [];
  const d = p.day || ({} as Day);
  const di = days.findIndex(x => x.date === p.dayId);
  const prev = di >= 0 ? days[di + 1] : undefined;
  const news = d.news || [];
  const L = news[0];
  const read = news.filter(n => p.readKeys.has(storyKey(n))).length;

  const base = days[0] ? new Date(days[0].date + 'T12:00:00') : new Date();
  const strip: { id: string; has: boolean }[] = [];
  for (let i = 13; i >= 0; i--) { const dt = new Date(base); dt.setDate(base.getDate() - i); const id = ymd(dt); strip.push({ id, has: days.some(x => x.date === id) }); }

  const words = (d.terms || []).map(k => p.feed?.glossary?.[k] && { k, ...p.feed.glossary[k] }).filter(Boolean) as any[];
  const tips = (d.tips || []).map(k => p.feed?.tips?.[k] && { k, ...p.feed.tips[k] }).filter(Boolean) as any[];
  const cnt: Record<string, number> = { all: tips.length }; tips.forEach(t => { cnt[t.kind] = (cnt[t.kind] || 0) + 1; });
  const tf = tipF !== 'all' && !cnt[tipF] ? 'all' : tipF;
  const triedN = tips.filter(t => p.tried[t.k]).length;
  const now = Date.now();
  const events = (p.feed?.events?.items || []).filter(e => { const t = Date.parse(e.start); return !isNaN(t) && t + (+(e.mins || 60)) * 60000 > now; }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const when = (t: string, o: Intl.DateTimeFormatOptions) => { try { return new Date(t).toLocaleString(undefined, o); } catch { return ''; } };
  const pad = { paddingHorizontal: space.s3 };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.canvas }} contentContainerStyle={{ paddingBottom: space.s5 }}
      refreshControl={<RefreshControl refreshing={p.refreshing} onRefresh={p.onRefresh} />}>
      {/* Masthead */}
      <View style={[pad, { paddingTop: ins.top + space.s3 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: space.s2, borderBottomWidth: 3, borderBottomColor: c.rule }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }} accessibilityRole="header">
            <View style={{ width: 14, height: 14, backgroundColor: c.red }} />
            <T w="serifBold" size={32} lh={1.1}>AI Radar</T>
          </View>
          <T size={13} color={c.muted} style={{ marginBottom: 4 }}>Daily AI briefing</T>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} ref={stripRef as any} onContentSizeChange={() => stripRef.current?.scrollToEnd({ animated: false })}
        style={{ borderBottomWidth: 1, borderBottomColor: c.line }} contentContainerStyle={{ paddingHorizontal: space.s2 }}>
        {strip.map(s => {
          const on = s.id === p.dayId;
          return (
            <Pressable key={s.id} disabled={!s.has} onPress={() => p.setDay(s.id)} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !s.has }}
              accessibilityLabel={dayLabel(s.id, { weekday: 'long', month: 'long', day: 'numeric' }) + (s.has ? '' : ', no briefing')}
              style={{ minWidth: 48, minHeight: 52, paddingHorizontal: space.s1, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: on ? c.red : 'transparent', opacity: s.has ? 1 : 0.4 }}>
              <T size={12} color={on ? c.ink : c.muted}>{dayLabel(s.id, { weekday: 'short' })}</T>
              <T w={on ? 'bold' : 'medium'} size={15} color={on ? c.ink : c.muted}>{dayLabel(s.id, { day: 'numeric' })}</T>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Hero: the lead story and your reading for the day */}
      <View style={[pad, { paddingTop: space.s4 }]}>
        <T w="bold" size={14} color={c.red}>{p.dayId ? dayLabel(p.dayId, { weekday: 'long', month: 'long', day: 'numeric' }) : 'Today'}</T>
        {L ? (
          <>
            <Pressable onPress={() => p.openStory(L)} accessibilityRole="link">
              <T w="serifSemi" size={34} lh={1.08} style={{ marginTop: space.s2 }}>{L.title}</T>
            </Pressable>
            <T size={15} color={c.muted} style={{ marginTop: space.s2 }}>{[L.source, L.date].filter(Boolean).join(' · ')}</T>
            <View style={{ flexDirection: 'row', gap: space.s2, marginTop: space.s3, flexWrap: 'wrap' }}>
              {safeUrl(L.url) && <Button title="Read the lead story ↗" label="Read the lead story" onPress={() => p.openStory(L)} />}
              {read < news.length && <Button kind="secondary" title="Mark the day as read" onPress={p.markAll} />}
            </View>
          </>
        ) : <T w="serifSemi" size={30} style={{ marginTop: space.s2 }}>{days.length ? 'No lead story this day.' : p.line}</T>}
        {p.notes.map(n => <Note key={n}>{n}</Note>)}

        <Panel highlight style={{ marginTop: space.s4, padding: space.s4 }}>
          <T w="bold" size={14}>{p.dayId && p.dayId !== days[0]?.date ? 'Your reading that day' : 'Your reading today'}</T>
          <T w="serifSemi" size={56} lh={1} style={{ marginTop: space.s2 }} accessibilityLabel={`${read} of ${news.length} stories read`}>
            {read}<T w="serif" size={24} color={c.muted}>{` / ${news.length}`}</T>
          </T>
          <T size={15} color={c.muted} style={{ marginTop: space.s1 }} accessibilityLiveRegion="polite">{p.line}</T>
          <View style={{ height: 6, backgroundColor: c.canvas, marginTop: space.s3, overflow: 'hidden' }}>
            <View style={{ height: 6, width: `${news.length ? Math.round((100 * read) / news.length) : 0}%`, backgroundColor: c.red }} />
          </View>
        </Panel>
      </View>

      <View style={[pad, { paddingTop: space.s5 }]}>
        {p.showNudgeAsk && (
          <Panel style={{ marginBottom: space.s5 }}>
            <T w="serifSemi" size={19}>Want a nudge when tomorrow's radar lands?</T>
            <T size={15} color={c.muted} style={{ marginTop: space.s1 }}>One quiet notification each morning at 7:30. No story text on your lock screen, and it skips days you've already opened the app. Change or turn it off any time in Settings.</T>
            <View style={{ flexDirection: 'row', gap: space.s2, marginTop: space.s3 }}>
              <Button small title="Yes, nudge me" onPress={() => p.onNudge(true)} />
              <Button small kind="secondary" title="Not now" onPress={() => p.onNudge(false)} />
            </View>
          </Panel>
        )}

        <Section title="Also in the brief" sub={news.length > 1 ? 'Open a story or tick it off' : undefined}>
          {news.slice(1).map((n, i) => {
            const k = storyKey(n); const r = p.readKeys.has(k);
            return (
              <View key={k + i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s3, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <T w="serifSemi" size={22} color={c.red} style={{ width: 20 }}>{i + 2}</T>
                <Pressable onPress={() => p.openStory(n)} accessibilityRole="link" style={{ flex: 1 }}>
                  <T w="serif" size={19} lines={3} color={r ? c.muted : c.ink}>{n.title}</T>
                  <T size={13} color={c.muted} style={{ marginTop: 2 }}>{[n.source, n.date].filter(Boolean).join(' · ')}</T>
                </Pressable>
                <Check on={r} onPress={() => p.toggleRead(k, !r)} label={`Read: ${n.title}`} onText="" />
              </View>
            );
          })}
          {news.length <= 1 && <Empty>{days.length ? 'Nothing else on this day.' : 'Arrives with the morning refresh.'}</Empty>}
        </Section>

        <Section title="Tips & tricks" sub={tips.length ? `${tips.length} new today${triedN ? ` · ${triedN} tried` : ''}` : 'New ways to get more done with AI, every morning'}>
          {tips.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s2, marginBottom: space.s3 }}>
              {KINDS.filter(([k]) => k === 'all' || cnt[k]).map(([k, l]) => <Chip key={k} label={l} count={cnt[k] || 0} on={tf === k} onPress={() => setTipF(k)} />)}
            </ScrollView>
          )}
          <View style={{ gap: space.s3 }}>
            {tips.filter(t => tf === 'all' || t.kind === tf).map(t => <TipCard key={t.k} t={t} tried={!!p.tried[t.k]} onTried={on => p.setTried(t.k, on)} />)}
          </View>
          {!tips.length && <Empty>{days.length ? 'No tips on this day. New ones arrive with the morning refresh.' : 'Tips arrive with the morning refresh.'}</Empty>}
        </Section>

        {(d.reads || []).length > 0 && (
          <Section title="Worth reading" sub="Longer pieces picked from today's sources">
            {(d.reads || []).slice(0, 6).map((r, i) => (
              <LinkRow key={i} url={r.url} label={r.title} first={i === 0}>
                <T w="bold" size={13} color={c.red}>{r.source}</T>
                <T w="serif" size={19} lines={2} style={{ marginTop: 2 }}>{r.title}</T>
                {r.summary ? <T size={14} color={c.muted} lines={3} style={{ marginTop: space.s1 }}>{r.summary}</T> : null}
              </LinkRow>
            ))}
          </Section>
        )}

        <Section title="Free AI webinars this week" sub="Live lessons on Maven">
          {events.length ? events.slice(0, 6).map((e, i) => (
            <LinkRow key={i} url={e.url} label={e.title} first={i === 0}>
              <T w="bold" size={13} color={c.red}>{when(e.start, { weekday: 'short', month: 'short', day: 'numeric' })} · {when(e.start, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}</T>
              <T w="serif" size={19} lines={2} style={{ marginTop: 2 }}>{e.title}</T>
              <T size={14} color={c.muted}>{[e.who, e.mins ? `${e.mins} min` : ''].filter(Boolean).join(' · ')}</T>
            </LinkRow>
          )) : <Empty>No upcoming lessons listed. The list refreshes every morning.</Empty>}
        </Section>

        <Section title="Open-weight models worldwide" sub="Free to download and run yourself">
          {(d.openModels || []).map((m, i) => (
            <LinkRow key={i} url={m.url} label={`${m.name} by ${m.org}`} first={i === 0} style={{ flexDirection: 'row', gap: space.s3 }}>
              <View style={{ borderWidth: 1, borderColor: c.ink, borderRadius: 4, paddingHorizontal: 6, height: 24, justifyContent: 'center' }}><T w="bold" size={12}>{m.cc}</T></View>
              <View style={{ flex: 1 }}>
                <T w="medium" size={16}>{m.name}</T>
                <T size={13} color={c.muted}>{[m.org, m.date].filter(Boolean).join(' · ')}</T>
                <T size={13} color={c.muted}>{[m.size, m.kind, m.license].filter(Boolean).join(' · ')}</T>
                {m.why ? <T size={14} lines={3} style={{ marginTop: space.s1 }}>{m.why}</T> : null}
              </View>
            </LinkRow>
          ))}
          {!(d.openModels || []).length && <Empty>New releases arrive with the morning refresh.</Empty>}
        </Section>

        <Section title="Key AI threads on X">
          {prev && same(d.x, prev.x) ? <Note>{SAME}</Note> : null}
          {(d.x || []).slice(0, 8).map((x, i) => (
            <LinkRow key={i} url={x.url} first={i === 0}>
              <T w="bold" size={15}>{x.name} <T size={14} color={c.muted}>{[x.handle, x.date].filter(Boolean).join(' · ')}</T></T>
              <T size={15} lines={4} style={{ marginTop: 2 }}>{x.text}</T>
              {(x.views || x.via) ? <T size={13} color={c.muted} style={{ marginTop: 2 }}>{[x.views && `${x.views} views`, x.via && `Picked by ${x.via}`].filter(Boolean).join(' · ')}</T> : null}
            </LinkRow>
          ))}
          {!(d.x || []).length && <Empty>Threads arrive with the morning refresh.</Empty>}
        </Section>

        <Section title="Research papers">
          {(d.papers || []).slice(0, 3).map((x, i) => (
            <LinkRow key={i} url={x.url} first={i === 0}><T w="serif" size={19} lines={2}>{x.title}</T>{x.summary ? <T size={14} color={c.muted} lines={3} style={{ marginTop: 2 }}>{x.summary}</T> : null}</LinkRow>
          ))}
          {!(d.papers || []).length && <Empty>Papers arrive with the morning refresh.</Empty>}
        </Section>

        <Section title="Hacker News">
          {(d.hn || []).slice(0, 5).map((h, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.s3, alignItems: 'center', borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              <View style={{ width: 52 }}><T w="serifSemi" size={20} color={c.red}>{fmtNum(h.points)}</T><T size={11} color={c.muted}>points</T></View>
              <View style={{ flex: 1 }}>
                <LinkRow url={h.url} first style={{ paddingBottom: 0 }}><T w="medium" size={15} lines={2}>{h.title}</T></LinkRow>
                <LinkRow url={h.discuss} first style={{ paddingTop: space.s1 }}><T size={13} color={c.blue}>{h.comments} comments</T></LinkRow>
              </View>
            </View>
          ))}
          {!(d.hn || []).length && <Empty>Threads arrive with the morning refresh.</Empty>}
        </Section>

        <Section title="New launches">
          {(d.launches || []).slice(0, 5).map((l, i) => (
            <LinkRow key={i} url={l.url} first={i === 0}><T w="medium" size={16}>{l.name}</T>{l.desc ? <T size={14} color={c.muted} lines={2}>{l.desc}</T> : null}</LinkRow>
          ))}
          {!(d.launches || []).length && <Empty>Launches arrive with the morning refresh.</Empty>}
        </Section>

        <Section title="YouTube videos taking off">
          {prev && same(d.takingOff, prev.takingOff) ? <Note>{SAME}</Note> : null}
          {[...(d.takingOff || []), ...(d.competitors || [])].slice(0, 8).map((v, i) => (
            <Pressable key={v.id + i} onPress={() => openLink(v.url)} accessibilityRole="link" accessibilityLabel={`${v.title}, ${v.channel}`}
              style={({ pressed }) => ({ flexDirection: 'row', gap: space.s3, paddingVertical: space.s2, opacity: pressed ? 0.6 : 1 })}>
              <Image source={{ uri: `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg` }} style={{ width: 128, height: 72, backgroundColor: c.tint }} accessibilityIgnoresInvertColors />
              <View style={{ flex: 1 }}>
                <T w="medium" size={15} lines={2}>{v.title}</T>
                <T size={13} color={c.muted}>{[v.channel, v.ago, v.views ? `${fmtNum(v.views)} views` : '', v.outlier ? `${v.outlier}× usual` : ''].filter(Boolean).join(' · ')}</T>
              </View>
            </Pressable>
          ))}
          {!(d.takingOff || []).length && !(d.competitors || []).length && <Empty>Videos arrive with the morning refresh.</Empty>}
        </Section>

        <Section title="AI words to know" sub={words.length ? `${words.length} new · in plain English` : 'In plain English'}>
          <View style={{ gap: space.s3 }}>
            {words.map(w => (
              <Panel key={w.k}>
                <T w="bold" size={12} color={c.red}>{w.cat}</T>
                <T w="serifSemi" size={21}>{w.term}</T>
                <T size={15} style={{ marginTop: 2 }}>{w.simple}</T>
                {w.example ? <T size={14} color={c.muted} style={{ marginTop: space.s1, fontStyle: 'italic' }}>“{unq(w.example)}”</T> : null}
              </Panel>
            ))}
            {!words.length && <Empty>New words arrive with the morning refresh.</Empty>}
          </View>
        </Section>

        <View style={{ borderTopWidth: 3, borderTopColor: c.rule, paddingTop: space.s3 }}>
          <T size={13} color={c.muted}>
            {d.updatedAt ? `Updated ${new Date(d.updatedAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. ` : ''}Refreshes every morning around 6:40 AM ET and keeps the last 14 days.
          </T>
        </View>
      </View>
    </ScrollView>
  );
}

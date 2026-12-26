import { ReactNode, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TipCard from '../components/TipCard';
import { Button, Card, Check, Chip, Empty, Note, PAD, Rail, SaveButton, Section, T, Thumb } from '../components/ui';
import { dayLabel, fmtNum, plural, refreshTime, storyKey, ymd } from '../feed';
import { hnItem, Item, launchItem, modelItem, paperItem, postItem, readItem, storyItem, tipItem, videoItem, webinarItem, wordItem } from '../items';
import { DEFAULT_TINT, radius, space, tintPanel, useColors } from '../theme';
import type { Day, Feed } from '../types';

type Props = {
  feed: Feed | null; current: boolean; failed: boolean; day: Day | null; dayId: string | null; setDay: (id: string) => void;
  readKeys: Set<string>; setRead: (items: Item[], on: boolean) => void; open: (item: Item) => void;
  savedKeys: Set<string>; toggleSaved: (item: Item) => void; onSignIn?: () => void;
  line: string; notes: string[]; refreshing: boolean; onRefresh: () => void;
  tried: Record<string, boolean>; setTried: (k: string, on: boolean) => void;
  showNudgeAsk: boolean; onNudge: (yes: boolean) => void;
};

const same = (a?: any[], b?: any[]) => !!(a && b && a.length && JSON.stringify(a) === JSON.stringify(b));
const KINDS: [string, string][] = [['all', 'All'], ['Assistants', 'Assistants'], ['Images', 'Images'], ['Video', 'Video']];
const SAME = 'Same as the day before. These sources could not be checked that morning.';
const unq = (s?: string) => String(s || '').replace(/^["“]+|["”]+$/g, '');
function listJoin(a: string[]) { return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`; }
function rel(iso: string) {
  const t = new Date(iso); if (isNaN(+t)) return '';
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d1 = new Date(t); d1.setHours(0, 0, 0, 0);
  const diff = Math.round((+d1 - +d0) / 86400000);
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : t.toLocaleDateString(undefined, { weekday: 'long' });
  return `${day}, ${t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

export default function Today(p: Props) {
  const c = useColors();
  const darkMode = useColorScheme() === 'dark';
  const ins = useSafeAreaInsets();
  const [tipF, setTipF] = useState('all');
  const [deeper, setDeeper] = useState(false);
  const stripRef = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const days = p.feed?.days || [];
  const d = p.day || ({} as Day);
  const di = days.findIndex(x => x.date === p.dayId);
  const prev = di >= 0 ? days[di + 1] : undefined;
  const latest = p.dayId === days[0]?.date;
  const news = d.news || [];
  const read = news.filter(n => p.readKeys.has(storyKey(n))).length;
  const vids = [...(d.takingOff || []), ...(d.competitors || []).filter(v => !(d.takingOff || []).some(t => t.id === v.id))];
  const top = vids[0];
  const tips = (d.tips || []).map(k => p.feed?.tips?.[k] && { k, ...p.feed.tips[k] }).filter(Boolean) as any[];
  const cnt: Record<string, number> = { all: tips.length }; tips.forEach(t => { cnt[t.kind] = (cnt[t.kind] || 0) + 1; });
  const tf = tipF !== 'all' && !cnt[tipF] ? 'all' : tipF;
  const words = (d.terms || []).map(k => p.feed?.glossary?.[k] && { k, ...p.feed.glossary[k] }).filter(Boolean) as any[];
  const now = Date.now();
  const events = (p.feed?.events?.items || []).filter(e => { const t = Date.parse(e.start); return !isNaN(t) && t + (+(e.mins || 60)) * 60000 > now; }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const strip: { id: string; has: boolean }[] = [];
  const base = days[0] ? new Date(days[0].date + 'T12:00:00') : new Date();
  for (let i = 13; i >= 0; i--) { const dt = new Date(base); dt.setDate(base.getDate() - i); const id = ymd(dt); strip.push({ id, has: days.some(x => x.date === id) }); }

  const day = d.date;
  const save = (i: Item, inRow = false) => <SaveButton inRow={inRow} on={p.savedKeys.has(i.key)} onPress={() => p.toggleSaved(i)} title={i.title} />;

  const lead = d.headline || news[0]?.title;
  const counts = listJoin([vids.length && plural(vids.length, 'video'), news.length && plural(news.length, 'story', 'stories'), tips.length && plural(tips.length, 'tip'), latest && events.length && plural(events.length, 'free webinar')].filter(Boolean) as string[]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.canvas }} contentContainerStyle={{ paddingBottom: space.s6 }}
      refreshControl={<RefreshControl refreshing={p.refreshing} onRefresh={p.onRefresh} />}>
      <View style={{ paddingTop: ins.top + 12, paddingHorizontal: PAD, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
        <T w="bold" size={18} accessibilityRole="header">AI Radar</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.s3 }}>
          <T size={15} color={c.muted}>{p.dayId ? dayLabel(p.dayId, { weekday: p.onSignIn ? 'short' : 'long', month: 'short', day: 'numeric' }) : ''}</T>
          {p.onSignIn && <Pressable onPress={p.onSignIn} accessibilityRole="button" hitSlop={12}><T w="semi" size={15} color={c.link}>Sign in</T></Pressable>}
        </View>
      </View>

      {strip.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} ref={stripRef as any} onContentSizeChange={() => stripRef.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={{ gap: 6, paddingHorizontal: PAD, paddingVertical: 12 }}>
          {strip.map(s2 => {
            const on = s2.id === p.dayId;
            return (
              <Pressable key={s2.id} disabled={!s2.has} onPress={() => p.setDay(s2.id)} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !s2.has }}
                accessibilityLabel={dayLabel(s2.id, { weekday: 'long', month: 'long', day: 'numeric' }) + (s2.has ? '' : ', no briefing')}
                style={{ minWidth: 48, minHeight: 48, paddingHorizontal: 6, paddingVertical: 4, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.button : c.card, borderWidth: on ? 0 : 1, borderColor: c.line, opacity: s2.has ? 1 : 0.4 }}>
                <T size={11} lh={1.2} color={on ? c.onButton : c.muted}>{dayLabel(s2.id, { weekday: 'short' })}</T>
                <T w="semi" size={15} lh={1.2} color={on ? c.onButton : c.ink}>{dayLabel(s2.id, { day: 'numeric' })}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <View style={{ paddingHorizontal: PAD, paddingTop: strip.length > 1 ? space.s1 : space.s3 }}>
        {p.notes.map(n => <Note key={n}>{n}</Note>)}
        {lead ? (
          <T w="semi" size={22} lh={1.28} accessibilityRole="summary">
            {lead.replace(/\.?$/, '.')} <T w="semi" size={22} lh={1.28} color={c.muted}>{counts ? `${counts} ${p.current ? 'today' : latest ? 'in this briefing' : 'that day'}.` : ''}</T>
          </T>
        ) : <T w="semi" size={24} color={c.muted}>{p.line}</T>}
        {p.failed && <View style={{ marginTop: space.s3 }}><Button title={p.refreshing ? 'Trying…' : 'Try again'} disabled={p.refreshing} onPress={p.onRefresh} /></View>}
      </View>

      {top && (
        <View style={{ marginHorizontal: PAD, marginTop: space.s4, borderRadius: 16, overflow: 'hidden', backgroundColor: tintPanel(top.tint || DEFAULT_TINT, darkMode) }}>
          <Pressable onPress={() => p.open(videoItem(top, day))} accessibilityRole="link" accessibilityLabel={`${top.title}, ${top.channel}. Watch on YouTube`} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
          <Thumb id={top.id} width="100%" radiusPx={0} />
          <View style={{ padding: space.s3, paddingBottom: 0, gap: 8 }}>
            <T size={15} color={darkMode ? c.body : '#33363d'}>{top.perHour ? `Fastest-growing AI video, ${fmtNum(top.perHour)} views an hour` : p.current ? 'Top AI video today' : 'Top AI video'}</T>
            <T w="bold" size={22} lh={1.2}>{top.title}</T>
            <T size={15} color={darkMode ? c.body : '#33363d'}>{[top.channel, top.ago, top.views ? `${fmtNum(top.views)} views` : ''].filter(Boolean).join(', ')}</T>
          </View>
          </Pressable>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: space.s3, paddingTop: 14 }}><Button title="Watch on YouTube" onPress={() => p.open(videoItem(top, day))} />{save(videoItem(top, day), true)}</View>
        </View>
      )}

      {vids.length > 1 && (
        <Section title="More videos" sub="Sorted by how fast they're gaining views, then the newest uploads" flush>
          {prev && same(d.takingOff, prev.takingOff) ? <View style={{ paddingHorizontal: PAD }}><Note>{SAME}</Note></View> : null}
          <Rail>
            {vids.slice(1, 10).map((v, i) => (
              <View key={v.id + i} style={{ width: 220, gap: space.s2 }}>
              <Pressable onPress={() => p.open(videoItem(v, day))} accessibilityRole="link" accessibilityLabel={`${v.title}, ${v.channel}`} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}>
                <Thumb id={v.id} width={220} />
                <T w="semi" size={15} lh={1.3} lines={2} style={{ marginTop: space.s2 }}>{v.title}</T>
                <T size={13} color={c.muted}>{[v.channel, v.perHour ? `${fmtNum(v.perHour)} views an hour` : v.views ? `${fmtNum(v.views)} views` : v.ago].filter(Boolean).join(', ')}</T>
              </Pressable>
              {save(videoItem(v, day))}
              </View>
            ))}
          </Rail>
        </Section>
      )}

      <Section title="The news">
        {news.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: -6 }}>
            <View style={{ width: 96, height: 6, borderRadius: 999, backgroundColor: c.soft, overflow: 'hidden' }} accessible accessibilityRole="progressbar" accessibilityLabel={`${read} of ${news.length} read`}>
              <View style={{ height: 6, width: `${Math.round((100 * read) / news.length)}%`, backgroundColor: c.success }} />
            </View>
            <T size={14} color={c.muted} accessibilityLiveRegion="polite">{read} of {news.length} read</T>
            {read < news.length && <Button small kind="secondary" title="Mark all read" onPress={() => p.setRead(news.map(n => storyItem(n, day)), true)} />}
          </View>
        )}
        <T size={15} color={c.muted} style={{ marginTop: space.s2, marginBottom: space.s2 }}>{news.length ? (read >= news.length ? p.line : "Most important first. Tick a story off when you've read it.") : ''}</T>
        {news.map((n, i) => {
          const k = storyKey(n); const r = p.readKeys.has(k);
          return (
            <View key={k + i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: c.line }}>
              <Pressable onPress={() => { p.setRead([storyItem(n, day)], true); p.open(storyItem(n, day)); }} accessibilityRole={n.summary ? 'button' : 'link'} disabled={!n.summary && !n.url} style={({ pressed }) => ({ flex: 1, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
                <T w="semi" size={16} lh={1.35} color={r ? c.muted : c.ink}>{n.title}</T>
                <T size={13} color={c.muted}>{[n.source, n.date].filter(Boolean).join(', ')}</T>
              </Pressable>
              {save(storyItem(n, day), true)}
              <Check on={r} onPress={() => p.setRead([storyItem(n, day)], !r)} label={`Read: ${n.title}`} onText="" />
            </View>
          );
        })}
        {!news.length && <Empty>{days.length ? 'No stories on this day.' : 'Arrives with the morning refresh.'}</Empty>}
      </Section>

      {/* Below the list, because it appears on the first tick and must not move the rows being ticked. */}
      {p.showNudgeAsk && (
        <View style={{ paddingHorizontal: PAD, paddingTop: space.s4 }}>
          <Card>
            <T w="semi" size={16}>Want a nudge each morning?</T>
            <T size={14} color={c.muted} style={{ marginTop: space.s1 }}>One quiet notification each morning at 7:30. No story text on your lock screen, and it skips days you've already opened the app. You can change it in Settings.</T>
            <View style={{ flexDirection: 'row', gap: space.s2, marginTop: 12 }}>
              <Button small title="Yes, nudge me" onPress={() => p.onNudge(true)} />
              <Button small kind="secondary" title="Not now" onPress={() => p.onNudge(false)} />
            </View>
          </Card>
        </View>
      )}

      {(d.x || []).length > 0 && (
        <Section title="Posts on X" sub="Our short summaries, not quotes. Tap one for the original post." flush>
          {prev && same(d.x, prev.x) ? <View style={{ paddingHorizontal: PAD }}><Note>{SAME}</Note></View> : null}
          <Rail>
            {(d.x || []).slice(0, 8).map((x, i) => (
              <Card key={i} width={270} onPress={() => p.open(postItem(x, day))} label={`Summary of a post by ${x.name || x.handle || 'an AI builder'}: ${x.text}`} footer={save(postItem(x, day))}>
                <T size={14} color={c.muted} lines={1}><T w="semi" size={14}>{x.name}</T> {[x.handle, x.date].filter(Boolean).join(', ')}</T>
                <T size={15} lh={1.45} lines={6} style={{ marginTop: 6 }}>{x.text}</T>
              </Card>
            ))}
          </Rail>
        </Section>
      )}

      <Section title="Try today" sub={tips.length ? `Small things that save time at work. ${tips.length} new.` : 'Small things that save time at work'} flush>
        {tips.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s2, paddingHorizontal: PAD, marginBottom: 12 }}>
            {KINDS.filter(([k]) => k === 'all' || cnt[k]).map(([k, l]) => <Chip key={k} label={l} count={cnt[k] || 0} on={tf === k} onPress={() => setTipF(k)} />)}
          </ScrollView>
        )}
        {tips.length ? <Rail>{tips.filter(t => tf === 'all' || t.kind === tf).map(t => <TipCard key={t.k} t={t} tried={!!p.tried[t.k]} onTried={on => p.setTried(t.k, on)} onOpen={() => p.open(tipItem(t.k, t, day))} save={save(tipItem(t.k, t, day), true)} />)}</Rail>
          : <View style={{ paddingHorizontal: PAD }}><Empty>New tips arrive with the morning refresh.</Empty></View>}
      </Section>

      {latest && (
        <Section title="Free webinars" sub="From Maven, this week" flush>
          {events.length ? (
            <Rail>
              {events.slice(0, 10).map((e, i) => (
                <Card key={i} width={230} onPress={() => p.open(webinarItem(e, day))} label={e.title} footer={save(webinarItem(e, day))}>
                  <T w="semi" size={14}>{rel(e.start)}</T>
                  <T w="semi" size={16} lh={1.3} lines={3} style={{ marginTop: space.s1 }}>{e.title}</T>
                  <T size={13} color={c.muted} lines={1}>{e.who}</T>
                </Card>
              ))}
            </Rail>
          ) : <View style={{ paddingHorizontal: PAD }}><Empty>No upcoming lessons listed. The list refreshes every morning.</Empty></View>}
        </Section>
      )}

      {(d.reads || []).length > 0 && (
        <Section title="Worth reading" sub="Longer pieces from the day's sources" flush>
          <Rail>
            {(d.reads || []).slice(0, 6).map((r, i) => (
              <Card key={i} width={260} onPress={() => p.open(readItem(r, day))} label={r.title} footer={save(readItem(r, day))}>
                <T size={13} color={c.muted}>{r.source}</T>
                <T w="semi" size={16} lh={1.3} lines={3} style={{ marginTop: 2 }}>{r.title}</T>
                {r.summary ? <T size={14} color={c.body} lines={3} style={{ marginTop: space.s1 }}>{r.summary}</T> : null}
              </Card>
            ))}
          </Rail>
        </Section>
      )}

      <View style={{ paddingHorizontal: PAD, paddingTop: space.s5 }}>
        <Pressable onPress={() => setDeeper(x => !x)} accessibilityRole="button" accessibilityState={{ expanded: deeper }}
          style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.s3, borderTopWidth: 1, borderBottomWidth: deeper ? 0 : 1, borderColor: c.line }}>
          <View style={{ flex: 1, paddingVertical: space.s1 }}><T w="bold" size={20} lh={1.3}>Go deeper</T><T size={14} color={c.muted}>Open models, papers, Hacker News, launches and AI words</T></View>
          <T w="semi" size={18} color={c.muted}>{deeper ? '−' : '+'}</T>
        </Pressable>
      </View>
      {deeper && (<>
      {(d.openModels || []).length > 0 && (
        <Section title="Open models" sub="Free to download and run yourself">
          {(d.openModels || []).map((m, i) => (
            <ItemRow key={i} first={i === 0} onPress={() => p.open(modelItem(m, day))} label={m.org ? `${m.name} by ${m.org}` : m.name} save={save(modelItem(m, day), true)}>
              <T w="semi" size={16}>{m.name} <T size={14} color={c.muted}>{[m.org, m.country].filter(Boolean).join(', ')}</T></T>
              {m.why ? <T size={14} color={c.body} lines={3}>{m.why}</T> : null}
              <T size={13} color={c.muted}>{[m.size, m.license].filter(Boolean).join(', ')}</T>
            </ItemRow>
          ))}
        </Section>
      )}

      {(d.papers || []).length + (d.hn || []).length + (d.launches || []).length > 0 && (
        <Section title="Also worth a look" sub="Papers, Hacker News and new launches">
          {[
            ...(d.launches || []).slice(0, 5).map(l => ({ s: l.desc, item: launchItem(l, day), k: 'Launch' })),
            ...(d.papers || []).slice(0, 3).map(x => ({ s: x.summary, item: paperItem(x, day), k: 'Paper' })),
            ...(d.hn || []).slice(0, 5).map(h => ({ s: [h.points != null && `${fmtNum(h.points)} ${h.points === 1 ? 'point' : 'points'}`, h.comments != null && plural(h.comments, 'comment')].filter(Boolean).join(', '), item: hnItem(h, day), k: 'Hacker News' })),
          ].map((r, i) => (
            <ItemRow key={i} first={i === 0} onPress={() => p.open(r.item)} label={r.item.title} save={save(r.item, true)}>
              <T size={13} color={c.muted}>{r.k}</T>
              <T w="semi" size={15} lh={1.35} lines={2}>{r.item.title}</T>
              {r.s ? <T size={14} color={c.body} lines={2}>{r.s}</T> : null}
            </ItemRow>
          ))}
        </Section>
      )}

      {words.length > 0 && (
        <Section title="Words to know" sub="In plain English" flush>
          <Rail>
            {words.map(w => (
              <Card key={w.k} width={260} footer={save(wordItem(w.k, w, day))}>
                <T size={13} color={c.muted}>{w.cat}</T>
                <T w="semi" size={17}>{w.term}</T>
                <T size={14} color={c.body} style={{ marginTop: space.s1 }}>{w.simple}</T>
                {w.example ? <T size={13} color={c.muted} style={{ marginTop: space.s1 }} lines={4}>“{unq(w.example)}”</T> : null}
              </Card>
            ))}
          </Rail>
        </Section>
      )}

      </>)}

      <View style={{ paddingHorizontal: PAD, paddingTop: space.s5 }}>
        <T size={13} color={c.muted}>
          {d.updatedAt ? `Updated ${new Date(d.updatedAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. ` : ''}Refreshes once a day, around {refreshTime()} your time. Older briefings are in Library, under Past days.
        </T>
      </View>
    </ScrollView>
  );
}

function ItemRow({ first, onPress, label, save, children }: { first: boolean; onPress: () => void; label: string; save: ReactNode; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.line }}>
      <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={({ pressed }) => ({ flex: 1, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>{children}</Pressable>
      {save}
    </View>
  );
}

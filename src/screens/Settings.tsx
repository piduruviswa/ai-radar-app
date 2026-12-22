import { Linking, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Panel as Card, Section, T } from '../components/ui';
import type { Prefs } from '../store';
import { radius, space, useColors } from '../theme';

const TIMES: [number, number][] = [[6, 45], [7, 0], [7, 30], [8, 0], [8, 30], [12, 0], [18, 0]];
const label = (h: number, m: number) => new Date(2026, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export default function Settings({ prefs, setNudge, setTime, permDenied, fetchedAt, source, isExpoGo }: {
  prefs: Prefs; setNudge: (on: boolean) => void; setTime: (h: number, m: number) => void; permDenied: boolean; fetchedAt?: number; source: string; isExpoGo: boolean;
}) {
  const c = useColors(); const ins = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.canvas }} contentContainerStyle={{ paddingTop: ins.top + space.s3, paddingHorizontal: space.s3, paddingBottom: space.s5 }}>
      <View style={{ borderBottomWidth: 3, borderBottomColor: c.rule, paddingBottom: space.s2, marginBottom: space.s4 }}><T w="serifBold" size={32} lh={1.1} accessibilityRole="header">Settings</T></View>

      <Section title="Morning nudge" sub="One quiet reminder when the new radar is ready">
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s3 }}>
            <T w="medium" size={16} style={{ flex: 1 }}>Remind me each morning</T>
            <Switch value={prefs.nudge} onValueChange={setNudge} trackColor={{ true: c.blue }} accessibilityLabel="Remind me each morning" />
          </View>
          {permDenied && <T size={14} color={c.warning} style={{ marginTop: space.s2 }}>Notifications are off for AI Radar in iOS Settings, so the nudge can't show. You can turn them on there.</T>}
          {permDenied && <Pressable onPress={() => Linking.openSettings()} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}><T w="bold" size={15} color={c.blue}>Open iOS Settings</T></Pressable>}
          {prefs.nudge && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s2, marginTop: space.s3 }}>
              {TIMES.map(([h, m]) => {
                const on = prefs.hour === h && prefs.minute === m;
                return (
                  <Pressable key={`${h}:${m}`} onPress={() => setTime(h, m)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    style={{ minHeight: 44, paddingHorizontal: space.s3, borderRadius: radius, justifyContent: 'center', backgroundColor: on ? c.ink : c.canvas, borderWidth: on ? 0 : 1, borderColor: c.line }}>
                    <T w="bold" size={15} color={on ? c.canvas : c.ink}>{label(h, m)}</T>
                  </Pressable>
                );
              })}
            </View>
          )}
          <T size={14} color={c.muted} style={{ marginTop: space.s3 }}>The radar refreshes around 6:40 AM Eastern. The nudge never includes story text, skips any day you've already opened the app, and respects Focus and Do Not Disturb.</T>
        </Card>
      </Section>

      <Section title="Home-screen widget" sub="Today's lead story and your reading score at a glance">
        <Card>
          {isExpoGo
            ? <T size={15}>Widgets need the installed AI Radar app from TestFlight. They don't run inside Expo Go.</T>
            : <T size={15}>Touch and hold your home screen, tap Edit, then Add Widget, and search for AI Radar. Pick the small or medium size. There's also a Lock Screen version.</T>}
        </Card>
      </Section>

      <Section title="About">
        <Card>
          <T size={15}>Briefings come from the same morning refresh as your AI Radar web page. This app keeps the last 14 days and stores what you've read and tried only on this phone.</T>
          <T size={14} color={c.muted} style={{ marginTop: space.s2 }}>
            {fetchedAt ? `Last checked ${new Date(fetchedAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Not checked yet'}{source === 'sample' ? ' · sample data' : source === 'cache' ? ' · saved copy' : ''}
          </T>
          <T size={14} color={c.muted} style={{ marginTop: space.s2 }}>Design matches the AI Radar web page: Swiss newspaper style, Newsreader and Roboto type.</T>
        </Card>
      </Section>
    </ScrollView>
  );
}

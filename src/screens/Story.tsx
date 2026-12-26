import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Check, openLink, SaveButton, T } from '../components/ui';
import { dayLabel, safeUrl } from '../feed';
import type { Item } from '../items';
import { space, useColors } from '../theme';
import type { News } from '../types';

export type OpenStory = { news: News; item: Item };
type Props = { story: OpenStory | null; close: () => void; read: boolean; setRead: (on: boolean) => void; saved: boolean; toggleSaved: () => void };

function Body({ story: { news: n, item }, close, read, setRead, saved, toggleSaved }: Props & { story: OpenStory }) {
  const c = useColors(); const ins = useSafeAreaInsets();
  const date = n.date || (item.day ? dayLabel(item.day, { month: 'short', day: 'numeric' }) : '');
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.canvas }} contentContainerStyle={{ padding: space.s4, paddingTop: Platform.OS === 'ios' ? space.s3 : ins.top + space.s3, paddingBottom: ins.bottom + space.s5, gap: space.s3 }}>
      <Pressable onPress={close} accessibilityRole="button" style={{ alignSelf: 'flex-end', minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}><T w="semi" size={16}>Close</T></Pressable>
      <View style={{ gap: space.s1 }}>
        <T size={15} color={c.muted}>{[n.source, date].filter(Boolean).join(', ')}</T>
        <T w="bold" size={24} accessibilityRole="header">{n.title}</T>
      </View>
      <T size={17} lh={1.5} color={c.body}>{n.summary}</T>
      {n.why ? <View style={{ gap: space.s1, borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.s3 }}><T w="bold" size={17} accessibilityRole="header">Why it matters</T><T size={17} lh={1.5} color={c.body}>{n.why}</T></View> : null}
      {safeUrl(n.url) ? <View style={{ marginTop: space.s2 }}><Button title={n.source ? `Read the full story at ${n.source}` : 'Read the full story'} onPress={() => openLink(n.url)} /></View> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <SaveButton inRow on={saved} onPress={toggleSaved} title={n.title} />
        <Check on={read} onPress={() => setRead(!read)} label={`Read: ${n.title}`} onText="Read" offText="Mark as read" />
      </View>
    </ScrollView>
  );
}

// A story with a summary opens here first. The full article is one tap further.
export default function Story(p: Props) {
  return (
    <Modal visible={!!p.story} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={p.close}>
      <SafeAreaProvider>{p.story && <Body {...p} story={p.story} />}</SafeAreaProvider>
    </Modal>
  );
}

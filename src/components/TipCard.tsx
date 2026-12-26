import * as Clipboard from 'expo-clipboard';
import { ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { safeUrl } from '../feed';
import { radius, space, useColors } from '../theme';
import type { Tip } from '../types';
import { Card, Check, T } from './ui';

// "Try today" card: tool, what to do, a copy button for the steps or prompt, and a private "Tried it" mark.
export default function TipCard({ t, tried, onTried, onOpen, save, width = 290 }: { t: Tip & { k: string }; tried: boolean; onTried: (on: boolean) => void; onOpen: () => void; save: ReactNode; width?: number }) {
  const c = useColors();
  const [copied, setCopied] = useState(false);
  const text = t.try || t.how || '';
  return (
    <Card width={width} style={{ gap: 6 }}>
      <T size={14} color={c.muted} lines={2}><T w="semi" size={14}>{t.tool}</T>{t.plan ? `, ${t.plan}` : ''}</T>
      <Pressable onPress={onOpen} disabled={!safeUrl(t.url)} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}><T w="semi" size={16} lh={1.3}>{t.title}</T></Pressable>
      <T size={14} color={c.body} lines={5}>{t.how}</T>
      {t.try ? (
        <View style={{ backgroundColor: c.soft, borderRadius: 10, padding: 10 }}>
          <T size={13} color={c.muted}>Try this</T>
          <T size={13} lines={4} style={{ fontFamily: 'Menlo' }} selectable>{t.try}</T>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s2, alignItems: 'center', marginTop: 'auto', paddingTop: space.s1 }}>
        <Pressable onPress={async () => { await Clipboard.setStringAsync(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          accessibilityRole="button" accessibilityLabel={`Copy the steps for ${t.title}`}
          style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.line, justifyContent: 'center' }}>
          <T w="semi" size={14} color={copied ? c.success : c.ink}>{copied ? 'Copied' : t.try ? 'Copy the prompt' : 'Copy the steps'}</T>
        </Pressable>
        <Check on={tried} onPress={() => onTried(!tried)} label={`Tried it: ${t.title}`} onText="Tried" offText="Tried it?" />
        {save}
      </View>
    </Card>
  );
}

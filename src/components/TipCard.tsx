import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { safeUrl } from '../feed';
import { radius, space, useColors } from '../theme';
import type { Tip } from '../types';
import { Check, openLink, Panel, T } from './ui';

export default function TipCard({ t, tried, onTried }: { t: Tip & { k: string }; tried: boolean; onTried: (on: boolean) => void }) {
  const c = useColors();
  const [copied, setCopied] = useState(false);
  return (
    <Panel>
      <T w="bold" size={13} color={c.red}>{t.tool}{t.kind ? <T size={13} color={c.muted}>{`  ·  ${t.kind}`}</T> : null}{t.plan ? <T size={13} color={c.muted}>{`  ·  ${t.plan}`}</T> : null}</T>
      <T w="serifSemi" size={19} style={{ marginTop: space.s1 }}>{t.title}</T>
      {t.how ? <T size={15} style={{ marginTop: space.s1 }}>{t.how}</T> : null}
      {t.try ? (
        <View style={{ marginTop: space.s2, borderLeftWidth: 3, borderLeftColor: c.red, backgroundColor: c.canvas, padding: space.s2, gap: space.s1 }}>
          <T w="bold" size={13}>Try this</T>
          <T size={14} selectable style={{ fontFamily: 'Menlo' }}>{t.try}</T>
          <Pressable onPress={async () => { await Clipboard.setStringAsync(t.try || ''); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
            accessibilityRole="button" accessibilityLabel={`Copy the prompt for ${t.title}`}
            style={{ alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: space.s3, borderRadius: radius, borderWidth: 1, borderColor: c.line, justifyContent: 'center' }}>
            <T w="medium" size={14} color={copied ? c.success : c.ink}>{copied ? '✓ Copied' : 'Copy prompt'}</T>
          </Pressable>
        </View>
      ) : null}
      {t.why ? <T size={14} color={c.muted} style={{ marginTop: space.s2 }}>{t.why}</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.s2, gap: space.s2 }}>
        {safeUrl(t.url)
          ? <Pressable onPress={() => openLink(t.url)} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center', flex: 1 }}><T w="medium" size={14} color={c.blue} lines={1}>Source: {t.source || 'link'}</T></Pressable>
          : <T size={14} color={c.muted} style={{ flex: 1 }}>{t.source}</T>}
        <Check on={tried} onPress={() => onTried(!tried)} label={`Tried it: ${t.title}`} onText="Tried" offText="Tried it?" />
      </View>
    </Panel>
  );
}

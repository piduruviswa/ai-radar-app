import * as WebBrowser from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextProps, View, ViewStyle } from 'react-native';
import { safeUrl } from '../feed';
import { font, radius, space, useColors } from '../theme';

export function T({ w = 'regular', size = 16, color, style, lines, lh, ...rest }: TextProps & { w?: keyof typeof font; size?: number; color?: string; lines?: number; lh?: number }) {
  const c = useColors();
  const serif = w.startsWith('serif');
  return <Text numberOfLines={lines} maxFontSizeMultiplier={1.8}
    style={[{ fontFamily: font[w], fontSize: size, lineHeight: Math.round(size * (lh ?? (serif ? 1.2 : 1.5))), color: color || c.ink, letterSpacing: serif && size >= 26 ? -0.02 * size : 0 }, style]} {...rest} />;
}

export async function openLink(url?: string) {
  const u = safeUrl(url);
  if (u) await WebBrowser.openBrowserAsync(u, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
}

// Ruled section: 2px ink rule, serif title, optional dek on the right.
export function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ marginBottom: space.s6 }}>
      <View style={{ borderTopWidth: 2, borderTopColor: c.rule, paddingTop: space.s2, marginBottom: space.s3 }}>
        <T w="serifSemi" size={26} accessibilityRole="header">{title}</T>
        {sub ? <T size={14} color={c.muted}>{sub}</T> : null}
      </View>
      {children}
    </View>
  );
}

// Square tinted panel, with an optional red top rule for highlights.
export function Panel({ children, style, highlight }: { children: ReactNode; style?: ViewStyle; highlight?: boolean }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.tint, padding: space.s3 }, highlight && { borderTopWidth: 3, borderTopColor: c.red }, style]}>{children}</View>;
}

export function LinkRow({ url, children, label, style, first }: { url?: string; children: ReactNode; label?: string; style?: ViewStyle; first?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={() => openLink(url)} disabled={!safeUrl(url)} accessibilityRole="link" accessibilityLabel={label}
      style={({ pressed }) => [{ paddingVertical: space.s3, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth * 2, borderTopColor: c.line }, style, pressed && { opacity: 0.6 }]}>
      {children}
    </Pressable>
  );
}

export function Empty({ children }: { children: string }) { const c = useColors(); return <T size={15} color={c.muted} style={{ paddingVertical: space.s2 }}>{children}</T>; }

export function Note({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.warnBg, borderLeftWidth: 3, borderLeftColor: c.warning, paddingVertical: space.s2, paddingHorizontal: space.s3, marginTop: space.s3, flexDirection: 'row', gap: space.s2 }}>
      <T w="bold" size={15} color={c.warning}>ⓘ</T>
      <T size={15} color={c.warning} style={{ flex: 1 }}>{children}</T>
    </View>
  );
}

export function Button({ title, onPress, kind = 'primary', small, disabled, label }: { title: string; onPress: () => void; kind?: 'primary' | 'secondary'; small?: boolean; disabled?: boolean; label?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label || title} accessibilityState={{ disabled }}
      style={({ pressed }) => ({
        minHeight: 44, paddingHorizontal: small ? space.s3 : space.s4, borderRadius: radius, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1,
        backgroundColor: kind === 'primary' ? (pressed ? c.bluePressed : c.blue) : 'transparent',
        borderWidth: 1, borderColor: kind === 'primary' ? 'transparent' : pressed ? c.ink : c.line,
      })}>
      <T w="medium" size={16} color={kind === 'primary' ? c.onBlue : c.ink}>{title}</T>
    </Pressable>
  );
}

export function Chip({ label, count, on, onPress }: { label: string; count?: number; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ minHeight: 40, paddingHorizontal: space.s3, borderRadius: radius, justifyContent: 'center', borderWidth: 1, borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : 'transparent' }}>
      <T w="medium" size={14} color={on ? c.canvas : c.ink}>{label}{count != null ? <T w="bold" size={14} color={on ? c.canvas : c.red}>{`  ${count}`}</T> : null}</T>
    </Pressable>
  );
}

export function Check({ on, onPress, label, onText, offText }: { on: boolean; onPress: () => void; label: string; onText: string; offText?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={{ minWidth: 44, minHeight: 44, borderRadius: radius, borderWidth: 1, borderColor: on ? c.success : c.line, backgroundColor: on ? c.okBg : 'transparent', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s2, flexDirection: 'row', gap: space.s1 }}>
      <T w="bold" size={15} color={on ? c.success : c.muted}>{on ? '✓' : '○'}</T>
      {(on ? onText : offText) ? <T w="medium" size={13} color={on ? c.success : c.muted}>{on ? onText : offText}</T> : null}
    </Pressable>
  );
}

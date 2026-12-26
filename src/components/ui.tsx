import * as WebBrowser from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Image, Pressable, ScrollView, Text, TextProps, View, ViewStyle } from 'react-native';
import { safeUrl } from '../feed';
import { font, radius, space, useColors } from '../theme';

export const PAD = space.s3;

export function T({ w = 'regular', size = 16, color, style, lines, lh, ...rest }: TextProps & { w?: keyof typeof font; size?: number; color?: string; lines?: number; lh?: number }) {
  const c = useColors();
  return <Text numberOfLines={lines} maxFontSizeMultiplier={1.8}
    style={[{ fontFamily: font[w], fontSize: size, lineHeight: Math.round(size * (lh ?? (size >= 20 ? 1.25 : 1.4))), color: color || c.ink, letterSpacing: size >= 20 ? -0.015 * size : 0 }, style]} {...rest} />;
}

export async function openLink(url?: string) {
  const u = safeUrl(url);
  if (u) await WebBrowser.openBrowserAsync(u, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
}

// Plain section: a title and a few words on what it holds.
export function Section({ title, sub, children, flush }: { title: string; sub?: string; children: ReactNode; flush?: boolean }) {
  const c = useColors();
  return (
    <View style={{ paddingTop: space.s5 }}>
      <View style={{ paddingHorizontal: PAD, marginBottom: space.s3 }}>
        <T w="bold" size={19} lh={1.3} accessibilityRole="header">{title}</T>
        {sub ? <T size={14} color={c.muted}>{sub}</T> : null}
      </View>
      <View style={flush ? undefined : { paddingHorizontal: PAD }}>{children}</View>
    </View>
  );
}

export function Rail({ children }: { children: ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" contentContainerStyle={{ gap: space.s3, paddingHorizontal: PAD, paddingBottom: space.s1 }}>{children}</ScrollView>;
}

// The footer sits outside the pressable part, so VoiceOver can reach its buttons.
export function Card({ children, style, onPress, label, width, footer }: { children: ReactNode; style?: ViewStyle; onPress?: () => void; label?: string; width?: number; footer?: ReactNode }) {
  const c = useColors();
  const base: ViewStyle = { backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.card, padding: space.s3, width };
  if (footer) return (
    <View style={[base, style]}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'link' : undefined} accessibilityLabel={label} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}>{children}</Pressable>
      <View style={{ marginTop: space.s2 }}>{footer}</View>
    </View>
  );
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={({ pressed }) => [base, style, pressed && { opacity: 0.7 }]}>{children}</Pressable>;
}

export function Thumb({ id, width, radiusPx = radius.thumb }: { id: string; width: number | `${number}%`; radiusPx?: number }) {
  const c = useColors();
  return (
    <View style={{ width, aspectRatio: 16 / 9, borderRadius: radiusPx, overflow: 'hidden', backgroundColor: c.line }}>
      <Image source={{ uri: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg` }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
    </View>
  );
}

export function Empty({ children }: { children: string }) { const c = useColors(); return <T size={15} color={c.muted} style={{ paddingVertical: space.s2 }}>{children}</T>; }

export function Note({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.warnBg, borderRadius: radius.control, paddingVertical: space.s2, paddingHorizontal: space.s3, marginBottom: space.s3, flexDirection: 'row', gap: space.s2 }}>
      <T w="semi" size={15} color={c.warning}>ⓘ</T>
      <T size={15} color={c.warning} style={{ flex: 1 }}>{children}</T>
    </View>
  );
}

export function Button({ title, onPress, kind = 'primary', small, disabled, label }: { title: string; onPress: () => void; kind?: 'primary' | 'secondary'; small?: boolean; disabled?: boolean; label?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label || title} accessibilityState={{ disabled }}
      style={({ pressed }) => ({
        minHeight: 44, paddingHorizontal: small ? space.s3 : 16, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center',
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1, alignSelf: 'flex-start',
        backgroundColor: kind === 'primary' ? c.button : 'transparent', borderWidth: kind === 'primary' ? 0 : 1, borderColor: c.line,
      })}>
      <T w="semi" size={15} color={kind === 'primary' ? c.onButton : c.ink}>{title}</T>
    </Pressable>
  );
}

export function TextLink({ title, onPress, disabled, role = 'button' }: { title: string; onPress: () => void; disabled?: boolean; role?: 'button' | 'link' }) {
  const c = useColors();
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole={role} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', opacity: pressed || disabled ? 0.6 : 1 })}><T w="semi" size={15} color={c.link}>{title}</T></Pressable>;
}

export function Chip({ label, count, on, onPress }: { label: string; count?: number; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ minHeight: 44, paddingHorizontal: space.s3, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : c.card }}>
      <T w="medium" size={14} color={on ? c.canvas : c.ink}>{label}{count != null ? <T size={14} color={on ? c.canvas : c.muted}>{` ${count}`}</T> : null}</T>
    </Pressable>
  );
}

export function Check({ on, onPress, label, onText, offText }: { on: boolean; onPress: () => void; label: string; onText: string; offText?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} hitSlop={6}
      style={{ minWidth: 36, minHeight: 36, borderRadius: 999, borderWidth: 1, borderColor: on ? c.success : c.edge, backgroundColor: on ? c.okBg : c.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: onText || offText ? 12 : 0, flexDirection: 'row', gap: space.s1 }}>
      <T w="semi" size={14} color={on ? c.success : c.muted}>{on ? '✓' : ''}</T>
      {(on ? onText : offText) ? <T w="medium" size={13} color={on ? c.success : c.muted}>{on ? onText : offText}</T> : null}
    </Pressable>
  );
}

export function SaveButton({ on, onPress, title, inRow }: { on: boolean; onPress: () => void; title: string; inRow?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${on ? 'Remove from saved' : 'Save'}: ${title}`} hitSlop={6}
      style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, alignSelf: inRow ? 'center' : 'flex-start', justifyContent: 'center', borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : c.card, opacity: pressed ? 0.7 : 1 })}>
      <T w="medium" size={13} color={on ? c.canvas : c.muted}>{on ? 'Saved' : 'Save'}</T>
    </Pressable>
  );
}

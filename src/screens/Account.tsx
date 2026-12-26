import * as Apple from 'expo-apple-authentication';
import { isRunningInExpoGo } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, TextInput, TextInputProps, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, messageOf } from '../api';
import { Button, T, TextLink } from '../components/ui';
import { plural } from '../feed';
import { openPrivacy } from '../links';
import { appleSignIn, forgot, googleSignIn, login, logout, register, reset, sendVerify, serverConfig, ServerConfig, verify } from '../session';
import type { Session } from '../api';
import { font, radius, space, useColors } from '../theme';
import type { Personal } from '../usePersonal';

export type AccountView = 'register' | 'login' | 'forgot' | 'reset' | 'verify' | 'account';
const COPY: Record<AccountView, [string, string]> = {
  register: ['Create your account', 'Keep your bookmarks and reading history on every device.'],
  login: ['Welcome back', 'Sign in to pick up where you left off.'],
  forgot: ['Reset your password', "We'll email you a six-digit code."],
  reset: ['Check your email', 'If that address has an account, a code is on its way. It works for 15 minutes.'],
  verify: ['Confirm your email', "Enter the six-digit code we sent you. It proves the address is yours, so you can always get back in."],
  account: ['Your account', ''],
};

const ACTIVITY = 'Keeps a list of when you use the app and what you open, read, save and try, so we can see how AI Radar is used.';

function Field({ label, ...rest }: TextInputProps & { label: string }) {
  const c = useColors(); const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T w="medium" size={15}>{label}</T>
      <TextInput {...rest} accessibilityLabel={label} placeholderTextColor={c.muted} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} maxFontSizeMultiplier={1.8}
        style={{ minHeight: 50, borderRadius: radius.control, borderWidth: focus ? 2 : 1, borderColor: focus ? c.ink : c.line, backgroundColor: c.card, paddingHorizontal: focus ? 15 : 16, color: c.ink, fontFamily: font.regular, fontSize: 16 }} />
    </View>
  );
}

// Which outside sign-ins to offer. App Store rule 4.8: on an iPhone, Google never shows unless Apple does too.
export function outsideSignIns(cfg: ServerConfig | null, os: string, appleWorks: boolean) {
  const apple = os === 'ios' && !!cfg?.apple && appleWorks;
  return { apple, google: !!cfg?.google && (os !== 'ios' || apple) };
}

function Body({ start, me, close }: { start: AccountView; me: Personal; close: () => void }) {
  const c = useColors(); const ins = useSafeAreaInsets();
  const [view, setView] = useState<AccountView>(start);
  const dark = useColorScheme() === 'dark'; const { height } = useWindowDimensions();
  const [sheet, setSheet] = useState(0); // the sheet starts below the top of the screen, which the keyboard maths must know
  const [cfg, setCfg] = useState<ServerConfig | null>(null); const [appleWorks, setAppleWorks] = useState(false);
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [info, setInfo] = useState('');
  const [confirm, setConfirm] = useState<'delete' | 'signout' | null>(null);
  const [held, setHeld] = useState<{ s: Session; next: () => void } | null>(null); // signed in, but going on would lose the last account's changes
  const alive = useRef(true);
  useEffect(() => {
    // Expo Go can show Apple's sheet, but Apple signs the result for Expo Go, so our server rightly refuses it.
    Promise.all([serverConfig(), Platform.OS === 'ios' && !isRunningInExpoGo() ? Apple.isAvailableAsync().catch(() => false) : false])
      .then(([x, a]) => { if (alive.current) { setAppleWorks(a); setCfg(x); } }).catch(e => alive.current && setErr(messageOf(e))); 
    return () => { alive.current = false; };
  }, []);

  const go = (v: AccountView) => { setView(v); setErr(''); setInfo(''); setCode(''); setConfirm(null); setHeld(null); if (v !== 'reset') setPw(''); };
  const run = async (what: string, f: () => Promise<void>) => {
    if (busy) return;
    setBusy(what); setErr(''); setInfo('');
    try { await f(); } catch (e) {
      if (!alive.current) return;
      setErr(messageOf(e));
      if (e instanceof ApiError && e.code === 'signed_out') { await me.refresh(); go('login'); setErr('Please sign in again.'); }
    } finally { if (alive.current) setBusy(null); }
  };

  const signedOut = view === 'account' && !me.user && me.expired;
  useEffect(() => { if (signedOut) { go('login'); setErr("You've been signed out. Sign in again to send what's waiting on this phone."); } }, [signedOut]);

  const enter = async (s: Session, next: () => void, sure = false) => {
    if (!sure && me.wouldLose(s)) { setHeld({ s, next }); return; }
    setHeld(null); await me.signedIn(s);
    // Signing in is done either way. The switch in the account view shows whether this was saved.
    if (view === 'register' && agree) await me.setActivity(true).catch(() => {});
    next();
  };
  const signOut = () => run('out', async () => { if (await me.signOut()) close(); else setConfirm('signout'); });
  const actions: Partial<Record<AccountView, [string, () => Promise<void>]>> = {
    register: ['Create account', async () => {
      await enter(await register(email, pw, name), () => { if (cfg?.emailCodes) go('verify'); else close(); });
    }],
    login: ['Sign in', async () => { await enter(await login(email, pw), close); }],
    forgot: ['Send the code', async () => { await forgot(email); go('reset'); }],
    reset: ['Save new password', async () => { await enter(await reset(email, code, pw), close); }],
    verify: ['Confirm', async () => { me.updateUser((await verify(me.token()!, code)).user); close(); }],
  };
  const google = () => run('google', async () => { const s = await googleSignIn(); if (s) await enter(s, close); });
  const apple = () => run('apple', async () => { const s = await appleSignIn(); if (s) await enter(s, close); });
  const outside = outsideSignIns(cfg, Platform.OS, appleWorks);
  const entry = view === 'register' || view === 'login';

  const filled = { register: email && pw, login: email && pw, forgot: email, reset: code && pw, verify: code, account: '' }[view];
  const [title, sub] = COPY[view];
  const act = actions[view];
  const submit = () => { if (act && filled) run('submit', act[1]); };
  const reads = Object.values(me.read).reduce((n, k) => n + k.length, 0);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={sheet ? Math.max(0, height - sheet) : 0} onLayout={e => setSheet(e.nativeEvent.layout.height)} style={{ flex: 1, backgroundColor: c.canvas }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.s4, paddingTop: Platform.OS === 'ios' ? space.s3 : ins.top + space.s3, paddingBottom: ins.bottom + space.s5, gap: space.s3 }}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={{ alignSelf: 'flex-end', minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
          <T w="semi" size={16}>{view === 'verify' ? 'Later' : 'Close'}</T>
        </Pressable>
        <View style={{ gap: space.s1, marginBottom: space.s2 }}>
          <T w="bold" size={28} accessibilityRole="header">{title}</T>
          {sub ? <T size={16} color={c.muted}>{sub}</T> : null}
        </View>

        {entry && (
          <View>
            <T size={14} color={c.muted}>An account stores your email address, your name if you share it, and what you save, mark as read and try.</T>
            <TextLink role="link" title="Privacy policy" onPress={openPrivacy} />
          </View>
        )}
        {view === 'register' && (
          <Pressable onPress={() => setAgree(x => !x)} accessibilityRole="checkbox" accessibilityState={{ checked: agree }} accessibilityLabel="Record my activity too, optional" accessibilityHint={ACTIVITY} style={{ flexDirection: 'row', gap: 12, minHeight: 44 }}>
            <View style={{ width: 26, height: 26, borderRadius: 7, borderWidth: agree ? 0 : 1.5, borderColor: c.edge, backgroundColor: agree ? c.button : c.card, alignItems: 'center', justifyContent: 'center' }}>{agree ? <T w="bold" size={15} color={c.onButton} maxFontSizeMultiplier={1}>✓</T> : null}</View>
            <View style={{ flex: 1 }}><T w="medium" size={15}>Record my activity too (optional)</T><T size={14} color={c.muted}>{ACTIVITY} You can turn it off at any time, which deletes the record.</T></View>
          </Pressable>
        )}

        {entry && !cfg && !err && <View style={{ minHeight: 50, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={c.muted} /><T size={15} color={c.muted}>Loading sign-in options…</T></View>}
        {entry && (outside.apple || outside.google) && (<>
          {outside.apple && (
            <View style={{ opacity: busy ? 0.6 : 1 }}>
              <Apple.AppleAuthenticationButton onPress={apple} buttonType={Apple.AppleAuthenticationButtonType.CONTINUE} cornerRadius={radius.control}
                buttonStyle={dark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK} style={{ width: '100%', height: 50 }} />
            </View>
          )}
          {outside.google && (
            <Pressable onPress={google} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Continue with Google"
              style={({ pressed }) => ({ minHeight: 50, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', opacity: pressed || busy ? 0.6 : 1 })}>
              <Image source={require('../../assets/google-g.png')} style={{ width: 20, height: 20 }} accessibilityIgnoresInvertColors />
              <T w="semi" size={16}>{busy === 'google' ? 'Waiting for Google…' : 'Continue with Google'}</T>
            </Pressable>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: c.line }} /><T size={14} color={c.muted}>or use your email</T><View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
          </View>
        </>)}

        {view === 'register' && <Field label="Name (optional)" value={name} onChangeText={setName} autoComplete="name" textContentType="name" maxLength={80} />}
        {['register', 'login', 'forgot'].includes(view) && <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" maxLength={254} onSubmitEditing={view === 'forgot' ? submit : undefined} />}
        {['reset', 'verify'].includes(view) && <Field label="Six-digit code" value={code} onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" />}
        {['register', 'login', 'reset'].includes(view) && (
          <View style={{ gap: 6 }}>
            <Field label={view === 'reset' ? 'New password' : 'Password'} value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={200} onSubmitEditing={submit}
              autoComplete={view === 'login' ? 'current-password' : 'new-password'} textContentType={view === 'login' ? 'password' : 'newPassword'} />
            {view !== 'login' && <T size={14} color={c.muted}>At least 8 characters.</T>}
          </View>
        )}

        {view === 'account' && me.user && (<>
          <View>
            {me.user.name ? <T w="semi" size={18}>{me.user.name}</T> : null}
            <T size={16} color={me.user.name ? c.muted : c.ink}>{me.user.email}</T>
            <T size={15} color={c.muted} style={{ marginTop: space.s2 }}>{`${me.bookmarks.length} saved, ${reads} ${reads === 1 ? 'story' : 'stories'} read, ${plural(Object.keys(me.tried).length, 'tip')} tried.`}</T>
          </View>
          {!me.user.emailVerified && cfg?.emailCodes && <Button kind="secondary" title={busy === 'verify' ? 'Sending…' : 'Confirm your email'} disabled={!!busy} onPress={() => run('verify', async () => { await sendVerify(me.token()!); go('verify'); })} />}
          <View style={{ gap: space.s1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 44 }}>
              <T w="medium" size={16} style={{ flex: 1 }}>Record my activity</T>
              <Switch value={me.user.activity} disabled={!!busy} onValueChange={on => run('activity', () => me.setActivity(on))} trackColor={{ true: c.success }} accessibilityLabel="Record my activity" />
            </View>
            <T size={14} color={c.muted}>{ACTIVITY} Turning it off deletes the record.</T>
          </View>
          <Button kind="secondary" title={busy === 'out' ? 'Signing out…' : 'Sign out'} disabled={!!busy} onPress={signOut} />
          {confirm !== 'delete' ? <TextLink title="Delete account" onPress={() => setConfirm('delete')} disabled={!!busy} /> : (
            <View style={{ gap: space.s2, backgroundColor: c.warnBg, borderRadius: radius.control, padding: space.s3 }} accessibilityLiveRegion="polite">
              <T size={15}>This permanently deletes your account with its saved items, reading history and activity, and clears this phone. It can't be undone.</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 }}><Button small title={busy === 'delete' ? 'Deleting…' : 'Delete for good'} disabled={!!busy} onPress={() => run('delete', async () => { await me.deleteAccount(); close(); })} /><Button small kind="secondary" title="Keep my account" onPress={() => setConfirm(null)} /></View>
            </View>
          )}
        </>)}

        {held && (
          <View style={{ gap: space.s2 }} accessibilityLiveRegion="polite">
            <T size={15}>{`This phone still holds changes that never reached the account it was using before. If you go on as ${held.s.user.email}, they'll be lost.`}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 }}><Button small title="Go on anyway" disabled={!!busy} onPress={() => run('switch', () => enter(held.s, held.next, true))} /><Button small kind="secondary" title="Keep them" onPress={() => { logout(held.s.token); setHeld(null); }} /></View>
          </View>
        )}
        {confirm === 'signout' && (
          <View style={{ gap: space.s2 }} accessibilityLiveRegion="polite">
            <T size={15}>Some recent changes haven't reached your account yet. If you sign out now, they'll be lost.</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 }}><Button small title="Sign out anyway" onPress={() => run('out', async () => { await me.signOut(true); close(); })} /><Button small kind="secondary" title={view === 'account' ? 'Stay signed in' : 'Keep them'} onPress={() => setConfirm(null)} /></View>
          </View>
        )}
        <View accessibilityLiveRegion="polite">
          {err ? <T size={15} color={c.warning}>{err}</T> : info ? <T size={15} color={c.success}>{info}</T> : null}
        </View>
        {act && (
          <Pressable onPress={submit} disabled={!filled || !!busy} accessibilityRole="button" accessibilityState={{ disabled: !filled || !!busy, busy: busy === 'submit' }}
            style={({ pressed }) => ({ minHeight: 50, borderRadius: radius.control, backgroundColor: c.button, alignItems: 'center', justifyContent: 'center', opacity: !filled || busy ? 0.5 : pressed ? 0.8 : 1 })}>
            <T w="semi" size={16} color={c.onButton}>{busy === 'submit' ? 'One moment…' : act[0]}</T>
          </Pressable>
        )}

        {view === 'register' && <TextLink title="I already have an account" onPress={() => go('login')} />}
        {view === 'login' && me.expired && <TextLink title="Sign out and clear this phone" disabled={!!busy} onPress={signOut} />}
        {view === 'login' && <TextLink title="Create an account" onPress={() => go('register')} />}
        {view === 'login' && cfg?.emailCodes && <TextLink title="Forgot your password?" onPress={() => go('forgot')} />}
        {(view === 'forgot' || view === 'reset') && <TextLink title="Back to sign in" onPress={() => go('login')} />}
        {view === 'verify' && <TextLink title="Send a new code" disabled={!!busy} onPress={() => run('resend', async () => { await sendVerify(me.token()!); setInfo('A new code is on its way.'); })} />}

        {view === 'account' && <TextLink role="link" title="Privacy policy" onPress={openPrivacy} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function Account({ view, me, close }: { view: AccountView | null; me: Personal; close: () => void }) {
  return (
    <Modal visible={!!view} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={close}>
      <SafeAreaProvider>{view && <Body start={view} me={me} close={close} />}</SafeAreaProvider>
    </Modal>
  );
}

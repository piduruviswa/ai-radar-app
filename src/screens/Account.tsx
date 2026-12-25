import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, TextInputProps, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_URL, ApiError, messageOf } from '../api';
import { Button, T } from '../components/ui';
import { forgot, googleSignIn, login, register, reset, sendVerify, serverConfig, ServerConfig, verify } from '../session';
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

function TextLink({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', opacity: pressed || disabled ? 0.6 : 1 })}><T w="semi" size={15} color={c.link}>{title}</T></Pressable>;
}

function Body({ start, me, close }: { start: AccountView; me: Personal; close: () => void }) {
  const c = useColors(); const ins = useSafeAreaInsets();
  const [view, setView] = useState<AccountView>(start);
  const [cfg, setCfg] = useState<ServerConfig | null>(null);
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState(''); const [info, setInfo] = useState('');
  const [confirm, setConfirm] = useState<'delete' | 'signout' | null>(null);
  const alive = useRef(true);
  useEffect(() => { serverConfig().then(x => alive.current && setCfg(x)).catch(e => alive.current && setErr(messageOf(e))); return () => { alive.current = false; }; }, []);

  const go = (v: AccountView) => { setView(v); setErr(''); setInfo(''); setCode(''); setConfirm(null); if (v !== 'reset') setPw(''); };
  const run = async (what: string, f: () => Promise<void>) => {
    if (busy) return;
    setBusy(what); setErr(''); setInfo('');
    try { await f(); } catch (e) {
      if (!alive.current) return;
      setErr(messageOf(e));
      if (e instanceof ApiError && e.code === 'signed_out') { await me.refresh(); go('login'); setErr('Please sign in again.'); }
    } finally { if (alive.current) setBusy(null); }
  };

  const actions: Partial<Record<AccountView, [string, () => Promise<void>]>> = {
    register: ['Create account', async () => {
      const s = await register(email, pw, name); await me.signedIn(s);
      if (cfg?.emailCodes) go('verify'); else close();
    }],
    login: ['Sign in', async () => { await me.signedIn(await login(email, pw)); close(); }],
    forgot: ['Send the code', async () => { await forgot(email); go('reset'); }],
    reset: ['Save new password', async () => { await me.signedIn(await reset(email, code, pw)); close(); }],
    verify: ['Confirm', async () => { me.updateUser((await verify(me.token()!, code)).user); close(); }],
  };
  const google = () => run('google', async () => { const s = await googleSignIn(); if (s) { await me.signedIn(s); close(); } });

  const filled = { register: email && pw, login: email && pw, forgot: email, reset: code && pw, verify: code, account: '' }[view];
  const [title, sub] = COPY[view];
  const act = actions[view];
  const submit = () => { if (act && filled) run('submit', act[1]); };
  const reads = Object.values(me.read).reduce((n, k) => n + k.length, 0);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.canvas }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.s4, paddingTop: Platform.OS === 'ios' ? space.s3 : ins.top + space.s3, paddingBottom: ins.bottom + space.s5, gap: space.s3 }}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={{ alignSelf: 'flex-end', minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
          <T w="semi" size={16}>{view === 'verify' ? 'Later' : 'Close'}</T>
        </Pressable>
        <View style={{ gap: space.s1, marginBottom: space.s2 }}>
          <T w="bold" size={28} accessibilityRole="header">{title}</T>
          {sub ? <T size={16} color={c.muted}>{sub}</T> : null}
        </View>

        {(view === 'register' || view === 'login') && cfg?.google && (<>
          <Pressable onPress={google} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Continue with Google"
            style={({ pressed }) => ({ minHeight: 50, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', opacity: pressed || busy ? 0.6 : 1 })}>
            <Image source={require('../../assets/google-g.png')} style={{ width: 20, height: 20 }} accessibilityIgnoresInvertColors />
            <T w="semi" size={16}>{busy === 'google' ? 'Waiting for Google…' : 'Continue with Google'}</T>
          </Pressable>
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
            <T size={15} color={c.muted} style={{ marginTop: space.s2 }}>{`${me.bookmarks.length} saved, ${reads} ${reads === 1 ? 'story' : 'stories'} read, ${Object.keys(me.tried).length} tips tried.`}</T>
          </View>
          {!me.user.emailVerified && cfg?.emailCodes && <Button kind="secondary" title={busy === 'verify' ? 'Sending…' : 'Confirm your email'} disabled={!!busy} onPress={() => run('verify', async () => { await sendVerify(me.token()!); go('verify'); })} />}
          <Button kind="secondary" title={busy === 'out' ? 'Signing out…' : 'Sign out'} disabled={!!busy} onPress={() => run('out', async () => { if (await me.signOut()) close(); else setConfirm('signout'); })} />
          {confirm === 'signout' && (
            <View style={{ gap: space.s2 }} accessibilityLiveRegion="polite">
              <T size={15}>Some recent changes haven't reached your account yet. If you sign out now, they'll be lost.</T>
              <View style={{ flexDirection: 'row', gap: space.s2 }}><Button small title="Sign out anyway" onPress={() => run('out', async () => { await me.signOut(true); close(); })} /><Button small kind="secondary" title="Stay signed in" onPress={() => setConfirm(null)} /></View>
            </View>
          )}
          {confirm !== 'delete' ? <TextLink title="Delete account" onPress={() => setConfirm('delete')} disabled={!!busy} /> : (
            <View style={{ gap: space.s2, backgroundColor: c.warnBg, borderRadius: radius.control, padding: space.s3 }} accessibilityLiveRegion="polite">
              <T size={15}>This permanently removes your account, bookmarks and reading history from every device. It can't be undone.</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 }}><Button small title={busy === 'delete' ? 'Deleting…' : 'Delete for good'} disabled={!!busy} onPress={() => run('delete', async () => { await me.deleteAccount(); close(); })} /><Button small kind="secondary" title="Keep my account" onPress={() => setConfirm(null)} /></View>
            </View>
          )}
        </>)}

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
        {view === 'login' && <TextLink title="Create an account" onPress={() => go('register')} />}
        {view === 'login' && cfg?.emailCodes && <TextLink title="Forgot your password?" onPress={() => go('forgot')} />}
        {(view === 'forgot' || view === 'reset') && <TextLink title="Back to sign in" onPress={() => go('login')} />}
        {view === 'verify' && <TextLink title="Send a new code" disabled={!!busy} onPress={() => run('resend', async () => { await sendVerify(me.token()!); setInfo('A new code is on its way.'); })} />}

        {view === 'register' && <T size={14} color={c.muted}>While you're signed in, we keep a record of what you open, read, save and try. You can delete it all at any time.</T>}
        {['register', 'login', 'account'].includes(view) && <TextLink title="Privacy policy" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/privacy`)} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function Account({ view, me, close }: { view: AccountView | null; me: Personal; close: () => void }) {
  return (
    <Modal visible={!!view} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaProvider>{view && <Body start={view} me={me} close={close} />}</SafeAreaProvider>
    </Modal>
  );
}

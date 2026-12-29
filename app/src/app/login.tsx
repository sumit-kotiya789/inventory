import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoundBtn } from '../components/showcase';
import { Banner, Btn, BusyVeil, Chip, Field, LogoCoin, Rise, Txt } from '../components/ui';
import { API_URL } from '../lib/api';
import { login, useSession } from '../lib/auth';
import { errorText, useT } from '../lib/i18n';
import { goBack } from '../lib/nav';
import { setLang, usePrefs } from '../lib/prefs';
import { useColors } from '../lib/theme';

const SHOP = require('../../assets/brand/shop.jpg');

/**
 * Logo coin sitting on the bottom edge of the shop photo. It drops in with a bounce, flips once,
 * then flips again every few seconds inside its ring, showing its gold edge.
 */
function BrandCoin() {
  const c = useColors();
  const turn = useState(() => new Animated.Value(0))[0];
  const drop = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.spring(drop, { toValue: 1, damping: 9, stiffness: 110, useNativeDriver: true }).start();
    const flip = Animated.loop(
      Animated.sequence([
        Animated.delay(350),
        Animated.timing(turn, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(turn, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(3200),
      ]),
    );
    flip.start();
    return () => flip.stop();
  }, [turn, drop]);
  return (
    <Animated.View
      style={[
        st.coinRing,
        {
          backgroundColor: c.bg,
          opacity: drop.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [
            { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-70, 0] }) },
            { scale: drop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
          ],
        },
      ]}
    >
      <LogoCoin size={140} turn={turn} />
    </Animated.View>
  );
}

export default function Login() {
  const t = useT();
  const c = useColors();
  const lang = usePrefs((s) => s.lang);
  const insets = useSafeAreaInsets();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Signed in: the stock takes this screen's place, so Back leads to the showcase.
  const router = useRouter();
  const loggedIn = useSession((s) => !!s.token);
  useEffect(() => {
    if (loggedIn) router.replace('/stock');
  }, [loggedIn, router]);

  const ok = /^\+?\d{10,15}$/.test(phone.trim()) && /^\d{4,6}$/.test(pin);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await login(phone.trim(), pin);
    } catch (e) {
      setError(errorText(e));
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <ScrollView contentContainerStyle={[st.wrap, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled">
        <View style={[st.photo, { height: 250 + insets.top }]}>
          <Image source={SHOP} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(18,53,64,0.28)' }]} />
          <View style={[st.langRow, { paddingTop: insets.top + 12 }]}>
            <RoundBtn icon="arrow-left" label={t('back')} onPress={goBack} />
            <View style={{ flex: 1 }} />
            <Chip label="English" selected={lang === 'en'} onPress={() => setLang('en')} />
            <Chip label="हिंदी" selected={lang === 'hi'} onPress={() => setLang('hi')} />
          </View>
        </View>
        <View style={{ alignItems: 'center', gap: 10, marginTop: -72, marginBottom: 24 }}>
          <BrandCoin />
          <Rise i={3} style={{ alignItems: 'center' }}>
            <Txt v="title">
              {t('appName')}
            </Txt>
            <Txt c="muted" style={{ textAlign: 'center' }}>
              {t('tagline')}
            </Txt>
          </Rise>
        </View>
        <Rise i={5} style={{ gap: 14 }}>
          <Field
            label={t('phone')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            maxLength={16}
            placeholder="98xxxxxxxx"
          />
          <Field
            label={t('pin')}
            value={pin}
            onChangeText={(v) => setPin(v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder="••••"
            onSubmitEditing={ok ? submit : undefined}
            style={{ letterSpacing: 8 }}
          />
          {!!error && <Banner text={error} icon="alert-circle-outline" />}
          <Btn label={t('login')} icon="login" big onPress={submit} loading={busy} disabled={!ok} />
        </Rise>
        <Txt v="small" c="muted" style={{ textAlign: 'center', marginTop: 'auto', paddingTop: 24 }}>
          {t('server')}: {API_URL}
        </Txt>
      </ScrollView>
      <BusyVeil visible={busy} label={t('pleaseWait')} />
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, paddingHorizontal: 20 },
  langRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  // Photo bleeds past the screen padding to the edges.
  photo: { marginHorizontal: -20, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  coinRing: {
    width: 152,
    height: 152,
    borderRadius: 76,
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 14px 28px -10px rgba(110,80,50,0.45)',
  },
});

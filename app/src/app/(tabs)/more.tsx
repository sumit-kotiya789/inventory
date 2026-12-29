import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Badge, Banner, Btn, BusyVeil, Card, Field, Icon, Rise, Screen, Segmented, Sheet, Txt, type IconName } from '../../components/ui';
import { API_URL } from '../../lib/api';
import { changePin, logout, useRole, useSession } from '../../lib/auth';
import { errorText, tr, useT } from '../../lib/i18n';
import { setLang, usePrefs, type Lang } from '../../lib/prefs';
import { syncNow, useIssueCount, usePendingCount } from '../../lib/sync';
import { useColors } from '../../lib/theme';

export default function More() {
  const t = useT();
  const router = useRouter();
  const user = useSession((s) => s.user);
  const owner = useRole('owner');
  const lang = usePrefs((s) => s.lang);
  const pending = usePendingCount();
  const issues = useIssueCount();
  const [pinOpen, setPinOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const askLogout = () =>
    Alert.alert(t('logout'), t('logoutConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('logout'), style: 'destructive', onPress: () => void logout() },
    ]);

  const rows: { icon: IconName; label: string; onPress: () => void; right?: ReactNode }[] = [
    { icon: 'storefront-outline', label: t('showcase'), onPress: () => router.dismissTo('/') },
    {
      icon: 'cloud-sync-outline',
      label: t('syncIssues'),
      onPress: () => router.push('/sync'),
      right: issues ? <Badge label={String(issues)} kind="pill" /> : pending ? <Badge label={String(pending)} kind="soft" /> : undefined,
    },
    {
      icon: 'sync',
      label: syncing ? '…' : t('syncNow'),
      onPress: async () => {
        setSyncing(true);
        await syncNow().catch(() => undefined);
        setSyncing(false);
      },
    },
    ...(owner ? [{ icon: 'account-group-outline' as IconName, label: t('users'), onPress: () => router.push('/users') }] : []),
    { icon: 'dialpad', label: t('changePin'), onPress: () => setPinOpen(true) },
  ];

  return (
    <Screen title={t('more')} scroll>
      <Card style={st.profile}>
        <Avatar name={user?.name} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt v="strong" style={{ fontSize: 17 }} numberOfLines={1}>
            {user?.name}
          </Txt>
          <Txt v="small" c="muted">
            {user?.phone}
          </Txt>
        </View>
        {user && <Badge label={t(`role_${user.role}`)} kind="soft" />}
      </Card>

      <Card style={{ gap: 10 }}>
        <Txt v="small" c="muted">
          {t('language')}
        </Txt>
        <Segmented<Lang>
          big
          options={[
            { key: 'en', label: 'English' },
            { key: 'hi', label: 'हिंदी' },
          ]}
          value={lang}
          onChange={setLang}
        />
      </Card>

      <Card style={{ paddingVertical: 0 }}>
        {rows.map((r, i) => (
          <Rise key={r.icon} i={i}>
            <Row {...r} last={i === rows.length - 1} />
          </Rise>
        ))}
      </Card>

      <Btn label={t('logout')} icon="logout" kind="danger" big onPress={askLogout} />

      <Txt c="muted" style={{ textAlign: 'center', fontSize: 12, lineHeight: 18 }}>
        {t('server')}: {API_URL}
        {'\n'}
        {t('version')} {Constants.expoConfig?.version ?? '1.0.0'}
      </Txt>

      {pinOpen && <PinSheet onClose={() => setPinOpen(false)} />}
      <BusyVeil visible={syncing} label={t('pleaseWait')} />
    </Screen>
  );
}

function Row({ icon, label, onPress, right, last }: { icon: IconName; label: string; onPress: () => void; right?: ReactNode; last?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.row, !last && { borderBottomWidth: 1, borderBottomColor: c.line }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={24} color={c.accent} />
      <Txt v="strong" style={{ flex: 1 }}>
        {label}
      </Txt>
      {right}
      <Icon name="chevron-right" size={20} color={c.muted} />
    </Pressable>
  );
}

function PinSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [oldPin, setOld] = useState('');
  const [newPin, setNew] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ok = /^\d{4,6}$/.test(oldPin) && /^\d{4,6}$/.test(newPin);
  const digits = (fn: (v: string) => void) => (v: string) => fn(v.replace(/\D/g, ''));

  async function save() {
    setBusy(true);
    setError('');
    try {
      await changePin(oldPin, newPin);
      onClose();
      Alert.alert(tr('pinChanged'));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible onClose={onClose} title={t('changePin')}>
      <Field label={t('oldPin')} value={oldPin} onChangeText={digits(setOld)} keyboardType="number-pad" secureTextEntry maxLength={6} />
      <Field label={t('newPin')} value={newPin} onChangeText={digits(setNew)} keyboardType="number-pad" secureTextEntry maxLength={6} />
      {!!error && <Banner icon="alert-circle-outline" text={error} />}
      <Btn label={t('save')} big disabled={!ok} loading={busy} onPress={save} />
      <BusyVeil visible={busy} label={t('saving')} />
    </Sheet>
  );
}

const st = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58 },
});

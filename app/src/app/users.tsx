import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Avatar, Badge, Banner, Btn, BusyVeil, Card, Chip, Empty, Field, IconBtn, Screen, Sheet, Skeleton, Txt, Wrap } from '../components/ui';
import { api, type Role, type User } from '../lib/api';
import { queryClient, refreshMe, useRole, useSession } from '../lib/auth';
import { errorText, useT } from '../lib/i18n';
import { goBack } from '../lib/nav';

const ROLES: Role[] = ['staff', 'manager', 'owner'];

export default function Users() {
  const t = useT();
  const owner = useRole('owner');
  const q = useQuery({ queryKey: ['users'], queryFn: () => api<User[]>('/users'), enabled: owner });
  const [edit, setEdit] = useState<User | 'new' | null>(null);

  if (!owner)
    return (
      <Screen title={t('users')} back={goBack}>
        <Empty icon="lock-outline" text={t('e_forbidden')} />
      </Screen>
    );

  return (
    <Screen
      title={t('users')}
      back={goBack}
      scroll
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      right={<IconBtn name="account-plus-outline" label={t('addUser')} onPress={() => setEdit('new')} />}
    >
      {!!q.error && <Banner icon="alert-circle-outline" text={errorText(q.error)} />}
      {q.isLoading && [0, 1, 2].map((k) => <Skeleton key={k} h={72} />)}
      {q.data?.map((u) => (
        <Card key={u.id} onPress={() => setEdit(u)} style={[st.row, !u.active && { opacity: 0.55 }]}>
          <Avatar name={u.name} size={48} />
          <View style={{ flex: 1 }}>
            <Txt v="strong">{u.name}</Txt>
            <Txt v="small" c="muted">
              {u.phone}
            </Txt>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Badge label={t(`role_${u.role}`)} kind="soft" />
            {!u.active && <Badge label={t('blocked')} />}
          </View>
        </Card>
      ))}
      {edit && <UserSheet user={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Screen>
  );
}

function UserSheet({ user, onClose }: { user: User | null; onClose: () => void }) {
  const t = useT();
  const me = useSession((s) => s.user);
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'staff');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pinOk = /^\d{4,6}$/.test(pin);
  const ok = name.trim() && /^\+?\d{10,15}$/.test(phone.trim()) && (user ? !pin || pinOk : pinOk);

  async function run(body: Record<string, unknown> | 'delete') {
    setBusy(true);
    setError('');
    try {
      if (body === 'delete') await api(`/users/${user!.id}`, { method: 'DELETE' });
      else if (user) await api(`/users/${user.id}`, { method: 'PUT', body });
      else await api('/users', { body });
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      if (user?.id === me?.id) await refreshMe();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const save = () => {
    const body: Record<string, unknown> = { name: name.trim(), phone: phone.trim(), role };
    if (pin) body.pin = pin;
    return run(body);
  };

  const askDelete = () =>
    Alert.alert(t('deleteUser'), t('deleteUserConfirm', { n: user!.name }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deleteUser'), style: 'destructive', onPress: () => void run('delete') },
    ]);

  return (
    <Sheet visible onClose={onClose} title={user ? user.name : t('addUser')}>
      <Field label={t('name')} value={name} onChangeText={setName} maxLength={80} />
      <Field label={t('phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={16} />
      <View style={{ gap: 6 }}>
        <Txt v="label" c="muted">
          {t('role')}
        </Txt>
        <Wrap>
          {ROLES.map((r) => (
            <Chip key={r} label={t(`role_${r}`)} selected={role === r} onPress={() => setRole(r)} />
          ))}
        </Wrap>
      </View>
      <Field label={user ? `${t('resetPin')}: ${t('newPin')}` : t('newPin')} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={6} />
      {!!error && <Banner icon="alert-circle-outline" text={error} />}
      <Btn label={t('save')} big disabled={!ok} loading={busy} onPress={save} />
      {user && user.id !== me?.id && (
        <Btn
            label={user.active ? t('block') : t('unblock')}
            icon={user.active ? 'account-cancel-outline' : 'account-check-outline'}
            kind={user.active ? 'danger' : 'ghost'}
            disabled={busy}
            onPress={() => run({ active: !user.active })}
          />
      )}
      {user && user.id !== me?.id && <Btn label={t('deleteUser')} icon="trash-can-outline" kind="danger" disabled={busy} onPress={askDelete} />}
      <BusyVeil visible={busy} label={t('saving')} />
    </Sheet>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});

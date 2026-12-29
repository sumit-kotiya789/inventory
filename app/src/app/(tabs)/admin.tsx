import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Btn, BusyVeil, Card, Empty, Icon, MenuRow, Rise, Screen, Segmented, Txt } from '../../components/ui';
import { useRole } from '../../lib/auth';
import { localDate } from '../../lib/data';
import { exportCsv } from '../../lib/export';
import { errorText, useT } from '../../lib/i18n';
import { useColors } from '../../lib/theme';

type Range = 'week' | 'days30' | 'allTime';

/** The admin panel: everything the web panel does that is not already on the Stock, History and Dashboard tabs. */
export default function Admin() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const manager = useRole('manager');
  const owner = useRole('owner');
  const [range, setRange] = useState<Range>('days30');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!manager)
    return (
      <Screen title={t('admin')}>
        <Empty icon="lock-outline" text={t('e_forbidden')} />
      </Screen>
    );

  async function download(what: 'items' | 'movements') {
    setBusy(true);
    setError('');
    const from = range === 'allTime' ? '' : `&from=${localDate(range === 'week' ? -6 : -29)}`;
    try {
      await exportCsv(what === 'items' ? 'what=items' : `what=movements${from}`, `namami-${what === 'items' ? 'items' : 'history'}-${localDate()}.csv`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t('admin')} scroll>
      <Rise>
        <Card onPress={() => router.push('/admin/showcase')} style={{ backgroundColor: c.text, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 20 }}>
          <Icon name="storefront-outline" size={32} color={c.goldOnInk} />
          <View style={{ flex: 1 }}>
            <Txt v="h2" style={{ color: c.surface }}>
              {t('showcase')}
            </Txt>
            <Txt v="small" style={{ color: 'rgba(253,251,247,0.78)' }}>
              {t('adminShowHint')}
            </Txt>
          </View>
          <Icon name="chevron-right" size={22} color={c.surface} />
        </Card>
      </Rise>

      <Rise i={1}>
        <Card style={{ paddingVertical: 2 }}>
          <MenuRow icon="file-tree-outline" label={t('categoryTree')} hint={t('categoryTreeHint')} onPress={() => router.push('/admin/categories')} />
          <MenuRow icon="tag-multiple-outline" label={t('optionLists')} hint={t('optionListsHint')} onPress={() => router.push('/admin/lists')} />
          <MenuRow icon="archive-arrow-up-outline" label={t('removedItems')} hint={t('removedHint')} onPress={() => router.push('/admin/removed')} last={!owner} />
          {owner && <MenuRow icon="account-group-outline" label={t('users')} hint={t('usersHint')} onPress={() => router.push('/users')} last />}
        </Card>
      </Rise>

      {owner && (
        <Rise i={2}>
          <Card style={{ gap: 14 }}>
            <Txt v="h2">{t('exportCsv')}</Txt>
            <Btn label={t('exportItems')} icon="download-outline" kind="ghost" onPress={() => void download('items')} />
            <View style={{ height: 1, backgroundColor: c.line }} />
            <Segmented<Range>
              options={[
                { key: 'week', label: t('week') },
                { key: 'days30', label: t('days30') },
                { key: 'allTime', label: t('allTime') },
              ]}
              value={range}
              onChange={setRange}
            />
            <Btn label={t('exportHistory')} icon="download-outline" kind="ghost" onPress={() => void download('movements')} />
            {!!error && <Banner icon="alert-circle-outline" text={error} />}
          </Card>
        </Rise>
      )}
      <BusyVeil visible={busy} label={t('pleaseWait')} />
    </Screen>
  );
}

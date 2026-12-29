import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Btn, BusyVeil, Card, Empty, fmt, Screen, Skeleton, Thumb, Txt } from '../../components/ui';
import { api, type Item, type Page } from '../../lib/api';
import { queryClient } from '../../lib/auth';
import { useCategoryPaths } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { goBack } from '../../lib/nav';

/** Manager: items taken off the stock list, with their history intact. One tap brings one back. */
export default function Removed() {
  const t = useT();
  const paths = useCategoryPaths();
  const q = useQuery({ queryKey: ['items', 'removed'], queryFn: () => api<Page<'items', Item>>('/items?active=0&per_page=500') });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function restore(i: Item) {
    setBusy(true);
    setError('');
    try {
      await api(`/items/${i.id}`, { method: 'PUT', body: { active: true } });
      await queryClient.invalidateQueries({ queryKey: ['items'] }); // the stock list, and this one
      void queryClient.invalidateQueries({ queryKey: ['summary'] });
      void queryClient.invalidateQueries({ queryKey: ['showcase'] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t('removedItems')} back={goBack} scroll onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      {!!(error || q.error) && <Banner icon="alert-circle-outline" text={error || errorText(q.error)} />}
      {q.isLoading && [0, 1, 2].map((k) => <Skeleton key={k} h={80} />)}
      {q.data && !q.data.items.length && <Empty icon="archive-check-outline" text={t('noRemoved')} />}
      {q.data?.items.map((i) => (
        <Card key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
          <Thumb uri={i.thumb_url} size={52} />
          <View style={{ flex: 1 }}>
            <Txt v="strong" numberOfLines={2}>
              {i.name}
            </Txt>
            <Txt v="small" c="muted" numberOfLines={1}>
              {[`${fmt(i.qty)} ${t(`u_${i.unit}`)}`, paths.get(i.category_id ?? 0)].filter(Boolean).join(' · ')}
            </Txt>
          </View>
          <Btn label={t('restore')} kind="ghost" onPress={() => void restore(i)} />
        </Card>
      ))}
      <BusyVeil visible={busy} label={t('pleaseWait')} />
    </Screen>
  );
}

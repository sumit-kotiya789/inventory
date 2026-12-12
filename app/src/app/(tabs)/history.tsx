import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { MoveRow, type MoveLike } from '../../components/MoveRow';
import { Banner, Btn, Card, Chip, Chips, Empty, fmt, LoadingVeil, Refresh, Rise, Screen, Segmented, Skeleton, Txt } from '../../components/ui';
import { api, type Movement, type Page } from '../../lib/api';
import { useRole, useSession } from '../../lib/auth';
import { localDate } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { useQueue } from '../../lib/sync';
import { font, lift, radius, useColors } from '../../lib/theme';

type Range = 'today' | 'yesterday' | 'week' | 'all';
const RANGES: Range[] = ['today', 'yesterday', 'week', 'all'];

function rangeQuery(r: Range): Record<string, string> {
  if (r === 'today') return { from: localDate(0), to: localDate(0) };
  if (r === 'yesterday') return { from: localDate(-1), to: localDate(-1) };
  if (r === 'week') return { from: localDate(-6), to: localDate(0) };
  return {};
}

export default function History() {
  const t = useT();
  const c = useColors();
  const manager = useRole('manager');
  const me = useSession((s) => s.user);
  const [range, setRange] = useState<Range>('today');
  const [userId, setUserId] = useState<number | null>(null);

  const q = useInfiniteQuery({
    queryKey: ['history', { range, userId }],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ ...rangeQuery(range), page: String(pageParam), per_page: '50' });
      if (userId) p.set('user_id', String(userId));
      return api<Page<'movements', Movement>>(`/stock/history?${p}`);
    },
    getNextPageParam: (last) => (last.page * last.per_page < last.total ? last.page + 1 : undefined),
  });
  const rows = useMemo(() => q.data?.pages.flatMap((p) => p.movements) ?? [], [q.data]);

  // Managers filter by person: whoever appears in the loaded entries.
  const people = useMemo(() => new Map(rows.filter((m) => m.user_name).map((m) => [m.user_id, m.user_name!])), [rows]);

  const queued = useQueue((s) => s.moves);
  const pending: MoveLike[] =
    (range === 'today' || range === 'week' || range === 'all') && (!userId || userId === me?.id)
      ? queued.filter((m) => m.status === 'pending').reverse().map((m) => ({ ...m, user_name: me?.name, pending: true }))
      : [];
  const all: (MoveLike & { key: string })[] = [
    ...pending.map((m, i) => ({ ...m, key: `p${i}` })),
    ...rows.map((m) => ({ ...m, key: String(m.id) })),
  ];
  const totIn = all.reduce((s, m) => s + (m.qty_delta > 0 ? m.qty_delta : 0), 0);
  const totOut = all.reduce((s, m) => s + (m.qty_delta < 0 ? -m.qty_delta : 0), 0);
  const lastIndex = all.length - 1;

  return (
    <Screen title={t('history')}>
      <View style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
        <Segmented options={RANGES.map((r) => ({ key: r, label: t(r === 'all' ? 'allTime' : r) }))} value={range} onChange={setRange} />
      </View>
      {manager && people.size > 0 && (
        <View>
          <Chips>
            <Chip label={t('everyone')} icon="account-group-outline" selected={!userId} onPress={() => setUserId(null)} />
            {[...people].map(([id, name]) => (
              <Chip key={id} label={name} icon="account-outline" selected={userId === id} onPress={() => setUserId(userId === id ? null : id)} />
            ))}
          </Chips>
        </View>
      )}
      <FlatList
        data={all}
        keyExtractor={(m) => m.key}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 2, paddingBottom: 40 }}
        refreshControl={<Refresh refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 14 }}>
            {!!q.error && <Banner icon="alert-circle-outline" text={errorText(q.error)} onPress={() => void q.refetch()} />}
            {all.length > 0 && (
              <Card style={st.stats}>
                <Stat label={t('in')} value={`+${fmt(totIn)}`} color={c.in} />
                <Stat label={t('out')} value={`−${fmt(totOut)}`} color={c.out} divider />
                <Stat label={t('entries')} value={fmt(all.length)} color={c.text} divider />
              </Card>
            )}
            {q.isLoading && (
              <LoadingVeil label={t('loading')}>
                <Card style={{ gap: 12 }}>
                  {[0, 1, 2, 3, 4].map((k) => (
                    <Skeleton key={k} h={44} />
                  ))}
                </Card>
              </LoadingVeil>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          // The rows make one card: rounded at the ends, each shadow hidden under the row below it.
          <Rise i={index}>
            <View style={[st.cell, { backgroundColor: c.surface }, lift, index === 0 && st.first, index === lastIndex && st.last]}>
              <MoveRow m={item} showItem last={index === lastIndex} />
            </View>
          </Rise>
        )}
        ListEmptyComponent={q.isLoading ? undefined : <Empty icon="history" text={t('noEntries')} />}
        ListFooterComponent={
          q.hasNextPage ? <Btn label={t('loadMore')} kind="soft" loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} style={{ marginTop: 14 }} /> : undefined
        }
      />
    </Screen>
  );
}

function Stat({ label, value, color, divider }: { label: string; value: string; color: string; divider?: boolean }) {
  const c = useColors();
  return (
    <View style={[st.stat, divider && { borderLeftWidth: 1, borderLeftColor: c.line }]}>
      <Txt style={[st.statValue, { color }]}>{value}</Txt>
      <Txt c="muted" style={{ fontSize: 12, lineHeight: 17 }}>
        {label}
      </Txt>
    </View>
  );
}

const st = StyleSheet.create({
  stats: { flexDirection: 'row', paddingHorizontal: 0 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 22, lineHeight: 28, fontFamily: font.bold },
  cell: { paddingHorizontal: 16 },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
});

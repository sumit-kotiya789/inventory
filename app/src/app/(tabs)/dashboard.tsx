import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { MoveRow } from '../../components/MoveRow';
import { Badge, Banner, Bar, Card, Chip, Chips, CountUp, Empty, fmt, Icon, LoadingVeil, Orb, PulseTxt, Refresh, Rise, Screen, Sheet, Skeleton, Thumb, Txt, type IconName } from '../../components/ui';
import { api, type Item, type Movement, type Page } from '../../lib/api';
import { useRole } from '../../lib/auth';
import { localDate, useMeta, useStockItems, useSummary } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { font, swatch, useColors } from '../../lib/theme';

type Metric = 'units' | 'items' | 'low' | 'value';
type Group = 'item' | 'kind' | 'type' | 'color' | 'size';
const LIST: Record<Exclude<Group, 'item'>, string> = { kind: 'kinds', type: 'types', color: 'colors', size: 'sizes' };

export default function Dashboard() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const manager = useRole('manager');
  const q = useSummary(manager);
  const d = q.data;
  const [open, setOpen] = useState<Metric | 'today' | null>(null);
  const [scrollY] = useState(() => new Animated.Value(0));

  if (!manager)
    return (
      <Screen title={t('dashboard')}>
        <Empty icon="lock-outline" text={t('e_forbidden')} />
      </Screen>
    );

  const tiles: { m: Metric; icon: IconName; label: string; value: number; prefix?: string; alert?: boolean }[] = d
    ? [
        { m: 'units', icon: 'cube-outline', label: t('totalUnits'), value: d.total_units },
        { m: 'items', icon: 'shape-outline', label: t('items'), value: d.item_count },
        { m: 'low', icon: 'alert-outline', label: t('lowStock'), value: d.low_stock_count, alert: true },
        { m: 'value', icon: 'currency-inr', label: t('stockValue'), value: d.stock_value, prefix: '₹' },
      ]
    : [];

  // Parallax: the title fades out over the first 80 dp, the tiles move at a quarter of the scroll speed.
  const titleOpacity = scrollY.interpolate({ inputRange: [0, 80], outputRange: [1, 0], extrapolate: 'clamp' });
  const tilesY = scrollY.interpolate({ inputRange: [0, 1000], outputRange: [0, 250], extrapolateLeft: 'clamp' });

  return (
    <Screen>
      <Animated.ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 14 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        refreshControl={<Refresh onRefresh={() => void q.refetch()} refreshing={q.isRefetching} />}
      >
        <Animated.Text style={[st.title, { color: c.text, opacity: titleOpacity }]}>{t('dashboard')}</Animated.Text>
        {!!q.error && <Banner icon="alert-circle-outline" text={errorText(q.error)} onPress={() => void q.refetch()} />}
        {!d ? (
          q.isLoading && (
            <LoadingVeil label={t('loading')}>
              <View style={{ gap: 14 }}>
                <View style={st.grid}>
                  {[0, 1, 2, 3].map((k) => (
                    <View key={k} style={st.tile}>
                      <Card style={st.tileCard}>
                        <Skeleton h={44} w={44} r={22} />
                        <Skeleton h={26} w="60%" r={6} />
                        <Skeleton h={12} w="45%" r={6} />
                      </Card>
                    </View>
                  ))}
                </View>
                <Card style={{ gap: 10 }}>
                  <Skeleton h={18} w="40%" r={6} />
                  <Skeleton h={40} />
                </Card>
              </View>
            </LoadingVeil>
          )
        ) : (
          <>
            <Animated.View style={[st.grid, { transform: [{ translateY: tilesY }] }]}>
              {tiles.map((x, i) => (
                <Rise key={x.m} i={i} style={st.tile}>
                  <Card style={st.tileCard} onPress={() => setOpen(x.m)}>
                    <View style={st.tileTop}>
                      <Orb icon={x.icon} color={x.alert ? c.danger : c.accent} />
                      <Icon name="chevron-right" size={20} color={c.muted} />
                    </View>
                    <CountUp value={x.value} prefix={x.prefix} c={x.alert && x.value ? c.danger : c.text} />
                    <Txt v="small" c="muted" numberOfLines={1} style={{ marginTop: -8 }}>
                      {x.label}
                    </Txt>
                  </Card>
                </Rise>
              ))}
            </Animated.View>

            <Rise i={4}>
              <Card style={{ gap: 12 }} onPress={() => setOpen('today')}>
                <View style={st.tileTop}>
                  <Txt v="h2">{t('today')}</Txt>
                  <Icon name="chevron-right" size={20} color={c.muted} />
                </View>
                <View style={{ flexDirection: 'row' }}>
                  <Mini label={t('todayIn')} value={d.today.in} color={c.in} sign="+" />
                  <Mini label={t('todayOut')} value={d.today.out} color={c.out} sign="−" divider />
                  <Mini label={t('entries')} value={d.today.entries} color={c.text} divider />
                </View>
              </Card>
            </Rise>

            <Rise i={5}>
              <Card style={{ gap: 12 }}>
                <Txt v="h2">{t('runningLow')}</Txt>
                {!d.low_stock.length && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="check-circle" size={20} color={c.accent} />
                    <Txt c="muted" style={{ fontSize: 14, flex: 1 }}>
                      {t('allGood')}
                    </Txt>
                  </View>
                )}
                {d.low_stock.map((i) => (
                  <Pressable
                    key={i.id}
                    onPress={() => router.push({ pathname: '/item/[id]', params: { id: String(i.id) } })}
                    style={({ pressed }) => [st.lowRow, pressed && { opacity: 0.7 }]}
                  >
                    <Thumb uri={i.thumb_url} size={48} radius={14} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Txt v="strong" numberOfLines={1} style={{ fontSize: 15 }}>
                        {i.name}
                      </Txt>
                      <Txt v="small" c="muted" numberOfLines={1}>
                        {[i.type, i.color, i.size].filter(Boolean).join(' · ')}
                      </Txt>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <PulseTxt style={[st.lowQty, { color: c.danger }]}>{fmt(i.qty)}</PulseTxt>
                      <Badge label={`≤ ${fmt(i.min_qty)}`} kind="pill" />
                    </View>
                  </Pressable>
                ))}
              </Card>
            </Rise>
          </>
        )}
      </Animated.ScrollView>

      {open === 'today' && <TodaySheet onClose={() => setOpen(null)} />}
      {open && open !== 'today' && <Breakdown metric={open} title={tiles.find((x) => x.m === open)!.label} onClose={() => setOpen(null)} />}
    </Screen>
  );
}

/** What one tile is made of, grouped by item or by any category, with a growing bar per row. Built from the items already on the phone. */
function Breakdown({ metric, title, onClose }: { metric: Metric; title: string; onClose: () => void }) {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const { items } = useStockItems();
  const logos = useMeta().data?.logos;
  const groups: Group[] = metric === 'items' ? ['kind', 'type', 'color', 'size'] : ['item', 'kind', 'type', 'color', 'size'];
  const [group, setGroup] = useState<Group>(groups[0]);

  const base = items.filter((i) => i.active !== false && (metric !== 'low' || i.low) && (metric !== 'units' || i.unit === 'pcs'));
  const count = metric === 'items' || metric === 'low'; // these tiles count items, the others add up pieces or money
  const of = (i: Item) => (metric === 'value' ? i.qty * (i.cost ?? 0) : i.qty);
  const show = (v: number) => (metric === 'value' ? `₹${fmt(Math.round(v))}` : fmt(v));
  const total = count ? base.length : base.reduce((s, i) => s + of(i), 0);

  type Row = { key: string; label: string; value: number; sub: string; item?: Item };
  let rows: Row[];
  if (group === 'item') {
    rows = base.map((i) => ({ key: String(i.id), label: i.name, value: of(i), sub: [i.type, i.color, i.size].filter(Boolean).join(' · '), item: i }));
  } else {
    const by = new Map<string, { value: number; n: number }>();
    for (const i of base) {
      const k = i[group] ?? '';
      const r = by.get(k) ?? { value: 0, n: 0 };
      r.value += count ? 1 : of(i);
      r.n += 1;
      by.set(k, r);
    }
    rows = [...by].map(([k, r]) => ({ key: k, label: k || t('none'), value: r.value, sub: `${r.n} ${(r.n === 1 ? t('item') : t('items')).toLowerCase()}` }));
  }
  rows.sort((x, y) => y.value - x.value);
  const sum = Math.max(1, rows.reduce((s, r) => s + r.value, 0));
  const heroColor = metric === 'low' && total ? c.danger : metric === 'value' ? c.accent : c.text;

  return (
    <Sheet visible onClose={onClose} title={title}>
      <Txt v="hero" style={{ color: heroColor, fontVariant: ['tabular-nums'] }}>
        {show(total)}
      </Txt>
      <View style={{ marginHorizontal: -20 }}>
        <Chips>
          {groups.map((g) => (
            <Chip key={g} label={t(g)} selected={group === g} onPress={() => setGroup(g)} />
          ))}
        </Chips>
      </View>
      {!rows.length && <Empty icon="check-circle-outline" text={metric === 'low' ? t('allGood') : t('noMatch')} />}
      <View>
        {rows.map((r, i) => {
          const logo = group !== 'item' && r.key ? logos?.[LIST[group]]?.[r.key] : undefined;
          const dot = group === 'color' ? swatch(r.key) : undefined;
          const low = metric === 'low' || (r.item?.low ?? false);
          const open = r.item
            ? () => {
                onClose();
                router.push({ pathname: '/item/[id]', params: { id: String(r.item!.id) } });
              }
            : undefined;
          return (
            <Pressable key={`${group}:${r.key}`} onPress={open} disabled={!open} style={[st.row, { borderBottomColor: c.line }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {r.item ? (
                  <Thumb uri={r.item.thumb_url} size={44} radius={12} />
                ) : logo ? (
                  <Image source={logo} style={st.logo} contentFit="cover" />
                ) : dot ? (
                  <View style={[st.dot, { backgroundColor: dot, borderColor: c.line }]} />
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt v="strong" numberOfLines={1}>
                    {r.label}
                  </Txt>
                  {!!r.sub && (
                    <Txt v="small" c="muted" numberOfLines={1}>
                      {r.sub}
                    </Txt>
                  )}
                </View>
                <Txt style={[st.rowValue, { color: low ? c.danger : c.text }]}>{r.item && metric === 'low' ? fmt(r.item.qty) : show(r.value)}</Txt>
              </View>
              <Bar pct={(r.value / sum) * 100} color={low ? c.danger : dot} delay={450 + Math.min(i, 8) * 60} />
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

/** Every stock entry made today (IST), newest first. */
function TodaySheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const day = localDate();
  const q = useQuery({
    queryKey: ['history', { day }],
    queryFn: () => api<Page<'movements', Movement>>(`/stock/history?from=${day}&to=${day}&per_page=200`),
  });
  const list = q.data?.movements ?? [];
  return (
    <Sheet visible onClose={onClose} title={t('today')}>
      {!q.data && !q.error && <Skeleton h={160} />}
      {!!q.error && <Banner icon="alert-circle-outline" text={errorText(q.error)} />}
      {q.data && !list.length && <Empty icon="history" text={t('noEntries')} />}
      <View>
        {list.map((m, i) => (
          <Rise key={m.id} i={i + 7}>
            <MoveRow m={m} showItem last={i === list.length - 1} />
          </Rise>
        ))}
      </View>
    </Sheet>
  );
}

function Mini({ label, value, color, sign = '', divider }: { label: string; value: number; color: string; sign?: string; divider?: boolean }) {
  const c = useColors();
  return (
    <View style={[{ alignItems: 'center', flex: 1 }, divider && { borderLeftWidth: 1, borderLeftColor: c.line }]}>
      <Txt style={[st.miniValue, { color }]}>
        {value ? sign : ''}
        {fmt(value)}
      </Txt>
      <Txt c="muted" style={{ fontSize: 12, lineHeight: 17 }}>
        {label}
      </Txt>
    </View>
  );
}

const st = StyleSheet.create({
  title: { fontSize: 30, lineHeight: 38, fontFamily: font.bold, letterSpacing: -0.5, paddingTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: '47.5%', flexGrow: 1 },
  tileCard: { paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  lowRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lowQty: { fontSize: 20, lineHeight: 24, fontFamily: font.bold },
  miniValue: { fontSize: 20, lineHeight: 26, fontFamily: font.bold },
  row: { gap: 10, paddingVertical: 12, borderBottomWidth: 1 },
  rowValue: { fontSize: 19, lineHeight: 24, fontFamily: font.bold },
  logo: { width: 44, height: 44, borderRadius: 12 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1 },
});

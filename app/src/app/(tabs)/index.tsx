import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Badge, Banner, Card, Chip, Chips, Empty, Field, fmt, Icon, IconBtn, LoadingVeil, PulseTxt, Refresh, Rise, Screen, Skeleton, Thumb, Txt } from '../../components/ui';
import type { Item } from '../../lib/api';
import { useRole } from '../../lib/auth';
import { useStockItems } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { useNet, usePendingCount } from '../../lib/sync';
import { font, GRADIENT, swatch, useColors } from '../../lib/theme';

const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));

export default function StockList() {
  const t = useT();
  const router = useRouter();
  const manager = useRole('manager');
  const online = useNet((s) => s.online);
  const pending = usePendingCount();
  const { items, isLoading, isRefetching, refetch, error } = useStockItems();
  const [q, setQ] = useState('');
  const [type, setType] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [lowOnly, setLowOnly] = useState(false);

  const types = useMemo(() => uniq(items.map((i) => i.type)), [items]);
  const colors = useMemo(() => uniq(items.map((i) => i.color)), [items]);
  const lowCount = items.filter((i) => i.low).length;

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => {
      if (type && i.type !== type) return false;
      if (color && i.color !== color) return false;
      if (lowOnly && !i.low) return false;
      const hay = [i.name, i.kind, i.type, i.color, i.size, ...Object.values(i.extra ?? {})].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [items, q, type, color, lowOnly]);

  const open = (i: Item) => router.push({ pathname: '/item/[id]', params: { id: String(i.id) } });

  return (
    <Screen
      title={t('stock')}
      logo
      right={pending > 0 && <IconBtn name="cloud-upload-outline" label={t('waiting', { n: pending })} badge={pending} onPress={() => router.push('/sync')} />}
    >
      <View style={{ paddingHorizontal: 20, gap: 8, paddingBottom: 14 }}>
        {!online && <Banner text={t('offlineNote')} />}
        {online && pending > 0 && <Banner icon="cloud-sync-outline" text={t('waiting', { n: pending })} onPress={() => router.push('/sync')} />}
        {!!error && !items.length && <Banner icon="alert-circle-outline" text={errorText(error)} onPress={() => refetch()} />}
        <Field icon="magnify" value={q} onChangeText={setQ} onClear={() => setQ('')} placeholder={t('search')} returnKeyType="search" />
      </View>
      <View>
        <Chips>
          <Chip label={t('all')} selected={!type && !color && !lowOnly} onPress={() => (setType(null), setColor(null), setLowOnly(false))} />
          <Chip label={`${t('lowOnly')} · ${lowCount}`} icon="alert-outline" selected={lowOnly} onPress={() => setLowOnly(!lowOnly)} />
          {types.map((x) => (
            <Chip key={x} label={x} selected={type === x} onPress={() => setType(type === x ? null : x)} />
          ))}
        </Chips>
        {colors.length > 1 && (
          <Chips>
            {colors.map((x) => (
              <Chip key={x} label={x} dot={swatch(x) ?? '#EFE8E0'} selected={color === x} onPress={() => setColor(color === x ? null : x)} />
            ))}
          </Chips>
        )}
      </View>

      {isLoading && !items.length ? (
        <LoadingRows label={t('loadingStock')} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(i) => String(i.id)}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 10, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 120 }}
          refreshControl={<Refresh refreshing={isRefetching} onRefresh={() => void refetch()} />}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            items.length ? <Empty icon="magnify-close" title={t('noMatchTitle')} text={t('tryOther')} /> : <Empty icon="package-variant" text={t('noItems')} />
          }
          renderItem={({ item, index }) => <ItemRow item={item} index={index} onPress={() => open(item)} />}
        />
      )}

      {manager && <Fab label={t('addItem')} onPress={() => router.push('/item/edit')} />}
    </Screen>
  );
}

/** Three soft grey rows with the brand spinner over them, while the list first loads. */
function LoadingRows({ label }: { label: string }) {
  const rows = [
    ['60%', '85%'],
    ['48%', '70%'],
    ['66%', '78%'],
  ] as const;
  return (
    <View style={{ paddingHorizontal: 20 }}>
      <LoadingVeil label={label}>
        <View style={{ gap: 10 }}>
      {rows.map(([a, b], k) => (
        <Card key={k} style={st.row}>
          <Skeleton h={56} w={56} r={16} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton h={14} w={a} r={6} />
            <Skeleton h={12} w={b} r={6} />
          </View>
          <Skeleton h={24} w={44} r={6} />
        </Card>
      ))}
        </View>
      </LoadingVeil>
    </View>
  );
}

function ItemRow({ item, index, onPress }: { item: Item; index: number; onPress: () => void }) {
  const t = useT();
  const c = useColors();
  const sub = [item.type, item.color, item.size].filter(Boolean).join(' · ');
  const Qty = item.low ? PulseTxt : Txt;
  return (
    <Rise i={index}>
      <Card onPress={onPress} style={st.row}>
        <Thumb uri={item.thumb_url} size={56} radius={16} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Txt v="strong" numberOfLines={2}>
            {item.name}
          </Txt>
          {(item.low || item.pending) && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {item.low && <Badge label={t('low')} />}
              {item.pending && <Badge label={t('pendingTag')} kind="soft" />}
            </View>
          )}
          {!!sub && (
            <Txt v="small" c="muted" numberOfLines={1}>
              {sub}
            </Txt>
          )}
        </View>
        <View style={st.qtyBox}>
          <Qty style={[st.qty, { color: item.low ? c.low : c.text }]}>{fmt(item.qty)}</Qty>
          <Txt v="small" c="muted" style={{ paddingBottom: 4 }}>
            {t(`u_${item.unit}`)}
          </Txt>
        </View>
      </Card>
    </Rise>
  );
}

/** Gradient + button on a blue lip: pops in, squashes under the finger, and the + turns to × as New item opens. */
function Fab({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  const [pop] = useState(() => new Animated.Value(0));
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, delay: 300, damping: 10, stiffness: 160, useNativeDriver: true }).start();
  }, [pop]);
  // Back from New item: the × turns back into a +.
  useFocusEffect(
    useCallback(() => {
      Animated.timing(turn, { toValue: 0, duration: 250, easing: Easing.bezier(0.34, 1.5, 0.5, 1), useNativeDriver: true }).start();
    }, [turn]),
  );
  const press = () => {
    Animated.timing(turn, { toValue: 1, duration: 250, easing: Easing.bezier(0.34, 1.5, 0.5, 1), useNativeDriver: true }).start();
    onPress();
  };
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  return (
    <Animated.View style={[st.fabAt, { transform: [{ scale: pop }] }]}>
      <Pressable
        onPress={press}
        style={({ pressed }) => [
          st.fab,
          { backgroundColor: c.accent, backgroundImage: GRADIENT, boxShadow: `0px 4px 0px ${c.deep}, 0px 14px 26px -6px rgba(6,182,212,0.55)` },
          pressed && { transform: [{ scale: 0.92 }] },
        ]}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Icon name="plus" size={32} color="#FFFFFF" />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  qtyBox: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  qty: { fontSize: 24, lineHeight: 30, fontFamily: font.bold },
  fabAt: { position: 'absolute', right: 20, bottom: 20 },
  fab: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
});

import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';

import { BoxCard } from '../../components/showcase';
import { Chip, Chips, Empty, Field, Loading, Refresh, Rise, Screen, Txt } from '../../components/ui';
import { useT } from '../../lib/i18n';
import { goBack } from '../../lib/nav';
import { useShowcase } from '../../lib/showcase';

/** One section of the showcase, or everything on show with a search box (id "all"). */
export default function Shelf() {
  const t = useT();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { front, more, names, isLoading, isRefetching, refetch } = useShowcase();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<number | null>(null);
  const all = id === 'all';

  const sections = [...front, ...more]; // front sections first, so basic boxes come last here too
  const section = sections.find((s) => s.id === Number(id));
  const items = all ? sections.flatMap((s) => s.items) : (section?.items ?? []);
  // Chips: the sections, or inside one section the categories its items sit in (Mithai, Dry Fruit, Mix).
  const groupOf = (i: (typeof items)[number]) => (all ? i.section_id : i.category_id);
  const groups = [...new Set(items.map(groupOf))];

  const words = useMemo(() => q.trim().toLowerCase().split(/\s+/).filter(Boolean), [q]);
  const shown = items.filter((i) => {
    if (pick !== null && groupOf(i) !== pick) return false;
    const hay = [i.name, names.get(i.section_id), names.get(i.category_id), i.type, i.color, i.size, i.about].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });

  const cols = width >= 700 ? 4 : 2; // tablets
  const w = Math.floor((width - 40 - 14 * (cols - 1)) / cols);
  if (isLoading && !sections.length) return <Loading />;
  return (
    <Screen title={all ? t('everything') : (section?.title ?? '')} back={goBack}>
      <FlatList
        key={cols}
        data={shown}
        numColumns={cols}
        keyExtractor={(i) => String(i.id)}
        columnWrapperStyle={{ gap: 14, paddingHorizontal: 20 }}
        contentContainerStyle={{ gap: 24, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<Refresh refreshing={isRefetching} onRefresh={() => void refetch()} />}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            {all && (
              <View style={{ paddingHorizontal: 20 }}>
                <Field icon="magnify" value={q} onChangeText={setQ} onClear={() => setQ('')} placeholder={t('searchShow')} returnKeyType="search" autoFocus accessibilityLabel={t('searchShow')} />
              </View>
            )}
            {groups.length > 1 && (
              <Chips>
                <Chip label={t('all')} selected={pick === null} onPress={() => setPick(null)} />
                {groups.map((g) => (
                  <Chip key={g} label={names.get(g) ?? ''} selected={pick === g} onPress={() => setPick(pick === g ? null : g)} />
                ))}
              </Chips>
            )}
            {shown.length > 0 && (
              <Txt v="small" c="muted" style={{ paddingHorizontal: 20, marginBottom: -10 }}>
                {shown.length === 1 ? t('design1') : t('designs', { n: shown.length })}
              </Txt>
            )}
          </View>
        }
        ListEmptyComponent={items.length ? <Empty icon="magnify-close" title={t('noMatchTitle')} text={t('tryOther')} /> : <Empty icon="storefront-outline" title={t('showEmpty')} text={t('showEmptyText')} />}
        renderItem={({ item, index }) => (
          <Rise i={index}>
            <BoxCard item={item} section={names.get(item.section_id) ?? ''} width={w} />
          </Rise>
        )}
      />
    </Screen>
  );
}

import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Easing, FlatList, LayoutAnimation, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Banner, Card, Empty, Field, fmt, Icon, IconBtn, type IconName, LoadingVeil, PulseTxt, Refresh, Rise, Screen, Skeleton, Thumb, Txt } from '../../components/ui';
import type { Item } from '../../lib/api';
import { useRole } from '../../lib/auth';
import { cardOf, catIcon, catName, rootOf, round3, useCategoryPaths, useMeta, useStockItems } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { usePrefs } from '../../lib/prefs';
import { useNet, usePendingCount } from '../../lib/sync';
import { font, GRADIENT, useColors } from '../../lib/theme';

/** A stock-list card: one item, or the sizes of one box. `strip` is cut from the front of each size's name. */
type Entry = { key: string; title: string; strip: string; items: Item[] };
/** What the Stock tab shows: the category tiles (null), or the cards of one top-level category, of every item, of the low ones, or of items with no category. */
type Pick = number | 'all' | 'low' | 'other' | null;
type Tile = { key: Exclude<Pick, null>; title: string; items: Item[] };

export default function StockList() {
  const t = useT();
  const c = useColors();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const manager = useRole('manager');
  const online = useNet((s) => s.online);
  const pending = usePendingCount();
  const { items, isLoading, isRefetching, refetch, error } = useStockItems();
  const paths = useCategoryPaths();
  const cats = useMeta().data?.categories ?? NO_CATS;
  const lang = usePrefs((s) => s.lang);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Pick>(null);
  const home = pick === null && !q.trim();

  // Android back goes from a category to the tiles, not out of the app.
  useFocusEffect(
    useCallback(() => {
      if (pick === null) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => (setPick(null), true));
      return () => sub.remove();
    }, [pick]),
  );

  // Each category's place in the tree, read top to bottom, and the top-level category it sits under.
  const { treeRank, rootId } = useMemo(() => {
    const treeRank = new Map<number, number>();
    const walk = (pid: number | null) =>
      cats
        .filter((c) => c.parent_id === pid)
        .sort((a, b) => a.sort_order - b.sort_order || a.name_en.localeCompare(b.name_en))
        .forEach((c) => (treeRank.set(c.id, treeRank.size), walk(c.id)));
    walk(null);
    return { treeRank, rootId: new Map(cats.map((c) => [c.id, rootOf(cats, c.id)?.id])) };
  }, [cats]);

  const rank = useCallback((i: Item) => treeRank.get(i.category_id ?? 0) ?? treeRank.size, [treeRank]);
  const rootOfItem = useCallback((i: Item) => rootId.get(i.category_id ?? 0), [rootId]);
  const low = items.filter((i) => i.low);

  // The home tiles: every item, then each top-level category that holds stock in tree order, then items with no category.
  const sorted = [...items].sort((a, b) => rank(a) - rank(b));
  const allTiles: Tile[] = [
    { key: 'all', title: t('allItems'), items: sorted },
    ...cats
      .filter((r) => r.parent_id === null)
      .sort((a, b) => (treeRank.get(a.id) ?? 0) - (treeRank.get(b.id) ?? 0))
      .map((r): Tile => ({ key: r.id, title: catName(r, lang), items: sorted.filter((i) => rootOfItem(i) === r.id) })),
    { key: 'other', title: t('otherItems'), items: sorted.filter((i) => rootOfItem(i) === undefined) },
  ];
  const tiles = allTiles.filter((x) => x.items.length);
  const pickTitle = tiles.find((x) => x.key === pick)?.title ?? (pick === 'low' ? t('lowStock') : '');

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => {
      if (pick === 'low' && !i.low) return false;
      if (pick === 'other' && rootOfItem(i) !== undefined) return false;
      if (typeof pick === 'number' && rootOfItem(i) !== pick) return false;
      const hay = [i.name, paths.get(i.category_id ?? 0), i.kind, i.type, i.color, i.size, ...Object.values(i.extra ?? {})].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [items, q, pick, paths, rootOfItem]);

  // Varieties of one box share a card (see cardOf). Cards and varieties follow the category tree, then capacity (100 ml before 500 ml);
  // items with no category come last.
  const entries = useMemo(() => {
    const byKey = new Map<string, Entry>();
    const ml = (i: Item) => parseFloat(i.capacity_ml ?? '') || 0;
    for (const i of shown) {
      const g = cardOf(cats, i.category_id);
      const key = g ? `c${g.id}` : `i${i.id}`;
      let e = byKey.get(key);
      if (!e) byKey.set(key, (e = { key, title: g ? catName(g, lang) : i.name, strip: g?.name_en ?? '', items: [] }));
      e.items.push(i);
    }
    for (const e of byKey.values()) e.items.sort((a, b) => rank(a) - rank(b) || ml(a) - ml(b) || a.name.localeCompare(b.name));
    return [...byKey.values()].sort((a, b) => rank(a.items[0]) - rank(b.items[0]));
  }, [shown, cats, lang, rank]);

  const open = (i: Item) => router.push({ pathname: '/item/[id]', params: { id: String(i.id) } });
  // The line under a lone item: its category, or inside a category (named above the list) its alert level.
  const sub = (i: Item) => {
    if (typeof pick === 'number') return i.min_qty > 0 ? `${t('alertAt')} ${fmt(i.min_qty)}` : '';
    const r = rootOf(cats, i.category_id);
    return r ? catName(r, lang) : '';
  };

  return (
    <Screen
      title={t('stock')}
      logo
      right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {pending > 0 && <IconBtn name="cloud-upload-outline" label={t('waiting', { n: pending })} badge={pending} onPress={() => router.push('/sync')} />}
          <IconBtn name="storefront-outline" label={t('showcase')} onPress={() => router.dismissTo('/')} />
        </View>
      }
    >
      <View style={{ paddingHorizontal: 20, gap: 8, paddingBottom: 14 }}>
        {!online && <Banner text={t('offlineNote')} />}
        {online && pending > 0 && <Banner icon="cloud-sync-outline" text={t('waiting', { n: pending })} onPress={() => router.push('/sync')} />}
        {!!error && !items.length && <Banner icon="alert-circle-outline" text={errorText(error)} onPress={() => refetch()} />}
        <Field icon="magnify" value={q} onChangeText={setQ} onClear={() => setQ('')} placeholder={t('search')} returnKeyType="search" />
        {pick !== null && (
          <Pressable onPress={() => setPick(null)} accessibilityRole="button" accessibilityLabel={t('back')} hitSlop={6} style={st.back}>
            <Icon name="chevron-left" size={28} color={c.text} />
            <Txt v="h2" numberOfLines={1} style={{ flexShrink: 1 }}>
              {pickTitle}
            </Txt>
            <Txt v="small" c="muted">
              {t('itemCount', { n: shown.length })}
            </Txt>
          </Pressable>
        )}
      </View>

      {isLoading && !items.length ? (
        <LoadingRows label={t('loadingStock')} />
      ) : home ? (
        <FlatList
          key="tiles"
          data={tiles}
          numColumns={2}
          keyExtractor={(x) => String(x.key)}
          style={{ flex: 1 }}
          columnWrapperStyle={{ gap: 12 }}
          contentContainerStyle={{ gap: 12, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 120 }}
          refreshControl={<Refresh refreshing={isRefetching} onRefresh={() => void refetch()} />}
          ListHeaderComponent={
            low.length > 0 ? (
              <Card onPress={() => setPick('low')} style={[st.lowRow, { borderColor: c.low }]}>
                <Icon name="alert-outline" size={24} color={c.low} />
                <Txt v="strong" style={{ flex: 1, color: c.low }}>
                  {t('lowStock')}
                </Txt>
                <Txt v="strong" style={{ color: c.low }}>
                  {t('itemCount', { n: low.length })}
                </Txt>
                <Icon name="chevron-right" size={22} color={c.low} />
              </Card>
            ) : undefined
          }
          ListEmptyComponent={<Empty icon="package-variant" text={t('noItems')} />}
          renderItem={({ item: x, index }) => (
            <CategoryTile tile={x} index={index} width={(width - 52) / 2} icon={typeof x.key === 'number' ? catIcon(cats, x.key) : undefined} onPress={() => setPick(x.key)} />
          )}
        />
      ) : (
        <FlatList
          key={`list-${pick}`}
          data={entries}
          keyExtractor={(e) => e.key}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 10, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 120 }}
          refreshControl={<Refresh refreshing={isRefetching} onRefresh={() => void refetch()} />}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            items.length ? <Empty icon="magnify-close" title={t('noMatchTitle')} text={t('tryOther')} /> : <Empty icon="package-variant" text={t('noItems')} />
          }
          renderItem={({ item: e, index }) => {
            const icon = catIcon(cats, e.items[0].category_id);
            return e.items.length > 1 ? (
              <GroupCard entry={e} index={index} icon={icon} onOpen={open} />
            ) : (
              <ItemRow item={e.items[0]} index={index} icon={icon} sub={sub(e.items[0])} onPress={() => open(e.items[0])} />
            );
          }}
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
          <Skeleton h={62} w={62} r={31} />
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

/** A home tile: a photo from the category in a ring, its name, how many items, and how many are low. */
function CategoryTile({ tile, index, width, icon, onPress }: { tile: Tile; index: number; width: number; icon?: IconName; onPress: () => void }) {
  const t = useT();
  const c = useColors();
  const low = tile.items.filter((i) => i.low).length;
  return (
    <Rise i={index} style={{ width }}>
      <Card onPress={onPress} style={st.tile}>
        <View style={[st.ring, { borderColor: c.line }]}>
          {tile.key === 'all' ? (
            <View style={[st.tileIcon, { backgroundColor: c.surface2 }]}>
              <Icon name="view-grid-outline" size={34} color={c.accent} />
            </View>
          ) : (
            <Thumb uri={tile.items.find((i) => i.thumb_url)?.thumb_url} size={76} radius={38} icon={icon} />
          )}
        </View>
        <Txt v="strong" numberOfLines={2} style={st.tileName}>
          {tile.title}
        </Txt>
        <Txt v="small" c="muted" numberOfLines={1}>
          {t('itemCount', { n: tile.items.length })}
          {low > 0 && <Txt v="small" style={{ color: c.low }}>{` · ${t('lowCount', { n: low })}`}</Txt>}
        </Txt>
      </Card>
    </Rise>
  );
}

type Pic = { thumb: string; url: string };
const NO_CATS: never[] = [];
/** A size at the end of a category name: 250g, 0.5kg, 1 किलो. */
const SIZE = /\s*\d+(\.\d+)?\s*(kg|gm?|ml|ltr|किलो|ग्राम)(?=\s|$)/gi;
/** Ribbon colours, one per kind on a card: the card's own kind first (blue), then gold, violet, teal. */
const RIBBON = ['#1D4ED8', '#B7791F', '#7C3AED', '#0F766E'];
/** Size ribbons (250g, 50 ml) are all one red. */
const SIZE_RED = '#C81E1E';
/** An item's photos, main one first: the small copy for the card, the full one for the viewer. */
const picsOf = (i: Item): Pic[] =>
  i.photos?.length ? i.photos.map((p) => ({ thumb: p.thumb_url, url: p.url })) : i.thumb_url ? [{ thumb: i.thumb_url, url: i.photo_url ?? i.thumb_url }] : [];

/** Every card is one height: one still photo, name, one line under it, and the stock as a badge. Tap the photo to see it full screen. */
function Row({ index, pics, icon, title, sub, badge, pending, onPress }: { index: number; pics: Pic[]; icon: IconName; title: string; sub: ReactNode; badge: ReactNode; pending?: boolean; onPress: () => void }) {
  const c = useColors();
  const [view, setView] = useState<Pic | null>(null);
  return (
    <Rise i={index}>
      <Card onPress={onPress} style={st.row}>
        <Slideshow pics={pics.slice(0, 1)} size={58} icon={icon} onPress={setView} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Txt v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {title}
            </Txt>
            {pending && <Icon name="cloud-upload-outline" size={16} color={c.muted} />}
          </View>
          <Txt v="small" c="muted" numberOfLines={1}>
            {sub}
          </Txt>
        </View>
        {badge}
      </Card>
      {view && <PhotoViewer pic={view} onClose={() => setView(null)} />}
    </Rise>
  );
}

function ItemRow({ item, index, icon, sub, onPress }: { item: Item; index: number; icon: IconName; sub: string; onPress: () => void }) {
  const t = useT();
  return (
    <Row
      index={index}
      pics={picsOf(item)}
      icon={icon}
      title={item.name}
      sub={[item.type, item.color, item.size].filter(Boolean).join(' · ') || sub}
      badge={<QtyBadge qty={item.qty} unit={t(`u_${item.unit}`)} low={item.low} />}
      pending={item.pending}
      onPress={onPress}
    />
  );
}

/** One card for the varieties of one box, with their total. Tapping it slides a grid of the varieties open under it. */
function GroupCard({ entry, index, icon, onOpen }: { entry: Entry; index: number; icon: IconName; onOpen: (i: Item) => void }) {
  const t = useT();
  const c = useColors();
  const [open, setOpen] = useState(false);
  const { items } = entry;
  const low = items.filter((i) => i.low).length;
  const oneUnit = items.every((i) => i.unit === items[0].unit);
  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
    setOpen((o) => !o);
  };
  return (
    <View>
      <Row
        index={index}
        pics={items.flatMap(picsOf)}
        icon={icon}
        title={entry.title}
        sub={
          <>
            {t('varieties', { n: items.length })}
            {low > 0 && <Txt v="small" style={{ color: c.low }}>{` · ${t('lowCount', { n: low })}`}</Txt>}
          </>
        }
        badge={
          <>
            {/* The total stays blue: which varieties are low shows in red in the line beside it and in the grid. */}
            {oneUnit ? <QtyBadge qty={round3(items.reduce((sum, i) => sum + i.qty, 0))} unit={t(`u_${items[0].unit}`)} /> : <QtyBadge qty={items.length} unit={t('varietiesShort')} />}
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={22} color={c.muted} style={{ marginLeft: -6 }} />
          </>
        }
        pending={items.some((i) => i.pending)}
        onPress={toggle}
      />
      {open && <VarietyGrid entry={entry} icon={icon} onOpen={onOpen} />}
    </View>
  );
}

/** Every variety of a box, three to a row: its photos in turn every 1.5 s, short name, stock (red when low). A tile opens that variety's page. */
function VarietyGrid({ entry, icon, onOpen }: { entry: Entry; icon: IconName; onOpen: (i: Item) => void }) {
  const t = useT();
  const c = useColors();
  const cats = useMeta().data?.categories ?? NO_CATS;
  const lang = usePrefs((s) => s.lang);
  const { width } = useWindowDimensions();
  const w = Math.floor((width - 40 - 2 * 10) / 3); // screen padding 20 each side, two 10 gaps
  const lead = entry.strip.toLowerCase();
  // "Basic Box 250g" in Basic Box shows as "250g"; a name that does not start with the box's name stays whole.
  const short = (name: string) => (name.toLowerCase().startsWith(lead) && name.slice(lead.length).trim()) || name;
  // Corner ribbon: what tells the varieties apart. Their kind when the card holds several, else their size (in red).
  // On a card of sub-categories both come from the variety's category: "Kajukatli 1kg" is kind Kajukatli, size 1kg
  // ("250g" alone is the card's first word, Basic). On a card that is the item's own category: the kind its name holds
  // when the category names several ("HR & LSBT Box": "HR Box Red" -> HR), and its capacity as the size (50 ml).
  const leafOf = (i: Item) => cats.find((x) => x.id === i.category_id);
  const own = (i: Item) => entry.key === `c${i.category_id}`;
  const kind = (i: Item) => {
    const leaf = leafOf(i);
    if (!leaf) return '';
    if (!own(i)) return catName(leaf, lang).replace(SIZE, '').trim() || entry.title.split(' ')[0];
    const parts = leaf.name_en.split(/\s*[&/]\s*/).map((p) => p.split(' ')[0]);
    const words = i.name.toLowerCase().split(/[^a-z0-9]+/);
    return (parts.length > 1 && parts.find((p) => words.includes(p.toLowerCase()))) || '';
  };
  const size = (i: Item) => {
    const leaf = leafOf(i);
    if (!leaf) return '';
    if (!own(i)) return catName(leaf, lang).match(SIZE)?.[0].trim() ?? '';
    return i.capacity_ml ? `${i.capacity_ml} ml` : '';
  };
  // A set of tags is used only when every variety has one and they are not all the same.
  const tagsBy = (f: (i: Item) => string) => {
    const l = entry.items.map(f);
    return l.every(Boolean) && new Set(l).size > 1 ? l : null;
  };
  const kinds = tagsBy(kind);
  const tags = kinds ?? tagsBy(size);
  const tagColor = (tag: string) => (kinds ? RIBBON[[...new Set(kinds)].indexOf(tag) % RIBBON.length] : SIZE_RED);
  return (
    <View style={st.grid}>
      {entry.items.map((i, n) => (
        <Pressable
          key={i.id}
          onPress={() => onOpen(i)}
          accessibilityRole="button"
          accessibilityLabel={i.name}
          style={({ pressed }) => [st.vtile, { width: w, overflow: 'hidden', backgroundColor: c.surface, borderColor: i.low ? c.low : c.line }, pressed && { transform: [{ scale: 0.96 }] }]}
        >
          <Slideshow pics={picsOf(i)} size={w - 34} icon={icon} />
          <Txt v="label" numberOfLines={2} style={{ textAlign: 'center' }}>
            {short(i.name)}
          </Txt>
          <Txt v="small" numberOfLines={1} style={{ fontFamily: font.bold, color: i.low ? c.low : c.accent }}>
            {`${fmt(i.qty)} ${t(`u_${i.unit}`)}`}
          </Txt>
          {i.pending && <Icon name="cloud-upload-outline" size={16} color={c.muted} style={st.vpending} />}
          {tags && (
            <View pointerEvents="none" style={[st.ribbon, { backgroundColor: tagColor(tags[n]) }]}>
              <Txt style={st.ribbonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {tags[n]}
              </Txt>
            </View>
          )}
        </Pressable>
      ))}
    </View>
  );
}

/** The stock as a solid tile, number over unit so it stays narrow: blue, or red when it is at or below the alert level. */
function QtyBadge({ qty, unit, low }: { qty: number; unit: string; low?: boolean }) {
  const c = useColors();
  const Num = low ? PulseTxt : Txt;
  return (
    <View style={[st.badge, { backgroundColor: low ? c.low : c.accent }]}>
      <Num style={st.badgeNum} numberOfLines={1}>
        {fmt(qty)}
      </Num>
      <Txt style={st.badgeUnit} numberOfLines={1}>
        {unit}
      </Txt>
    </View>
  );
}

/** One photo at a time, the next every 1.5 s. Holds still with one photo, or when the phone asks for less motion. `onPress`: the photo is its own button. */
function Slideshow({ pics, size, icon, onPress }: { pics: Pic[]; size: number; icon: IconName; onPress?: (shown: Pic) => void }) {
  const t = useT();
  const c = useColors();
  const key = pics.map((p) => p.thumb).join('|');
  const [n, setN] = useState(0);
  useEffect(() => {
    const all = key ? key.split('|') : [];
    if (all.length < 2) return;
    let live = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    Image.prefetch(all).catch(() => {}); // the next photo is ready when its turn comes
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (live && !still) timer = setInterval(() => setN((k) => k + 1), 1500);
    });
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [key]);
  const at = pics.length ? n % pics.length : 0;
  // A round photo in a thin ring, so a white product shot still has an edge on the card.
  if (!pics.length || !onPress)
    return (
      <View style={[st.ring, { borderColor: c.line }]}>
        <Thumb uri={pics[at]?.thumb} size={size} radius={size / 2} icon={icon} crossfade />
      </View>
    );
  return (
    <Pressable onPress={() => onPress(pics[at])} accessibilityRole="imagebutton" accessibilityLabel={t('photos')} hitSlop={4} style={[st.ring, { borderColor: c.line }]}>
      <Thumb uri={pics[at].thumb} size={size} radius={size / 2} crossfade />
    </Pressable>
  );
}

/** The photo that was tapped, full screen; tap it or the × to close. */
function PhotoViewer({ pic, onClose }: { pic: Pic; onClose: () => void }) {
  const t = useT();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={st.viewer}>
        <Pressable onPress={onClose} style={{ flex: 1 }}>
          <Image source={pic.url} placeholder={{ uri: pic.thumb }} style={{ flex: 1 }} contentFit="contain" />
        </Pressable>
        <Pressable onPress={onClose} style={st.viewerClose} accessibilityRole="button" accessibilityLabel={t('close')} hitSlop={10}>
          <Icon name="close" size={26} color="#FFFFFF" />
        </Pressable>
      </View>
    </Modal>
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
  ring: { padding: 2, borderWidth: 1.5, borderRadius: 999 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: -6, paddingTop: 4 },
  lowRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderWidth: 1.5 },
  tile: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 16, paddingHorizontal: 10 },
  tileIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  tileName: { textAlign: 'center' },
  badge: { minWidth: 62, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16 },
  badgeNum: { fontSize: 18, lineHeight: 22, fontFamily: font.bold, color: '#FFFFFF' },
  badgeUnit: { fontSize: 11, lineHeight: 14, fontFamily: font.medium, color: 'rgba(255,255,255,0.85)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  vtile: { alignItems: 'center', gap: 4, padding: 10, borderRadius: 18, borderWidth: 1.5 },
  vpending: { position: 'absolute', top: 6, right: 6 },
  ribbon: { position: 'absolute', top: 14, left: -30, width: 104, paddingVertical: 2, alignItems: 'center', transform: [{ rotate: '-45deg' }] },
  ribbonText: { maxWidth: 66, fontSize: 10, lineHeight: 13, fontFamily: font.bold, color: '#FFFFFF' }, // ~66 dp of the ribbon shows inside the tile
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  viewerClose: { position: 'absolute', top: 44, right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  fabAt: { position: 'absolute', right: 20, bottom: 20 },
  fab: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
});

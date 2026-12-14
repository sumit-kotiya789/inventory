import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { MoveRow } from '../../components/MoveRow';
import { Badge, Banner, Btn, BusyVeil, Card, Chip, Empty, Field, fmt, Icon, IconBtn, type IconName, Loading, Orb, PhotoZoom, Rise, Screen, Sheet, SuccessBurst, Thumb, Txt, Wrap } from '../../components/ui';
import { api, ApiError, isOffline, type Item, type Movement, type Page, type Photo, type Reason } from '../../lib/api';
import { useRole, useSession } from '../../lib/auth';
import { putItem, round3, useCategoryPaths, useItem, useMeta } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { goBack } from '../../lib/nav';
import { MAX_PHOTOS, pickPhotos } from '../../lib/photos';
import { recordMove, saveItem, useQueue } from '../../lib/sync';
import { swatch, useColors } from '../../lib/theme';

type Mode = 'in' | 'out' | 'count';
const REASONS: Record<Mode, Reason[]> = { in: ['purchase', 'return'], out: ['sale', 'damage', 'gift'], count: ['adjust'] };

export default function ItemDetail() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const itemId = Number(id);
  const { item, isLoading } = useItem(itemId);
  const manager = useRole('manager');
  const me = useSession((s) => s.user);
  const [mode, setMode] = useState<Mode | null>(null);
  const [photosOpen, setPhotosOpen] = useState(false);
  const paths = useCategoryPaths();
  const [burst, setBurst] = useState({ k: 0, color: c.okBg, label: '' });
  const meta = useMeta().data;

  const recent = useQuery({
    queryKey: ['history', { item: itemId }],
    queryFn: () => api<Page<'movements', Movement>>(`/stock/history?item_id=${itemId}&per_page=15`),
    enabled: itemId > 0,
  });
  const queued = useQueue((s) => s.moves);
  const pendingRows = useMemo(
    () => queued.filter((m) => m.item_id === itemId && m.status === 'pending').reverse().map((m) => ({ ...m, pending: true, user_name: me?.name })),
    [queued, itemId, me],
  );

  if (!item) return isLoading ? <Loading /> : <Screen title="" back={goBack}><Empty text={t('noMatch')} /></Screen>;

  const details = [
    { list: 'category', label: t('category'), value: paths.get(item.category_id ?? 0) },
    { list: 'kinds', label: t('kind'), value: item.kind },
    { list: 'types', label: t('type'), value: item.type },
    { list: 'colors', label: t('color'), value: item.color },
    { list: 'sizes', label: t('size'), value: item.size },
    ...(meta?.fields ?? []).map((f) => ({ list: `field:${f.id}`, label: f.name, value: item.extra?.[f.id] })),
    { list: 'capacity', label: t('capacity'), value: item.capacity_ml },
  ].filter((d): d is { list: string; label: string; value: string } => !!d.value);
  const unit = t(`u_${item.unit}`);
  const done = (label: string, color: string) => {
    setMode(null);
    setBurst((b) => ({ k: b.k + 1, color, label }));
  };

  return (
    <Screen
      title={item.name}
      back={goBack}
      right={manager && !item.pending ? <IconBtn name="pencil-outline" label={t('edit')} onPress={() => router.push({ pathname: '/item/edit', params: { id: String(item.id) } })} /> : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}>
        <Rise>
          <Card style={{ padding: 6, gap: 6 }}>
            <Gallery photos={item.photos ?? (item.photo_url ? [{ id: 0, url: item.photo_url, thumb_url: item.thumb_url ?? item.photo_url, is_primary: true }] : [])} />
            {manager && !item.pending && <Btn label={t('managePhotos')} icon="image-multiple-outline" kind="soft" onPress={() => setPhotosOpen(true)} />}
          </Card>
        </Rise>

        <Rise i={1}>
          <Card style={{ gap: 14 }}>
            <View style={st.qtyRow}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <Txt v="hero" style={{ color: item.low ? c.low : c.text }}>
                  {fmt(item.qty)}
                </Txt>
                <Txt v="h2" c="muted">
                  {unit}
                </Txt>
              </View>
              <Badge label={item.low ? t('lowStock') : t('okStock')} kind={item.low ? 'low' : 'ok'} />
            </View>
            {(item.min_qty > 0 || (manager && item.cost != null)) && (
              <View style={[st.stats, { borderTopColor: c.line }]}>
                {item.min_qty > 0 && <Stat icon="bell-ring-outline" label={t('alertAt')} value={`${fmt(item.min_qty)} ${unit}`} />}
                {manager && item.cost != null && (
                  <Stat icon="currency-inr" label={t('stockValue')} value={`₹${fmt(round3(item.cost * item.qty))}`} sub={t('each', { n: `₹${fmt(item.cost)}` })} />
                )}
              </View>
            )}
          </Card>
        </Rise>

        <Rise i={2} style={{ gap: 16 }}>
          {item.pending ? (
            <Banner icon="cloud-sync-outline" text={t('notSynced')} />
          ) : (
            <>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Btn label={t('in')} icon="tray-arrow-down" kind="in" big style={{ flex: 1 }} onPress={() => setMode('in')} />
                <Btn label={t('out')} icon="tray-arrow-up" kind="out" big style={{ flex: 1 }} onPress={() => setMode('out')} disabled={item.qty <= 0} />
              </View>
              {manager && <Btn label={t('count')} icon="counter" kind="soft" onPress={() => setMode('count')} />}
            </>
          )}
        </Rise>

        {details.length > 0 && (
          <Rise i={3} style={{ gap: 8 }}>
            <Txt v="h2">{t('details')}</Txt>
            <Card style={st.grid}>
              {details.map((d) => {
                const logo = meta?.logos?.[d.list]?.[d.value];
                const dot = d.list === 'colors' ? swatch(d.value) : undefined;
                return (
                  <View key={d.list} style={[st.cell, d.list === 'category' && { width: '100%' }]}>
                    <Txt v="small" c="muted">
                      {d.label}
                    </Txt>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {logo ? <Image source={logo} style={st.logo} contentFit="cover" /> : dot ? <View style={[st.dot, { backgroundColor: dot, borderColor: c.line }]} /> : null}
                      <Txt v="strong" numberOfLines={d.list === 'category' ? 2 : 1} style={{ flexShrink: 1 }}>
                        {d.value}
                      </Txt>
                    </View>
                  </View>
                );
              })}
            </Card>
          </Rise>
        )}

        <Rise i={4} style={{ gap: 8 }}>
          <Txt v="h2">{t('recent')}</Txt>
          <Card style={{ paddingVertical: 2 }}>
            {pendingRows.map((m, i) => (
              <MoveRow key={m.client_uuid} m={m} last={i === pendingRows.length - 1 && !recent.data?.movements.length} />
            ))}
            {recent.data?.movements.map((m, i, all) => <MoveRow key={m.id} m={m} last={i === all.length - 1} />)}
            {!pendingRows.length && recent.data && !recent.data.movements.length && <Empty icon="history" text={t('noEntries')} />}
            {recent.error && <Banner icon="alert-circle-outline" text={errorText(recent.error)} />}
          </Card>
        </Rise>
      </ScrollView>

      {mode && <MoveSheet item={item} mode={mode} onClose={() => setMode(null)} onDone={done} />}
      {photosOpen && <PhotosSheet item={item} onClose={() => setPhotosOpen(false)} />}
      <SuccessBurst k={burst.k} color={burst.color} label={burst.label} />
    </Screen>
  );
}

function MoveSheet({ item, mode, onClose, onDone }: { item: Item; mode: Mode; onClose: () => void; onDone: (label: string, color: string) => void }) {
  const t = useT();
  const c = useColors();
  const [qty, setQty] = useState(mode === 'count' ? String(item.qty) : '1');
  const [reason, setReason] = useState<Reason>(REASONS[mode][0]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const n = Number(qty.replace(',', '.'));
  const valid = qty.trim() !== '' && Number.isFinite(n) && n >= 0;
  const whole = item.unit !== 'pcs' || Number.isInteger(n);
  const delta = mode === 'in' ? n : mode === 'out' ? -n : round3(n - item.qty);
  const tooMany = mode === 'out' && n > item.qty;
  const needNote = mode === 'count' && !note.trim();

  let problem = '';
  if (valid && !whole) problem = t('wholeOnly');
  else if (tooMany) problem = t('onlyHave', { n: fmt(item.qty) });
  else if (mode === 'count' && valid && delta === 0) problem = t('noChange');
  const canSave = valid && whole && !tooMany && delta !== 0 && !needNote && !busy;

  const step = (by: number) => {
    Haptics.selectionAsync().catch(() => undefined); // no haptics on web
    setQty(String(Math.max(0, round3((valid ? n : 0) + by))));
  };

  async function save() {
    setBusy(true);
    setError('');
    try {
      const r = await recordMove({ item_id: item.id, item_name: item.name, reason, qty_delta: delta, note: note.trim() || null });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      const label = `${delta > 0 ? '+' : '−'}${fmt(Math.abs(delta))}${r === 'queued' ? ' ☁' : ''}`;
      onDone(label, delta > 0 ? c.okBg : c.out);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      const avail = e instanceof ApiError && e.code === 'insufficient_stock' ? (e.details?.available as number | undefined) : undefined;
      setError(avail !== undefined ? t('onlyHave', { n: fmt(avail) }) : errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const title = { in: t('stockIn'), out: t('stockOut'), count: t('stockCount') }[mode];
  const confirm =
    mode === 'in'
      ? t('confirmIn', { n: fmt(valid ? n : 0) })
      : mode === 'out'
        ? t('confirmOut', { n: fmt(valid ? n : 0) })
        : t('confirmCount', { n: fmt(valid ? n : 0) });

  return (
    <Sheet visible onClose={onClose} title={`${title} · ${item.name}`}>
      <Txt c="muted">{t('inStockNow', { n: `${fmt(item.qty)} ${t(`u_${item.unit}`)}` })}</Txt>

      <View style={st.stepper}>
        <Btn label="" icon="minus" kind="soft" big style={{ width: 72 }} onPress={() => step(-1)} />
        <View style={{ flex: 1 }}>
          <Field
          value={qty}
          onChangeText={(v) => setQty(v.replace(/[^\d.,]/g, ''))}
          keyboardType={item.unit === 'pcs' ? 'number-pad' : 'decimal-pad'}
          selectTextOnFocus
          style={st.qtyInput}
          accessibilityLabel={t('quantity')}
          />
        </View>
        <Btn label="" icon="plus" kind="soft" big style={{ width: 72 }} onPress={() => step(1)} />
      </View>
      {mode !== 'count' && (
        <Wrap>
          {[5, 10, 25, 50].map((x) => (
            <Chip key={x} label={`+${x}`} onPress={() => step(x)} />
          ))}
        </Wrap>
      )}
      {mode === 'count' && valid && delta !== 0 && (
        <Txt v="strong" style={{ color: delta > 0 ? c.in : c.out }}>
          {t('difference', { d: `${delta > 0 ? '+' : '−'}${fmt(Math.abs(delta))}` })}
        </Txt>
      )}

      {REASONS[mode].length > 1 && (
        <View style={{ gap: 6 }}>
          <Txt v="label" c="muted">
            {t('reason')}
          </Txt>
          <Wrap>
            {REASONS[mode].map((r) => (
              <Chip key={r} label={t(`r_${r}`)} selected={reason === r} onPress={() => setReason(r)} />
            ))}
          </Wrap>
        </View>
      )}

      <Field label={mode === 'count' ? t('noteRequired') : t('note')} value={note} onChangeText={setNote} maxLength={255} />

      {!!(problem || error) && <Banner icon="alert-circle-outline" text={error || problem} />}

      <Btn
        label={confirm}
        icon={mode === 'out' ? 'tray-arrow-up' : mode === 'in' ? 'tray-arrow-down' : 'check'}
        kind={mode === 'out' ? 'out' : mode === 'in' ? 'in' : 'primary'}
        big
        loading={busy}
        disabled={!canSave}
        onPress={save}
      />
      <BusyVeil visible={busy} label={t('saving')} />
    </Sheet>
  );
}

/** Swipe through the photos, main one first. Tap one to see it full screen. */
function Gallery({ photos }: { photos: Photo[] }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [at, setAt] = useState(0);
  if (!photos.length) return <Thumb uri={null} size="100%" radius={18} />;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ aspectRatio: 1 }}>
      {w > 0 && (
        <FlatList
          data={photos}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(p) => p.url}
          onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / w))}
          scrollEventThrottle={32}
          renderItem={({ item: p }) => (
            <View style={{ width: w }}>
              <PhotoZoom uri={p.url} radius={18} />
            </View>
          )}
        />
      )}
      {photos.length > 1 && (
        <View style={st.dots} pointerEvents="none">
          {photos.map((p, i) => (
            <View key={p.url} style={[st.pdot, { backgroundColor: i === at ? c.accent : c.line }]} />
          ))}
        </View>
      )}
    </View>
  );
}

/** Manager: add photos (queued, so it works offline); choose the main one, move or delete (these need internet). */
function PhotosSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photos = item.photos ?? [];
  const live = photos.filter((p) => !p.pending); // main first; pending local photos come after
  const path = `/items/${item.id}/photos`;

  async function run(request: () => Promise<Item>) {
    setBusy(true);
    setError('');
    try {
      putItem(await request());
    } catch (e) {
      setError(isOffline(e) ? t('needOnline') : errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const move = (i: number, dir: -1 | 1) => {
    const ids = live.map((p) => p.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(() => api<Item>(path, { method: 'PUT', body: { order: ids } }));
  };
  const remove = (p: Photo) =>
    Alert.alert(t('deletePhoto'), t('deletePhotoConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deletePhoto'), style: 'destructive', onPress: () => void run(() => api<Item>(`${path}/${p.id}`, { method: 'DELETE' })) },
    ]);
  async function add(source: 'camera' | 'gallery') {
    setError('');
    try {
      const uris = await pickPhotos(source, MAX_PHOTOS - photos.length);
      if (!uris.length) return;
      setBusy(true);
      await saveItem(item.id, {}, uris);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible onClose={onClose} title={`${t('photos')} · ${item.name}`}>
      <Txt c="muted">{t('photosCount', { n: photos.length })}</Txt>
      {photos.map((p, i) => (
        <View key={p.url} style={st.photoRow}>
          <Thumb uri={p.thumb_url} size={56} radius={14} />
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            {p.is_primary ? <Badge label={t('mainPhoto')} kind="ok" /> : p.pending ? <Badge label={t('pendingTag')} kind="soft" /> : null}
          </View>
          {!p.pending && !p.is_primary && (
            <>
              <SmallBtn icon="star-outline" label={t('makeMain')} disabled={busy} onPress={() => void run(() => api<Item>(path, { method: 'PUT', body: { primary_id: p.id } }))} />
              <SmallBtn icon="chevron-up" label={t('moveEarlier')} disabled={busy || i <= 1} onPress={() => move(i, -1)} />
              <SmallBtn icon="chevron-down" label={t('moveLater')} disabled={busy || i === live.length - 1} onPress={() => move(i, 1)} />
            </>
          )}
          {!p.pending && <SmallBtn icon="trash-can-outline" label={t('deletePhoto')} danger disabled={busy} onPress={() => remove(p)} />}
        </View>
      ))}
      {photos.length < MAX_PHOTOS && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn label={t('camera')} icon="camera-outline" kind="soft" style={{ flex: 1 }} onPress={() => void add('camera')} />
          <Btn label={t('gallery')} icon="image-outline" kind="soft" style={{ flex: 1 }} onPress={() => void add('gallery')} />
        </View>
      )}
      {!!error && <Banner icon="alert-circle-outline" text={error} />}
      <BusyVeil visible={busy} label={t('pleaseWait')} />
    </Sheet>
  );
}

function SmallBtn({ icon, label, onPress, disabled, danger }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [st.smallBtn, { backgroundColor: c.surface, opacity: disabled ? 0.35 : 1 }, pressed && { transform: [{ scale: 0.92 }] }]}
    >
      <Icon name={icon} size={20} color={danger ? c.danger : c.accent} />
    </Pressable>
  );
}

function Stat({ icon, label, value, sub }: { icon: IconName; label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Orb icon={icon} size={40} bounce={false} />
      <View style={{ flexShrink: 1 }}>
        <Txt v="small" c="muted">
          {label}
        </Txt>
        <Txt v="strong">{value}</Txt>
        {!!sub && (
          <Txt v="small" c="muted">
            {sub}
          </Txt>
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  qtyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stats: { flexDirection: 'row', gap: 12, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
  cell: { width: '50%', padding: 8, gap: 2 },
  logo: { width: 24, height: 24, borderRadius: 7 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyInput: { textAlign: 'center', fontSize: 30, minHeight: 68, paddingVertical: 0 },
  dots: { position: 'absolute', bottom: 12, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  pdot: { width: 7, height: 7, borderRadius: 4 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  smallBtn: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

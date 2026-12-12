import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Animated, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Btn, Card, Chip, Empty, Field, Icon, Orb, Screen, Segmented, Thumb, Txt, Wrap, type IconName } from '../../components/ui';
import type { Item, Unit } from '../../lib/api';
import { useRole } from '../../lib/auth';
import { useItem, useMeta } from '../../lib/data';
import { goBack } from '../../lib/nav';
import { errorText, tr, useT } from '../../lib/i18n';
import { saveItem } from '../../lib/sync';
import { font, lift, radius, swatch, useColors } from '../../lib/theme';

const UNITS: Unit[] = ['pcs', 'kg', 'g', 'ltr'];

/** Longest side 1000 px, JPEG quality 0.7: a few hundred KB, sharp enough to tell boxes apart. */
async function compress(uri: string, w: number, h: number) {
  const ctx = ImageManipulator.manipulate(uri);
  if (Math.max(w, h) > 1000) ctx.resize(w >= h ? { width: 1000, height: null } : { width: null, height: 1000 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  return out.uri;
}

async function pickPhoto(source: 'camera' | 'gallery'): Promise<string | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(tr('needPermission'));
      return null;
    }
  }
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  return compress(a.uri, a.width, a.height);
}

const str = (v: string | null | undefined) => v ?? '';
const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

export default function EditItem() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const itemId = id ? Number(id) : null;
  const { item } = useItem(itemId ?? 0);
  const manager = useRole('manager');
  const t = useT();
  if (!manager)
    return (
      <Screen title={t('editItem')} back={goBack}>
        <Empty icon="lock-outline" text={t('e_forbidden')} />
      </Screen>
    );
  if (itemId && !item)
    return (
      <Screen title={t('editItem')} back={goBack}>
        <Empty text={t('noMatch')} />
      </Screen>
    );
  return <ItemForm item={itemId ? item! : null} />;
}

function ItemForm({ item }: { item: Item | null }) {
  const t = useT();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const meta = useMeta().data;
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [f, setF] = useState({
    name: str(item?.name),
    kind: str(item?.kind),
    type: str(item?.type),
    color: str(item?.color),
    size: str(item?.size),
    unit: item?.unit ?? ('pcs' as Unit),
    min_qty: item ? String(item.min_qty || '') : '',
    cost: item?.cost != null ? String(item.cost) : '',
    opening_qty: '',
  });
  const [extra, setExtra] = useState<Record<string, string>>(item?.extra ?? {}); // the owner's own categories
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function choose(source: 'camera' | 'gallery') {
    try {
      const uri = await pickPhoto(source);
      if (uri) setPhoto(uri);
    } catch (e) {
      setError(String(e));
    }
  }

  function payload(): Record<string, unknown> | string {
    const nums = { min_qty: numOrNull(f.min_qty) ?? 0, cost: numOrNull(f.cost), opening_qty: numOrNull(f.opening_qty) ?? 0 };
    if (Object.values(nums).some((n) => n !== null && (!Number.isFinite(n) || n < 0))) return t('e_generic');
    if (f.unit === 'pcs' && !Number.isInteger(nums.opening_qty)) return t('wholeOnly');
    const body: Record<string, unknown> = {
      name: f.name.trim(),
      kind: f.kind || null,
      type: f.type || null,
      color: f.color || null,
      size: f.size || null,
      unit: f.unit,
      min_qty: nums.min_qty,
      cost: nums.cost,
    };
    const ids = new Set((meta?.fields ?? []).map((x) => x.id));
    const cleanExtra = Object.fromEntries(Object.entries(extra).filter(([k, v]) => v && ids.has(k)));
    if (!item) {
      const created = Object.keys(cleanExtra).length ? { ...body, extra: cleanExtra } : body;
      return nums.opening_qty ? { ...created, opening_qty: nums.opening_qty } : created;
    }
    // Edit: send only what changed.
    const changed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body)) if ((item as Record<string, unknown>)[k] !== v) changed[k] = v;
    const before = Object.fromEntries(Object.entries(item.extra ?? {}).filter(([k]) => ids.has(k)));
    const same = (a: Record<string, string>, b: Record<string, string>) => Object.keys({ ...a, ...b }).every((k) => a[k] === b[k]);
    if (!same(before, cleanExtra)) changed.extra = cleanExtra;
    return changed;
  }

  async function save() {
    if (!f.name.trim()) {
      setNameError(t('nameRequired'));
      scroller.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    const body = payload();
    if (typeof body === 'string') return setError(body);
    if (item && !Object.keys(body).length && !photo) return goBack();
    setBusy(true);
    setError('');
    try {
      const r = await saveItem(item?.id ?? null, body, photo);
      setDone(true); // the button turns green with a check, then the screen slides away
      setTimeout(() => {
        if (r.status === 'queued') Alert.alert(t('saved'), t('savedOffline'));
        goBack();
      }, 550);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    Alert.alert(t('removeItem'), t('removeConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('removeItem'),
        style: 'destructive',
        onPress: async () => {
          try {
            await saveItem(item!.id, { active: false }, null);
            router.dismissTo('/');
          } catch (e) {
            setError(errorText(e));
          }
        },
      },
    ]);
  }

  // Options come from the lists managed on the admin panel's Categories page, with the logo uploaded there.
  // An item's old value that is no longer listed still shows, so editing does not drop it silently.
  const choices = (list: string[] | undefined, value: string) => [...new Set([...(list ?? []), ...(value ? [value] : [])])];
  const logos = meta?.logos ?? {};
  const shownPhoto = photo ?? item?.photo_url;

  return (
    <Screen title={item ? t('editItem') : t('newItem')} back={goBack}>
      <ScrollView ref={scroller} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24, gap: 20 }} keyboardShouldPersistTaps="handled">
        <View style={[st.photoCard, { backgroundColor: c.surface, borderColor: c.line }]}>
          {shownPhoto ? (
            <View style={{ width: '62%' }}>
              <Thumb uri={shownPhoto} size="100%" radius={18} />
            </View>
          ) : (
            <>
              <Orb icon="camera-outline" size={64} bg={c.surface} />
              <Txt v="strong" style={{ fontSize: 14, textAlign: 'center' }}>
                {t('addPhoto')}
              </Txt>
            </>
          )}
          <View style={{ flexDirection: 'row', gap: 12, alignSelf: 'stretch' }}>
            <PhotoBtn label={t('camera')} icon="camera-outline" onPress={() => void choose('camera')} />
            <PhotoBtn label={t('gallery')} icon="image-outline" onPress={() => void choose('gallery')} />
          </View>
        </View>

        <Field
          label={t('name')}
          required
          error={nameError}
          value={f.name}
          onChangeText={(v) => {
            set('name')(v);
            if (v.trim()) setNameError('');
          }}
          maxLength={120}
          placeholder="Kaju Katli Box 500g"
        />

        <Options title={t('kind')} list={choices(meta?.kinds, f.kind)} logos={logos.kinds} value={f.kind} onChange={set('kind')} />
        <Options title={t('type')} list={choices(meta?.types, f.type)} logos={logos.types} value={f.type} onChange={set('type')} />
        <Options title={t('color')} list={choices(meta?.colors, f.color)} logos={logos.colors} colours value={f.color} onChange={set('color')} />
        <Options title={t('size')} list={choices(meta?.sizes, f.size)} logos={logos.sizes} value={f.size} onChange={set('size')} />
        {(meta?.fields ?? []).map((cf) => (
          <Options
            key={cf.id}
            title={cf.name}
            list={choices(cf.options, extra[cf.id] ?? '')}
            logos={logos[`field:${cf.id}`]}
            value={extra[cf.id] ?? ''}
            onChange={(v) => setExtra((p) => ({ ...p, [cf.id]: v }))}
          />
        ))}
        <Txt v="small" c="muted" style={{ lineHeight: 19 }}>
          {t('optionalHint')}
        </Txt>

        <Card style={st.stockCard}>
          <Txt v="h2">{t('stock')}</Txt>
          <Segmented<Unit> big options={UNITS.map((u) => ({ key: u, label: t(`u_${u}`) }))} value={f.unit} onChange={(u) => setF((p) => ({ ...p, unit: u }))} />
          {!item && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <Txt c="muted" style={{ flexShrink: 1 }}>
                {t('openingQty')}
              </Txt>
              <Stepper value={f.opening_qty} onChange={set('opening_qty')} label={t('openingQty')} />
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label={t('minQty')} value={f.min_qty} onChangeText={set('min_qty')} keyboardType="decimal-pad" placeholder="0" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label={t('cost')} value={f.cost} onChangeText={set('cost')} keyboardType="decimal-pad" />
            </View>
          </View>
        </Card>

        {item && <Btn label={t('removeItem')} icon="trash-can-outline" kind="danger" onPress={remove} />}
      </ScrollView>

      <View style={[st.bar, { backgroundColor: c.bg, paddingBottom: insets.bottom + 16 }]}>
        {!!error && <Banner icon="alert-circle-outline" text={error} />}
        <Btn label={busy ? t('saving') : t('saveItem')} icon="content-save-outline" big loading={busy} done={done} onPress={save} />
      </View>
    </Screen>
  );
}

function PhotoBtn({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [st.photoBtn, { backgroundColor: c.surface }, lift, pressed && { transform: [{ scale: 0.97 }] }]}
    >
      <Icon name={icon} size={22} color={c.accent} />
      <Txt v="strong" style={{ color: c.accent, fontSize: 15 }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** − value +. The number rolls up on + and down on −; it can also be typed (kg, g, ltr take decimals). */
function Stepper({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const c = useColors();
  const [roll] = useState(() => new Animated.Value(0));
  const n = numOrNull(value) ?? 0;
  const step = (by: 1 | -1) => {
    const next = Math.max(0, Math.round((n + by) * 1000) / 1000);
    if (next === n) return;
    onChange(String(next));
    roll.setValue(by);
    Animated.timing(roll, { toValue: 0, duration: 150, useNativeDriver: true }).start();
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable
        onPress={() => step(-1)}
        accessibilityRole="button"
        accessibilityLabel="−"
        hitSlop={6}
        style={({ pressed }) => [st.round, { backgroundColor: c.surface }, lift, pressed && { transform: [{ translateY: 2 }] }]}
      >
        <Icon name="minus" size={22} color={c.text} />
      </Pressable>
      <View style={st.qtyWell}>
        <Animated.View
          style={{
            opacity: roll.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
            transform: [{ translateY: roll.interpolate({ inputRange: [-1, 1], outputRange: [-20, 20] }) }],
          }}
        >
          <TextInput
            value={value}
            onChangeText={(v) => onChange(v.replace(/[^\d.,]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={c.text}
            accessibilityLabel={label}
            style={[st.qty, { color: c.text }]}
          />
        </Animated.View>
      </View>
      <Pressable
        onPress={() => step(1)}
        accessibilityRole="button"
        accessibilityLabel="+"
        hitSlop={6}
        style={({ pressed }) => [st.round, { backgroundColor: c.accent }, pressed && { transform: [{ translateY: 2 }] }]}
      >
        <Icon name="plus" size={22} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

/**
 * One category as chips. A chip shows the option's logo from the admin panel when there is one, colours show
 * their swatch. Tapping the selected chip clears it (every category is optional).
 */
function Options({
  title,
  list,
  logos,
  colours,
  value,
  onChange,
}: {
  title: string;
  list: string[];
  logos?: Record<string, string>;
  colours?: boolean;
  value: string;
  onChange: (v: string) => void;
}) {
  if (!list.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <Txt v="h2">{title}</Txt>
      <Wrap>
        {list.map((o) => (
          <Chip
            key={o}
            label={o}
            logo={logos?.[o]}
            dot={colours ? (swatch(o) ?? '#EFE8E0') : undefined}
            selected={value === o}
            onPress={() => onChange(value === o ? '' : o)}
          />
        ))}
      </Wrap>
    </View>
  );
}

const st = StyleSheet.create({
  photoCard: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 24, paddingTop: 22, paddingHorizontal: 16, paddingBottom: 18, alignItems: 'center', gap: 12 },
  photoBtn: { flex: 1, height: 48, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  stockCard: { borderRadius: 24, paddingVertical: 18, paddingHorizontal: 16, gap: 16 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  qtyWell: { minWidth: 60, height: 40, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 60, textAlign: 'center', fontSize: 26, lineHeight: 32, fontFamily: font.bold, paddingVertical: 0 },
  bar: { paddingHorizontal: 20, paddingTop: 12, gap: 8 }, // below the list, not over it, so it never hides a field
});

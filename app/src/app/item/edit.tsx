import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Alert, Animated, LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Btn, BusyVeil, Card, Chip, Empty, Field, Icon, Orb, Rise, Screen, Segmented, Thumb, Toggle, Txt, Wrap, type IconName } from '../../components/ui';
import type { Category, Item, Unit } from '../../lib/api';
import { useRole } from '../../lib/auth';
import { autoName, catName, useItem, useMeta, wantsCapacity } from '../../lib/data';
import { goBack } from '../../lib/nav';
import { errorText, useT } from '../../lib/i18n';
import { MAX_PHOTOS, pickPhotos } from '../../lib/photos';
import { usePrefs } from '../../lib/prefs';
import { useShowcase } from '../../lib/showcase';
import { saveItem } from '../../lib/sync';
import { font, lift, radius, swatch, useColors } from '../../lib/theme';

const UNITS: Unit[] = ['pcs', 'kg', 'g', 'ltr', 'ml', 'bundle'];

/** The chain of category ids from the top down to `id`. */
function chainTo(cats: Category[], id: number | null | undefined): number[] {
  const out: number[] = [];
  for (let c = cats.find((x) => x.id === id); c && out.length < 10; c = cats.find((x) => x.id === c!.parent_id)) out.unshift(c.id);
  return out;
}

const str = (v: string | null | undefined) => v ?? '';
const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
/** The next layout change (a section opening, a row of chips swapping) glides instead of jumping. */
const glide = () => LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
const tick = () => void Haptics.selectionAsync().catch(() => undefined); // no haptics on web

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
    capacity_ml: str(item?.capacity_ml),
    unit: item?.unit ?? ('pcs' as Unit),
    min_qty: item ? String(item.min_qty || '') : '',
    cost: item?.cost != null ? String(item.cost) : '',
    opening_qty: '',
    price: item?.price != null ? String(item.price) : '',
    about: str(item?.about),
  });
  const [onShow, setOnShow] = useState(item?.showcase ?? true);
  const [featured, setFeatured] = useState(item?.featured ?? false);
  const shelves = useShowcase().all;
  const [extra, setExtra] = useState<Record<string, string>>(item?.extra ?? {}); // the owner's own categories
  const cats = meta?.categories ?? [];
  const [picked, setPicked] = useState<number[] | null>(null); // null until the category is changed here
  const catPath = picked ?? chainTo(cats, item?.category_id); // the tree may arrive after the screen opens
  const [catOpen, setCatOpen] = useState(!item?.category_id); // a picked category folds to one line
  const [unitTouched, setUnitTouched] = useState(!!item);
  const [nameTouched, setNameTouched] = useState(!!item);
  // Kind, type, colour and size are rarely needed (the category already says 250g): folded away unless the item uses them.
  const [more, setMore] = useState(() => !!item && [item.kind, item.type, item.color, item.size, ...Object.values(item.extra ?? {})].some(Boolean));
  const [photos, setPhotos] = useState<string[]>([]); // new local photos, uploaded on save
  const saved = item?.photos ?? (item?.thumb_url ? [{ id: 0, url: item.thumb_url, thumb_url: item.thumb_url, is_primary: true }] : []);
  const room = MAX_PHOTOS - saved.length - photos.length;
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  async function choose(source: 'camera' | 'gallery') {
    try {
      const uris = await pickPhotos(source, room);
      if (!uris.length) return;
      glide();
      setPhotos((p) => [...p, ...uris]);
    } catch (e) {
      setError(String(e));
    }
  }

  // Items sit in a last-level category. A new item takes its category's unit and a name ("Basic Box 250g")
  // until the unit is picked or the name typed by hand.
  const lastCat = catPath.length ? catPath[catPath.length - 1] : null;
  const catDone = lastCat === null || !cats.some((c) => c.parent_id === lastCat && c.is_active);
  const showCapacity = !!f.capacity_ml || wantsCapacity(cats, lastCat);
  function pickCategory(path: number[]) {
    glide();
    tick();
    setPicked(path);
    const leaf = cats.find((c) => c.id === path[path.length - 1]);
    if (!leaf || cats.some((c) => c.parent_id === leaf.id && c.is_active)) return;
    setCatOpen(false);
    setF((p) => ({ ...p, unit: unitTouched ? p.unit : leaf.default_unit, name: nameTouched ? p.name : autoName(cats, leaf.id) }));
    if (!nameTouched) setNameError('');
  }

  function payload(): Record<string, unknown> | string {
    const nums = { min_qty: numOrNull(f.min_qty) ?? 0, cost: numOrNull(f.cost), opening_qty: numOrNull(f.opening_qty) ?? 0, price: numOrNull(f.price) };
    if (Object.values(nums).some((n) => n !== null && (!Number.isFinite(n) || n < 0))) return t('e_generic');
    if (f.unit === 'pcs' && !Number.isInteger(nums.opening_qty)) return t('wholeOnly');
    const body: Record<string, unknown> = {
      name: f.name.trim(),
      category_id: cats.length ? lastCat : (item?.category_id ?? null), // no tree loaded: keep what it has
      capacity_ml: f.capacity_ml.trim() || null,
      kind: f.kind || null,
      type: f.type || null,
      color: f.color || null,
      size: f.size || null,
      unit: f.unit,
      min_qty: nums.min_qty,
      cost: nums.cost,
      showcase: onShow,
      featured: onShow && featured,
      price: nums.price,
      about: f.about.replace(/\s+/g, ' ').trim() || null, // one line: the API takes no line breaks
    };
    const ids = new Set((meta?.fields ?? []).map((x) => x.id));
    const cleanExtra = Object.fromEntries(Object.entries(extra).filter(([k, v]) => v && ids.has(k)));
    if (!item) {
      const created = Object.keys(cleanExtra).length ? { ...body, extra: cleanExtra } : body;
      return nums.opening_qty ? { ...created, opening_qty: nums.opening_qty } : created;
    }
    // Edit: send only what changed.
    const changed: Record<string, unknown> = {};
    const was: Record<string, unknown> = { ...item, showcase: item.showcase ?? true, featured: item.featured ?? false };
    for (const [k, v] of Object.entries(body)) if ((was[k] ?? null) !== v) changed[k] = v;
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
    if (!catDone) {
      glide();
      setCatOpen(true);
      return setError(t('pickLeaf'));
    }
    const body = payload();
    if (typeof body === 'string') return setError(body);
    if (item && !Object.keys(body).length && !photos.length) return goBack();
    setBusy(true);
    setError('');
    try {
      const r = await saveItem(item?.id ?? null, body, photos);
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
          setRemoving(true);
          try {
            await saveItem(item!.id, { active: false }, []);
            router.dismissTo('/stock');
          } catch (e) {
            setError(errorText(e));
          } finally {
            setRemoving(false);
          }
        },
      },
    ]);
  }

  // Options come from the lists managed on the admin panel's Categories page, with the logo uploaded there.
  // An item's old value that is no longer listed still shows, so editing does not drop it silently.
  const choices = (list: string[] | undefined, value: string) => [...new Set([...(list ?? []), ...(value ? [value] : [])])];
  const logos = meta?.logos ?? {};
  const shown = [...saved.map((p) => p.thumb_url), ...photos];

  return (
    <Screen title={item ? t('editItem') : t('newItem')} back={goBack}>
      <ScrollView ref={scroller} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Step n={1} index={0} title={t('photos')} done={shown.length > 0} right={shown.length > 0 && <Txt v="small" c="muted">{t('photosCount', { n: shown.length })}</Txt>}>
          {shown.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 2 }}>
              {shown.map((uri, i) => (
                <Rise key={uri}>
                  <Thumb uri={uri} size={92} radius={20} />
                  {i >= saved.length && (
                    <Pressable
                      onPress={() => {
                        glide();
                        setPhotos((p) => p.filter((x) => x !== uri));
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={t('deletePhoto')}
                      style={[st.unpick, { backgroundColor: c.surface }, lift]}
                    >
                      <Icon name="close" size={16} color={c.danger} />
                    </Pressable>
                  )}
                </Rise>
              ))}
            </ScrollView>
          ) : (
            <View style={[st.dropZone, { borderColor: c.line, backgroundColor: c.surface2 }]}>
              <Orb icon="camera-outline" size={56} bg={c.surface} />
              <Txt v="small" c="muted" style={{ textAlign: 'center' }}>
                {t('addPhoto')}
              </Txt>
            </View>
          )}
          {room > 0 && (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PhotoBtn label={t('camera')} icon="camera-outline" onPress={() => void choose('camera')} />
              <PhotoBtn label={t('gallery')} icon="image-outline" onPress={() => void choose('gallery')} />
            </View>
          )}
        </Step>

        {cats.length > 0 && (
          <Step n={2} index={1} title={t('category')} done={catDone && lastCat !== null}>
            <CategoryPicker
              cats={cats}
              path={catPath}
              open={catOpen || !catDone}
              onOpen={() => {
                glide();
                setCatOpen(true);
              }}
              onChange={pickCategory}
              incomplete={!catDone}
            />
          </Step>
        )}

        <Step n={3} index={2} title={t('name')} done={!!f.name.trim()}>
          <Field
            required
            error={nameError}
            value={f.name}
            onChangeText={(v) => {
              set('name')(v);
              setNameTouched(!!v.trim()); // cleared: the category fills it again
              if (v.trim()) setNameError('');
            }}
            maxLength={120}
            placeholder="Kaju Katli Box 500g"
            accessibilityLabel={t('name')}
          />
        </Step>

        <Step n={4} index={3} title={t('stock')}>
          <Segmented
            options={(meta?.units ?? UNITS).map((u) => ({ key: u, label: t(`u_${u}`) }))}
            value={f.unit}
            onChange={(u) => {
              tick();
              setUnitTouched(true);
              setF((p) => ({ ...p, unit: u }));
            }}
          />
          {!item && (
            <View style={[st.opening, { backgroundColor: c.surface2 }]}>
              <Txt v="strong" style={{ flexShrink: 1 }}>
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
          {showCapacity && <Field label={t('capacity')} value={f.capacity_ml} onChangeText={set('capacity_ml')} maxLength={15} placeholder="250 / 500-750" />}
        </Step>

        <Step n={5} index={4} title={t('showcase')}>
          <Toggle
            label={t('showToCustomers')}
            hint={onShow && lastCat !== null && catDone && !catPath.some((id) => shelves.some((s) => s.id === id)) ? t('catNotOnShow') : undefined}
            value={onShow}
            onChange={(v) => {
              glide();
              setOnShow(v);
            }}
          />
          {onShow && (
            <>
              <Toggle label={t('featuredField')} hint={t('featuredHint')} value={featured} onChange={setFeatured} />
              <View style={{ gap: 4 }}>
                <Field label={t('priceField')} value={f.price} onChangeText={set('price')} keyboardType="decimal-pad" />
                <Txt v="small" c="muted">
                  {t('priceHint')}
                </Txt>
              </View>
              <Field label={t('aboutField')} value={f.about} onChangeText={set('about')} maxLength={500} placeholder={t('aboutExample')} multiline />
            </>
          )}
        </Step>

        <Rise i={5}>
          <MoreToggle
            label={t('moreDetails')}
            open={more}
            onPress={() => {
              glide();
              setMore(!more);
            }}
          />
        </Rise>

        {more && (
          <Card style={st.step}>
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
          </Card>
        )}

        {item && <Btn label={t('removeItem')} icon="trash-can-outline" kind="danger" onPress={remove} />}
      </ScrollView>

      <View style={[st.bar, { backgroundColor: c.bg, paddingBottom: insets.bottom + 16 }]}>
        {!!error && <Banner icon="alert-circle-outline" text={error} />}
        <Btn label={busy ? t('saving') : t('saveItem')} icon="content-save-outline" big loading={busy} done={done} onPress={save} />
      </View>
      <BusyVeil visible={busy || removing} label={removing ? t('pleaseWait') : photos.length ? t('uploadingPhotos') : t('saving')} />
    </Screen>
  );
}

/** One numbered step of the form: a card that rises in. Its number turns into a green check, with a pop, once the step is filled. */
function Step({ n, index, title, done, right, children }: { n: number; index: number; title: string; done?: boolean; right?: ReactNode; children: ReactNode }) {
  const c = useColors();
  const [pop] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!done) return;
    pop.setValue(0.5);
    Animated.spring(pop, { toValue: 1, damping: 8, stiffness: 260, useNativeDriver: true }).start();
  }, [done, pop]);
  return (
    <Rise i={index}>
      <Card style={st.step}>
        <View style={st.stepHead}>
          <Animated.View style={[st.stepDot, { backgroundColor: done ? c.success : c.accent, transform: [{ scale: pop }] }]}>
            {done ? <Icon name="check" size={16} color="#FFFFFF" /> : <Text style={st.stepNum}>{n}</Text>}
          </Animated.View>
          <Txt v="h2" style={{ flex: 1 }}>
            {title}
          </Txt>
          {right}
        </View>
        {children}
      </Card>
    </Rise>
  );
}

/** "More details" as a row whose chevron turns over as the section below opens. */
function MoreToggle({ label, open, onPress }: { label: string; open: boolean; onPress: () => void }) {
  const c = useColors();
  const [turn] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 220, useNativeDriver: true }).start();
  }, [open, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => [st.more, { borderColor: c.line }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <Icon name="tune-variant" size={20} color={c.accent} />
      <Txt v="strong" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Icon name="chevron-down" size={22} color={c.muted} />
      </Animated.View>
    </Pressable>
  );
}

function PhotoBtn({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [st.photoBtn, { backgroundColor: c.surface2 }, pressed && { transform: [{ scale: 0.97 }] }]}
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
    tick();
    onChange(String(next));
    roll.setValue(by);
    Animated.timing(roll, { toValue: 0, duration: 150, useNativeDriver: true }).start();
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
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
 * The category tree one level at a time: the path so far as links (tap one to go back to it), then the choices
 * below it. Once a last level is picked it folds to one line with Change.
 */
function CategoryPicker({
  cats,
  path,
  open,
  onOpen,
  onChange,
  incomplete,
}: {
  cats: Category[];
  path: number[];
  open: boolean;
  onOpen: () => void;
  onChange: (path: number[]) => void;
  incomplete: boolean;
}) {
  const t = useT();
  const c = useColors();
  const lang = usePrefs((s) => s.lang);
  // Inactive categories are hidden, except ones this item already uses.
  const kids = (parent: number | null) => cats.filter((x) => x.parent_id === parent && (x.is_active || path.includes(x.id)));
  const names = path.map((id) => cats.find((x) => x.id === id)).map((x) => (x ? catName(x, lang) : '?'));

  if (!open)
    return (
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityHint={t('changeCat')}
        style={({ pressed }) => [st.catDone, { backgroundColor: c.surface2 }, pressed && { transform: [{ scale: 0.98 }] }]}
      >
        <Txt v="strong" style={{ flex: 1 }}>
          {names.join(' › ')}
        </Txt>
        <Txt v="strong" style={{ color: c.accent }}>
          {t('changeCat')}
        </Txt>
      </Pressable>
    );

  // Choose below the last pick; at a last level, show it among its neighbours so another can be picked.
  let at = path.length;
  let list = kids(at === 0 ? null : path[at - 1]);
  if (!list.length && at > 0) {
    at -= 1;
    list = kids(at === 0 ? null : path[at - 1]);
  }
  return (
    <View style={{ gap: 12 }}>
      {path.length > 0 && (
        <View style={st.crumbs}>
          <Pressable onPress={() => onChange([])} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('all')}>
            <Icon name="home-outline" size={20} color={c.accent} />
          </Pressable>
          {names.map((name, k) => (
            <Fragment key={path[k]}>
              <Icon name="chevron-right" size={16} color={c.muted} />
              <Pressable onPress={() => onChange(path.slice(0, k + 1))} hitSlop={6} accessibilityRole="button">
                <Txt v="small" style={{ color: k === path.length - 1 ? c.text : c.accent, fontFamily: font.semibold }}>
                  {name}
                </Txt>
              </Pressable>
            </Fragment>
          ))}
        </View>
      )}
      <Rise key={String(path[at - 1] ?? 'top')}>
        <Wrap>
          {list.map((x) => (
            <Chip key={x.id} label={catName(x, lang)} selected={path[at] === x.id} onPress={() => onChange(path[at] === x.id ? path.slice(0, at) : [...path.slice(0, at), x.id])} />
          ))}
        </Wrap>
      </Rise>
      {incomplete && path.length > 0 && (
        <Txt v="small" style={{ color: c.danger }}>
          {t('pickLeaf')}
        </Txt>
      )}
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
      <Txt v="strong">{title}</Txt>
      <Wrap>
        {list.map((o) => (
          <Chip
            key={o}
            label={o}
            logo={logos?.[o]}
            dot={colours ? (swatch(o) ?? '#EFE8E0') : undefined}
            selected={value === o}
            onPress={() => {
              tick();
              onChange(value === o ? '' : o);
            }}
          />
        ))}
      </Wrap>
    </View>
  );
}

const st = StyleSheet.create({
  step: { borderRadius: 24, paddingVertical: 16, paddingHorizontal: 16, gap: 14 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepNum: { color: '#FFFFFF', fontFamily: font.bold, fontSize: 14, lineHeight: 18 },
  dropZone: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 20, paddingVertical: 18, paddingHorizontal: 16, alignItems: 'center', gap: 10 },
  photoBtn: { flex: 1, height: 48, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  opening: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 18, paddingVertical: 10, paddingLeft: 14, paddingRight: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  qtyWell: { minWidth: 60, height: 40, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  qty: { width: 76, textAlign: 'center', fontSize: 26, lineHeight: 32, fontFamily: font.bold, paddingVertical: 0 },
  bar: { paddingHorizontal: 20, paddingTop: 12, gap: 8 },
  unpick: { position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 16, borderWidth: 1.5, borderRadius: radius.md },
  catDone: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: radius.md },
  crumbs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
});

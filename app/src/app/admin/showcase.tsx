import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Btn, BusyVeil, Card, Field, Icon, IconBtn, Loading, MenuRow, Screen, Sheet, Txt } from '../../components/ui';
import type { Category, Place, Shop } from '../../lib/api';
import { catName, useMeta } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { goBack } from '../../lib/nav';
import { usePrefs } from '../../lib/prefs';
import { saveShowcase, useShowcase, type Section } from '../../lib/showcase';
import { useColors } from '../../lib/theme';

/** Manager: which categories customers see, in what order, and the shop's contact details. Section changes save at once. */
export default function ShowcaseAdmin() {
  const t = useT();
  const c = useColors();
  const router = useRouter();
  const lang = usePrefs((s) => s.lang);
  const { all, data, shop, isLoading, error: loadError, refetch } = useShowcase();
  const cats = useMeta().data?.categories ?? [];
  const [open, setOpen] = useState<Section | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (isLoading && !data) return <Loading />;
  if (!data)
    return (
      <Screen title={t('showcase')} back={goBack}>
        <View style={{ padding: 20 }}>
          <Banner icon="alert-circle-outline" text={errorText(loadError)} onPress={() => void refetch()} />
        </View>
      </Screen>
    );

  async function save(patch: Parameters<typeof saveShowcase>[0]) {
    setBusy(true);
    setError('');
    try {
      await saveShowcase(patch);
      setOpen(null);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const saveSections = (list: { id: number; place: Place }[]) => save({ sections: list.map((s) => ({ category_id: s.id, place: s.place })) });

  const front = all.filter((s) => s.place === 'front');
  const more = all.filter((s) => s.place === 'more');
  /** Swap a section with its neighbour in the same place. */
  const move = (s: Section, dir: -1 | 1) => {
    const list = [...(s.place === 'front' ? front : more)];
    const i = list.indexOf(s);
    [list[i], list[i + dir]] = [list[i + dir], list[i]];
    void saveSections(s.place === 'front' ? [...list, ...more] : [...front, ...list]);
  };

  // Categories that could go on show: the first two levels, in tree order, leaving out any that are on show or have a part on show.
  const on = new Set(all.map((s) => s.id));
  const inside = (id: number) => cats.filter((x) => x.parent_id === id && x.is_active);
  const free: { cat: Category; parent?: Category }[] = cats
    .filter((x) => x.parent_id === null && x.is_active && !on.has(x.id))
    .flatMap((x) => {
      const kids = inside(x.id).filter((k) => !on.has(k.id));
      return [...(kids.length === inside(x.id).length ? [{ cat: x }] : []), ...kids.filter((k) => !inside(k.id).some((g) => on.has(g.id))).map((k) => ({ cat: k, parent: x }))];
    });
  const withPhoto = data.items.filter((i) => i.photos.length).length;

  const list = (title: string, sections: Section[]) => (
    <View style={{ gap: 8 }}>
      <Txt v="h2">{title}</Txt>
      <Card style={{ paddingVertical: 2 }}>
        {sections.length ? (
          sections.map((s, i) => (
            <MenuRow
              key={s.id}
              icon={s.place === 'front' ? 'star-four-points-outline' : 'format-list-bulleted'}
              label={s.title}
              hint={s.items.length === 1 ? t('item1') : t('itemCount', { n: s.items.length })}
              onPress={() => (setError(''), setOpen(s))}
              right={<Icon name="dots-vertical" size={22} color={c.muted} />}
              last={i === sections.length - 1}
            />
          ))
        ) : (
          <Txt c="muted" style={{ paddingVertical: 16 }}>
            {t('nothingHere')}
          </Txt>
        )}
      </Card>
    </View>
  );

  const same = open ? (open.place === 'front' ? front : more) : [];
  const at = open ? same.findIndex((s) => s.id === open.id) : -1;
  return (
    <Screen title={t('showcase')} back={goBack} scroll right={<IconBtn name="eye-outline" label={t('preview')} onPress={() => router.dismissTo('/')} />}>
      {!!error && !open && <Banner icon="alert-circle-outline" text={error} />}
      {data.items.length > 0 && <Banner icon="image-outline" text={t('photosReady', { n: withPhoto, m: data.items.length })} />}
      {list(t('onFront'), front)}
      {list(t('underMore'), more)}

      {free.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt v="h2">{t('notShown')}</Txt>
          <Txt v="small" c="muted">
            {t('notShownHint')}
          </Txt>
          <Card style={{ paddingVertical: 2 }}>
            {free.map(({ cat, parent }, i) => (
              <MenuRow
                key={cat.id}
                icon="eye-off-outline"
                label={catName(cat, lang)}
                hint={parent && catName(parent, lang)}
                onPress={() => void saveSections([...front, { id: cat.id, place: 'front' }, ...more])}
                right={<Icon name="plus" size={22} color={c.accent} />}
                last={i === free.length - 1}
              />
            ))}
          </Card>
        </View>
      )}

      <ShopForm shop={shop} onSave={save} />

      {open && (
        <Sheet visible onClose={() => setOpen(null)} title={open.title}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn label={t('moveUp')} icon="arrow-up" kind="soft" style={st.half} disabled={at <= 0} onPress={() => move(same[at], -1)} />
            <Btn label={t('moveDown')} icon="arrow-down" kind="soft" style={st.half} disabled={at === same.length - 1} onPress={() => move(same[at], 1)} />
          </View>
          <Btn
            label={open.place === 'front' ? t('toMore') : t('toFront')}
            icon={open.place === 'front' ? 'format-list-bulleted' : 'star-four-points-outline'}
            kind="soft"
            onPress={() => void saveSections([...all.filter((s) => s.id !== open.id), { id: open.id, place: open.place === 'front' ? 'more' : 'front' }])}
          />
          <Btn label={t('hideSection')} icon="eye-off-outline" kind="danger" onPress={() => void saveSections(all.filter((s) => s.id !== open.id))} />
          {!!error && <Banner icon="alert-circle-outline" text={error} />}
        </Sheet>
      )}
      <BusyVeil visible={busy} label={t('saving')} />
    </Screen>
  );
}

function ShopForm({ shop, onSave }: { shop: Shop; onSave: (patch: Partial<Shop>) => Promise<boolean> }) {
  const t = useT();
  const [f, setF] = useState({ headline: shop.headline ?? '', whatsapp: shop.whatsapp ?? '', phone: shop.phone ?? '', address: shop.address ?? '' });
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => (setDone(false), setF((p) => ({ ...p, [k]: v })));
  const badPhone = (v: string) => (v.trim() && !/^\+?\d{10,15}$/.test(v.replace(/[\s\-()]/g, '')) ? t('phoneDigits') : undefined);
  const ok = !badPhone(f.whatsapp) && !badPhone(f.phone);
  return (
    <Card style={{ gap: 14 }}>
      <Txt v="h2">{t('shopDetails')}</Txt>
      <Field label={t('headlineField')} value={f.headline} onChangeText={set('headline')} maxLength={80} placeholder={t('headline').replace('\n', ' ')} />
      <Field label={t('whatsappField')} value={f.whatsapp} onChangeText={set('whatsapp')} keyboardType="phone-pad" maxLength={18} placeholder="98xxxxxxxx" error={badPhone(f.whatsapp)} />
      <Field label={t('phoneField')} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={18} placeholder="98xxxxxxxx" error={badPhone(f.phone)} />
      <Field label={t('addressField')} value={f.address} onChangeText={set('address')} maxLength={200} />
      <Txt v="small" c="muted">
        {t('contactHint')}
      </Txt>
      <Btn
        label={t('save')}
        icon="content-save-outline"
        big
        disabled={!ok}
        done={done}
        onPress={async () => {
          if (await onSave(f)) {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        }}
      />
    </Card>
  );
}

const st = StyleSheet.create({ half: { flex: 1 } });

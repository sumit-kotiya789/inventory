import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Banner, Btn, BusyVeil, Card, Empty, Field, Icon, IconBtn, Screen, Segmented, Sheet, Toggle, Txt } from '../../components/ui';
import { api, type Category, type Meta, type Unit } from '../../lib/api';
import { catName, putMeta, useMeta } from '../../lib/data';
import { errorText, useT } from '../../lib/i18n';
import { goBack } from '../../lib/nav';
import { usePrefs } from '../../lib/prefs';
import { useColors } from '../../lib/theme';

type Open = { cat: Category } | { parent: Category | null };

/** Manager: the category tree. Tap a category to rename, move, turn off, or add one inside it. */
export default function Categories() {
  const t = useT();
  const c = useColors();
  const lang = usePrefs((s) => s.lang);
  const q = useMeta();
  const cats = q.data?.categories ?? [];
  const [open, setOpen] = useState<Open | null>(null);

  // Depth-first, siblings in their order; a category under one that is off counts as off.
  const rows: { cat: Category; depth: number; on: boolean }[] = [];
  const walk = (parent: number | null, depth: number, on: boolean) =>
    cats
      .filter((x) => x.parent_id === parent)
      .forEach((x) => {
        rows.push({ cat: x, depth, on: on && x.is_active });
        walk(x.id, depth + 1, on && x.is_active);
      });
  walk(null, 0, true);

  return (
    <Screen
      title={t('categoryTree')}
      back={goBack}
      scroll
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      right={<IconBtn name="plus" label={t('addCategory')} onPress={() => setOpen({ parent: null })} />}
    >
      {!!q.error && <Banner icon="alert-circle-outline" text={errorText(q.error)} onPress={() => void q.refetch()} />}
      {!rows.length && !q.isLoading && <Empty icon="file-tree-outline" text={t('nothingHere')} />}
      {rows.length > 0 && (
        <Card style={{ paddingVertical: 4 }}>
          {rows.map(({ cat, depth, on }, i) => (
            <Pressable
              key={cat.id}
              onPress={() => setOpen({ cat })}
              accessibilityRole="button"
              style={({ pressed }) => [st.row, { paddingLeft: depth * 20 }, i > 0 && depth === 0 && { borderTopWidth: 1, borderTopColor: c.line }, pressed && { opacity: 0.6 }]}
            >
              {depth > 0 && <Icon name="subdirectory-arrow-right" size={16} color={c.muted} />}
              <Txt v={depth ? 'body' : 'strong'} c={on ? 'text' : 'muted'} style={{ flex: 1 }}>
                {catName(cat, lang)}
              </Txt>
              {!cat.is_active && <Badge label={t('off')} kind="soft" />}
              {cat.item_count > 0 && (
                <Txt v="small" c="muted">
                  {cat.item_count === 1 ? t('item1') : t('itemCount', { n: cat.item_count })}
                </Txt>
              )}
              <Icon name="chevron-right" size={18} color={c.muted} />
            </Pressable>
          ))}
        </Card>
      )}
      {open && <CategorySheet key={'cat' in open ? open.cat.id : `new${open.parent?.id ?? 0}`} open={open} cats={cats} units={q.data?.units ?? ['pcs']} onClose={() => setOpen(null)} onAddInside={(parent) => setOpen({ parent })} />}
    </Screen>
  );
}

function CategorySheet({ open, cats, units, onClose, onAddInside }: { open: Open; cats: Category[]; units: Unit[]; onClose: () => void; onAddInside: (parent: Category) => void }) {
  const t = useT();
  const lang = usePrefs((s) => s.lang);
  const cat = 'cat' in open ? open.cat : null;
  const parent = 'parent' in open ? open.parent : null;
  const [name, setName] = useState(cat?.name_en ?? '');
  const [hi, setHi] = useState(cat?.name_hi ?? '');
  const [unit, setUnit] = useState<Unit>(cat?.default_unit ?? parent?.default_unit ?? 'pcs');
  const [active, setActive] = useState(cat?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const siblings = cat ? cats.filter((x) => x.parent_id === cat.parent_id) : [];
  const at = siblings.findIndex((x) => x.id === cat?.id);

  async function run(work: () => Promise<unknown>, close: boolean) {
    setBusy(true);
    setError('');
    try {
      await work();
      putMeta(await api<Meta>('/meta'));
      if (close) onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const save = () =>
    run(() => {
      const body = { name_en: name.trim(), name_hi: hi.trim(), default_unit: unit };
      return cat ? api(`/categories/${cat.id}`, { method: 'PUT', body: { ...body, is_active: active } }) : api('/categories', { body: { ...body, ...(parent && { parent_id: parent.id }) } });
    }, true);
  /** Siblings are numbered 10, 20, 30… in the new order; only the ones that change are sent. */
  const move = (dir: -1 | 1) =>
    run(() => {
      const order = [...siblings];
      [order[at], order[at + dir]] = [order[at + dir], order[at]];
      return Promise.all(order.map((x, k) => (k + 1) * 10 !== x.sort_order && api(`/categories/${x.id}`, { method: 'PUT', body: { sort_order: (k + 1) * 10 } })));
    }, false);

  return (
    <Sheet visible onClose={onClose} title={cat ? catName(cat, lang) : parent ? t('addInside', { n: catName(parent, lang) }) : t('addCategory')}>
      <Field label={t('nameEn')} required value={name} onChangeText={setName} maxLength={60} placeholder="Fancy Box" />
      <Field label={t('nameHi')} value={hi} onChangeText={setHi} maxLength={60} placeholder="फ़ैंसी बॉक्स" />
      <View style={{ gap: 6 }}>
        <Txt v="small" c="muted">
          {t('defaultUnit')}
        </Txt>
        <Segmented options={units.map((u) => ({ key: u, label: t(`u_${u}`) }))} value={unit} onChange={setUnit} />
      </View>
      {cat && <Toggle label={t('catOn')} hint={t('catOnHint')} value={active} onChange={setActive} />}
      {!!error && <Banner icon="alert-circle-outline" text={error} />}
      <Btn label={cat ? t('save') : t('add')} big disabled={!name.trim()} onPress={save} />
      {cat && (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn label={t('moveUp')} icon="arrow-up" kind="soft" style={{ flex: 1 }} disabled={at <= 0 || busy} onPress={() => void move(-1)} />
            <Btn label={t('moveDown')} icon="arrow-down" kind="soft" style={{ flex: 1 }} disabled={at === siblings.length - 1 || busy} onPress={() => void move(1)} />
          </View>
          {cat.item_count > 0 ? (
            <Txt v="small" c="muted">
              {t('hasItems')}
            </Txt>
          ) : (
            cat.is_active && <Btn label={t('addInside', { n: catName(cat, lang) })} icon="plus" kind="ghost" onPress={() => onAddInside(cat)} />
          )}
        </>
      )}
      <BusyVeil visible={busy} label={t('saving')} />
    </Sheet>
  );
}

const st = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingVertical: 6 } });

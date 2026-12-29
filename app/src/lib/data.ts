import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { IconName } from '../components/ui';
import { api, isOffline, type Category, type Item, type Meta, type Page, type Photo, type Summary } from './api';
import { queryClient } from './auth';
import { readJson, usePrefs, writeJson, type Lang } from './prefs';
import { queuedPhotos, useQueue, type MoveRow, type OpRow } from './sync';

/** Load from the API and keep a copy; offline, hand back the copy. */
export async function withCache<T>(key: string, load: () => Promise<T>): Promise<T> {
  try {
    const v = await load();
    writeJson(key, v);
    return v;
  } catch (e) {
    const saved = readJson<T>(key);
    if (isOffline(e) && saved) return saved;
    throw e;
  }
}

async function loadAllItems(): Promise<Item[]> {
  const all: Item[] = [];
  for (let page = 1; ; page++) {
    const r = await api<Page<'items', Item>>(`/items?per_page=500&page=${page}`);
    all.push(...r.items);
    if (!r.items.length || all.length >= r.total) return all;
  }
}

export function useItemsQuery() {
  return useQuery({
    queryKey: ['items'],
    queryFn: () => withCache('cache:items', loadAllItems),
    initialData: () => readJson<Item[]>('cache:items') ?? undefined,
    initialDataUpdatedAt: 0, // show the saved list instantly, refresh straight away
  });
}

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Local photos of a queued op, shown until they are uploaded. */
const localPhotos = (o: OpRow): Photo[] => queuedPhotos(o).map((p) => ({ id: 0, url: p.uri, thumb_url: p.uri, is_primary: false, pending: true }));

/** Server photos + local ones; the first becomes primary when none is. Also sets photo_url / thumb_url. */
function withPhotos(n: Item, extra: Photo[]): Item {
  const photos = [...(n.photos ?? []), ...extra];
  if (photos[0] && !photos.some((p) => p.is_primary)) photos[0] = { ...photos[0], is_primary: true };
  return { ...n, photos, photo_url: photos[0]?.url ?? null, thumb_url: photos[0]?.thumb_url ?? null };
}

/** Server items + this phone's unsynced work: pending qty changes, edits, photos and offline-created items. */
export function overlay(items: Item[], moves: MoveRow[], ops: OpRow[]): Item[] {
  const delta = new Map<number, number>();
  for (const m of moves) if (m.status === 'pending') delta.set(m.item_id, (delta.get(m.item_id) ?? 0) + m.qty_delta);
  const edits = new Map<number, { patch: Partial<Item>; photos: Photo[] }>();
  for (const o of ops) {
    if (o.item_id === null || o.status !== 'pending') continue;
    const e = edits.get(o.item_id) ?? { patch: {}, photos: [] };
    Object.assign(e.patch, JSON.parse(o.payload) as Partial<Item>);
    e.photos.push(...localPhotos(o));
    edits.set(o.item_id, e);
  }

  const out: Item[] = items.map((i) => {
    const d = delta.get(i.id);
    const e = edits.get(i.id);
    if (!d && !e) return i;
    let n: Item = { ...i, ...e?.patch };
    if (e?.photos.length) n = withPhotos(n, e.photos);
    if (d) n.qty = round3(i.qty + d);
    n.low = n.min_qty > 0 && n.qty <= n.min_qty;
    return n;
  });
  for (const o of ops) {
    if (o.item_id !== null || o.status !== 'pending') continue;
    const p = JSON.parse(o.payload) as Partial<Item> & { opening_qty?: number };
    const n: Item = {
      id: -o.id,
      name: p.name ?? '',
      category_id: p.category_id ?? null,
      capacity_ml: p.capacity_ml ?? null,
      kind: p.kind ?? null,
      type: p.type ?? null,
      color: p.color ?? null,
      size: p.size ?? null,
      extra: p.extra ?? null,
      sku: p.sku ?? null,
      unit: p.unit ?? 'pcs',
      qty: p.opening_qty ?? 0,
      min_qty: p.min_qty ?? 0,
      low: false,
      photo_url: null,
      thumb_url: null,
      active: true,
      created_at: o.created_at,
      updated_at: o.created_at,
      cost: p.cost ?? null,
      pending: true,
    };
    out.unshift(withPhotos(n, localPhotos(o)));
  }
  return out.filter((i) => i.active);
}

export function useStockItems() {
  const q = useItemsQuery();
  const moves = useQueue((s) => s.moves);
  const ops = useQueue((s) => s.ops);
  const items = useMemo(() => overlay(q.data ?? [], moves, ops), [q.data, moves, ops]);
  return { ...q, items };
}

export function useItem(id: number) {
  const q = useStockItems();
  return { ...q, item: q.items.find((i) => i.id === id) };
}

/** Put the server's fresh copy of one item into the saved list (after a photo change). */
export function putItem(it: Item) {
  const list = queryClient.setQueryData<Item[]>(['items'], (items) => items?.map((i) => (i.id === it.id ? it : i)));
  if (list) writeJson('cache:items', list);
  void queryClient.invalidateQueries({ queryKey: ['showcase'] });
}

export const catName = (c: Pick<Category, 'name_en' | 'name_hi'>, lang: Lang) => (lang === 'hi' && c.name_hi) || c.name_en;

/** Category id -> "Mithai Box › Basic Box › 500g", in the app's language. */
export function useCategoryPaths() {
  const cats = useMeta().data?.categories;
  const lang = usePrefs((s) => s.lang);
  return useMemo(() => {
    const byId = new Map((cats ?? []).map((c) => [c.id, c]));
    const path = (c: Category | undefined, depth = 0): string =>
      !c || depth > 10 ? '' : [path(c.parent_id === null ? undefined : byId.get(c.parent_id), depth + 1), catName(c, lang)].filter(Boolean).join(' › ');
    return new Map((cats ?? []).map((c) => [c.id, path(c)]));
  }, [cats, lang]);
}

/**
 * The category whose name leads a new item's name: its category's parent when that parent holds only last-level categories
 * (Basic Box › 250g, 500g…), else the category itself (HR & LSBT Box sits beside Basic Box under Mithai Box).
 */
export function groupOf(cats: Category[], id: number | null | undefined): Category | undefined {
  const leaf = cats.find((c) => c.id === id);
  const parent = leaf && cats.find((c) => c.id === leaf.parent_id);
  if (!parent) return leaf;
  const sizesOnly = cats.every((c) => c.parent_id !== parent.id || !cats.some((k) => k.parent_id === c.id));
  return sizesOnly ? parent : leaf;
}

/**
 * The stock-list card an item sits on: the category just under its top-level one (Mithai Box › Basic Box for 250g,
 * Thali Trays › 3-wali), looking through a level that is the only one under its parent
 * (Containers › Rasmalai / Liquid Containers › Rect gives Rect). Undefined for an item right in a top-level
 * category (Ribbons, Raw Materials): each of those is a card of its own.
 */
export function cardOf(cats: Category[], id: number | null | undefined): Category | undefined {
  const chain: Category[] = []; // the item's category first, its top-level category last
  for (let c = cats.find((x) => x.id === id); c && chain.length < 10; c = cats.find((x) => x.id === c!.parent_id)) chain.push(c);
  const kids = (c: Category) => cats.filter((x) => x.parent_id === c.id && x.is_active).length;
  let k = chain.length - 2;
  while (k > 0 && kids(chain[k + 1]) === 1) k--;
  return chain[k];
}

/** A name to start a new item with: "Basic Box 250g" for a size, the category's own name when it already shares a word with its card ("Dry Fruit Jars"). */
export function autoName(cats: Category[], id: number | null): string {
  const leaf = cats.find((c) => c.id === id);
  const g = groupOf(cats, id);
  if (!leaf || !g) return '';
  const words = (s: string): string[] => s.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const named = words(leaf.name_en).some((w) => words(g.name_en).includes(w)); // "Dry Fruit Jars", "Gift Hamper": a whole name already
  return g === leaf || named ? leaf.name_en : `${g.name_en} ${leaf.name_en}`;
}

/** The top-level category a category sits under: Mithai Box for Basic Box › 250g. */
export function rootOf(cats: Category[], id: number | null | undefined): Category | undefined {
  let c = cats.find((x) => x.id === id);
  for (let k = 0; c?.parent_id != null && k < 10; k++) c = cats.find((x) => x.id === c!.parent_id);
  return c;
}

/** Capacity (ml) is asked only for containers and jars. ponytail: matched by top-level name; add a flag on categories if more kinds need it. */
export function wantsCapacity(cats: Category[], id: number | null | undefined): boolean {
  const c = rootOf(cats, id);
  return !!c && /container|jar/i.test(c.name_en);
}

/** The icon shown in place of a photo, picked by the top-level category's name (first match wins). */
const CAT_ICONS: [RegExp, IconName][] = [
  [/hamper|gift/i, 'basket-outline'],
  [/box/i, 'gift-outline'],
  [/container/i, 'cup-outline'],
  [/ribbon/i, 'ribbon'],
  [/thali|tray/i, 'silverware-variant'],
  [/bag/i, 'shopping-outline'],
  [/jar/i, 'cookie-outline'],
  [/raw|material/i, 'sack'],
];
export function catIcon(cats: Category[], id: number | null | undefined): IconName {
  const name = rootOf(cats, id)?.name_en ?? '';
  return CAT_ICONS.find(([re]) => re.test(name))?.[1] ?? 'package-variant';
}

export function useMeta() {
  return useQuery({
    queryKey: ['meta'],
    queryFn: () => withCache('cache:meta', () => api<Meta>('/meta')),
    initialData: () => readJson<Meta>('cache:meta') ?? undefined,
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
  });
}

/** Keep the server's fresh copy of the lists after an admin change. The showcase uses category names, so it reloads too. */
export function putMeta(m: Meta) {
  queryClient.setQueryData(['meta'], m);
  writeJson('cache:meta', m);
  void queryClient.invalidateQueries({ queryKey: ['showcase'] });
}

export function useSummary(enabled: boolean) {
  return useQuery({
    queryKey: ['summary'],
    queryFn: () => withCache('cache:summary', () => api<Summary>('/reports/summary')),
    enabled,
  });
}

/** IST is UTC+5:30 all year (no DST): shift, then read as UTC. Needs no time-zone data on the phone. */
const ist = (ms: number) => new Date(ms + 330 * 60_000);

/** YYYY-MM-DD of the shop's day in IST, whatever zone the phone is set to. */
export function localDate(offsetDays = 0) {
  return ist(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Full date and time in IST, e.g. "12 Dec 2026, 3:45 pm IST". */
export function istTime(iso: string, lang: 'en' | 'hi') {
  const opts = { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' } as const;
  return `${ist(Date.parse(iso)).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', opts)} IST`;
}

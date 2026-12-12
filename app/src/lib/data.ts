import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, isOffline, type Item, type Meta, type Page, type Summary } from './api';
import { readJson, writeJson } from './prefs';
import { useQueue, type MoveRow, type OpRow } from './sync';

/** Load from the API and keep a copy; offline, hand back the copy. */
async function withCache<T>(key: string, load: () => Promise<T>): Promise<T> {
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

/** Server items + this phone's unsynced work: pending qty changes, edits and offline-created items. */
export function overlay(items: Item[], moves: MoveRow[], ops: OpRow[]): Item[] {
  const delta = new Map<number, number>();
  for (const m of moves) if (m.status === 'pending') delta.set(m.item_id, (delta.get(m.item_id) ?? 0) + m.qty_delta);
  const edits = new Map<number, OpRow>();
  for (const o of ops) if (o.item_id !== null && o.status === 'pending') edits.set(o.item_id, o);

  const out: Item[] = items.map((i) => {
    const d = delta.get(i.id);
    const e = edits.get(i.id);
    if (!d && !e) return i;
    const n: Item = { ...i, ...(e ? (JSON.parse(e.payload) as Partial<Item>) : {}) };
    if (e?.photo) n.photo_url = n.thumb_url = e.photo;
    if (d) n.qty = round3(i.qty + d);
    n.low = n.min_qty > 0 && n.qty <= n.min_qty;
    return n;
  });
  for (const o of ops) {
    if (o.item_id !== null || o.status !== 'pending') continue;
    const p = JSON.parse(o.payload) as Partial<Item> & { opening_qty?: number };
    out.unshift({
      id: -o.id,
      name: p.name ?? '',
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
      photo_url: o.photo,
      thumb_url: o.photo,
      active: true,
      created_at: o.created_at,
      updated_at: o.created_at,
      cost: p.cost ?? null,
      pending: true,
    });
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

export function useMeta() {
  return useQuery({
    queryKey: ['meta'],
    queryFn: () => withCache('cache:meta', () => api<Meta>('/meta')),
    initialData: () => readJson<Meta>('cache:meta') ?? undefined,
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60_000,
  });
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

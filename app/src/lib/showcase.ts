import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Linking } from 'react-native';
import { create } from 'zustand';

import { api, type Place, type Shop, type Showcase, type ShowItem } from './api';
import { queryClient } from './auth';
import { catName, withCache } from './data';
import { tr } from './i18n';
import { readJson, usePrefs, writeJson } from './prefs';

/** One shelf of the showcase: a category the owner put on show, with its items. */
export type Section = { id: number; title: string; place: Place; items: ShowItem[] };

const NO_SHOP: Shop = { headline: null, whatsapp: null, phone: null, address: null };

/** Best foot forward: in stock before sold out, then items with a photo before drawings. */
const rank = (i: ShowItem) => (i.available ? 0 : 2) + (i.photos.length ? 0 : 1);

/** What customers see. Works without login, and offline from the saved copy. */
export function useShowcase() {
  const q = useQuery({
    queryKey: ['showcase'],
    queryFn: () => withCache('cache:showcase', () => api<Showcase>('/showcase')),
    initialData: () => readJson<Showcase>('cache:showcase') ?? undefined,
    initialDataUpdatedAt: 0,
  });
  const lang = usePrefs((s) => s.lang);
  const d = q.data;
  const view = useMemo(() => {
    const items = [...(d?.items ?? [])].sort((a, b) => rank(a) - rank(b)); // stable: the server's order otherwise
    const names = new Map((d?.categories ?? []).map((c) => [c.id, catName(c, lang)]));
    // Every section the owner chose, empty ones too (the admin screen lists those).
    const all: Section[] = (d?.sections ?? []).map((s) => ({
      id: s.category_id,
      title: names.get(s.category_id) ?? '',
      place: s.place,
      items: items.filter((i) => i.section_id === s.category_id),
    }));
    const filled = all.filter((s) => s.items.length);
    return {
      shop: d?.shop ?? NO_SHOP,
      names,
      all,
      front: filled.filter((s) => s.place === 'front'),
      more: filled.filter((s) => s.place === 'more'),
      featured: items.filter((i) => i.featured),
    };
  }, [d, lang]);
  return { ...q, ...view };
}

/** The item whose photo is open in the popup, and where on the screen it was tapped (the photo grows from there). */
export type Spot = { x: number; y: number; width: number; height: number };
export const usePeek = create<{ id: number | null; from: Spot | null }>(() => ({ id: null, from: null }));
export const openPeek = (id: number, from: Spot | null) => usePeek.setState({ id, from });
export const closePeek = () => usePeek.setState({ id: null, from: null });

/** Manager: change sections or shop details. The answer is the fresh showcase. */
export async function saveShowcase(patch: Partial<Shop> & { sections?: Showcase['sections'] }) {
  const d = await api<Showcase>('/showcase', { method: 'PUT', body: patch });
  queryClient.setQueryData(['showcase'], d);
  writeJson('cache:showcase', d);
}

/** wa.me wants the country code and digits only: a 10-digit number is taken as Indian. */
export function waNumber(phone: string) {
  const d = phone.replace(/\D/g, '').replace(/^0+/, '');
  return d.length === 10 ? `91${d}` : d;
}
export const openWhatsapp = (phone: string, item?: string) =>
  void Linking.openURL(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(item ? tr('askText', { n: item }) : tr('helloText'))}`).catch(() => undefined);
export const openCall = (phone: string) => void Linking.openURL(`tel:${phone}`).catch(() => undefined);

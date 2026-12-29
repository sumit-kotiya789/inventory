// Web build (review in a browser): no offline queue. Every write goes straight to the API, and errors show at once.
// Same exports as sync.ts, which the phone app uses.
import { useEffect } from 'react';
import { create } from 'zustand';

import { api, ApiError, type Item } from './api';
import { queryClient } from './auth';
import type { MoveRow, NewMove, OpRow, QueuedPhoto, QueueError } from './sync';

export const useQueue = create<{ moves: MoveRow[]; ops: OpRow[] }>(() => ({ moves: [], ops: [] }));
export const useNet = create<{ online: boolean }>(() => ({ online: true }));
export const reloadQueue = () => undefined;
export const usePendingCount = () => 0;
export const useIssueCount = () => 0;
export const syncNow = async () => undefined;
export const retryIssue = (_table: 'moves' | 'item_ops', _id: number) => undefined;
export const discardIssue = (_table: 'moves' | 'item_ops', _id: number) => undefined;
export const queuedPhotos = (_o: Pick<OpRow, 'client_uuid' | 'photo' | 'photos'>): QueuedPhoto[] => [];
export const issueError = (json: string | null) => {
  const e: QueueError = json ? JSON.parse(json) : { code: 'error', message: 'Rejected' };
  return new ApiError(409, e.code, e.message, e.details);
};

// crypto.randomUUID needs https or localhost; this also works on a LAN address.
const uuid = () =>
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (ch) =>
    (Number(ch) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(ch) / 4)))).toString(16),
  );

const refresh = () => {
  void queryClient.invalidateQueries({ queryKey: ['items'] });
  void queryClient.invalidateQueries({ queryKey: ['history'] });
  void queryClient.invalidateQueries({ queryKey: ['summary'] });
  void queryClient.invalidateQueries({ queryKey: ['showcase'] });
};

export async function recordMove(m: NewMove): Promise<'synced' | 'queued'> {
  await api('/stock/move', { body: { client_uuid: uuid(), item_id: m.item_id, reason: m.reason, qty_delta: m.qty_delta, note: m.note || null } });
  refresh();
  return 'synced';
}

export async function saveItem(itemId: number | null, payload: Record<string, unknown>, photoUris: string[]) {
  const item =
    itemId === null
      ? await api<Item>('/items', { body: { ...payload, client_uuid: uuid() } })
      : Object.keys(payload).length
        ? await api<Item>(`/items/${itemId}`, { method: 'PUT', body: payload })
        : null;
  const id = item?.id ?? itemId!;
  for (const uri of photoUris) {
    const form = new FormData();
    form.append('photo', await (await fetch(uri)).blob(), 'photo.jpg');
    await api<Item>(`/items/${id}/photos`, { form, timeout: 60000 });
  }
  refresh();
  return { status: 'synced' as const, id };
}

export function useSyncEngine() {
  useEffect(() => undefined, []);
}

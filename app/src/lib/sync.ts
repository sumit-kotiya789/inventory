import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { api, ApiError, isOffline, type Item, type Movement, type Reason } from './api';
import { queryClient, useSession } from './auth';
import { writeJson } from './prefs';

/*
 * Offline-first writes. Every stock entry and item save is written to SQLite first, then pushed.
 * Online, that happens straight away and the screen gets the server's answer.
 * Offline, rows wait and are sent when the network returns, on app foreground, and every 30 s.
 * Movements carry a client_uuid, so a resend after a lost response is answered "duplicate" by the API.
 */

const db = SQLite.openDatabaseSync('boxstock.db');
db.execSync(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  client_uuid TEXT NOT NULL UNIQUE,
  item_id INTEGER NOT NULL,
  item_name TEXT,
  reason TEXT NOT NULL,
  qty_delta REAL NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT
);
CREATE TABLE IF NOT EXISTS item_ops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  client_uuid TEXT NOT NULL UNIQUE,
  item_id INTEGER,
  payload TEXT NOT NULL,
  photo TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT,
  created_at TEXT NOT NULL
);
`);
try {
  db.execSync('ALTER TABLE item_ops ADD COLUMN photos TEXT'); // multi-photo (2026-12-14)
} catch {
  // already added
}

type Status = 'pending' | 'rejected';
export type QueueError = { code: string; message: string; details?: Record<string, unknown> };
export type MoveRow = {
  id: number;
  client_uuid: string;
  item_id: number;
  item_name: string | null;
  reason: Reason;
  qty_delta: number;
  note: string | null;
  created_at: string;
  status: Status;
  error: string | null;
};
/** item_id null = create; payload is the JSON body; photos (JSON QueuedPhoto[]) are local files to upload afterwards. */
export type OpRow = {
  id: number;
  client_uuid: string;
  item_id: number | null;
  payload: string;
  photo: string | null; // one local file, from app versions before multi-photo
  photos: string | null;
  status: Status;
  error: string | null;
  created_at: string;
};

/** A photo waiting to upload. The uuid makes a resend after a lost reply harmless. */
export type QueuedPhoto = { uuid: string; uri: string };
export const queuedPhotos = (o: Pick<OpRow, 'client_uuid' | 'photo' | 'photos'>): QueuedPhoto[] => [
  ...(o.photo ? [{ uuid: o.client_uuid, uri: o.photo }] : []),
  ...(o.photos ? (JSON.parse(o.photos) as QueuedPhoto[]) : []),
];

export const useQueue = create<{ moves: MoveRow[]; ops: OpRow[] }>(() => ({ moves: [], ops: [] }));
export const useNet = create<{ online: boolean }>(() => ({ online: true }));

// Rows belong to the user who made them: another login on this phone never sends them under its name.
const uid = () => useSession.getState().user?.id ?? 0;

export function reloadQueue() {
  const u = uid();
  useQueue.setState({
    moves: db.getAllSync<MoveRow>('SELECT * FROM moves WHERE user_id = ? ORDER BY id', u),
    ops: db.getAllSync<OpRow>('SELECT * FROM item_ops WHERE user_id = ? ORDER BY id', u),
  });
}

export const usePendingCount = () =>
  useQueue((s) => s.moves.filter((m) => m.status === 'pending').length + s.ops.filter((o) => o.status === 'pending').length);
export const useIssueCount = () =>
  useQueue((s) => s.moves.filter((m) => m.status === 'rejected').length + s.ops.filter((o) => o.status === 'rejected').length);

const now = () => new Date().toISOString();
const errJson = (e: unknown): string =>
  JSON.stringify(e instanceof ApiError ? { code: e.code, message: e.message, details: e.details } : { code: 'error', message: String(e) });
const toApiError = (json: string | null) => {
  const e: QueueError = json ? JSON.parse(json) : { code: 'error', message: 'Rejected' };
  return new ApiError(409, e.code, e.message, e.details);
};
const removeFile = (uri: string | null) => {
  try {
    if (uri) new File(uri).delete();
  } catch {
    // already gone
  }
};

type SyncResult = { status: 'ok' | 'duplicate' | 'rejected'; client_uuid: string | null; item?: { id: number; qty: number }; movement?: Movement; error?: QueueError };
type Outcome = { moves: Map<string, SyncResult>; ops: Map<string, { id?: number; error?: ApiError }> };

async function pushOps(out: Outcome): Promise<boolean> {
  const rows = db.getAllSync<OpRow>("SELECT * FROM item_ops WHERE user_id = ? AND status = 'pending' ORDER BY id", uid());
  for (const op of rows) {
    try {
      let id = op.item_id;
      const payload = JSON.parse(op.payload) as Record<string, unknown>;
      if (id === null) {
        const item = await api<Item>('/items', { body: { ...payload, client_uuid: op.client_uuid } });
        id = item.id;
        // Created: a retry from here on only needs the photo.
        db.runSync("UPDATE item_ops SET item_id = ?, payload = '{}' WHERE id = ?", id, op.id);
      } else if (Object.keys(payload).length) {
        await api<Item>(`/items/${id}`, { method: 'PUT', body: payload });
        db.runSync("UPDATE item_ops SET payload = '{}' WHERE id = ?", op.id);
      }
      let left = queuedPhotos(op);
      for (const p of queuedPhotos(op)) {
        const form = new FormData();
        form.append('photo', new File(p.uri) as unknown as Blob);
        form.append('client_uuid', p.uuid);
        await api<Item>(`/items/${id}/photos`, { form, timeout: 60000 });
        // Uploaded: a retry from here on only sends the rest.
        left = left.filter((x) => x.uuid !== p.uuid);
        db.runSync('UPDATE item_ops SET photo = NULL, photos = ? WHERE id = ?', JSON.stringify(left), op.id);
        removeFile(p.uri);
      }
      db.runSync('DELETE FROM item_ops WHERE id = ?', op.id);
      out.ops.set(op.client_uuid, { id });
    } catch (e) {
      if (isOffline(e) || (e instanceof ApiError && (e.status === 401 || e.status >= 500))) return false; // try later
      db.runSync("UPDATE item_ops SET status = 'rejected', error = ? WHERE id = ?", errJson(e), op.id);
      out.ops.set(op.client_uuid, { error: e instanceof ApiError ? e : new ApiError(0, 'error', String(e)) });
    }
  }
  return true;
}

async function pushMoves(out: Outcome) {
  for (;;) {
    const rows = db.getAllSync<MoveRow>("SELECT * FROM moves WHERE user_id = ? AND status = 'pending' ORDER BY id LIMIT 200", uid());
    if (!rows.length) return;
    let res: { results: SyncResult[] };
    try {
      res = await api('/stock/sync', {
        body: { movements: rows.map(({ client_uuid, item_id, reason, qty_delta, note, created_at }) => ({ client_uuid, item_id, reason, qty_delta, note, created_at })) },
        timeout: 30000,
      });
    } catch {
      return; // offline or server trouble: rows stay pending
    }
    const qty = new Map<number, number>();
    if (!res.results.some((r) => r.client_uuid)) return; // nothing matched: stop instead of looping
    for (const r of res.results) {
      if (!r.client_uuid) continue;
      out.moves.set(r.client_uuid, r);
      if (r.status === 'rejected') {
        db.runSync("UPDATE moves SET status = 'rejected', error = ? WHERE client_uuid = ?", JSON.stringify(r.error ?? null), r.client_uuid);
      } else {
        db.runSync('DELETE FROM moves WHERE client_uuid = ?', r.client_uuid);
        if (r.item) qty.set(r.item.id, r.item.qty);
      }
    }
    // Server's qty is the truth; apply it at once so the screen never double-counts.
    const list = queryClient.setQueryData<Item[]>(['items'], (items) =>
      items?.map((i) => (qty.has(i.id) ? { ...i, qty: qty.get(i.id)!, low: i.min_qty > 0 && qty.get(i.id)! <= i.min_qty } : i)),
    );
    if (list) writeJson('cache:items', list);
    reloadQueue();
  }
}

async function doSync(): Promise<Outcome> {
  const out: Outcome = { moves: new Map(), ops: new Map() };
  if (!useSession.getState().token) return out;
  const hadOps = db.getFirstSync<{ n: number }>("SELECT COUNT(*) AS n FROM item_ops WHERE user_id = ? AND status = 'pending'", uid())!.n > 0;
  const hadMoves = db.getFirstSync<{ n: number }>("SELECT COUNT(*) AS n FROM moves WHERE user_id = ? AND status = 'pending'", uid())!.n > 0;
  if (!hadOps && !hadMoves) return out;
  // Item creates first: a new item must exist before anything else touches it.
  if (await pushOps(out)) await pushMoves(out);
  reloadQueue();
  if (out.ops.size) {
    void queryClient.invalidateQueries({ queryKey: ['items'] });
    void queryClient.invalidateQueries({ queryKey: ['showcase'] });
  }
  if (out.moves.size) {
    void queryClient.invalidateQueries({ queryKey: ['items'] });
    void queryClient.invalidateQueries({ queryKey: ['history'] });
    void queryClient.invalidateQueries({ queryKey: ['summary'] });
  }
  return out;
}

// One sync at a time; a call made during a sync runs right after it (so its new row is included).
let chain: Promise<unknown> = Promise.resolve();
export function syncNow(): Promise<Outcome> {
  const run = chain.then(doSync, doSync);
  chain = run.catch(() => undefined);
  return run;
}

export type NewMove = { item_id: number; item_name: string; reason: Reason; qty_delta: number; note?: string | null };

/** Save a stock entry. Resolves 'synced' or 'queued' (offline); throws ApiError if the server refuses it. */
export async function recordMove(m: NewMove): Promise<'synced' | 'queued'> {
  const client_uuid = Crypto.randomUUID();
  db.runSync(
    'INSERT INTO moves (user_id, client_uuid, item_id, item_name, reason, qty_delta, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    uid(),
    client_uuid,
    m.item_id,
    m.item_name,
    m.reason,
    m.qty_delta,
    m.note || null,
    now(),
  );
  reloadQueue();
  const r = (await syncNow()).moves.get(client_uuid);
  if (!r) return 'queued';
  if (r.status === 'rejected') {
    // The person is looking at the screen: show the reason now instead of parking it in Sync issues.
    db.runSync('DELETE FROM moves WHERE client_uuid = ?', client_uuid);
    reloadQueue();
    throw toApiError(JSON.stringify(r.error ?? null));
  }
  return 'synced';
}

/** Create (itemId null) or update an item, and/or add local photos to it. Photos upload after the item exists. */
export async function saveItem(itemId: number | null, payload: Record<string, unknown>, photoUris: string[]) {
  const photos: QueuedPhoto[] = [];
  for (const uri of photoUris) {
    // Keep the picture somewhere the OS will not clean up while it waits to upload.
    const dest = new File(Paths.document, `pending-${Crypto.randomUUID()}.jpg`);
    await new File(uri).copy(dest);
    photos.push({ uuid: Crypto.randomUUID(), uri: dest.uri });
  }
  const client_uuid = Crypto.randomUUID();
  db.runSync(
    'INSERT INTO item_ops (user_id, client_uuid, item_id, payload, photos, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    uid(),
    client_uuid,
    itemId,
    JSON.stringify(payload),
    JSON.stringify(photos),
    now(),
  );
  reloadQueue();
  const r = (await syncNow()).ops.get(client_uuid);
  if (!r) return { status: 'queued' as const };
  if (r.error) {
    db.runSync('DELETE FROM item_ops WHERE client_uuid = ?', client_uuid);
    photos.forEach((p) => removeFile(p.uri));
    reloadQueue();
    throw r.error;
  }
  return { status: 'synced' as const, id: r.id };
}

export function retryIssue(table: 'moves' | 'item_ops', id: number) {
  db.runSync(`UPDATE ${table} SET status = 'pending', error = NULL WHERE id = ?`, id);
  reloadQueue();
  void syncNow();
}

export function discardIssue(table: 'moves' | 'item_ops', id: number) {
  const op = table === 'item_ops' ? db.getFirstSync<OpRow>('SELECT * FROM item_ops WHERE id = ?', id) : null;
  if (op) queuedPhotos(op).forEach((p) => removeFile(p.uri));
  db.runSync(`DELETE FROM ${table} WHERE id = ?`, id);
  reloadQueue();
}

export const issueError = (json: string | null) => toApiError(json);

/** Mounted while logged in: sync on reconnect, on foreground, and every 30 s. */
export function useSyncEngine() {
  const userId = useSession((s) => s.user?.id);
  useEffect(() => {
    reloadQueue();
    const kick = () => void syncNow().catch(() => undefined);
    kick();
    const offNet = NetInfo.addEventListener((s) => {
      const online = s.isConnected !== false;
      const was = useNet.getState().online;
      useNet.setState({ online });
      if (online && !was) {
        kick();
        void queryClient.invalidateQueries();
      }
    });
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        kick();
        void queryClient.invalidateQueries();
      }
    });
    const timer = setInterval(kick, 30000);
    return () => {
      offNet();
      app.remove();
      clearInterval(timer);
    };
  }, [userId]);
}

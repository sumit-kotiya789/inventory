import { fetch } from 'expo/fetch';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8765/api').replace(/\/+$/, '');

export type Role = 'owner' | 'manager' | 'staff';
export type Unit = 'pcs' | 'kg' | 'g' | 'ltr' | 'ml' | 'bundle';
export type Reason = 'purchase' | 'return' | 'sale' | 'damage' | 'gift' | 'adjust' | 'opening';

export type User = { id: number; name: string; phone: string; role: Role; active: boolean; created_at: string | null };

/** Primary first, then in the order the manager set. pending: a local file waiting to upload. */
export type Photo = { id: number; url: string; thumb_url: string; is_primary: boolean; pending?: boolean };

/** One node of the category tree. Items sit in leaves. */
export type Category = {
  id: number;
  parent_id: number | null;
  name_en: string;
  name_hi: string | null;
  default_unit: Unit;
  sort_order: number;
  is_active: boolean;
  item_count: number;
};

export type Item = {
  id: number;
  name: string;
  category_id?: number | null;
  capacity_ml?: string | null; // containers: "250" or "500-750"
  kind: string | null;
  type: string | null;
  color: string | null;
  size: string | null;
  extra?: Record<string, string> | null; // values of the owner's own categories, by field id
  sku: string | null;
  unit: Unit;
  qty: number;
  min_qty: number;
  low: boolean;
  photo_url: string | null; // the primary photo
  thumb_url: string | null;
  photos?: Photo[];
  active: boolean;
  created_at: string;
  updated_at: string;
  cost?: number | null; // only sent to manager+
  // Customer showcase. Missing in a list saved by an older app version.
  showcase?: boolean; // false: never shown to customers
  featured?: boolean;
  price?: number | null; // selling price customers see
  about?: string | null;
  pending?: boolean; // local: created offline, not on the server yet
};

/** The public showcase (GET /showcase, no login): no cost or alert levels. */
export type ShowItem = {
  id: number;
  section_id: number;
  category_id: number;
  name: string;
  type: string | null;
  color: string | null;
  size: string | null;
  capacity_ml: string | null;
  price: number | null;
  about: string | null;
  featured: boolean;
  available: boolean;
  qty?: number; // in stock now; missing in an answer saved by an older version
  unit?: Unit;
  /** card: the photo without its white margin; ratio = width / height. */
  photos: { url: string; thumb_url: string; card?: { url: string; ratio: number } | null }[];
};
export type Place = 'front' | 'more';
export type Shop = { headline: string | null; whatsapp: string | null; phone: string | null; address: string | null };
export type Showcase = {
  shop: Shop;
  sections: { category_id: number; place: Place }[]; // in the owner's order
  categories: Pick<Category, 'id' | 'name_en' | 'name_hi'>[];
  items: ShowItem[]; // featured first, then those with a photo
};

export type Movement = {
  id: number;
  client_uuid: string;
  item_id: number;
  item_name: string | null;
  qty_delta: number;
  reason: Reason;
  note: string | null;
  user_id: number;
  user_name: string | null;
  location_id: number;
  created_at: string;
  recorded_at: string;
};

export type Page<K extends string, T> = { [key in K]: T[] } & { page: number; per_page: number; total: number };

export type Summary = {
  total_units: number;
  item_count: number;
  low_stock_count: number;
  stock_value: number;
  by_type: { type: string | null; items: number; units: number }[];
  by_color: { color: string | null; items: number; units: number }[];
  low_stock: Pick<Item, 'id' | 'name' | 'type' | 'color' | 'size' | 'qty' | 'min_qty' | 'thumb_url'>[];
  today: { entries: number; in: number; out: number };
};

export type Meta = {
  reasons: { code: Reason; sign: number; min_role: Role; label_en: string; label_hi: string }[];
  types: string[];
  colors: string[];
  kinds: string[];
  sizes: string[];
  fields?: { id: string; name: string; options: string[] }[]; // the owner's own categories
  categories?: Category[]; // the category tree, flat, in display order
  logos?: Record<string, Record<string, string>>; // list key (kinds, types, colors, sizes, field:<id>) -> option -> logo URL
  units: Unit[];
  roles: Role[];
};

export class ApiError extends Error {
  constructor(
    public status: number, // 0 = no connection / timeout
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0;

let token: string | null = null;
let onSessionEnd: () => void = () => {};
export const setToken = (t: string | null) => void (token = t);
export const authHeaders = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
export const setOnSessionEnd = (fn: () => void) => void (onSessionEnd = fn);

type Opts = { method?: string; body?: unknown; form?: FormData; timeout?: number };

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? 15000);
  const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders() };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  let status = 0;
  let json: any = null;
  try {
    const res = await fetch(API_URL + path, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      signal: ctrl.signal,
    });
    status = res.status;
    json = await res.json().catch(() => null);
  } catch {
    throw new ApiError(0, 'offline', 'No connection to server');
  } finally {
    clearTimeout(timer);
  }
  if (json?.ok === true) return json.data as T;
  const err = json?.error ?? {};
  // Token expired, PIN reset by owner, or account blocked: end the session.
  if (status === 401 && token) onSessionEnd();
  throw new ApiError(status, err.code ?? `http_${status}`, err.message ?? `Server error (${status})`, err.details);
}

import { create } from 'zustand';

import { kv } from './storage';

export { kv };

export function readJson<T>(key: string): T | null {
  try {
    const v = kv.getItemSync(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
export const writeJson = (key: string, v: unknown) => kv.setItemSync(key, JSON.stringify(v));

export type Lang = 'en' | 'hi';
type Prefs = { lang: Lang };

export const usePrefs = create<Prefs>(() => ({ lang: 'en', ...readJson<Partial<Prefs>>('prefs') }));
usePrefs.subscribe((s) => writeJson('prefs', { lang: s.lang }));

export const setLang = (lang: Lang) => usePrefs.setState({ lang });

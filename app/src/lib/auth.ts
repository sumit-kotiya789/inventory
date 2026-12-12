import { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { api, ApiError, setOnSessionEnd, setToken, type Role, type User } from './api';
import { kv, readJson, writeJson } from './prefs';
import { secure } from './storage';

export const queryClient = new QueryClient({
  defaultOptions: {
    // 'always': queryFns run offline too, so they can fall back to the saved copy.
    queries: { networkMode: 'always', staleTime: 30_000, retry: (n, e) => n < 1 && e instanceof ApiError && e.status === 0 },
    mutations: { networkMode: 'always' },
  },
});

type Session = { ready: boolean; token: string | null; user: User | null };
export const useSession = create<Session>(() => ({ ready: false, token: null, user: null }));

const RANK: Record<Role, number> = { staff: 1, manager: 2, owner: 3 };
export const atLeast = (u: User | null, r: Role) => !!u && RANK[u.role] >= RANK[r];
export const useRole = (r: Role) => useSession((s) => atLeast(s.user, r));

/** Keys in kv that belong to the logged-in user and must go on logout (cost data, etc). */
export const USER_CACHE_KEYS = ['user', 'cache:items', 'cache:meta', 'cache:summary'];

async function saveSession(token: string, user: User) {
  await secure.set('token', token);
  writeJson('user', user);
  setToken(token);
  useSession.setState({ token, user });
}

export async function restoreSession() {
  try {
    const token = await secure.get('token');
    const user = readJson<User>('user');
    if (token && user) {
      setToken(token);
      useSession.setState({ token, user });
      void refreshMe();
    }
  } finally {
    useSession.setState({ ready: true });
  }
}

/** Role or name may have changed on the server; offline keeps the saved copy. */
export async function refreshMe() {
  try {
    const user = await api<User>('/auth/me');
    writeJson('user', user);
    useSession.setState({ user });
  } catch {
    // offline or session ended (401 already logs out)
  }
}

export async function login(phone: string, pin: string) {
  const r = await api<{ token: string; user: User }>('/auth/login', { body: { phone, pin } });
  await saveSession(r.token, r.user);
}

export async function changePin(old_pin: string, new_pin: string) {
  const r = await api<{ token: string; user: User }>('/auth/pin', { method: 'PUT', body: { old_pin, new_pin } });
  await saveSession(r.token, r.user);
}

export async function logout() {
  setToken(null);
  await secure.remove('token');
  USER_CACHE_KEYS.forEach((k) => kv.removeItemSync(k));
  queryClient.clear();
  useSession.setState({ token: null, user: null });
}

setOnSessionEnd(() => void logout());

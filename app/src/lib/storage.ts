// Phone storage: caches and prefs in SQLite key-value, the login token in the encrypted SecureStore.
// The web build uses storage.web.ts instead.
import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';

export const kv = Storage;

export const secure = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};

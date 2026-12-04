import * as SecureStore from 'expo-secure-store';

// Supabase sessions can exceed SecureStore's recommended value size, so they
// are split into chunks. AFTER_FIRST_UNLOCK lets the background location task
// read the session while the phone is locked.
const CHUNK = 1800;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const k = safeKey(key);
    const count = await SecureStore.getItemAsync(`${k}.n`, opts);
    if (!count) return null;
    const parts: string[] = [];
    for (let i = 0; i < Number(count); i++) {
      const part = await SecureStore.getItemAsync(`${k}.${i}`, opts);
      if (part == null) return null;
      parts.push(part);
    }
    return parts.join('');
  },
  async setItem(key: string, value: string): Promise<void> {
    const k = safeKey(key);
    await this.removeItem(key);
    const chunks = value.match(new RegExp(`.{1,${CHUNK}}`, 'gs')) ?? [''];
    for (let i = 0; i < chunks.length; i++) {
      await SecureStore.setItemAsync(`${k}.${i}`, chunks[i], opts);
    }
    await SecureStore.setItemAsync(`${k}.n`, String(chunks.length), opts);
  },
  async removeItem(key: string): Promise<void> {
    const k = safeKey(key);
    const count = Number((await SecureStore.getItemAsync(`${k}.n`, opts)) ?? 0);
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${k}.${i}`, opts);
    await SecureStore.deleteItemAsync(`${k}.n`, opts);
  },
};

export const smallStore = {
  get: (key: string) => SecureStore.getItemAsync(safeKey(key), opts),
  set: (key: string, value: string) => SecureStore.setItemAsync(safeKey(key), value, opts),
  remove: (key: string) => SecureStore.deleteItemAsync(safeKey(key), opts),
};

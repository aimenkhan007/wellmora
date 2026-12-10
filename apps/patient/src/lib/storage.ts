import * as SecureStore from 'expo-secure-store';

/** Refresh token storage on device: the OS keychain / keystore. */
export const storage = {
  get: (k: string) => SecureStore.getItemAsync(k),
  set: (k: string, v: string) => SecureStore.setItemAsync(k, v),
  del: (k: string) => SecureStore.deleteItemAsync(k),
};

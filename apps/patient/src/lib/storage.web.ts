/** Web preview only: the browser has no keychain, so the demo keeps the refresh token in localStorage. */
export const storage = {
  get: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
  set: async (k: string, v: string) => globalThis.localStorage?.setItem(k, v),
  del: async (k: string) => globalThis.localStorage?.removeItem(k),
};

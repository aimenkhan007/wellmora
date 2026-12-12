'use client';

import { useSyncExternalStore } from 'react';

/** Tracks a CSS media query (viewport width, not the user agent). Returns false during server render. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Below Tailwind's md breakpoint (768px). */
export const PHONE_QUERY = '(max-width: 767.98px)';

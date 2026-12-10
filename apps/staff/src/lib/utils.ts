import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const shortDr = (name: string) => `Dr. ${name.split(' ').slice(-1)[0]}`;

/** Remembers the access reason chosen for each patient during this browser session. */
export const reasons = {
  get(patientId: string): string | null {
    if (typeof window === 'undefined') return null;
    return sessionStorage.getItem(`wm-reason:${patientId}`);
  },
  set(patientId: string, reason: string) {
    sessionStorage.setItem(`wm-reason:${patientId}`, reason);
  },
};

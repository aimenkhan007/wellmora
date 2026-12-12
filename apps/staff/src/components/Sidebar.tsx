'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  CalendarDays,
  FlaskConical,
  Home,
  LogOut,
  Pill,
  ReceiptText,
  Settings,
  User,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { DEMO_LABEL } from '@wellmora/shared';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';

const NAV: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: '/', label: 'Today', icon: Home },
  { href: '/schedule', label: 'Schedule', icon: CalendarDays },
  { href: '/patients', label: 'Patients', icon: User },
  { href: '/telehealth', label: 'Telehealth', icon: Video },
  { href: '/labs', label: 'Lab & imaging', icon: FlaskConical },
  { href: '/pharmacy', label: 'Pharmacy', icon: Pill },
  { href: '/billing', label: 'Billing', icon: ReceiptText },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar() {
  return (
    <aside className="on-dark sticky top-0 hidden h-screen w-[272px] shrink-0 flex-col overflow-y-auto bg-deep px-5 py-7 text-white lg:flex">
      <Link href="/" className="mb-8 px-2" aria-label="Wellmora, go to Today">
        <Logo />
      </Link>
      <NavContents />
    </aside>
  );
}

/** Nav links plus the clinic card, user and demo label. Shared by the desktop sidebar and the mobile drawer. */
export function NavContents({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const onRecord = pathname.startsWith('/patients/');
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <>
      <nav aria-label="Main" className="flex flex-col gap-1.5">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={isActive(href) ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center gap-3.5 rounded-xl px-4 py-3 text-[17px] font-medium text-white/90 transition-colors hover:bg-white/5',
              isActive(href) && 'bg-deep-2 text-white',
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>

      <div className="mt-auto space-y-3 pt-6">
        {onRecord ? (
          <div className="rounded-xl bg-deep-2 p-4 text-sm leading-relaxed text-white/90">
            Every view of a record is written to the audit log with user, time and reason.
          </div>
        ) : (
          <div className="rounded-xl bg-deep-2 p-4">
            <p className="font-semibold">Harborview Health Group</p>
            <p className="text-sm text-white/85">Main campus · 4 clinicians</p>
          </div>
        )}
        {user && (
          <div className="flex items-center justify-between gap-2 rounded-xl px-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{user.name}</p>
              <p className="text-white/75">{ROLE_LABEL[user.role]}</p>
            </div>
            <button
              onClick={() => void logout()}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-white/85 hover:bg-white/10"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
        <p className="px-2 text-xs text-mint">{DEMO_LABEL}</p>
      </div>
    </>
  );
}

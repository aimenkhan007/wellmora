'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from './Logo';
import { NavContents } from './Sidebar';

/**
 * Below 1024px the sidebar becomes this top bar. The menu button opens the same nav in a drawer.
 * Radix Dialog traps focus, closes on Escape and returns focus to the button.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <header className="on-dark sticky top-0 z-30 flex h-16 items-center justify-between bg-deep px-4 text-white lg:hidden">
        <Link href="/" aria-label="Wellmora, go to Today" className="inline-flex min-h-11 items-center">
          <Logo />
        </Link>
        <DialogPrimitive.Trigger
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-white hover:bg-white/10"
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mobile-nav-drawer"
          data-testid="menu-button"
        >
          <Menu className="h-6 w-6" aria-hidden />
        </DialogPrimitive.Trigger>
      </header>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-deep/50 lg:hidden" />
        <DialogPrimitive.Content
          id="mobile-nav-drawer"
          data-testid="nav-drawer"
          className="on-dark fixed inset-y-0 left-0 z-50 flex w-[min(320px,85vw)] flex-col overflow-y-auto bg-deep px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-4 text-white shadow-xl lg:hidden"
        >
          <div className="mb-6 flex items-center justify-between px-2">
            <DialogPrimitive.Title asChild>
              <span>
                <Logo />
                <span className="sr-only">Menu</span>
              </span>
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">Main navigation</DialogPrimitive.Description>
            <DialogPrimitive.Close
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-white hover:bg-white/10"
              aria-label="Close menu"
            >
              <X className="h-6 w-6" aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <NavContents onNavigate={() => setOpen(false)} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

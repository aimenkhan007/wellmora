import { Activity } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Logo({ dark = true, className }: { dark?: boolean; className?: string }) {
  return (
    <span className={cn('flex items-center gap-3', className)}>
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-mint">
        <Activity className="h-6 w-6 text-deep" strokeWidth={2.5} aria-hidden />
      </span>
      <span className={cn('text-[26px] font-bold tracking-tight', dark ? 'text-white' : 'text-ink')}>Wellmora</span>
    </span>
  );
}

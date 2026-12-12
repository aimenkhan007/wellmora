'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AlertTriangle, Inbox, X } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import type { AppointmentStatus, AppointmentType } from '@wellmora/shared';
import { cn } from '@/lib/utils';

/* shadcn/ui-style primitives, styled with the Wellmora tokens. */

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'mint';
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg' }>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        'inline-flex min-w-11 items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' && 'h-11 px-3 text-sm lg:h-9',
        size === 'md' && 'h-11 px-5 text-base sm:text-[15px]',
        size === 'lg' && 'h-12 px-6 text-base',
        variant === 'primary' && 'bg-brand text-white hover:bg-brand-dark',
        variant === 'outline' && 'border border-line bg-white text-ink hover:bg-canvas',
        variant === 'ghost' && 'text-brand hover:bg-mint-wash',
        variant === 'danger' && 'bg-danger text-white hover:bg-red-800',
        variant === 'mint' && 'bg-mint text-deep hover:bg-teal-300',
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = 'Button';

export const Card = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-2xl border border-line bg-white', className)} {...props} />
);

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn('h-11 w-full rounded-xl border border-line bg-white px-4 text-base sm:text-[15px] text-ink placeholder:text-muted focus:border-brand focus:outline-none', className)}
    {...props}
  />
));
Input.displayName = 'Input';

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
      {children}
    </label>
  );
}

export function Badge({ tone = 'gray', children, className }: { tone?: 'gray' | 'amber' | 'mint' | 'blue' | 'red' | 'teal'; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold',
        tone === 'gray' && 'bg-[#eaefee] text-[#36403f]',
        tone === 'amber' && 'bg-amber-soft text-amber-ink',
        tone === 'mint' && 'bg-mint-soft text-[#0b5e57]',
        tone === 'teal' && 'bg-mint-soft text-brand',
        tone === 'blue' && 'bg-blue-soft text-blue-ink',
        tone === 'red' && 'bg-red-100 text-red-800',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status, type, joined }: { status: AppointmentStatus; type: AppointmentType; joined?: boolean }) {
  if (type === 'video' && status === 'checked_in' && joined) return <Badge tone="mint">Video · joined</Badge>;
  if (type === 'video' && status === 'in_consult') return <Badge tone="blue">On video</Badge>;
  const map: Record<AppointmentStatus, [string, 'gray' | 'amber' | 'mint' | 'blue' | 'red']> = {
    scheduled: ['Scheduled', 'gray'],
    checked_in: ['Checked in', 'amber'],
    in_consult: ['In consult', 'blue'],
    completed: ['Completed', 'mint'],
    no_show: ['No-show', 'red'],
    cancelled: ['Cancelled', 'gray'],
  };
  const [label, tone] = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Avatar({ initials, size = 'md', className }: { initials: string; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-semibold text-white',
        size === 'sm' && 'h-9 w-9 text-xs',
        size === 'md' && 'h-11 w-11 text-sm',
        size === 'lg' && 'h-14 w-14 text-lg',
        size === 'xl' && 'h-[72px] w-[72px] text-2xl',
        className,
      )}
    >
      {initials}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-[#e7eeec]', className)} />;
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-2" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <Inbox className="h-8 w-8 text-muted" aria-hidden />
      <p className="font-semibold text-ink">{title}</p>
      {detail && <p className="max-w-md text-sm text-muted">{detail}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <AlertTriangle className="h-8 w-8 text-danger" aria-hidden />
      <p className="font-semibold text-ink">Could not load this</p>
      <p className="max-w-md text-sm text-muted">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-deep/40" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-1.5rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:w-[calc(100vw-2rem)] sm:p-6',
            wide ? 'max-w-2xl' : 'max-w-lg',
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <DialogPrimitive.Title className="text-xl font-bold text-ink">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-sm text-muted">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-canvas" aria-label="Close">
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function PageHeader({ eyebrow, title, actions }: { eyebrow?: ReactNode; title: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:flex-wrap md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-base text-muted sm:text-[15px]">{eyebrow}</p>}
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-ink sm:text-[34px]">{title}</h1>
      </div>
      {actions && <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center md:w-auto">{actions}</div>}
    </div>
  );
}

export function FlagBadge({ flag }: { flag: 'normal' | 'high' | 'critical' }) {
  if (flag === 'critical') return <Badge tone="red">Critical</Badge>;
  if (flag === 'high') return <Badge tone="amber">High</Badge>;
  return <Badge tone="mint">Normal</Badge>;
}

'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  CLINIC_DAY_END_HOUR,
  CLINIC_DAY_START_HOUR,
  type AppointmentDTO,
  type AppointmentType,
  addDaysYmd,
  clinicDateTime,
  clinicMinutesOfDay,
  clinicYmd,
  formatDayShort,
  formatTime,
  mondayOf,
} from '@wellmora/shared';
import { NewAppointmentDialog, type NewAppointmentPreset } from '@/components/NewAppointmentDialog';
import { Button, Card, ErrorState, PageHeader, Skeleton, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAppointments, useClinicians } from '@/lib/queries';
import { PHONE_QUERY, useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

const HOUR_PX = 116;
const START = CLINIC_DAY_START_HOUR;
const END = CLINIC_DAY_END_HOUR;
type Filter = 'all' | AppointmentType;

export default function SchedulePage() {
  return (
    <Suspense fallback={<Skeleton className="h-[600px] w-full rounded-2xl" />}>
      <Schedule />
    </Suspense>
  );
}

function Schedule() {
  const params = useSearchParams();
  const router = useRouter();
  const today = clinicYmd();
  const day = params.get('date') ?? today;
  const focusClinician = params.get('clinician');
  const monday = mondayOf(day);
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preset, setPreset] = useState<NewAppointmentPreset | undefined>();
  const [booking, setBooking] = useState(false);
  const [rescheduling, setRescheduling] = useState<AppointmentDTO | undefined>();

  const { user } = useAuth();
  const phone = useMediaQuery(PHONE_QUERY);
  const clinicians = useClinicians();
  const appts = useAppointments({ date: day });
  // Phones show one clinician column at a time.
  const [pickedClinician, setPickedClinician] = useState<string | null>(null);
  const mobileClinician =
    pickedClinician ??
    focusClinician ??
    (clinicians.data?.some((c) => c.id === user?.clinicianId) ? user!.clinicianId! : clinicians.data?.[0]?.id) ??
    null;
  const setDay = (d: string) => {
    const sp = new URLSearchParams(params.toString());
    sp.set('date', d);
    router.replace(`/schedule?${sp.toString()}`);
    setSelectedId(null);
  };

  const visible = useMemo(
    () => (appts.data ?? []).filter((a) => a.status !== 'cancelled' && (filter === 'all' || a.type === filter)),
    [appts.data, filter],
  );
  const selected = visible.find((a) => a.id === selectedId) ?? null;
  // Keep the chosen day chip visible when the day row scrolls sideways on phones.
  const dayRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dayRow.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [day]);
  const week = Array.from({ length: 5 }, (_, i) => addDaysYmd(monday, i));
  const weekLabel = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${monday}T12:00:00Z`));

  return (
    <>
      <PageHeader
        eyebrow={`Week of ${weekLabel}`}
        title="Schedule"
        actions={
          <div role="group" aria-label="Filter visits" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 md:gap-3 md:pb-0">
            {(
              [
                ['all', 'All visits'],
                ['in_person', 'In-person'],
                ['video', 'Video'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  'h-11 shrink-0 whitespace-nowrap rounded-full border px-5 text-base font-semibold md:h-14 md:px-6 md:text-[17px]',
                  filter === key ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink hover:border-brand',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      <div
        ref={dayRow}
        className="-mx-4 mb-3 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 md:mb-5 md:flex-wrap md:overflow-visible md:pb-0"
        role="group"
        aria-label="Choose a day"
      >
        <Button variant="outline" size="sm" onClick={() => setDay(addDaysYmd(monday, -7))} aria-label="Previous week">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        {week.map((d) => (
          <button
            key={d}
            onClick={() => setDay(d)}
            aria-pressed={d === day}
            className={cn(
              'h-11 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-semibold lg:h-9',
              d === day ? 'bg-deep text-white' : 'bg-white text-ink ring-1 ring-line hover:ring-brand',
            )}
          >
            {formatDayShort(clinicDateTime(d, 12))}
            {d === today && <span className="ml-1.5 text-xs font-medium opacity-80">today</span>}
          </button>
        ))}
        <Button variant="outline" size="sm" onClick={() => setDay(addDaysYmd(monday, 7))} aria-label="Next week">
          <ChevronRight className="h-4 w-4" />
        </Button>
        {day !== today && (
          <Button variant="ghost" size="sm" onClick={() => setDay(today)}>
            Back to today
          </Button>
        )}
      </div>

      {clinicians.data && clinicians.data.length > 1 && (
        <div
          role="group"
          aria-label="Choose a clinician"
          className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 md:hidden"
          data-testid="clinician-switcher"
        >
          {clinicians.data.map((c) => (
            <button
              key={c.id}
              aria-pressed={c.id === mobileClinician}
              onClick={() => {
                setPickedClinician(c.id);
                setSelectedId(null);
              }}
              className={cn(
                'h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-base font-semibold',
                c.id === mobileClinician ? 'border-deep bg-deep text-white' : 'border-line bg-white text-ink',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_380px]">
        <Card className="min-w-0 overflow-x-auto">
          {appts.isError || clinicians.isError ? (
            <ErrorState error={appts.error ?? clinicians.error} onRetry={() => void appts.refetch()} />
          ) : !clinicians.data ? (
            <Skeleton className="m-4 h-[600px]" />
          ) : (
            <div className="md:min-w-[760px]" style={{ ['--sched-cols' as string]: `96px repeat(${clinicians.data.length}, 1fr)` }}>
              <div className="grid grid-cols-[64px_1fr] border-b border-line md:[grid-template-columns:var(--sched-cols)]">
                <div />
                {clinicians.data.map((c) => (
                  <div
                    key={c.id}
                    className={cn(
                      'border-l border-line px-4 py-4 md:py-5',
                      focusClinician === c.id && 'md:bg-mint-wash',
                      c.id !== mobileClinician && 'max-md:hidden',
                    )}
                  >
                    <p className="text-[17px] font-semibold leading-snug">{c.name}</p>
                    <p className="text-base sm:text-[15px] text-muted">{c.specialty}</p>
                  </div>
                ))}
              </div>
              <div className="relative grid grid-cols-[64px_1fr] md:[grid-template-columns:var(--sched-cols)]" style={{ height: (END - START) * HOUR_PX }}>
                <div className="relative">
                  {Array.from({ length: END - START }, (_, i) => (
                    <span key={i} className="absolute right-2 text-base text-muted sm:text-[15px] md:right-4" style={{ top: i * HOUR_PX + 14 }}>
                      {formatTime(clinicDateTime(day, START + i)).replace(':00', '')}
                    </span>
                  ))}
                </div>
                {clinicians.data.map((c) => (
                  <div
                    key={c.id}
                    className={cn('relative border-l border-line', c.id !== mobileClinician && 'max-md:hidden')}
                    aria-label={`${c.name} on ${formatDayShort(clinicDateTime(day, 12))}`}
                  >
                    {Array.from({ length: END - START }, (_, i) => (
                      <button
                        key={i}
                        tabIndex={-1}
                        aria-hidden
                        className="absolute inset-x-0 border-t border-line hover:bg-canvas/60"
                        style={{ top: i * HOUR_PX, height: HOUR_PX }}
                        onClick={(e) => {
                          const half = e.nativeEvent.offsetY > HOUR_PX / 2 ? 30 : 0;
                          const startsAt = clinicDateTime(day, START + i, half);
                          if (startsAt.getTime() < Date.now()) return;
                          setPreset({ clinicianId: c.id, date: day, startsAt: startsAt.toISOString(), type: filter === 'video' ? 'video' : 'in_person' });
                          setBooking(true);
                        }}
                      />
                    ))}
                    {appts.isLoading && <Skeleton className="absolute inset-x-3 top-3 h-24" />}
                    {visible
                      .filter((a) => a.clinician.id === c.id)
                      .map((a) => (
                        <Block key={a.id} a={a} selected={a.id === selectedId} onSelect={() => setSelectedId(a.id)} />
                      ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {!phone && <SidePanel a={selected} onReschedule={(a) => setRescheduling(a)} onCleared={() => setSelectedId(null)} />}
      </div>

      {/* Phones: the selected appointment opens as a bottom sheet. */}
      {phone && (
        <DialogPrimitive.Root open={!!selected} onOpenChange={(o) => !o && setSelectedId(null)}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-deep/40" />
            <DialogPrimitive.Content
              data-testid="appointment-sheet"
              aria-describedby={undefined}
              className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl"
            >
              <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-line" aria-hidden />
              <div className="flex justify-end">
                <DialogPrimitive.Close className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-canvas" aria-label="Close details">
                  <X className="h-5 w-5" aria-hidden />
                </DialogPrimitive.Close>
              </div>
              <SidePanel
                sheet
                a={selected}
                onReschedule={(a) => {
                  setSelectedId(null);
                  setRescheduling(a);
                }}
                onCleared={() => setSelectedId(null)}
              />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}

      <NewAppointmentDialog open={booking} onOpenChange={setBooking} preset={preset} />
      <NewAppointmentDialog open={!!rescheduling} onOpenChange={(o) => !o && setRescheduling(undefined)} reschedule={rescheduling} />
    </>
  );
}

function Block({ a, selected, onSelect }: { a: AppointmentDTO; selected: boolean; onSelect: () => void }) {
  const top = ((clinicMinutesOfDay(a.startsAt) - START * 60) / 60) * HOUR_PX;
  const height = Math.max(44, ((new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()) / 3_600_000) * HOUR_PX - 8);
  const video = a.type === 'video';
  const faded = a.status === 'completed' || a.status === 'no_show';
  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'absolute left-2 right-2 overflow-hidden rounded-xl border-l-4 px-3 text-left transition-shadow',
        video ? 'border-l-brand bg-mint-soft' : 'border-l-blue-line bg-blue-soft',
        selected && 'ring-[3px] ring-ink',
        // Past visits look muted without losing text contrast (opacity would fail WCAG AA).
        faded && 'grayscale',
        a.status === 'no_show' && 'line-through',
      )}
      style={{ top: top + 4, height }}
    >
      <span className="flex h-full flex-col justify-center">
        <span className="truncate text-[16px] font-semibold text-ink">{a.patient.name}</span>
        <span className="truncate text-[14px] text-[#2d3b39]">
          {formatTime(a.startsAt)} · {video ? 'video' : 'in-person'}
        </span>
        {/* Status for screen readers; the accessible name keeps the visible text first. */}
        <span className="sr-only">, {a.status.replace('_', ' ')}</span>
      </span>
    </button>
  );
}

function SidePanel({
  a,
  onReschedule,
  onCleared,
  sheet,
}: {
  a: AppointmentDTO | null;
  onReschedule: (a: AppointmentDTO) => void;
  onCleared: () => void;
  sheet?: boolean;
}) {
  const { can, user } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const act = useMutation({
    mutationFn: (action: string) => api(`/appointments/${a!.id}`, { method: 'PATCH', body: { action } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['appointments'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const Wrapper = sheet ? 'div' : Card;
  const Title = sheet ? DialogPrimitive.Title : 'h2';
  return (
    <Wrapper className={sheet ? '' : 'self-start p-6 lg:p-8'}>
      <p className="text-base font-semibold uppercase tracking-wider text-muted sm:text-[15px]">Selected appointment</p>
      {!a ? (
        <p className="mt-4 text-[17px] text-muted">Choose an appointment on the grid to see details, check the patient in or reschedule. Click an empty time to book.</p>
      ) : (
        <>
          <div className="mt-3 flex items-start justify-between gap-3">
            <Title className="text-[24px] font-bold leading-tight sm:text-[30px]">{a.patient.name}</Title>
            <StatusBadge status={a.status} type={a.type} joined={!!a.patientJoinedAt} />
          </div>
          <p className="mt-3 text-[17px] sm:text-[19px]">
            {formatDayShort(a.startsAt)} · {formatTime(a.startsAt)}
          </p>
          <p className="text-[17px] sm:text-[19px]">
            {a.clinician.name} · {a.type === 'video' ? 'Video visit' : 'In-person visit'}
          </p>
          <div className="mt-5 rounded-xl bg-canvas px-5 py-4 text-[17px] leading-relaxed">{a.notes ?? a.reason}</div>

          {act.isError && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              {(act.error as Error).message}
            </p>
          )}

          <div className="mt-5 space-y-3">
            {a.status === 'scheduled' && can('admin', 'front_desk', 'doctor') && a.type === 'in_person' && (
              <Button size="lg" className="h-14 w-full text-[17px]" disabled={act.isPending} onClick={() => act.mutate('check_in')}>
                Check patient in
              </Button>
            )}
            {a.type === 'video' && ['scheduled', 'checked_in', 'in_consult'].includes(a.status) && (user?.clinicianId === a.clinician.id || user?.role === 'admin') && (
              <Button size="lg" className="h-14 w-full text-[17px]" onClick={() => router.push(`/telehealth/${a.id}`)}>
                Start video visit
              </Button>
            )}
            {a.status === 'checked_in' && can('admin', 'doctor') && a.type === 'in_person' && (
              <Button size="lg" className="h-14 w-full text-[17px]" disabled={act.isPending} onClick={() => act.mutate('start_consult')}>
                Start consult
              </Button>
            )}
            {a.status === 'in_consult' && can('admin', 'doctor') && (
              <Button size="lg" className="h-14 w-full text-[17px]" disabled={act.isPending} onClick={() => act.mutate('complete')}>
                Mark completed
              </Button>
            )}
            <Link
              href={`/patients/${a.patient.id}`}
              className="flex h-14 w-full items-center justify-center rounded-xl border border-line bg-white text-[17px] font-semibold hover:bg-canvas"
            >
              Open patient record
            </Link>
            {['scheduled', 'checked_in'].includes(a.status) && (
              <div className="flex gap-3">
                <Button variant="outline" className="flex-1" onClick={() => onReschedule(a)}>
                  Reschedule
                </Button>
                <Button
                  variant="outline"
                  className="flex-1 text-danger"
                  disabled={act.isPending}
                  onClick={() => {
                    if (confirm(`Cancel ${a.patient.name}'s appointment? The patient is notified.`)) act.mutate('cancel', { onSuccess: onCleared });
                  }}
                >
                  Cancel visit
                </Button>
              </div>
            )}
            {a.status === 'scheduled' && new Date(a.endsAt) < new Date() && can('admin', 'front_desk') && (
              <Button variant="ghost" className="w-full" onClick={() => act.mutate('no_show')}>
                Mark as no-show
              </Button>
            )}
          </div>
        </>
      )}
      <hr className="my-6 border-line" />
      <p className="text-base leading-relaxed text-muted sm:text-[17px]">
        Rescheduling sends the patient a push notification and an SMS. Double-bookings are blocked by the API.
      </p>
    </Wrapper>
  );
}

'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CLINIC_TZ, type DashboardTodayDTO, formatDayLong, formatTime } from '@wellmora/shared';
import { NewAppointmentDialog } from '@/components/NewAppointmentDialog';
import { PatientSearch } from '@/components/PatientSearch';
import { Avatar, Button, Card, EmptyState, ErrorState, LoadingRows, PageHeader, Skeleton, StatusBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { ROLE_LABEL, useAuth } from '@/lib/auth';
import { useDashboard } from '@/lib/queries';
import { cn, shortDr } from '@/lib/utils';

export default function TodayPage() {
  const { user } = useAuth();
  const { data, isLoading, isError, error, refetch } = useDashboard();
  const [booking, setBooking] = useState(false);

  return (
    <>
      <PageHeader
        eyebrow={`${formatDayLong(new Date())} · ${ROLE_LABEL[user!.role]}`}
        title={`Today at ${data?.clinic.name.split(' ')[0] ?? 'Harborview'}`}
        actions={
          <>
            <PatientSearch className="w-full md:w-[420px]" />
            <Button size="lg" className="h-14 w-full px-7 text-[17px] sm:w-auto" onClick={() => setBooking(true)}>
              <Plus className="h-5 w-5" aria-hidden /> New appointment
            </Button>
          </>
        }
      />

      {isError ? (
        <Card>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Card>
      ) : (
        <>
          <section aria-label="Today in numbers" className="mb-6 grid grid-cols-1 gap-3 min-[375px]:grid-cols-2 sm:gap-5 md:mb-8 xl:grid-cols-4">
            {isLoading || !data ? (
              Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[150px] rounded-2xl" />)
            ) : (
              <>
                <Kpi label="Appointments today" value={data.counts.appointments} note={`${data.counts.appointmentsDeltaVsLastWeek >= 0 ? '+' : ''}${data.counts.appointmentsDeltaVsLastWeek} vs. last ${new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: CLINIC_TZ }).format(new Date())}`} />
                <Kpi label="Waiting now" value={data.counts.waiting} note={data.counts.waiting ? `Average wait ${data.counts.averageWaitMin} min` : 'Nobody waiting'} />
                <Kpi label="Video visits" value={data.counts.video} note={`${data.counts.videoDone} done, ${data.counts.videoRemaining} remaining`} />
                <Kpi label="No-shows" value={data.counts.noShows} note={`${data.counts.noShowPct}% of the day so far`} />
              </>
            )}
          </section>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_400px]">
            <WaitingRoom data={data} loading={isLoading} />
            <div className="space-y-6">
              <VideoVisits data={data} loading={isLoading} />
              <Attention data={data} loading={isLoading} />
            </div>
          </div>
        </>
      )}
      <NewAppointmentDialog open={booking} onOpenChange={setBooking} />
    </>
  );
}

function Kpi({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <Card className="min-w-0 px-4 py-5 sm:px-8 sm:py-7">
      <p className="text-base text-muted sm:text-[17px]">{label}</p>
      <p className="my-2 text-[36px] font-bold leading-none text-ink sm:text-[44px]">{value}</p>
      <p className="text-base sm:text-[15px] text-muted">{note}</p>
    </Card>
  );
}

function WaitingRoom({ data, loading }: { data?: DashboardTodayDTO; loading: boolean }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const checkIn = useMutation({
    mutationFn: (id: string) => api(`/appointments/${id}`, { method: 'PATCH', body: { action: 'check_in' } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dashboard'] }),
  });

  return (
    <Card className="min-w-0 self-start p-4 sm:p-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-[20px] font-semibold sm:text-[22px]">Waiting room and next up</h2>
        <Link href="/schedule" className="inline-flex min-h-11 items-center gap-1.5 text-[17px] font-semibold text-brand hover:underline">
          Open schedule <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      {loading || !data ? (
        <LoadingRows rows={6} />
      ) : data.queue.length === 0 ? (
        <EmptyState title="Nobody is waiting" detail="Checked-in patients and the next appointments show up here." />
      ) : (
        <>
        {/* Phones: one card per patient. */}
        <ul className="space-y-3 md:hidden" data-testid="queue-cards">
          {data.queue.map((a) => (
            <li key={a.id} className="rounded-xl border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/patients/${a.patient.id}`} className="inline-flex min-h-11 items-center text-[17px] font-semibold text-brand hover:underline">
                    {a.patient.name}
                  </Link>
                  <p className="text-base text-muted">
                    {a.patient.age} · MRN {a.patient.mrn}
                  </p>
                </div>
                <span className="shrink-0 pt-2.5">
                  <StatusBadge status={a.status} type={a.type} joined={!!a.patientJoinedAt} />
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-base">
                <dt className="text-muted">Clinician</dt>
                <dd>{a.clinician.name}</dd>
                <dt className="text-muted">Reason</dt>
                <dd>{a.reason}</dd>
                <dt className="text-muted">Wait</dt>
                <dd>{a.waitLabel}</dd>
              </dl>
              {a.status === 'scheduled' && a.type === 'in_person' && can('admin', 'front_desk', 'doctor') && (
                <Button
                  variant="outline"
                  className="mt-3 w-full"
                  disabled={checkIn.isPending}
                  onClick={() => checkIn.mutate(a.id)}
                  aria-label={`Check in ${a.patient.name}`}
                >
                  Check in
                </Button>
              )}
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-[13px] font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-3 pb-3">Patient</th>
                <th scope="col" className="px-3 pb-3">Clinician</th>
                <th scope="col" className="px-3 pb-3">Reason</th>
                <th scope="col" className="px-3 pb-3">Wait</th>
                <th scope="col" className="px-3 pb-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.queue.map((a) => (
                <tr key={a.id} className="border-b border-line last:border-0">
                  <td className="px-3 py-4">
                    <Link href={`/patients/${a.patient.id}`} className="inline-flex min-h-11 items-center text-[17px] font-semibold text-brand hover:underline">
                      {a.patient.name}
                    </Link>
                    <p className="text-base sm:text-[15px] text-muted">
                      {a.patient.age} · MRN {a.patient.mrn}
                    </p>
                  </td>
                  <td className="px-3 py-4">
                    <p className="text-[17px]">{a.clinician.name}</p>
                    <p className="text-base sm:text-[15px] text-muted">{a.clinician.specialty}</p>
                  </td>
                  <td className="px-3 py-4 text-[17px]">{a.reason}</td>
                  <td className="px-3 py-4 text-[17px]">{a.waitLabel}</td>
                  <td className="px-3 py-4">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={a.status} type={a.type} joined={!!a.patientJoinedAt} />
                      {a.status === 'scheduled' && a.type === 'in_person' && can('admin', 'front_desk', 'doctor') && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={checkIn.isPending}
                          onClick={() => checkIn.mutate(a.id)}
                          aria-label={`Check in ${a.patient.name}`}
                        >
                          Check in
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </Card>
  );
}

function VideoVisits({ data, loading }: { data?: DashboardTodayDTO; loading: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const visits = data?.videoVisits ?? [];
  return (
    <Card className="min-w-0 p-4 sm:p-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[20px] font-semibold sm:text-[22px]">Video visits</h2>
        {data && <span className="rounded-full bg-mint-soft px-3 py-1 text-base sm:text-[15px] font-semibold text-[#0b5e57]">{visits.length} left today</span>}
      </div>
      {loading ? (
        <LoadingRows rows={4} />
      ) : visits.length === 0 ? (
        <EmptyState title="No video visits left today" />
      ) : (
        <ul className="space-y-3">
          {visits.map((v) => {
            const mine = user?.clinicianId === v.clinician.id || user?.role === 'admin';
            const content = (
              <>
                <Avatar initials={v.patient.initials} className="h-12 w-12 text-base sm:h-14 sm:w-14" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[17px] font-semibold">{v.patient.name}</p>
                  <p className="truncate text-base sm:text-[15px] text-muted">
                    {formatTime(v.startsAt)} · {shortDr(v.clinician.name)}
                  </p>
                </div>
                <span className={cn('text-right text-base sm:text-[15px] font-semibold', v.label === 'In waiting room' ? 'text-brand' : 'text-ink')}>{v.label}</span>
              </>
            );
            return (
              <li key={v.id}>
                {mine ? (
                  <button
                    onClick={() => router.push(`/telehealth/${v.id}`)}
                    className="flex w-full items-center gap-3 rounded-xl bg-canvas px-3 py-3.5 text-left hover:bg-mint-wash sm:gap-4 sm:px-4"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 rounded-xl bg-canvas px-3 py-3.5 sm:gap-4 sm:px-4">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Attention({ data, loading }: { data?: DashboardTodayDTO; loading: boolean }) {
  const dot = { red: 'bg-[#d92d20]', amber: 'bg-[#c2570c]', teal: 'bg-brand' };
  return (
    <Card className="min-w-0 p-4 sm:p-8">
      <h2 className="mb-4 text-[20px] font-semibold sm:text-[22px]">Needs attention</h2>
      {loading ? (
        <LoadingRows rows={3} />
      ) : !data?.attention.length ? (
        <EmptyState title="All clear" detail="No flagged labs, refill requests or schedule gaps." />
      ) : (
        <ul className="space-y-3">
          {data.attention.map((a) => (
            <li key={a.kind}>
              <Link href={a.href} className="flex gap-3.5 rounded-xl border border-line px-4 py-4 hover:bg-canvas sm:px-5">
                <span className={cn('mt-2 h-3 w-3 shrink-0 rounded-full', dot[a.tone])} aria-hidden />
                <span>
                  <span className="block text-[17px] font-semibold">{a.title}</span>
                  <span className="block text-base sm:text-[15px] text-muted">{a.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

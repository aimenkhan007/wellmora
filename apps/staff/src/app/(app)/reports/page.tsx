'use client';

import { addDaysYmd, clinicDateTime, clinicYmd, formatDayShort, mondayOf } from '@wellmora/shared';
import { Card, EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/ui';
import { useAppointments } from '@/lib/queries';

/** Appointments per day this week, split by visit type, plus simple rates. */
export default function ReportsPage() {
  const monday = mondayOf(clinicYmd());
  const from = clinicDateTime(monday, 0).toISOString();
  const to = clinicDateTime(addDaysYmd(monday, 5), 0).toISOString();
  const { data, isLoading, isError, error, refetch } = useAppointments({ from, to });

  const days = Array.from({ length: 5 }, (_, i) => addDaysYmd(monday, i));
  const rows = days.map((d) => {
    const list = (data ?? []).filter((a) => clinicYmd(a.startsAt) === d && a.status !== 'cancelled');
    return { day: d, inPerson: list.filter((a) => a.type === 'in_person').length, video: list.filter((a) => a.type === 'video').length };
  });
  const max = Math.max(1, ...rows.map((r) => r.inPerson + r.video));
  const all = (data ?? []).filter((a) => a.status !== 'cancelled');
  const past = all.filter((a) => new Date(a.endsAt) < new Date());
  const noShowRate = past.length ? Math.round((past.filter((a) => a.status === 'no_show').length / past.length) * 1000) / 10 : 0;
  const videoShare = all.length ? Math.round((all.filter((a) => a.type === 'video').length / all.length) * 100) : 0;
  const calls = all.filter((a) => a.callDurationSec);
  const avgCall = calls.length ? Math.round(calls.reduce((s, a) => s + (a.callDurationSec ?? 0), 0) / calls.length / 60) : 0;

  return (
    <>
      <PageHeader eyebrow="This week · fictional data" title="Reports" />
      {isError ? (
        <Card>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Card className="p-6">
          <LoadingRows rows={6} />
        </Card>
      ) : !all.length ? (
        <Card>
          <EmptyState title="No appointments this week" />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-5">
            <Stat label="Appointments this week" value={String(all.length)} />
            <Stat label="Video share" value={`${videoShare}%`} />
            <Stat label="No-show rate so far" value={`${noShowRate}%`} note={avgCall ? `Average video call ${avgCall} min` : undefined} />
          </div>
          <Card className="p-4 sm:p-8">
            <h2 className="mb-1 text-xl font-semibold">Appointments per day</h2>
            <div className="mb-6 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-blue-line" aria-hidden /> In person</span>
              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-brand" aria-hidden /> Video</span>
            </div>
            <div className="flex h-64 items-end gap-2 sm:gap-6" role="img" aria-label={rows.map((r) => `${formatDayShort(clinicDateTime(r.day, 12))}: ${r.inPerson} in person, ${r.video} video`).join('; ')}>
              {rows.map((r) => (
                <div key={r.day} className="flex min-w-0 flex-1 flex-col items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">{r.inPerson + r.video}</span>
                  <div className="flex w-full max-w-20 flex-col overflow-hidden rounded-t-lg" style={{ height: `${((r.inPerson + r.video) / max) * 200}px` }}>
                    <div className="bg-brand" style={{ flex: r.video }} />
                    <div className="bg-blue-line" style={{ flex: r.inPerson }} />
                  </div>
                  <span className="text-sm text-muted">{formatDayShort(clinicDateTime(r.day, 12)).split(',')[0]}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="px-5 py-5 sm:px-7 sm:py-6">
      <p className="text-muted">{label}</p>
      <p className="mt-1 text-4xl font-bold">{value}</p>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </Card>
  );
}

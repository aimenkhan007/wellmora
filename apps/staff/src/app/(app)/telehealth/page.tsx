'use client';

import Link from 'next/link';
import { clinicYmd, formatTime } from '@wellmora/shared';
import { Avatar, Card, EmptyState, ErrorState, LoadingRows, PageHeader, StatusBadge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useAppointments } from '@/lib/queries';

export default function TelehealthPage() {
  const { user } = useAuth();
  const { data, isLoading, isError, error, refetch } = useAppointments({ date: clinicYmd(), type: 'video' });
  const visits = (data ?? []).filter((a) => a.status !== 'cancelled');

  return (
    <>
      <PageHeader eyebrow="Video visits today" title="Telehealth" />
      <Card className="p-6">
        {isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isLoading ? (
          <LoadingRows rows={6} />
        ) : visits.length === 0 ? (
          <EmptyState title="No video visits today" />
        ) : (
          <ul className="divide-y divide-line">
            {visits.map((v) => {
              const canJoin = (user?.clinicianId === v.clinician.id || user?.role === 'admin') && ['scheduled', 'checked_in', 'in_consult'].includes(v.status);
              return (
                <li key={v.id} className="flex flex-wrap items-center gap-4 py-4">
                  <Avatar initials={v.patient.initials} />
                  <div className="min-w-[200px] flex-1">
                    <p className="font-semibold">{v.patient.name}</p>
                    <p className="text-sm text-muted">
                      {formatTime(v.startsAt)} · {v.clinician.name} · {v.reason}
                    </p>
                  </div>
                  <StatusBadge status={v.status} type={v.type} joined={!!v.patientJoinedAt} />
                  {v.callDurationSec != null && <span className="text-sm text-muted">{Math.round(v.callDurationSec / 60)} min call</span>}
                  {canJoin ? (
                    <Link href={`/telehealth/${v.id}`} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
                      {v.patientJoinedAt ? 'Admit and start' : 'Open room'}
                    </Link>
                  ) : (
                    <span className="w-[110px]" />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="mt-4 text-sm text-muted">Video is peer to peer where possible and is not recorded by Wellmora. Only the booked clinician can start a visit.</p>
    </>
  );
}

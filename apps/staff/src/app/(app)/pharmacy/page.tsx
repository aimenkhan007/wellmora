'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type RefillRequestDTO, formatDayShort, formatTime } from '@wellmora/shared';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingRows, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function PharmacyPage() {
  const { can } = useAuth();
  const clinical = can('admin', 'doctor');
  const qc = useQueryClient();
  const refills = useQuery({
    queryKey: ['refills'],
    queryFn: () => api<{ refillRequests: RefillRequestDTO[] }>('/refill-requests?status=requested').then((r) => r.refillRequests),
    enabled: clinical,
  });
  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'denied' }) => api(`/refill-requests/${id}`, { method: 'PATCH', body: { decision } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['refills'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <>
      <PageHeader eyebrow="Requests from the patient app" title="Pharmacy" />
      <Card className="p-4 sm:p-6">
        {!clinical ? (
          <EmptyState title="Refill decisions are limited to clinicians" />
        ) : refills.isError ? (
          <ErrorState error={refills.error} onRetry={() => void refills.refetch()} />
        ) : refills.isLoading ? (
          <LoadingRows rows={3} />
        ) : !refills.data?.length ? (
          <EmptyState title="No refill requests waiting" />
        ) : (
          <ul className="divide-y divide-line">
            {refills.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-5 sm:gap-4">
                <div className="min-w-0 flex-1 basis-full sm:basis-[240px]">
                  <p className="text-[17px] font-semibold">
                    {r.prescription.drug} {r.prescription.dose}
                  </p>
                  <Link href={`/patients/${r.patient.id}`} className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline">
                    {r.patient.name}
                  </Link>
                  <p className="text-sm text-muted">
                    MRN {r.patient.mrn} · requested {formatDayShort(r.createdAt)} {formatTime(r.createdAt)}
                  </p>
                  {r.note && <p className="mt-1 text-sm">&ldquo;{r.note}&rdquo;</p>}
                </div>
                <Badge tone={r.prescription.refillsRemaining > 0 ? 'mint' : 'amber'}>
                  {r.prescription.refillsRemaining > 0 ? `Within policy · ${r.prescription.refillsRemaining} left` : 'No refills left'}
                </Badge>
                <div className="flex w-full gap-2 sm:w-auto">
                  <Button size="sm" className="flex-1 sm:flex-none" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: 'denied' })}>
                    Deny
                  </Button>
                  <Button size="sm" className="flex-1 sm:flex-none" disabled={decide.isPending || r.prescription.refillsRemaining < 1} onClick={() => decide.mutate({ id: r.id, decision: 'approved' })}>
                    Approve
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {decide.isError && (
          <p role="alert" className="mt-3 text-sm text-red-800">
            {(decide.error as Error).message}
          </p>
        )}
      </Card>
      <p className="mt-4 text-sm text-muted">Decisions notify the patient by push and SMS. In this demo, SMS text is written to a log instead of being sent.</p>
    </>
  );
}

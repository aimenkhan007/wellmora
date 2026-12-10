'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { type LabResultDTO, formatDate, formatTime } from '@wellmora/shared';
import { Button, Card, EmptyState, ErrorState, FlagBadge, LoadingRows, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

export default function LabsPage() {
  const { can } = useAuth();
  const [reviewed, setReviewed] = useState<'false' | 'true'>('false');
  const qc = useQueryClient();
  const clinical = can('admin', 'doctor');
  const labs = useQuery({
    queryKey: ['labs', reviewed],
    queryFn: () => api<{ labs: LabResultDTO[] }>(`/labs?flag=abnormal&reviewed=${reviewed}`).then((r) => r.labs),
    enabled: clinical,
  });
  const review = useMutation({
    mutationFn: (id: string) => api(`/labs/${id}/review`, { method: 'PATCH' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['labs'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <>
      <PageHeader
        eyebrow="Flagged results"
        title="Lab & imaging"
        actions={
          clinical && (
            <div role="group" aria-label="Show" className="flex gap-2">
              {(
                [
                  ['false', 'Needs review'],
                  ['true', 'Reviewed'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  aria-pressed={reviewed === k}
                  onClick={() => setReviewed(k)}
                  className={cn('h-11 rounded-full border px-5 font-semibold', reviewed === k ? 'border-brand bg-brand text-white' : 'border-line bg-white')}
                >
                  {label}
                </button>
              ))}
            </div>
          )
        }
      />
      <Card className="p-6">
        {!clinical ? (
          <EmptyState title="Lab results are limited to clinicians" detail="Front desk accounts cannot open results. The API enforces this." />
        ) : labs.isError ? (
          <ErrorState error={labs.error} onRetry={() => void labs.refetch()} />
        ) : labs.isLoading ? (
          <LoadingRows rows={5} />
        ) : !labs.data?.length ? (
          <EmptyState title={reviewed === 'false' ? 'Nothing waiting for review' : 'No reviewed abnormal results'} />
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-[13px] font-semibold uppercase tracking-wider text-muted">
                <th scope="col" className="px-3 pb-3">Patient</th>
                <th scope="col" className="px-3 pb-3">Test</th>
                <th scope="col" className="px-3 pb-3">Result</th>
                <th scope="col" className="px-3 pb-3">Reference</th>
                <th scope="col" className="px-3 pb-3">Collected</th>
                <th scope="col" className="px-3 pb-3">Flag</th>
                <th scope="col" className="px-3 pb-3"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {labs.data.map((l) => (
                <tr key={l.id} className="border-b border-line last:border-0">
                  <td className="px-3 py-4">
                    <Link href={`/patients/${l.patient!.id}`} className="font-semibold text-brand hover:underline">
                      {l.patient!.name}
                    </Link>
                    <p className="text-sm text-muted">MRN {l.patient!.mrn}</p>
                  </td>
                  <td className="px-3 py-4 font-medium">{l.testName}</td>
                  <td className="px-3 py-4 tabular-nums">
                    {l.value} {l.unit}
                  </td>
                  <td className="px-3 py-4 text-muted">{l.referenceRange}</td>
                  <td className="px-3 py-4 text-muted">
                    {formatDate(l.collectedAt)} {formatTime(l.collectedAt)}
                  </td>
                  <td className="px-3 py-4">
                    <FlagBadge flag={l.flag} />
                  </td>
                  <td className="px-3 py-4 text-right">
                    {!l.reviewedAt && (
                      <Button size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate(l.id)}>
                        Mark reviewed
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

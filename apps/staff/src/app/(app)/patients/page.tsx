'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card, EmptyState, ErrorState, Input, LoadingRows, PageHeader } from '@/components/ui';
import { usePatientSearch } from '@/lib/queries';

export default function PatientsPage() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const { data, isLoading, isError, error, refetch } = usePatientSearch(q);

  return (
    <>
      <PageHeader eyebrow="Harborview Health Group · fictional patients" title="Patients" />
      <Card className="p-4 sm:p-6">
        <label htmlFor="patient-filter" className="sr-only">
          Filter by name or MRN
        </label>
        <Input id="patient-filter" placeholder="Filter by name or MRN…" value={text} onChange={(e) => setText(e.target.value)} className="mb-4 max-w-md" />
        {isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isLoading ? (
          <LoadingRows rows={8} />
        ) : !data?.length ? (
          <EmptyState title="No patients match" detail="Try a last name or a 5-digit MRN." />
        ) : (
          <div>
            <ul className="divide-y divide-line md:hidden" data-testid="patient-cards">
              {data.map((p) => (
                <li key={p.id}>
                  <Link href={`/patients/${p.id}`} className="block py-3 hover:bg-canvas">
                    <span className="block text-[17px] font-semibold text-brand">{p.name}</span>
                    <span className="block text-muted">
                      MRN {p.mrn} · {p.age} · {p.sex}
                    </span>
                    <span className="block text-muted">{p.primaryClinician?.name ?? 'No primary clinician'}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-line text-[13px] font-semibold uppercase tracking-wider text-muted">
                  <th scope="col" className="px-3 pb-3">Patient</th>
                  <th scope="col" className="px-3 pb-3">MRN</th>
                  <th scope="col" className="px-3 pb-3">Age</th>
                  <th scope="col" className="px-3 pb-3">Primary clinician</th>
                  <th scope="col" className="px-3 pb-3">Phone</th>
                </tr>
              </thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-3 py-1.5">
                      <Link href={`/patients/${p.id}`} className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline">
                        {p.name}
                      </Link>
                    </td>
                    <td className="px-3 py-3.5 tabular-nums">{p.mrn}</td>
                    <td className="px-3 py-3.5">
                      {p.age} · {p.sex}
                    </td>
                    <td className="px-3 py-3.5">{p.primaryClinician?.name ?? '—'}</td>
                    <td className="px-3 py-3.5 tabular-nums text-muted">{p.phone ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <p className="mt-4 text-sm text-muted">Showing up to 25 results. All names, numbers and emails are fictional.</p>
          </div>
        )}
      </Card>
    </>
  );
}

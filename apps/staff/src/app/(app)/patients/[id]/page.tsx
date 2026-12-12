'use client';

import * as Tabs from '@radix-ui/react-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, Lock } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { type PatientRecordDTO, clinicYmd, formatDate, formatDayShort, formatTime } from '@wellmora/shared';
import { NewAppointmentDialog } from '@/components/NewAppointmentDialog';
import { ReasonDialog } from '@/components/ReasonDialog';
import { Avatar, Badge, Button, Card, Dialog, EmptyState, ErrorState, FlagBadge, Input, Label, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, reasons } from '@/lib/utils';

export default function PatientRecordPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [reason, setReason] = useState<string | null>(() => reasons.get(id));
  const record = useQuery({
    queryKey: ['record', id, reason],
    queryFn: () => api<PatientRecordDTO>(`/patients/${id}`, { reason: reason! }),
    enabled: !!reason,
  });

  return (
    <>
      <Link href="/" className="mb-4 inline-flex min-h-11 items-center gap-2 text-[17px] md:mb-6 font-semibold text-brand hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to today
      </Link>
      <ReasonDialog
        open={!reason}
        patientLabel="this patient's record"
        onChoose={(r) => {
          reasons.set(id, r);
          setReason(r);
        }}
        onCancel={() => router.back()}
      />
      {!reason ? (
        <Card className="p-8 text-muted">Choose a reason to open this record.</Card>
      ) : record.isError ? (
        <Card>
          <ErrorState error={record.error} onRetry={() => void record.refetch()} />
        </Card>
      ) : record.isLoading || !record.data ? (
        <div className="space-y-6">
          <Skeleton className="h-36 rounded-2xl" />
          <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-36 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      ) : (
        <Record data={record.data} reason={reason} />
      )}
    </>
  );
}

function Record({ data, reason }: { data: PatientRecordDTO; reason: string }) {
  const { can, user } = useAuth();
  const router = useRouter();
  const [booking, setBooking] = useState<'follow-up' | 'video' | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const p = data.patient;
  const v = data.vitals;
  const todaysVideo = data.upcoming.find((a) => a.type === 'video' && clinicYmd(a.startsAt) === clinicYmd() && (user?.clinicianId === a.clinician.id || user?.role === 'admin'));

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-4 px-5 py-5 sm:gap-6 sm:px-9 sm:py-8">
        <Avatar initials={p.initials} size="xl" className="h-16 w-16 text-2xl sm:h-24 sm:w-24 sm:text-3xl" />
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="text-[28px] font-bold leading-tight sm:text-[38px]">{p.name}</h1>
          <p className="text-base text-muted sm:text-[19px]">
            {p.age} · {p.sex} · MRN {p.mrn}
            {p.primaryClinician && ` · Primary clinician ${p.primaryClinician.name}`}
          </p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          {can('admin', 'doctor') && (
            <Button
              size="lg"
              className="h-12 px-7 text-[17px] sm:h-14 sm:text-[18px]"
              onClick={() => (todaysVideo ? router.push(`/telehealth/${todaysVideo.id}`) : setBooking('video'))}
              title={todaysVideo ? `Video visit at ${formatTime(todaysVideo.startsAt)}` : 'No video visit booked today: book one'}
            >
              Start video visit
            </Button>
          )}
          <Button size="lg" variant="outline" className="h-12 px-7 text-[17px] sm:h-14 sm:text-[18px]" onClick={() => setBooking('follow-up')}>
            Book follow-up
          </Button>
        </div>
      </Card>

      <section aria-label="Vitals" className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
        <Vital label="Blood pressure" value={v.bloodPressure ? `${v.bloodPressure.systolic}/${v.bloodPressure.diastolic}` : '—'} unit="mmHg" note={v.bloodPressure?.status} />
        <Vital label="Heart rate" value={v.heartRate ? String(v.heartRate.value) : '—'} unit="bpm" note={v.heartRate?.status} />
        <Vital label="Weight" value={v.weight ? String(v.weight.value) : '—'} unit="kg" note={v.weight?.note} />
        <Vital label="Glucose (home)" value={v.glucose ? String(v.glucose.value) : '—'} unit="mg/dL" note={v.glucose?.note} />
      </section>

      {data.upcoming.length > 0 && (
        <p className="text-base sm:text-[15px] text-muted">
          Next appointment: {formatDayShort(data.upcoming[0]!.startsAt)} at {formatTime(data.upcoming[0]!.startsAt)} with {data.upcoming[0]!.clinician.name} ·{' '}
          {data.upcoming[0]!.type === 'video' ? 'video' : 'in person'}
        </p>
      )}

      <Tabs.Root defaultValue="visits">
        <Tabs.List
          aria-label="Record sections"
          className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:gap-2 sm:px-0"
        >
          {[
            ['visits', 'Visits'],
            ['medications', 'Medications'],
            ['labs', 'Lab results'],
            ['documents', 'Documents'],
          ].map(([value, label]) => (
            <Tabs.Trigger
              key={value}
              value={value!}
              className="-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-[3px] border-transparent px-4 pb-3 pt-2 text-[17px] font-semibold text-muted data-[state=active]:border-brand data-[state=active]:text-brand sm:px-6 sm:pb-4 sm:text-[19px]"
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="visits">
          <Card className="px-4 py-2 sm:px-9 sm:py-3">
            {data.restricted.includes('visits') ? (
              <Restricted what="Visit notes" />
            ) : (
              <>
                {can('admin', 'doctor') && (
                  <div className="flex justify-end border-b border-line py-4">
                    <Button variant="outline" size="sm" onClick={() => setNoteOpen(true)}>
                      Write visit note
                    </Button>
                  </div>
                )}
                {!data.visits?.length ? (
                  <EmptyState title="No visits yet" />
                ) : (
                  <ul>
                    {data.visits.map((vis) => (
                      <li
                        key={vis.id}
                        className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-b border-line py-5 last:border-0 md:grid-cols-[180px_1fr_auto] md:gap-6 md:py-7"
                      >
                        <p className="col-span-2 text-base text-muted md:col-span-1 md:text-[17px]">{formatDate(vis.date)}</p>
                        <div className="min-w-0">
                          <p className="text-[17px] font-semibold md:text-[19px]">
                            {vis.title} · {vis.type === 'video' ? 'Video visit' : 'In person'}
                          </p>
                          <p className="mt-1 text-base text-[#2d3b39] md:text-[17px]">{vis.notes}</p>
                          <p className="mt-1 text-sm text-muted">{vis.clinician.name}</p>
                        </div>
                        <div>{vis.signedAt ? <Badge tone="mint">Signed</Badge> : <SignButton visitId={vis.id} />}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Card>
        </Tabs.Content>

        <Tabs.Content value="medications">
          <Card className="px-4 py-2 sm:px-9 sm:py-3">
            {data.restricted.includes('medications') ? (
              <Restricted what="Medications" />
            ) : !data.prescriptions?.length ? (
              <EmptyState title="No medications on file" />
            ) : (
              <ul>
                {data.prescriptions.map((rx) => (
                  <li key={rx.id} className={cn('flex flex-wrap items-start justify-between gap-4 border-b border-line py-6 last:border-0', !rx.active && 'opacity-70')}>
                    <div>
                      <p className="text-[19px] font-semibold">
                        {rx.drug} {rx.dose}
                      </p>
                      <p className="text-[17px] text-[#2d3b39]">
                        {rx.frequency}
                        {rx.instructions ? ` · ${rx.instructions}` : ''}
                      </p>
                      <p className="mt-1 text-sm text-muted">
                        Prescribed by {rx.prescriber.name} · since {formatDate(rx.startDate)} · {rx.refillsRemaining} refill{rx.refillsRemaining === 1 ? '' : 's'} left
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {rx.pendingRefill && <Badge tone="amber">Refill requested</Badge>}
                      <Badge tone={rx.active ? 'teal' : 'gray'}>{rx.active ? 'Active' : 'Stopped'}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Tabs.Content>

        <Tabs.Content value="labs">
          <Card className="px-4 py-4 sm:px-9 sm:py-6">
            {data.restricted.includes('labs') ? (
              <Restricted what="Lab results" />
            ) : !data.labs?.length ? (
              <EmptyState title="No lab results" />
            ) : (
              <>
              <ul className="md:hidden" data-testid="record-lab-cards">
                {data.labs.map((l) => (
                  <li key={l.id} className="border-b border-line py-4 last:border-0">
                    <p className="text-base text-muted">{formatDate(l.collectedAt)}</p>
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[17px] font-semibold">{l.testName}</p>
                      <FlagBadge flag={l.flag} />
                    </div>
                    <p className="text-base tabular-nums">
                      {l.value} {l.unit} <span className="text-muted">· ref {l.referenceRange}</span>
                    </p>
                  </li>
                ))}
              </ul>
              <table className="hidden w-full text-left md:table">
                <thead>
                  <tr className="border-b border-line text-[13px] font-semibold uppercase tracking-wider text-muted">
                    <th scope="col" className="pb-3">Test</th>
                    <th scope="col" className="pb-3">Result</th>
                    <th scope="col" className="pb-3">Reference</th>
                    <th scope="col" className="pb-3">Collected</th>
                    <th scope="col" className="pb-3">Flag</th>
                  </tr>
                </thead>
                <tbody>
                  {data.labs.map((l) => (
                    <tr key={l.id} className="border-b border-line last:border-0">
                      <td className="py-4 font-semibold">{l.testName}</td>
                      <td className="py-4 tabular-nums">
                        {l.value} {l.unit}
                      </td>
                      <td className="py-4 text-muted">{l.referenceRange}</td>
                      <td className="py-4 text-muted">{formatDate(l.collectedAt)}</td>
                      <td className="py-4">
                        <FlagBadge flag={l.flag} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </>
            )}
          </Card>
        </Tabs.Content>

        <Tabs.Content value="documents">
          <Card className="px-4 py-2 sm:px-9 sm:py-3">
            {!data.documents.length ? (
              <EmptyState title="No documents" />
            ) : (
              <ul>
                {data.documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-4 border-b border-line py-5 last:border-0">
                    <FileText className="h-6 w-6 text-brand" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{d.title}</p>
                      <p className="text-sm text-muted">
                        {d.kind} · {d.sizeKb} KB · {formatDate(d.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="py-4 text-sm text-muted">Documents are placeholders in this demo; no files are stored.</p>
          </Card>
        </Tabs.Content>
      </Tabs.Root>

      <p className="text-sm text-muted">Opened for: {reason}. This view was written to the audit log.</p>

      <NewAppointmentDialog
        open={!!booking}
        onOpenChange={(o) => !o && setBooking(null)}
        preset={{
          patient: { id: p.id, name: p.name, mrn: p.mrn },
          clinicianId: user?.clinicianId ?? p.primaryClinician?.id,
          type: booking === 'video' ? 'video' : 'in_person',
          date: booking === 'video' ? clinicYmd() : undefined,
          reason: booking === 'video' ? 'Video visit' : 'Follow-up visit',
        }}
      />
      <VisitNoteDialog open={noteOpen} onOpenChange={setNoteOpen} patientId={p.id} />
    </div>
  );
}

function Vital({ label, value, unit, note }: { label: string; value: string; unit: string; note?: string }) {
  return (
    <Card className="min-w-0 px-4 py-4 sm:px-7 sm:py-6">
      <p className="text-base text-muted sm:text-[17px]">{label}</p>
      <p className="my-1.5">
        <span className="text-[30px] font-bold leading-none sm:text-[38px]">{value}</span> <span className="text-base text-muted sm:text-[17px]">{unit}</span>
      </p>
      <p className="text-[16px] font-semibold text-deep">{note ?? 'No reading'}</p>
    </Card>
  );
}

function Restricted({ what }: { what: string }): ReactNode {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      <Lock className="h-7 w-7 text-muted" aria-hidden />
      <p className="font-semibold">{what} are limited to clinicians</p>
      <p className="max-w-md text-sm text-muted">Front desk can see contact details, appointments and documents. This is enforced by the API, not just hidden here.</p>
    </div>
  );
}

function SignButton({ visitId }: { visitId: string }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const sign = useMutation({
    mutationFn: () => api(`/visits/${visitId}/sign`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['record'] }),
  });
  if (!can('admin', 'doctor')) return <Badge tone="gray">Draft</Badge>;
  return (
    <Button size="sm" variant="outline" onClick={() => sign.mutate()} disabled={sign.isPending}>
      Sign
    </Button>
  );
}

function VisitNoteDialog({ open, onOpenChange, patientId }: { open: boolean; onOpenChange: (o: boolean) => void; patientId: string }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'in_person' | 'video'>('in_person');
  const [notes, setNotes] = useState('');
  const save = useMutation({
    mutationFn: (sign: boolean) => api('/visits', { method: 'POST', body: { patientId, title, type, notes, sign } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['record'] });
      setTitle('');
      setNotes('');
      onOpenChange(false);
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Write visit note" description="Signed notes cannot be edited." wide>
      <div className="space-y-4">
        <div>
          <Label htmlFor="vtitle">Title</Label>
          <Input id="vtitle" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Diabetes review" />
        </div>
        <div>
          <Label htmlFor="vtype">Type</Label>
          <select id="vtype" value={type} onChange={(e) => setType(e.target.value as 'in_person' | 'video')} className="h-11 w-full rounded-xl border border-line px-3">
            <option value="in_person">In person</option>
            <option value="video">Video visit</option>
          </select>
        </div>
        <div>
          <Label htmlFor="vnotes">Notes</Label>
          <textarea id="vnotes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={6} className="w-full rounded-xl border border-line p-3 focus:border-brand focus:outline-none" />
        </div>
        {save.isError && (
          <p role="alert" className="text-sm text-red-800">
            {(save.error as Error).message}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={!title || !notes || save.isPending} onClick={() => save.mutate(false)}>
            Save draft
          </Button>
          <Button disabled={!title || !notes || save.isPending} onClick={() => save.mutate(true)}>
            Sign and save
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

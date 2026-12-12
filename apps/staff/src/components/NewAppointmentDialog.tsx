'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import {
  type AppointmentDTO,
  type AppointmentType,
  type PatientSummaryDTO,
  type SlotDTO,
  addDaysYmd,
  clinicYmd,
  formatTime,
  weekdayOfYmd,
} from '@wellmora/shared';
import { api, ApiError } from '@/lib/api';
import { useClinicians } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { PatientCombobox } from './PatientSearch';
import { Button, Dialog, Input, Label } from './ui';

export interface NewAppointmentPreset {
  patient?: Pick<PatientSummaryDTO, 'id' | 'name' | 'mrn'>;
  clinicianId?: string;
  type?: AppointmentType;
  date?: string;
  startsAt?: string;
  reason?: string;
}

const nextWeekday = (ymd: string) => {
  let d = ymd;
  while ([0, 6].includes(weekdayOfYmd(d))) d = addDaysYmd(d, 1);
  return d;
};

/** Book an appointment. Also used for "Book follow-up" and "Reschedule". */
export function NewAppointmentDialog({
  open,
  onOpenChange,
  preset,
  reschedule,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  preset?: NewAppointmentPreset;
  reschedule?: AppointmentDTO;
}) {
  const qc = useQueryClient();
  const clinicians = useClinicians();
  const [patient, setPatient] = useState(preset?.patient);
  const [clinicianId, setClinicianId] = useState(preset?.clinicianId ?? '');
  const [type, setType] = useState<AppointmentType>(preset?.type ?? 'in_person');
  const [date, setDate] = useState(preset?.date ?? nextWeekday(clinicYmd()));
  const [startsAt, setStartsAt] = useState(preset?.startsAt ?? '');
  const [reason, setReason] = useState(preset?.reason ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPatient(reschedule ? { id: reschedule.patient.id, name: reschedule.patient.name, mrn: reschedule.patient.mrn } : preset?.patient);
    setClinicianId(reschedule?.clinician.id ?? preset?.clinicianId ?? '');
    setType(reschedule?.type ?? preset?.type ?? 'in_person');
    setDate(preset?.date ?? (reschedule ? clinicYmd(reschedule.startsAt) : nextWeekday(clinicYmd())));
    setStartsAt(preset?.startsAt ?? '');
    setReason(reschedule?.reason ?? preset?.reason ?? '');
    setError(null);
  }, [open, preset, reschedule]);

  useEffect(() => {
    if (!clinicianId && clinicians.data?.[0]) setClinicianId(clinicians.data[0].id);
  }, [clinicians.data, clinicianId]);

  const slots = useQuery({
    queryKey: ['slots', clinicianId, date],
    queryFn: () => api<{ slots: SlotDTO[] }>(`/slots?clinicianId=${clinicianId}&date=${date}`).then((r) => r.slots),
    enabled: open && !!clinicianId && !!date,
  });

  const save = useMutation({
    mutationFn: () =>
      reschedule
        ? api(`/appointments/${reschedule.id}`, { method: 'PATCH', body: { action: 'reschedule', startsAt, clinicianId } })
        : api('/appointments', { method: 'POST', body: { patientId: patient!.id, clinicianId, type, startsAt, reason: reason.trim() } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['appointments'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['slots'] });
      void qc.invalidateQueries({ queryKey: ['record'] });
      onOpenChange(false);
    },
    onError: (e) => {
      setError(e instanceof ApiError && e.code === 'DOUBLE_BOOKED' ? 'Someone just booked that time. Pick another slot.' : e.message);
      void slots.refetch();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!patient) return setError('Choose a patient');
    if (!startsAt) return setError('Choose a time');
    if (!reschedule && !reason.trim()) return setError('Add a reason for the visit');
    save.mutate();
  };

  const presetSlot = preset?.startsAt;
  const slotList = slots.data ?? [];
  const showPreset = presetSlot && !slotList.some((s) => s.startsAt === presetSlot);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={reschedule ? `Reschedule ${reschedule.patient.name}` : 'New appointment'}
      description={reschedule ? 'The patient gets a push notification and an SMS with the new time.' : 'Double-bookings are blocked by the API.'}
      wide
    >
      <form onSubmit={submit} className="space-y-5">
        {!reschedule && (
          <div>
            <Label>Patient</Label>
            {patient ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line py-1 pl-4 pr-1">
                <span className="min-w-0">
                  <span className="font-semibold">{patient.name}</span> <span className="text-muted">· MRN {patient.mrn}</span>
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setPatient(undefined)}>
                  Change
                </Button>
              </div>
            ) : (
              <PatientCombobox onPick={(p) => setPatient(p)} inputClassName="h-11" />
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="clinician">Clinician</Label>
            <select
              id="clinician"
              value={clinicianId}
              onChange={(e) => {
                setClinicianId(e.target.value);
                setStartsAt('');
              }}
              className="h-11 w-full rounded-xl border border-line bg-white px-3 text-base sm:text-[15px]"
            >
              {clinicians.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.specialty}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="date">Date</Label>
            <Input
              id="date"
              type="date"
              value={date}
              min={clinicYmd()}
              onChange={(e) => {
                setDate(e.target.value);
                setStartsAt('');
              }}
            />
          </div>
        </div>

        {!reschedule && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Visit type</legend>
            <div className="flex rounded-xl bg-canvas p-1 sm:inline-flex">
              {(['in_person', 'video'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={type === t}
                  onClick={() => setType(t)}
                  className={cn('min-h-11 flex-1 rounded-lg px-4 text-sm font-semibold text-muted sm:flex-none', type === t && 'bg-white text-brand shadow-sm')}
                >
                  {t === 'video' ? 'Video visit' : 'In person'}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Time</legend>
          {slots.isLoading && <p className="text-sm text-muted">Loading open times…</p>}
          {slots.isError && <p className="text-sm text-red-800">Could not load open times.</p>}
          {slots.data && slotList.length === 0 && !showPreset && <p className="text-sm text-muted">No open times on this day. Try another date.</p>}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {showPreset && (
              <SlotButton selected={startsAt === presetSlot} onClick={() => setStartsAt(presetSlot!)} label={formatTime(presetSlot!)} />
            )}
            {slotList.map((s) => (
              <SlotButton key={s.startsAt} selected={startsAt === s.startsAt} onClick={() => setStartsAt(s.startsAt)} label={formatTime(s.startsAt)} />
            ))}
          </div>
        </fieldset>

        {!reschedule && (
          <div>
            <Label htmlFor="reason">Reason</Label>
            <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Follow-up visit" maxLength={200} />
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : reschedule ? 'Move appointment' : 'Book appointment'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function SlotButton({ selected, onClick, label }: { selected: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn('h-11 rounded-lg border text-sm font-semibold lg:h-10', selected ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink hover:border-brand')}
    >
      {label}
    </button>
  );
}

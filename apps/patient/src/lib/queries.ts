import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppointmentDTO, LabResultDTO, MedicationTodayDTO, MessageDTO, PrescriptionDTO, PublicClinicianDTO, SlotDTO, VisitDTO } from '@wellmora/shared';
import { api } from './api';
import { useAuth } from './auth';

const ACTIVE = ['scheduled', 'checked_in', 'in_consult'];

const useSignedIn = () => !!useAuth().user;

export function useMyAppointments() {
  return useQuery({
    queryKey: ['appointments'],
    enabled: useSignedIn(),
    queryFn: async () => {
      // A wide window: last 90 days of history plus everything ahead.
      const from = new Date(Date.now() - 90 * 86400_000).toISOString();
      return (await api<{ appointments: AppointmentDTO[] }>(`/appointments?from=${encodeURIComponent(from)}`)).appointments;
    },
    refetchInterval: 30_000,
  });
}

/** The next visit that is still ahead or in progress. */
export function nextAppointment(list: AppointmentDTO[] | undefined) {
  const cutoff = Date.now() - 15 * 60_000;
  return list?.find((a) => ACTIVE.includes(a.status) && new Date(a.endsAt).getTime() > cutoff) ?? null;
}

export const isActive = (a: AppointmentDTO) => ACTIVE.includes(a.status);

export function useMedsToday() {
  return useQuery({
    queryKey: ['meds-today'],
    enabled: useSignedIn(),
    queryFn: () => api<{ day: string; medications: MedicationTodayDTO[] }>('/me/medications-today'),
  });
}

export function useToggleDose() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { prescriptionId: string; slot: string; taken: boolean }) =>
      api(`/prescriptions/${v.prescriptionId}/doses`, { method: 'POST', body: { slot: v.slot, taken: v.taken } }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ['meds-today'] });
      const prev = qc.getQueryData<{ day: string; medications: MedicationTodayDTO[] }>(['meds-today']);
      if (prev) {
        qc.setQueryData(['meds-today'], {
          ...prev,
          medications: prev.medications.map((m) =>
            m.prescriptionId === v.prescriptionId && m.slot === v.slot ? { ...m, takenAt: v.taken ? new Date().toISOString() : null } : m,
          ),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['meds-today'], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['meds-today'] }),
  });
}

export function usePatientId() {
  return useAuth().user?.patientId ?? '';
}

export function useMyVisits() {
  const id = usePatientId();
  return useQuery({ queryKey: ['visits', id], enabled: !!id, queryFn: async () => (await api<{ visits: VisitDTO[] }>(`/patients/${id}/visits`)).visits });
}

export function useMyLabs() {
  const id = usePatientId();
  return useQuery({ queryKey: ['labs', id], enabled: !!id, queryFn: async () => (await api<{ labs: LabResultDTO[] }>(`/patients/${id}/labs`)).labs });
}

export function useMyPrescriptions() {
  const id = usePatientId();
  return useQuery({
    queryKey: ['prescriptions', id],
    enabled: !!id,
    queryFn: async () => (await api<{ prescriptions: PrescriptionDTO[] }>(`/patients/${id}/prescriptions`)).prescriptions,
  });
}

export function useMessages() {
  return useQuery({ queryKey: ['messages'], enabled: useSignedIn(), queryFn: async () => (await api<{ messages: MessageDTO[] }>('/messages')).messages, refetchInterval: 15_000 });
}

export function useClinicians() {
  return useQuery({
    queryKey: ['public-clinicians'],
    queryFn: async () => (await api<{ clinicians: PublicClinicianDTO[] }>('/public/clinicians')).clinicians,
  });
}

export function useSlots(clinicianId: string | null, date: string) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: ['slots', clinicianId, date],
    enabled: !!clinicianId && signedIn,
    queryFn: async () => (await api<{ slots: SlotDTO[] }>(`/slots?clinicianId=${clinicianId}&date=${date}`)).slots,
  });
}

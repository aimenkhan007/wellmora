'use client';

import { useQuery } from '@tanstack/react-query';
import type { AppointmentDTO, ClinicianDTO, DashboardTodayDTO, PatientSummaryDTO } from '@wellmora/shared';
import { api } from './api';

export const useClinicians = () =>
  useQuery({
    queryKey: ['clinicians'],
    queryFn: () => api<{ clinicians: ClinicianDTO[] }>('/clinicians').then((r) => r.clinicians),
    staleTime: 5 * 60_000,
  });

export const useDashboard = () =>
  useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardTodayDTO>('/dashboard/today'),
    refetchInterval: 20_000,
  });

export const usePatientSearch = (q: string, enabled = true) =>
  useQuery({
    queryKey: ['patients', q],
    queryFn: () => api<{ patients: PatientSummaryDTO[] }>(`/patients?q=${encodeURIComponent(q)}&limit=25`).then((r) => r.patients),
    enabled,
    placeholderData: (prev) => prev,
  });

export const useAppointments = (params: Record<string, string | undefined>, enabled = true) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as Array<[string, string]>).toString();
  return useQuery({
    queryKey: ['appointments', qs],
    queryFn: () => api<{ appointments: AppointmentDTO[] }>(`/appointments?${qs}`).then((r) => r.appointments),
    enabled,
  });
};

import { Alert, Platform, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDayShort, formatTime, type AppointmentDTO } from '@wellmora/shared';
import { api } from '../../src/lib/api';
import { isActive, useMyAppointments } from '../../src/lib/queries';
import { Avatar, Button, Card, DemoBanner, Empty, ErrorBox, Loading, SectionLabel, Text } from '../../src/components/ui';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { colors } from '../../src/theme';

const STATUS: Record<string, string> = {
  scheduled: 'Booked',
  checked_in: 'Checked in',
  in_consult: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'Missed',
};

function confirm(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(message) ?? true);
  return new Promise((resolve) =>
    Alert.alert('Cancel visit', message, [
      { text: 'Keep it', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Cancel visit', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

function VisitRow({ a }: { a: AppointmentDTO }) {
  const qc = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api(`/appointments/${a.id}`, { method: 'PATCH', body: { action: 'cancel', reason: 'Cancelled in the patient app' } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appointments'] }),
  });
  const active = isActive(a);
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Avatar initials={a.clinician.initials} />
        <View style={{ flex: 1 }}>
          <Text weight="semibold" style={{ fontSize: 16 }}>
            {a.reason}
          </Text>
          <Text style={{ color: colors.muted }}>
            {a.clinician.name} · {a.type === 'video' ? 'Video' : 'In person'}
          </Text>
          <Text style={{ color: colors.muted }}>
            {formatDayShort(a.startsAt)} · {formatTime(a.startsAt)} · {STATUS[a.status] ?? a.status}
          </Text>
        </View>
      </View>
      {active ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {a.type === 'video' ? (
            <Button title="Join" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/video/[id]', params: { id: a.id } })} />
          ) : null}
          <Button title="Reschedule" variant="outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/book', params: { reschedule: a.id } })} />
          <Button
            title="Cancel"
            variant="ghost"
            loading={cancel.isPending}
            onPress={async () => {
              if (await confirm(`Cancel ${a.reason} on ${formatDayShort(a.startsAt)} at ${formatTime(a.startsAt)}?`)) cancel.mutate();
            }}
          />
        </View>
      ) : null}
      {cancel.error ? <Text style={{ color: colors.red }}>{(cancel.error as Error).message}</Text> : null}
    </Card>
  );
}

export default function Visits() {
  const q = useMyAppointments();
  const upcoming = (q.data ?? []).filter((a) => isActive(a) && new Date(a.endsAt).getTime() > Date.now() - 15 * 60_000);
  const past = (q.data ?? []).filter((a) => !upcoming.includes(a)).reverse();
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <ScreenHeader title="Visits" back={false} />
        <Button title="Book a visit" onPress={() => router.push('/book')} />
        {q.isLoading ? <Loading /> : null}
        {q.error ? <ErrorBox message="Could not load your visits" onRetry={() => q.refetch()} /> : null}
        {q.data ? (
          <>
            <SectionLabel>Upcoming</SectionLabel>
            {upcoming.length ? upcoming.map((a) => <VisitRow key={a.id} a={a} />) : <Empty title="Nothing booked" detail="Book a video or in-person visit." />}
            <SectionLabel>Past</SectionLabel>
            {past.length ? past.map((a) => <VisitRow key={a.id} a={a} />) : <Empty title="No past visits yet" />}
          </>
        ) : null}
        <DemoBanner />
      </ScrollView>
    </SafeAreaView>
  );
}

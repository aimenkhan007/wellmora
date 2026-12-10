import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { clinicYmd, formatDayLong, formatDayShort, formatTime, initialsOf, type AppointmentDTO } from '@wellmora/shared';
import { useAuth } from '../../src/lib/auth';
import { nextAppointment, useMedsToday, useMyAppointments, useToggleDose } from '../../src/lib/queries';
import { Avatar, Button, Card, DemoBanner, ErrorBox, Loading, Text } from '../../src/components/ui';
import { colors, radius } from '../../src/theme';

const SLOT_LABEL: Record<string, string> = { morning: 'Morning', midday: 'Midday', evening: 'Evening', night: 'Night' };

function NextVisitCard({ appt }: { appt: AppointmentDTO }) {
  const today = clinicYmd(appt.startsAt) === clinicYmd();
  const minutes = Math.round((new Date(appt.endsAt).getTime() - new Date(appt.startsAt).getTime()) / 60_000);
  const kind = appt.type === 'video' ? 'Next video visit' : 'Next visit';
  return (
    <View style={{ backgroundColor: colors.deepTeal, borderRadius: radius.xl, padding: 20, gap: 10 }} testID="next-visit">
      <Text weight="bold" style={{ color: colors.mint, fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase' }}>
        {kind} · {today ? 'Today' : formatDayShort(appt.startsAt)}
      </Text>
      <Text weight="bold" style={{ color: '#fff', fontSize: 22 }}>
        {appt.reason}
      </Text>
      <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 15 }}>
        {appt.clinician.name} · {formatTime(appt.startsAt)} · {minutes} min{appt.type === 'in_person' ? ' · In person' : ''}
      </Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
        {appt.type === 'video' ? (
          <Button
            title="Join waiting room"
            variant="mint"
            style={{ flex: 1 }}
            onPress={() => router.push({ pathname: '/video/[id]', params: { id: appt.id } })}
            testID="join-waiting-room"
          />
        ) : (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Text style={{ color: 'rgba(255,255,255,0.75)' }}>Check in at the front desk when you arrive.</Text>
          </View>
        )}
        <Button
          title="Change"
          variant="outlineDark"
          style={{ paddingHorizontal: 22 }}
          accessibilityLabel={`Change ${appt.reason} on ${formatDayShort(appt.startsAt)}`}
          onPress={() => router.push({ pathname: '/book', params: { reschedule: appt.id } })}
        />
      </View>
    </View>
  );
}

function Tile({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        backgroundColor: '#fff',
        borderRadius: radius.lg,
        borderWidth: 1.5,
        borderColor: colors.border,
        padding: 14,
        minHeight: 104,
        gap: 14,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.mintSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={19} color={colors.deepTeal} />
      </View>
      <Text weight="semibold" style={{ fontSize: 16 }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Medications() {
  const meds = useMedsToday();
  const toggle = useToggleDose();
  if (meds.isLoading) return <Loading />;
  if (meds.error) return <ErrorBox message="Could not load today's medicines" onRetry={() => meds.refetch()} />;
  const items = meds.data?.medications ?? [];
  if (!items.length) return null;
  const taken = items.filter((m) => m.takenAt).length;
  return (
    <Card style={{ gap: 14, padding: 18 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text weight="semibold" accessibilityRole="header" style={{ fontSize: 18 }}>
          Medications today
        </Text>
        <Text style={{ color: colors.muted }}>
          {taken} of {items.length} taken
        </Text>
      </View>
      {items.map((m) => {
        const done = !!m.takenAt;
        return (
          <Pressable
            key={`${m.prescriptionId}-${m.slot}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={`${m.drug} ${m.dose}, ${SLOT_LABEL[m.slot] ?? m.slot}`}
            onPress={() => toggle.mutate({ prescriptionId: m.prescriptionId, slot: m.slot, taken: !done })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: done ? colors.teal : 'transparent',
                borderWidth: done ? 0 : 2,
                borderColor: '#A9BDB9',
              }}
            />
            <View style={{ flex: 1 }}>
              <Text weight="semibold" style={{ fontSize: 16 }}>
                {m.drug} {m.dose}
              </Text>
              <Text style={{ color: colors.muted }}>
                {SLOT_LABEL[m.slot] ?? m.slot} · {done ? `taken ${formatTime(m.takenAt!)}` : `due ${formatTime(m.dueAt)}`}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}

export default function Home() {
  const { user, signOut } = useAuth();
  const appts = useMyAppointments();
  const next = nextAppointment(appts.data);
  const firstName = user?.name.split(' ')[0] ?? '';

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <View>
            <Text style={{ color: colors.muted, fontSize: 15 }}>{formatDayLong(new Date())}</Text>
            <Text weight="bold" accessibilityRole="header" style={{ fontSize: 30 }}>
              Hi, {firstName}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut}>
            <Avatar initials={initialsOf(user?.name ?? '')} size={48} />
          </Pressable>
        </View>

        {appts.isLoading ? (
          <Loading />
        ) : appts.error ? (
          <ErrorBox message="Could not load your visits" onRetry={() => appts.refetch()} />
        ) : next ? (
          <NextVisitCard appt={next} />
        ) : (
          <View style={{ backgroundColor: colors.deepTeal, borderRadius: radius.xl, padding: 20, gap: 12 }}>
            <Text weight="bold" style={{ color: '#fff', fontSize: 20 }}>
              No visits booked
            </Text>
            <Button title="Book a visit" variant="mint" onPress={() => router.push('/book')} />
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Tile icon="calendar-clear-outline" label="Book a visit" onPress={() => router.push('/book')} />
          <Tile icon="chatbox-outline" label="Message my care team" onPress={() => router.push('/messages')} />
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Tile icon="attach-outline" label="Refill a medicine" onPress={() => router.push({ pathname: '/records', params: { tab: 'medicines' } })} />
          <Tile icon="flask-outline" label="Lab results" onPress={() => router.push({ pathname: '/records', params: { tab: 'labs' } })} />
        </View>

        <Medications />
        <DemoBanner />
      </ScrollView>
    </SafeAreaView>
  );
}

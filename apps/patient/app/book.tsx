import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  addDaysYmd,
  clinicDateTime,
  clinicYmd,
  formatDayShort,
  formatTime,
  weekdayOfYmd,
  type AppointmentDTO,
  type AppointmentType,
  type PublicClinicianDTO,
} from '@wellmora/shared';
import { api } from '../src/lib/api';
import { useClinicians, useMyAppointments, useSlots } from '../src/lib/queries';
import { Avatar, Button, DemoBanner, Empty, ErrorBox, Loading, SectionLabel, Text } from '../src/components/ui';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { colors, font, radius } from '../src/theme';

const shortDay = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' });
/** "Thu 9:00" */
function openingLabel(iso: string | null) {
  if (!iso) return 'no openings in the next 2 weeks';
  const t = formatTime(iso).replace(' AM', '').replace(' PM', '');
  const day = clinicYmd(iso) === clinicYmd() ? 'today' : shortDay.format(new Date(iso));
  return `next opening ${day} ${t}`;
}

function nextWeekdays(count: number) {
  const out: string[] = [];
  let d = clinicYmd();
  while (out.length < count) {
    if (![0, 6].includes(weekdayOfYmd(d))) out.push(d);
    d = addDaysYmd(d, 1);
  }
  return out;
}

function ClinicianRow({ c, selected, onPress }: { c: PublicClinicianDTO; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityLabel={`${c.name}, ${c.specialty}, ${openingLabel(c.nextVideoOpening)}`}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        backgroundColor: '#fff',
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: selected ? colors.teal : colors.border,
        padding: 14,
      }}
    >
      <Avatar initials={c.initials} size={48} />
      <View style={{ flex: 1 }}>
        <Text weight="semibold" style={{ fontSize: 16 }}>
          {c.name}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 16 }}>
          {c.specialty} · {openingLabel(c.nextVideoOpening)}
        </Text>
      </View>
    </Pressable>
  );
}

export default function Book() {
  const { reschedule } = useLocalSearchParams<{ reschedule?: string }>();
  const qc = useQueryClient();
  const appts = useMyAppointments();
  const existing: AppointmentDTO | undefined = reschedule ? appts.data?.find((a) => a.id === reschedule) : undefined;

  const [type, setType] = useState<AppointmentType>('video');
  const [clinicianId, setClinicianId] = useState<string | null>(null);
  const days = useMemo(() => nextWeekdays(10), []);
  const [date, setDate] = useState<string>(days[0]!);
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<AppointmentDTO | null>(null);

  const clinicians = useClinicians();
  const slots = useSlots(clinicianId, date);

  // Preselect: the visit being rescheduled, otherwise the first clinician, on their next open day.
  useEffect(() => {
    if (clinicianId || !clinicians.data?.length) return;
    if (reschedule && !existing) return;
    const c = existing ? clinicians.data.find((x) => x.id === existing.clinician.id) : clinicians.data[0];
    if (!c) return;
    if (existing) {
      setType(existing.type);
      setReason(existing.reason);
    }
    setClinicianId(c.id);
    if (c.nextVideoOpening && days.includes(clinicYmd(c.nextVideoOpening))) setDate(clinicYmd(c.nextVideoOpening));
  }, [clinicians.data, existing, reschedule, clinicianId, days]);

  useEffect(() => setSlot(null), [clinicianId, date]);

  const clinician = clinicians.data?.find((c) => c.id === clinicianId) ?? null;

  const book = useMutation({
    mutationFn: async () => {
      if (!clinicianId || !slot) throw new Error('Choose a clinician and a time');
      if (existing) {
        return (await api<{ appointment: AppointmentDTO }>(`/appointments/${existing.id}`, { method: 'PATCH', body: { action: 'reschedule', startsAt: slot, clinicianId } }))
          .appointment;
      }
      return (
        await api<{ appointment: AppointmentDTO }>('/appointments', {
          method: 'POST',
          body: { clinicianId, type, startsAt: slot, durationMin: 30, reason: reason.trim() || (type === 'video' ? 'Video visit' : 'Clinic visit') },
        })
      ).appointment;
    },
    onSuccess: (a) => {
      setDone(a);
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['public-clinicians'] });
    },
    onError: () => qc.invalidateQueries({ queryKey: ['slots'] }),
  });

  if (done) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <View style={{ gap: 14, maxWidth: 480, width: '100%', alignSelf: 'center' }} accessibilityLiveRegion="polite">
          <Text weight="bold" accessibilityRole="header" style={{ fontSize: 26 }}>
            {existing ? 'Visit moved' : 'You are booked'}
          </Text>
          <Text style={{ fontSize: 16, color: colors.muted }} testID="booking-confirmation">
            {done.type === 'video' ? 'Video visit' : 'In-person visit'} with {done.clinician.name} on {formatDayShort(done.startsAt)} at {formatTime(done.startsAt)}.
          </Text>
          <Text style={{ color: colors.muted }}>We will remind you the day before and an hour before.</Text>
          <Button title="Done" onPress={() => router.replace('/')} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      {/* Keeps the reason field and the confirm button above the keyboard. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <ScreenHeader title={existing ? 'Change visit' : 'Book a visit'} />

        {!existing ? (
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: colors.segment, borderRadius: radius.md, padding: 4 }}>
            {(['video', 'in_person'] as const).map((t) => (
              <Pressable
                key={t}
                accessibilityRole="tab"
                aria-selected={type === t}
                onPress={() => setType(t)}
                style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 12, borderRadius: radius.sm, backgroundColor: type === t ? '#fff' : 'transparent', alignItems: 'center' }}
              >
                <Text weight="semibold" style={{ color: type === t ? colors.deepTeal : colors.muted, fontSize: 16 }}>
                  {t === 'video' ? 'Video visit' : 'In person'}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={{ color: colors.muted }}>
            Currently {formatDayShort(existing.startsAt)} at {formatTime(existing.startsAt)} with {existing.clinician.name}.
          </Text>
        )}

        <SectionLabel>Choose a clinician</SectionLabel>
        {clinicians.isLoading ? <Loading /> : null}
        {clinicians.error ? <ErrorBox message="Could not load clinicians" onRetry={() => clinicians.refetch()} /> : null}
        <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
          {clinicians.data?.map((c) => <ClinicianRow key={c.id} c={c} selected={c.id === clinicianId} onPress={() => setClinicianId(c.id)} />)}
        </View>

        <SectionLabel>
          Pick a time · {formatDayShort(clinicDateTime(date, 12))}
        </SectionLabel>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Choose a day">
          {days.map((d) => {
            const on = d === date;
            const noon = clinicDateTime(d, 12);
            return (
              <Pressable
                key={d}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityLabel={formatDayShort(noon)}
                onPress={() => setDate(d)}
                style={{
                  minWidth: 52,
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderColor: on ? colors.teal : colors.border,
                  backgroundColor: on ? colors.mintSoft : '#fff',
                  alignItems: 'center',
                }}
              >
                <Text weight="semibold" style={{ color: on ? colors.deepTeal : colors.muted, fontSize: 13 }}>
                  {shortDay.format(noon)}
                </Text>
                <Text weight="bold" style={{ color: on ? colors.deepTeal : colors.ink }}>
                  {Number(d.slice(8))}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {slots.isLoading ? <Loading /> : null}
        {slots.error ? <ErrorBox message="Could not load times" onRetry={() => slots.refetch()} /> : null}
        {slots.data && !slots.data.length ? <Empty title="No open times this day" detail="Try another day or clinician." /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {slots.data?.map((s) => {
            const on = s.startsAt === slot;
            return (
              <Pressable
                key={s.startsAt}
                accessibilityRole="radio"
                aria-checked={on}
                onPress={() => setSlot(s.startsAt)}
                testID={`slot-${formatTime(s.startsAt)}`}
                style={{
                  width: '31.5%',
                  minHeight: 48,
                  borderRadius: radius.md,
                  borderWidth: 1.5,
                  borderColor: on ? colors.teal : colors.border,
                  backgroundColor: on ? colors.teal : '#fff',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text weight="semibold" style={{ color: on ? '#fff' : colors.ink, fontSize: 16 }}>
                  {formatTime(s.startsAt)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!existing ? (
          <>
            <SectionLabel>What is the visit for? (optional)</SectionLabel>
            <TextInput
              accessibilityLabel="What is the visit for?"
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Blood pressure check"
              placeholderTextColor={colors.faint}
              maxLength={200}
              style={{ borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 14, minHeight: 48, fontFamily: font.regular, fontSize: 16, color: colors.ink, backgroundColor: '#fff' }}
            />
          </>
        ) : null}
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#fff', padding: 16, gap: 10 }}>
        <View style={{ maxWidth: 560, width: '100%', alignSelf: 'center', gap: 10 }}>
          <Text style={{ textAlign: 'center', color: colors.muted }} accessibilityLiveRegion="polite">
            {clinician && slot
              ? `${type === 'video' ? 'Video visit' : 'In-person visit'} with ${clinician.name} · ${formatTime(slot)}`
              : 'Choose a clinician and a time'}
          </Text>
          {book.error ? (
            <Text accessibilityRole="alert" style={{ color: colors.red, textAlign: 'center' }}>
              {(book.error as Error).message}
            </Text>
          ) : null}
          <Button title={existing ? 'Confirm new time' : 'Confirm booking'} disabled={!slot} loading={book.isPending} onPress={() => book.mutate()} testID="confirm-booking" />
          <DemoBanner />
        </View>
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

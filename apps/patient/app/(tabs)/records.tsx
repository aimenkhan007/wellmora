import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDate, type PrescriptionDTO } from '@wellmora/shared';
import { api } from '../../src/lib/api';
import { useMyLabs, useMyPrescriptions, useMyVisits } from '../../src/lib/queries';
import { Button, Card, DemoBanner, Empty, ErrorBox, Loading, Text } from '../../src/components/ui';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { colors, radius } from '../../src/theme';

type Tab = 'visits' | 'labs' | 'medicines';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'visits', label: 'Visit notes' },
  { id: 'labs', label: 'Labs' },
  { id: 'medicines', label: 'Medicines' },
];

const FLAG: Record<string, { label: string; fg: string; bg: string }> = {
  normal: { label: 'Normal', fg: colors.teal, bg: colors.mintSoft },
  high: { label: 'High', fg: colors.amber, bg: colors.amberSoft },
  low: { label: 'Low', fg: colors.amber, bg: colors.amberSoft },
  critical: { label: 'Critical', fg: colors.red, bg: colors.redSoft },
};

function VisitNotes() {
  const q = useMyVisits();
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox message="Could not load visit notes" onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <Empty title="No visit notes yet" />;
  return (
    <>
      {q.data.map((v) => (
        <Card key={v.id} style={{ gap: 6 }}>
          <Text weight="semibold" style={{ fontSize: 16 }}>
            {v.title}
          </Text>
          <Text style={{ color: colors.muted }}>
            {formatDate(v.date)} · {v.clinician.name} · {v.type === 'video' ? 'Video' : 'In person'}
          </Text>
          <Text style={{ lineHeight: 22 }}>{v.notes}</Text>
        </Card>
      ))}
    </>
  );
}

function Labs() {
  const q = useMyLabs();
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox message="Could not load lab results" onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <Empty title="No lab results yet" />;
  return (
    <>
      {q.data.map((l) => {
        const f = FLAG[l.flag] ?? FLAG.normal;
        return (
          <Card key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text weight="semibold" style={{ fontSize: 16 }}>
                {l.testName}
              </Text>
              <Text style={{ color: colors.muted }}>
                {formatDate(l.collectedAt)} · range {l.referenceRange}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Text weight="bold" style={{ fontSize: 16 }}>
                {l.value} {l.unit}
              </Text>
              <View style={{ backgroundColor: f.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                <Text weight="semibold" style={{ color: f.fg, fontSize: 12 }}>
                  {f.label}
                </Text>
              </View>
            </View>
          </Card>
        );
      })}
    </>
  );
}

function Medicine({ rx }: { rx: PrescriptionDTO }) {
  const qc = useQueryClient();
  const refill = useMutation({
    mutationFn: () => api(`/prescriptions/${rx.id}/refill-requests`, { method: 'POST', body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prescriptions'] }),
  });
  return (
    <Card style={{ gap: 8, opacity: rx.active ? 1 : 0.6 }}>
      <Text weight="semibold" style={{ fontSize: 16 }}>
        {rx.drug} {rx.dose}
      </Text>
      <Text style={{ color: colors.muted }}>
        {rx.frequency} · prescribed by {rx.prescriber.name}
      </Text>
      {rx.instructions ? <Text>{rx.instructions}</Text> : null}
      <Text style={{ color: colors.muted }}>
        {rx.active ? `${rx.refillsRemaining} refill${rx.refillsRemaining === 1 ? '' : 's'} left` : 'No longer active'}
      </Text>
      {rx.active ? (
        rx.pendingRefill ? (
          <View style={{ backgroundColor: colors.amberSoft, borderRadius: radius.sm, padding: 10 }}>
            <Text weight="semibold" style={{ color: colors.amber }}>
              Refill requested. Your care team will review it.
            </Text>
          </View>
        ) : (
          <Button title="Request a refill" variant="outline" loading={refill.isPending} onPress={() => refill.mutate()} accessibilityLabel={`Request a refill of ${rx.drug}`} />
        )
      ) : null}
      {refill.error ? <Text style={{ color: colors.red }}>{(refill.error as Error).message}</Text> : null}
    </Card>
  );
}

function Medicines() {
  const q = useMyPrescriptions();
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox message="Could not load medicines" onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <Empty title="No medicines on file" />;
  return (
    <>
      {q.data.map((rx) => (
        <Medicine key={rx.id} rx={rx} />
      ))}
    </>
  );
}

export default function Records() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'visits');
  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <ScreenHeader title="Records" back={false} />
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: colors.segment, borderRadius: radius.md, padding: 4 }}>
          {TABS.map((t) => (
            <Pressable
              key={t.id}
              accessibilityRole="tab"
              aria-selected={tab === t.id}
              onPress={() => setTab(t.id)}
              style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 10, borderRadius: radius.sm, backgroundColor: tab === t.id ? '#fff' : 'transparent', alignItems: 'center' }}
            >
              <Text weight="semibold" style={{ color: tab === t.id ? colors.deepTeal : colors.muted }}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {tab === 'visits' ? <VisitNotes /> : tab === 'labs' ? <Labs /> : <Medicines />}
        <DemoBanner />
      </ScrollView>
    </SafeAreaView>
  );
}

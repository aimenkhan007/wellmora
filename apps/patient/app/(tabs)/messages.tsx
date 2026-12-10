import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDayShort, formatTime } from '@wellmora/shared';
import { api } from '../../src/lib/api';
import { useMessages } from '../../src/lib/queries';
import { Button, DemoBanner, Empty, ErrorBox, Loading, Text } from '../../src/components/ui';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { colors, font, radius } from '../../src/theme';

export default function Messages() {
  const q = useMessages();
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollView>(null);
  const send = useMutation({
    mutationFn: (body: string) => api('/messages', { method: 'POST', body: { body } }),
    onSuccess: () => {
      setDraft('');
      qc.invalidateQueries({ queryKey: ['messages'] });
    },
  });

  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50);
  }, [q.data?.length]);

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: 20, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
          <ScreenHeader title="Messages" back={false} />
          <Text style={{ color: colors.muted, marginBottom: 8 }}>Your care team usually replies within one working day. For emergencies call your local emergency number.</Text>
        </View>
        <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
          {q.isLoading ? <Loading /> : null}
          {q.error ? <ErrorBox message="Could not load messages" onRetry={() => q.refetch()} /> : null}
          {q.data && !q.data.length ? <Empty title="No messages yet" detail="Ask your care team a question." /> : null}
          {q.data?.map((m) => (
            <View
              key={m.id}
              style={{
                alignSelf: m.fromPatient ? 'flex-end' : 'flex-start',
                maxWidth: '85%',
                backgroundColor: m.fromPatient ? colors.teal : '#fff',
                borderWidth: m.fromPatient ? 0 : 1.5,
                borderColor: colors.border,
                borderRadius: radius.lg,
                padding: 12,
                gap: 4,
              }}
            >
              {!m.fromPatient ? (
                <Text weight="semibold" style={{ color: colors.teal, fontSize: 13 }}>
                  {m.senderName}
                </Text>
              ) : null}
              <Text style={{ color: m.fromPatient ? '#fff' : colors.ink, lineHeight: 21 }}>{m.body}</Text>
              <Text style={{ color: m.fromPatient ? 'rgba(255,255,255,0.7)' : colors.faint, fontSize: 12 }}>
                {formatDayShort(m.createdAt)} · {formatTime(m.createdAt)}
              </Text>
            </View>
          ))}
        </ScrollView>
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#fff', padding: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
            <TextInput
              accessibilityLabel="Message"
              value={draft}
              onChangeText={setDraft}
              placeholder="Write a message"
              placeholderTextColor={colors.faint}
              multiline
              maxLength={2000}
              style={{
                flex: 1,
                minHeight: 48,
                maxHeight: 120,
                borderWidth: 1.5,
                borderColor: colors.border,
                borderRadius: radius.md,
                paddingHorizontal: 12,
                paddingVertical: 12,
                fontFamily: font.regular,
                fontSize: 16,
                color: colors.ink,
              }}
            />
            <Button title="Send" disabled={!draft.trim()} loading={send.isPending} onPress={() => send.mutate(draft.trim())} />
          </View>
          {send.error ? <Text style={{ color: colors.red, marginTop: 6 }}>{(send.error as Error).message}</Text> : null}
          <DemoBanner />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

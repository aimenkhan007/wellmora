import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import {
  createVideoSession,
  initialsOf,
  type JoinResponseDTO,
  PREVIEW_CALL_NOTICE,
  type VideoSession,
  type VideoState,
} from '@wellmora/shared';
import { api } from '../../src/lib/api';
import { webrtcDeps } from '../../src/lib/webrtc';
import { VideoView } from '../../src/components/VideoView';
import { Avatar, Button, DemoBanner, Text } from '../../src/components/ui';
import { colors, radius } from '../../src/theme';

const STATUS: Record<VideoState, string> = {
  connecting: 'Connecting',
  waiting: 'In the waiting room',
  lobby: 'Waiting',
  'patient-waiting': 'Waiting',
  'connecting-media': 'Joining',
  live: 'Connected',
  'peer-left': 'Clinician left',
  ended: 'Visit ended',
  error: 'Not connected',
};

const mmss = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function RoundButton({
  icon,
  label,
  on = true,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  on?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: on ? 'rgba(94,234,212,0.16)' : '#fff',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name={icon} size={24} color={on ? '#fff' : colors.deepTeal} />
    </Pressable>
  );
}

export default function VideoVisit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [join, setJoin] = useState<JoinResponseDTO | null>(null);
  const [state, setState] = useState<VideoState>('connecting');
  const [detail, setDetail] = useState<string | null>(null);
  const [local, setLocal] = useState<any>(null);
  const [remote, setRemote] = useState<any>(null);
  const [notes, setNotes] = useState<Array<{ text: string; from: string }>>([]);
  const [audio, setAudio] = useState(true);
  const [video, setVideo] = useState(true);
  const [peerVideo, setPeerVideo] = useState(true);
  const [showNotes, setShowNotes] = useState(true);
  const [liveSince, setLiveSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const session = useRef<VideoSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const j = await api<JoinResponseDTO>(`/appointments/${id}/join`, { method: 'POST' });
        if (cancelled) return;
        setJoin(j);
        const deps = webrtcDeps();
        if (!deps) {
          setState('error');
          setDetail(
            'Video needs the Wellmora app build (Expo Go does not include WebRTC). The web preview works in a browser.',
          );
          return;
        }
        session.current = createVideoSession(j, deps, {
          onState: (s, d) => {
            setState(s);
            setDetail(d ?? null);
            if (s === 'live') setLiveSince((t) => t ?? Date.now());
          },
          onLocalStream: setLocal,
          onRemoteStream: setRemote,
          onNote: (n) => setNotes((x) => [...x, n]),
          onPeerMedia: (m) => setPeerVideo(m.video),
        });
      } catch (e: any) {
        if (!cancelled) {
          setState('error');
          setDetail(e?.message ?? 'Could not open the waiting room');
        }
      }
    })();
    return () => {
      cancelled = true;
      session.current?.leave();
      session.current = null;
    };
  }, [id]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const leave = () => {
    session.current?.leave();
    session.current = null;
    router.replace('/');
  };

  const live = state === 'live';
  const peerName = join?.peerName ?? 'Your clinician';
  const lastName = peerName.split(' ').slice(-1)[0];
  const latestNote = notes[notes.length - 1];

  return (
    <View
      style={{ flex: 1, backgroundColor: colors.deepTeal }}
      testID="video-room"
      accessibilityLabel={`Video visit, ${STATUS[state]}`}
    >
      <StatusBar style="light" />
      {/* Remote video fills the screen once connected. */}
      {remote && peerVideo ? (
        <VideoView
          stream={remote}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          testID="remote-video"
        />
      ) : null}

      <SafeAreaView style={{ flex: 1 }}>
        <View
          style={{
            flex: 1,
            paddingHorizontal: 18,
            maxWidth: 560,
            width: '100%',
            alignSelf: 'center',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingTop: 8,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to Home"
              onPress={leave}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: 'rgba(0,0,0,0.25)',
                borderRadius: 999,
                minHeight: 44,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Ionicons name="arrow-back" size={18} color="#fff" />
              <Text weight="semibold" style={{ color: '#fff', fontSize: 16 }}>
                Home
              </Text>
            </Pressable>
            <View
              accessibilityLiveRegion="polite"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: 'rgba(0,0,0,0.25)',
                borderRadius: 999,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: live ? '#F87171' : state === 'error' ? '#FBBF24' : colors.mint,
                }}
              />
              <Text weight="semibold" style={{ color: '#fff', fontSize: 16 }} testID="video-status">
                {STATUS[state]}
                {live && liveSince
                  ? ` · ${mmss(Math.max(0, Math.floor((now - liveSince) / 1000)))}`
                  : ''}
              </Text>
            </View>
          </View>

          {join?.preview ? (
            <View
              style={{
                backgroundColor: 'rgba(0,0,0,0.3)',
                borderRadius: radius.lg,
                padding: 12,
                marginTop: 12,
              }}
              testID="preview-notice"
            >
              <Text style={{ color: '#fff', fontSize: 14, lineHeight: 20 }}>
                {PREVIEW_CALL_NOTICE}
              </Text>
            </View>
          ) : null}

          {!(remote && peerVideo) ? (
            <View style={{ alignItems: 'center', marginTop: 12, gap: 8 }}>
              <Avatar
                initials={initialsOf(peerName)}
                size={132}
                bg={colors.mint}
                fg={colors.deepTeal}
              />
              <Text weight="bold" style={{ color: '#fff', fontSize: 26, marginTop: 8 }}>
                {peerName}
              </Text>
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 16 }}>
                {join?.peerDetail ?? ''}
              </Text>
            </View>
          ) : null}

          {state === 'waiting' || state === 'connecting' ? (
            <View
              style={{
                backgroundColor: 'rgba(255,255,255,0.1)',
                borderRadius: radius.lg,
                padding: 16,
                marginTop: 18,
              }}
            >
              <Text weight="semibold" style={{ color: colors.mint }}>
                {state === 'connecting'
                  ? 'Opening the waiting room'
                  : 'You are in the waiting room'}
              </Text>
              <Text style={{ color: '#fff', marginTop: 4, lineHeight: 21 }}>
                {lastName ? `Dr. ${lastName}` : 'Your clinician'} will let you in when they are
                ready. Keep this screen open.
              </Text>
            </View>
          ) : null}

          {state === 'error' || state === 'ended' ? (
            <View
              style={{
                backgroundColor: 'rgba(255,255,255,0.1)',
                borderRadius: radius.lg,
                padding: 16,
                marginTop: 18,
                gap: 10,
              }}
            >
              <Text
                weight="semibold"
                style={{ color: state === 'ended' ? colors.mint : '#FCD34D' }}
                accessibilityRole="alert"
              >
                {state === 'ended'
                  ? 'The visit has ended. Your notes will appear in Records.'
                  : (detail ?? 'Something went wrong')}
              </Text>
              <Button title="Back to Home" variant="mint" onPress={() => router.replace('/')} />
            </View>
          ) : null}

          {showNotes && latestNote ? (
            <ScrollView
              style={{ maxHeight: 200, marginTop: 18 }}
              contentContainerStyle={{ gap: 8 }}
            >
              {notes.slice(-3).map((n, i) => (
                <View
                  key={i}
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.12)',
                    borderRadius: radius.lg,
                    padding: 16,
                  }}
                >
                  <Text weight="semibold" style={{ color: colors.mint, fontSize: 14 }}>
                    Shared by{' '}
                    {n.from.startsWith('Dr.') ? `Dr. ${n.from.split(' ').slice(-1)[0]}` : n.from}
                  </Text>
                  <Text
                    style={{ color: '#fff', fontSize: 16, lineHeight: 23, marginTop: 4 }}
                    testID="shared-note"
                  >
                    {n.text}
                  </Text>
                </View>
              ))}
            </ScrollView>
          ) : null}

          <View style={{ flex: 1 }} />
          <View style={{ alignItems: 'flex-end', marginBottom: 14 }}>
            <View
              style={{
                width: 104,
                height: 140,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: '#fff',
                overflow: 'hidden',
                backgroundColor: '#2F4F4B',
              }}
            >
              {local && video ? (
                <VideoView stream={local} mirror muted style={{ flex: 1 }} testID="local-video" />
              ) : null}
              <Text
                weight="semibold"
                style={{ position: 'absolute', left: 10, bottom: 8, color: '#fff' }}
              >
                You
              </Text>
            </View>
          </View>
        </View>

        <View
          style={{
            backgroundColor: 'rgba(0,0,0,0.3)',
            paddingTop: 16,
            paddingHorizontal: 18,
            paddingBottom: 8,
          }}
        >
          <View style={{ maxWidth: 560, width: '100%', alignSelf: 'center', gap: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
              <RoundButton
                icon={audio ? 'mic-outline' : 'mic-off-outline'}
                label={audio ? 'Mute microphone' : 'Unmute microphone'}
                on={audio}
                onPress={() => {
                  session.current?.setAudio(!audio);
                  setAudio(!audio);
                }}
              />
              <RoundButton
                icon={video ? 'videocam-outline' : 'videocam-off-outline'}
                label={video ? 'Turn camera off' : 'Turn camera on'}
                on={video}
                onPress={() => {
                  session.current?.setVideo(!video);
                  setVideo(!video);
                }}
              />
              <RoundButton
                icon="chatbox-outline"
                label={showNotes ? 'Hide shared notes' : 'Show shared notes'}
                on={showNotes}
                onPress={() => setShowNotes(!showNotes)}
              />
              <RoundButton
                icon="arrow-up-outline"
                label="Share a file (opens Messages)"
                onPress={() => router.push('/messages')}
              />
            </View>
            <Button
              title={live ? 'End visit' : 'Leave'}
              variant="danger"
              onPress={leave}
              testID="end-visit"
            />
            <Text style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', fontSize: 16 }}>
              Video is peer to peer where possible and is not recorded by Wellmora.
            </Text>
            <DemoBanner dark />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

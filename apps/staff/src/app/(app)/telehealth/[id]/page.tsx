'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Mic, MicOff, PhoneOff, Send, Video, VideoOff } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  type AppointmentDTO,
  type JoinResponseDTO,
  PREVIEW_CALL_NOTICE,
  type VideoSession,
  type VideoState,
  createVideoSession,
} from '@wellmora/shared';
import { Avatar, Button, Card, ErrorState } from '@/components/ui';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

const STATUS_TEXT: Record<VideoState, string> = {
  connecting: 'Connecting…',
  waiting: 'Waiting',
  lobby: 'Waiting for the patient to join',
  'patient-waiting': 'Patient is in the waiting room',
  'connecting-media': 'Connecting video…',
  live: 'Connected',
  'peer-left': 'Patient left the call',
  ended: 'Visit ended',
  error: 'Connection problem',
};

export default function VideoRoomPage() {
  const { id } = useParams<{ id: string }>();
  const appt = useQuery({
    queryKey: ['appointment', id],
    queryFn: () =>
      api<{ appointment: AppointmentDTO }>(`/appointments/${id}`).then((r) => r.appointment),
  });
  const [join, setJoin] = useState<JoinResponseDTO | null>(null);
  const [joinError, setJoinError] = useState<Error | null>(null);

  useEffect(() => {
    api<JoinResponseDTO>(`/appointments/${id}/join`, { method: 'POST' }).then(
      setJoin,
      setJoinError,
    );
  }, [id]);

  return (
    <>
      <Link
        href="/telehealth"
        className="mb-6 inline-flex items-center gap-2 text-[17px] font-semibold text-brand hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to telehealth
      </Link>
      {joinError ? (
        <Card>
          <ErrorState error={joinError} />
        </Card>
      ) : !join || !appt.data ? (
        <Card className="p-10 text-muted" role="status">
          Opening the video room…
        </Card>
      ) : (
        <Room join={join} appt={appt.data} />
      )}
    </>
  );
}

function Room({ join, appt }: { join: JoinResponseDTO; appt: AppointmentDTO }) {
  const qc = useQueryClient();
  const [state, setState] = useState<VideoState>('connecting');
  const [detail, setDetail] = useState<string | undefined>();
  const [audio, setAudio] = useState(true);
  const [video, setVideo] = useState(true);
  const [peerVideo, setPeerVideo] = useState(true);
  const [notes, setNotes] = useState<Array<{ text: string; from: string }>>([]);
  const [draft, setDraft] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [hasRemote, setHasRemote] = useState(false);
  const session = useRef<VideoSession | null>(null);
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const s = createVideoSession(
      join,
      {
        RTCPeerConnection: window.RTCPeerConnection,
        WebSocket: window.WebSocket,
        getLocalStream: () =>
          navigator.mediaDevices.getUserMedia({ audio: true, video: { width: 640, height: 480 } }),
      },
      {
        onState: (st, d) => {
          setState(st);
          setDetail(d);
          if (st === 'live') setStartedAt((x) => x ?? Date.now());
          void qc.invalidateQueries({ queryKey: ['dashboard'] });
        },
        onLocalStream: (stream) => {
          if (localRef.current) localRef.current.srcObject = stream as MediaStream | null;
        },
        onRemoteStream: (stream) => {
          if (remoteRef.current) remoteRef.current.srcObject = stream as MediaStream | null;
          setHasRemote(!!stream);
        },
        onNote: (n) => setNotes((list) => [...list, n]),
        onPeerMedia: (m) => setPeerVideo(m.video),
      },
    );
    session.current = s;
    return () => s.leave();
  }, [join, qc]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const elapsed = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  const clock = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const ended = state === 'ended';

  return (
    <>
      {join.preview && (
        <p
          className="mb-4 rounded-xl bg-mint-wash px-4 py-3 text-[15px] text-ink"
          role="note"
          data-testid="preview-notice"
        >
          {PREVIEW_CALL_NOTICE}
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="on-dark relative min-h-[560px] overflow-hidden rounded-2xl bg-gradient-to-b from-deep-2 to-[#071f1d] text-white">
          <div
            className="absolute left-5 top-5 z-10 flex items-center gap-3 rounded-full bg-black/30 px-4 py-2 text-[15px] font-semibold"
            data-testid="call-status"
            aria-live="polite"
          >
            <span
              className={cn(
                'h-2.5 w-2.5 rounded-full',
                state === 'live' ? 'bg-[#f87171]' : 'bg-white/60',
              )}
              aria-hidden
            />
            {STATUS_TEXT[state]}
            {state === 'live' && <span>· {clock}</span>}
          </div>

          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className={cn(
              'absolute inset-0 h-full w-full object-cover',
              (!hasRemote || !peerVideo) && 'invisible',
            )}
          />
          {(!hasRemote || !peerVideo) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <span className="flex h-40 w-40 items-center justify-center rounded-full bg-mint text-5xl font-bold text-deep">
                {appt.patient.initials}
              </span>
              <p className="text-3xl font-bold">{join.peerName}</p>
              <p className="text-white/80">{join.peerDetail}</p>
              {state === 'patient-waiting' && (
                <Button
                  variant="mint"
                  size="lg"
                  onClick={() => session.current?.admit()}
                  className="mt-2"
                >
                  Admit {appt.patient.name.split(' ')[0]}
                </Button>
              )}
              {state === 'lobby' && (
                <p className="text-white/85">
                  The patient has not joined yet. You will see them here when they enter the waiting
                  room.
                </p>
              )}
              {detail && state === 'error' && <p className="max-w-md text-[#fecaca]">{detail}</p>}
            </div>
          )}

          <div className="absolute bottom-24 right-5 h-44 w-32 overflow-hidden rounded-2xl border-2 border-white bg-[#2f4f4a]">
            <video
              ref={localRef}
              autoPlay
              playsInline
              muted
              className={cn('h-full w-full object-cover', !video && 'invisible')}
            />
            <span className="absolute bottom-2 left-3 text-sm font-semibold">You</span>
          </div>

          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 bg-black/25 p-4">
            <RoundButton
              label={audio ? 'Mute microphone' : 'Unmute microphone'}
              onClick={() => {
                session.current?.setAudio(!audio);
                setAudio(!audio);
              }}
              disabled={ended}
            >
              {audio ? <Mic /> : <MicOff />}
            </RoundButton>
            <RoundButton
              label={video ? 'Turn camera off' : 'Turn camera on'}
              onClick={() => {
                session.current?.setVideo(!video);
                setVideo(!video);
              }}
              disabled={ended}
            >
              {video ? <Video /> : <VideoOff />}
            </RoundButton>
            <Button
              variant="danger"
              className="h-12 rounded-full px-6"
              disabled={ended}
              onClick={() => session.current?.end()}
            >
              <PhoneOff className="h-5 w-5" aria-hidden /> End visit
            </Button>
          </div>
        </div>

        <Card className="flex flex-col p-6">
          <div className="flex items-center gap-3">
            <Avatar initials={appt.patient.initials} />
            <div>
              <p className="font-semibold">{appt.patient.name}</p>
              <p className="text-sm text-muted">
                MRN {appt.patient.mrn} · {appt.reason}
              </p>
            </div>
          </div>
          <h2 className="mb-2 mt-6 font-semibold">Shared notes</h2>
          <p className="mb-3 text-sm text-muted">
            Shown to the patient during the call. Not stored.
          </p>
          <ul className="flex-1 space-y-2 overflow-y-auto" aria-live="polite">
            {notes.map((n, i) => (
              <li key={i} className="rounded-xl bg-canvas p-3">
                <p className="text-xs font-semibold text-brand">Shared by {n.from}</p>
                <p className="text-sm">{n.text}</p>
              </li>
            ))}
          </ul>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              session.current?.sendNote(draft.trim());
              setDraft('');
            }}
          >
            <label htmlFor="note" className="sr-only">
              Share a note with the patient
            </label>
            <input
              id="note"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={ended}
              placeholder="Share a note…"
              className="h-11 flex-1 rounded-xl border border-line px-3 focus:border-brand focus:outline-none"
            />
            <Button
              type="submit"
              size="sm"
              className="h-11"
              disabled={ended}
              aria-label="Send note"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
          {ended && (
            <div className="mt-4 rounded-xl bg-mint-wash p-4 text-sm">
              {join.preview
                ? 'Simulated visit ended; the appointment status is unchanged.'
                : 'Visit ended and marked completed.'}{' '}
              <Link
                href={`/patients/${appt.patient.id}`}
                className="font-semibold text-brand underline"
              >
                Open the record
              </Link>{' '}
              to write notes.
            </div>
          )}
          <p className="mt-4 text-xs text-muted">
            Video is peer to peer where possible and is not recorded by Wellmora.
          </p>
        </Card>
      </div>
    </>
  );
}

function RoundButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-50 [&>svg]:h-5 [&>svg]:w-5"
    >
      {children}
    </button>
  );
}

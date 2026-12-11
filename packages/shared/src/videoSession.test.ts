import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVideoSession, type VideoState } from './videoSession';
import type { JoinResponseDTO } from './types';

const join = (role: 'patient' | 'clinician'): JoinResponseDTO => ({
  token: 't',
  appointmentId: 'a1',
  role,
  wsUrl: '',
  preview: true,
  iceServers: [],
  expiresAt: new Date().toISOString(),
  peerName: 'Dr. Test',
  peerDetail: 'Cardiology',
});

const track = () => ({ kind: 'video', enabled: true, stop: vi.fn() });

function deps() {
  const stream = { getTracks: () => tracks };
  const tracks = [track()];
  const WebSocket = vi.fn();
  return {
    stream,
    tracks,
    WebSocket,
    d: {
      RTCPeerConnection: vi.fn() as any,
      WebSocket: WebSocket as any,
      getLocalStream: async () => stream,
    },
  };
}

describe('preview video session', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('takes a patient from the waiting room to live without opening a socket', async () => {
    const { d, WebSocket } = deps();
    const states: VideoState[] = [];
    createVideoSession(join('patient'), d, { onState: (s) => states.push(s) });
    await vi.advanceTimersByTimeAsync(7000);
    expect(WebSocket).not.toHaveBeenCalled();
    expect(states).toEqual(['waiting', 'connecting-media', 'live']);
  });

  it('lets a clinician admit, then end with a duration and stops the camera', async () => {
    const { d, tracks } = deps();
    const states: VideoState[] = [];
    const onEnded = vi.fn();
    const s = createVideoSession(join('clinician'), d, {
      onState: (st) => states.push(st),
      onEnded,
    });
    await vi.advanceTimersByTimeAsync(2500);
    expect(s.state()).toBe('patient-waiting');
    s.admit();
    await vi.advanceTimersByTimeAsync(1200 + 3000);
    expect(s.state()).toBe('live');
    s.end();
    expect(onEnded).toHaveBeenCalledWith(3);
    expect(tracks[0].stop).toHaveBeenCalled();
    expect(states.at(-1)).toBe('ended');
  });
});

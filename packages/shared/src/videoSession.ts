import type { ServerSignal } from './signalling';
import type { JoinResponseDTO } from './types';

/**
 * Platform-neutral WebRTC session used by the staff web app (browser WebRTC) and the patient app
 * (react-native-webrtc on device, browser WebRTC in the Expo web preview). The platform passes in
 * its RTCPeerConnection, WebSocket and a function that opens the camera and microphone.
 *
 * Flow: join token -> WebSocket -> waiting room -> clinician admits -> server says "ready" ->
 * clinician sends the offer -> patient answers -> ICE both ways -> media flows peer to peer.
 */

export type VideoState =
  | 'connecting' // opening the socket
  | 'waiting' // patient: in the waiting room
  | 'lobby' // clinician: in the room, patient not here yet
  | 'patient-waiting' // clinician: patient is waiting to be admitted
  | 'connecting-media' // admitted, negotiating WebRTC
  | 'live'
  | 'peer-left'
  | 'ended'
  | 'error';

/* Minimal structural types so this file works without DOM or React Native typings. */
type AnyStream = { getTracks(): Array<{ kind: string; enabled: boolean; stop(): void }> };
type AnyPC = any;

export interface VideoSessionDeps {
  RTCPeerConnection: new (config: { iceServers: JoinResponseDTO['iceServers'] }) => AnyPC;
  WebSocket: new (url: string) => any;
  getLocalStream: () => Promise<AnyStream | null>;
}

export interface VideoSessionCallbacks {
  onState?: (s: VideoState, detail?: string) => void;
  onLocalStream?: (s: AnyStream | null) => void;
  onRemoteStream?: (s: AnyStream | null) => void;
  onNote?: (n: { text: string; from: string }) => void;
  onPeerMedia?: (m: { audio: boolean; video: boolean }) => void;
  onWaiting?: (w: { patientWaiting: boolean; patientName?: string }) => void;
  onEnded?: (durationSec: number | null) => void;
}

export interface VideoSession {
  admit(): void;
  sendNote(text: string): void;
  setAudio(on: boolean): void;
  setVideo(on: boolean): void;
  end(): void;
  leave(): void;
  state(): VideoState;
}

/** Shown in both apps when the hosted demo runs calls in preview mode. */
export const PREVIEW_CALL_NOTICE =
  'Hosted demo: this call is simulated. Your camera preview is real, but no one is on the other end. Run the project locally for a real peer-to-peer call.';

export function createVideoSession(
  join: JoinResponseDTO,
  deps: VideoSessionDeps,
  cb: VideoSessionCallbacks = {},
): VideoSession {
  if (join.preview) return createPreviewSession(join, deps, cb);
  let state: VideoState = 'connecting';
  let pc: AnyPC | null = null;
  let local: AnyStream | null = null;
  let remoteDescSet = false;
  let pendingIce: any[] = [];
  let closed = false;
  let audioOn = true;
  let videoOn = true;

  const setState = (s: VideoState, detail?: string) => {
    state = s;
    cb.onState?.(s, detail);
  };

  const ws = new deps.WebSocket(`${join.wsUrl}?token=${encodeURIComponent(join.token)}`);
  const send = (m: object) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(m));
  };

  // Open camera and mic straight away so the user sees a preview in the waiting room.
  const localReady = deps
    .getLocalStream()
    .then((s) => {
      local = s;
      cb.onLocalStream?.(s);
      return s;
    })
    .catch(() => {
      cb.onLocalStream?.(null);
      return null;
    });

  function closePeer() {
    if (pc) {
      try {
        pc.close();
      } catch {
        /* already closed */
      }
    }
    pc = null;
    remoteDescSet = false;
    pendingIce = [];
    cb.onRemoteStream?.(null);
  }

  async function makePeer() {
    closePeer();
    const peer = new deps.RTCPeerConnection({ iceServers: join.iceServers });
    pc = peer;
    const stream = await localReady;
    if (stream) for (const track of stream.getTracks()) peer.addTrack(track, stream);
    peer.addEventListener('icecandidate', (e: any) => {
      if (e.candidate)
        send({
          type: 'ice',
          candidate: typeof e.candidate.toJSON === 'function' ? e.candidate.toJSON() : e.candidate,
        });
    });
    peer.addEventListener('track', (e: any) => {
      if (e.streams?.[0]) cb.onRemoteStream?.(e.streams[0]);
    });
    peer.addEventListener('connectionstatechange', () => {
      const s = peer.connectionState;
      if (s === 'connected') setState('live');
      if (s === 'failed')
        setState(
          'error',
          'Could not connect the call. A TURN relay may be needed on this network.',
        );
    });
    return peer;
  }

  async function flushIce() {
    for (const c of pendingIce) await pc?.addIceCandidate(c).catch(() => undefined);
    pendingIce = [];
  }

  ws.onmessage = async (ev: { data: any }) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)) as ServerSignal;
    switch (msg.type) {
      case 'welcome':
        if (msg.role === 'patient') setState(msg.admitted ? 'connecting-media' : 'waiting');
        else setState('lobby');
        break;
      case 'waiting':
        cb.onWaiting?.(msg);
        if (state === 'lobby' || state === 'patient-waiting' || state === 'peer-left')
          setState(msg.patientWaiting ? 'patient-waiting' : 'lobby');
        break;
      case 'admitted':
        setState('connecting-media');
        break;
      case 'ready': {
        setState('connecting-media');
        if (msg.initiator) {
          const peer = await makePeer();
          const offer = await peer.createOffer({});
          await peer.setLocalDescription(offer);
          send({ type: 'offer', sdp: { type: 'offer', sdp: offer.sdp } });
        }
        break;
      }
      case 'offer': {
        const peer = await makePeer();
        await peer.setRemoteDescription(msg.sdp);
        remoteDescSet = true;
        await flushIce();
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        send({ type: 'answer', sdp: { type: 'answer', sdp: answer.sdp } });
        // Tell the other side our current mute state.
        send({ type: 'media', audio: audioOn, video: videoOn });
        break;
      }
      case 'answer':
        await pc?.setRemoteDescription(msg.sdp);
        remoteDescSet = true;
        await flushIce();
        send({ type: 'media', audio: audioOn, video: videoOn });
        break;
      case 'ice':
        if (pc && remoteDescSet) await pc.addIceCandidate(msg.candidate).catch(() => undefined);
        else pendingIce.push(msg.candidate);
        break;
      case 'note':
        cb.onNote?.(msg);
        break;
      case 'media':
        cb.onPeerMedia?.(msg);
        break;
      case 'peer-left':
        closePeer();
        setState(join.role === 'patient' ? 'waiting' : 'peer-left');
        break;
      case 'ended':
        cb.onEnded?.(msg.durationSec);
        cleanup();
        setState('ended');
        break;
      case 'error':
        if (msg.code === 'BAD_TOKEN') setState('error', msg.message);
        break;
    }
  };
  ws.onclose = () => {
    if (!closed && state !== 'ended') setState('error', 'Connection to the clinic closed');
  };
  ws.onerror = () => {
    if (!closed) setState('error', 'Could not reach the video service');
  };

  function cleanup() {
    closed = true;
    closePeer();
    local?.getTracks().forEach((t) => t.stop());
    cb.onLocalStream?.(null);
    try {
      ws.close();
    } catch {
      /* ignore */
    }
  }

  const toggle = (kind: 'audio' | 'video', on: boolean) => {
    local?.getTracks().forEach((t) => {
      if (t.kind === kind) t.enabled = on;
    });
    if (kind === 'audio') audioOn = on;
    else videoOn = on;
    send({ type: 'media', audio: audioOn, video: videoOn });
  };

  return {
    admit: () => send({ type: 'admit' }),
    sendNote: (text) => send({ type: 'note', text }),
    setAudio: (on) => toggle('audio', on),
    setVideo: (on) => toggle('video', on),
    end: () => send({ type: 'end' }),
    leave: () => {
      send({ type: 'leave' });
      cleanup();
      setState('ended');
    },
    state: () => state,
  };
}

/**
 * Preview mode for hosts that cannot keep a WebSocket open (serverless). Walks through the same states as a
 * real call on this device only: waiting room -> admitted -> live -> ended. No media leaves the device.
 */
function createPreviewSession(
  join: JoinResponseDTO,
  deps: VideoSessionDeps,
  cb: VideoSessionCallbacks,
): VideoSession {
  let state: VideoState = 'connecting';
  let local: AnyStream | null = null;
  let closed = false;
  let startedAt: number | null = null;
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const later = (ms: number, fn: () => void) => {
    timers.push(setTimeout(() => !closed && fn(), ms));
  };
  const setState = (s: VideoState, detail?: string) => {
    state = s;
    cb.onState?.(s, detail);
  };

  deps
    .getLocalStream()
    .then((s) => {
      if (closed) return s?.getTracks().forEach((t) => t.stop());
      local = s;
      cb.onLocalStream?.(s);
    })
    .catch(() => cb.onLocalStream?.(null));

  const goLive = () => {
    setState('connecting-media');
    later(1200, () => {
      startedAt = Date.now();
      setState('live');
    });
  };

  if (join.role === 'patient') {
    later(500, () => setState('waiting'));
    later(5000, goLive); // the "clinician" admits the patient after a few seconds
  } else {
    later(500, () => setState('lobby'));
    later(2000, () => {
      cb.onWaiting?.({ patientWaiting: true, patientName: join.peerName });
      setState('patient-waiting');
    });
  }

  const stop = () => {
    closed = true;
    timers.forEach(clearTimeout);
    local?.getTracks().forEach((t) => t.stop());
    cb.onLocalStream?.(null);
  };
  const toggle = (kind: 'audio' | 'video', on: boolean) =>
    local?.getTracks().forEach((t) => {
      if (t.kind === kind) t.enabled = on;
    });

  return {
    admit: () => {
      if (state === 'patient-waiting') goLive();
    },
    sendNote: (text) => cb.onNote?.({ text, from: 'You' }),
    setAudio: (on) => toggle('audio', on),
    setVideo: (on) => toggle('video', on),
    end: () => {
      cb.onEnded?.(startedAt ? Math.round((Date.now() - startedAt) / 1000) : null);
      stop();
      setState('ended');
    },
    leave: () => {
      stop();
      setState('ended');
    },
    state: () => state,
  };
}

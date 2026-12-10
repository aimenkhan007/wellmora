import type { VideoSessionDeps } from '@wellmora/shared';

/** Web preview: the browser's own WebRTC. */
export function webrtcDeps(): VideoSessionDeps | null {
  if (typeof RTCPeerConnection === 'undefined') return null;
  return {
    RTCPeerConnection: RTCPeerConnection as any,
    WebSocket: WebSocket as any,
    getLocalStream: async () => {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: 640, height: 480 } });
      } catch {
        return null;
      }
    },
  };
}

import type { VideoSessionDeps } from '@wellmora/shared';

/** Native: react-native-webrtc. Required lazily so Expo Go (which lacks the module) can still open the app. */
export function webrtcDeps(): VideoSessionDeps | null {
  try {
    const rn = require('react-native-webrtc');
    return {
      RTCPeerConnection: rn.RTCPeerConnection,
      WebSocket: globalThis.WebSocket as any,
      getLocalStream: async () => {
        try {
          return await rn.mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user', width: 640, height: 480 } });
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
}

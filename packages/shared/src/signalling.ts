import { z } from 'zod';

/**
 * WebRTC signalling protocol spoken over the API's WebSocket (/ws/signal?token=...).
 * The API only relays SDP and ICE; media flows peer to peer and is never recorded.
 */

const sdp = z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().max(100_000) });
const ice = z.object({
  candidate: z.string().max(2000),
  sdpMid: z.string().nullable().optional(),
  sdpMLineIndex: z.number().nullable().optional(),
  usernameFragment: z.string().nullable().optional(),
});

/** Messages a client may send. */
export const ClientSignal = z.discriminatedUnion('type', [
  z.object({ type: z.literal('offer'), sdp }),
  z.object({ type: z.literal('answer'), sdp }),
  z.object({ type: z.literal('ice'), candidate: ice }),
  z.object({ type: z.literal('admit') }), // clinician only
  z.object({ type: z.literal('note'), text: z.string().trim().min(1).max(1000) }),
  z.object({ type: z.literal('media'), audio: z.boolean(), video: z.boolean() }),
  z.object({ type: z.literal('end') }), // clinician ends the visit for both
  z.object({ type: z.literal('leave') }),
  z.object({ type: z.literal('ping') }),
]);
export type ClientSignal = z.infer<typeof ClientSignal>;

/** Messages the server sends. */
export type ServerSignal =
  | { type: 'welcome'; role: 'patient' | 'clinician'; admitted: boolean; peerPresent: boolean }
  | { type: 'waiting'; patientWaiting: boolean; patientName?: string } // to clinician
  | { type: 'admitted' } // to patient
  | { type: 'ready'; initiator: boolean } // both present and admitted: initiator creates the offer
  | { type: 'offer'; sdp: { type: 'offer'; sdp: string } }
  | { type: 'answer'; sdp: { type: 'answer'; sdp: string } }
  | { type: 'ice'; candidate: z.infer<typeof ice> }
  | { type: 'note'; text: string; from: string }
  | { type: 'media'; audio: boolean; video: boolean }
  | { type: 'peer-left' }
  | { type: 'ended'; durationSec: number | null }
  | { type: 'pong' }
  | { type: 'error'; code: string; message: string };

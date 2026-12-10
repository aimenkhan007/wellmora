import { randomBytes } from 'node:crypto';
import type { WebSocket } from 'ws';
import type { ServerSignal } from '@wellmora/shared';
import { kv, kvJson } from '../lib/kv';

/**
 * Video room state.
 * - Room tokens and room state (admitted, call start) live in Redis with a TTL, so they expire on their own.
 * - Open sockets live in this process. One API instance is assumed; scaling out would need
 *   Redis pub/sub between instances (noted in docs/ARCHITECTURE.md).
 */

export type RoomRole = 'patient' | 'clinician';

export interface RoomToken {
  appointmentId: string;
  userId: string;
  role: RoomRole;
  name: string;
}

export interface RoomState {
  admitted: boolean;
  callStartedAt: string | null;
}

const tokenKey = (t: string) => `rtok:${t}`;
const stateKey = (id: string) => `room:${id}`;

export async function createRoomToken(data: RoomToken, ttlSec: number): Promise<string> {
  const token = randomBytes(24).toString('base64url');
  await kv().set(tokenKey(token), JSON.stringify(data), ttlSec);
  return token;
}

export const readRoomToken = (token: string) => kvJson<RoomToken>(tokenKey(token));

export async function getRoomState(appointmentId: string): Promise<RoomState> {
  return (await kvJson<RoomState>(stateKey(appointmentId))) ?? { admitted: false, callStartedAt: null };
}

export async function setRoomState(appointmentId: string, state: RoomState, ttlSec = 3 * 3600) {
  await kv().set(stateKey(appointmentId), JSON.stringify(state), ttlSec);
}

// ---- live sockets (this process) ----
export interface LiveRoom {
  patient?: WebSocket;
  clinician?: WebSocket;
  patientName?: string;
  clinicianName?: string;
}
export const liveRooms = new Map<string, LiveRoom>();

export function send(ws: WebSocket | undefined, msg: ServerSignal) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

export async function closeRoom(appointmentId: string, reason: string) {
  const room = liveRooms.get(appointmentId);
  if (room) {
    for (const ws of [room.patient, room.clinician]) {
      if (ws && ws.readyState === ws.OPEN) ws.close(4000, reason);
    }
    liveRooms.delete(appointmentId);
  }
  await kv().del(stateKey(appointmentId));
}

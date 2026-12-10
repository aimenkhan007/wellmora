import type { IncomingMessage, Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { ClientSignal } from '@wellmora/shared';
import { writeAudit } from '../middleware/audit';
import { kv } from '../lib/kv';
import { prisma } from '../lib/prisma';
import {
  type RoomRole,
  type RoomToken,
  closeRoom,
  getRoomState,
  liveRooms,
  readRoomToken,
  send,
  setRoomState,
} from './rooms';

/**
 * WebRTC signalling over WebSocket at /ws/signal?token=<room token>.
 * The server relays offer, answer and ICE candidates between the patient and the clinician.
 * A patient waits in the waiting room until the clinician admits them. No media touches
 * the server and nothing is recorded.
 */
export function attachSignalling(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws/signal') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    void onConnection(ws, req).catch((e) => {
      console.error('[signal]', e);
      ws.close(1011, 'server error');
    });
  });

  // Heartbeat: drop dead sockets so "peer-left" fires.
  const alive = new WeakMap<WebSocket, boolean>();
  wss.on('connection', (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
  });
  const interval = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, 20_000);
  interval.unref();
  wss.on('close', () => clearInterval(interval));
  return wss;
}

const other = (role: RoomRole): RoomRole => (role === 'patient' ? 'clinician' : 'patient');

async function onConnection(ws: WebSocket, req: IncomingMessage) {
  const token = new URL(req.url ?? '/', 'http://localhost').searchParams.get('token') ?? '';
  const claims = token ? await readRoomToken(token) : null;
  if (!claims) {
    send(ws, { type: 'error', code: 'BAD_TOKEN', message: 'Room token is missing or expired' });
    ws.close(4401, 'bad token');
    return;
  }
  const { appointmentId, role } = claims;
  const room = liveRooms.get(appointmentId) ?? {};
  liveRooms.set(appointmentId, room);

  // One socket per side: a reconnect replaces the old one.
  const previous = room[role];
  if (previous && previous !== ws) previous.close(4001, 'replaced by a new connection');
  room[role] = ws;
  if (role === 'patient') room.patientName = claims.name;
  else room.clinicianName = claims.name;

  await markJoined(claims);
  const state = await getRoomState(appointmentId);
  send(ws, { type: 'welcome', role, admitted: state.admitted, peerPresent: !!room[other(role)] });
  await broadcastWaiting(appointmentId);
  await maybeStart(appointmentId);

  // Messages are processed in order: relays must not overtake the admit that precedes them.
  let chain = Promise.resolve();
  ws.on('message', (raw) => {
    chain = chain.then(() => onMessage(ws, claims, raw.toString())).catch((e) => console.error('[signal]', e));
  });
  ws.on('close', () => {
    chain = chain.then(() => onLeave(ws, claims)).catch((e) => console.error('[signal]', e));
  });
}

async function onMessage(ws: WebSocket, claims: RoomToken, raw: string) {
  let parsed: ClientSignal;
  try {
    parsed = ClientSignal.parse(JSON.parse(raw));
  } catch {
    send(ws, { type: 'error', code: 'BAD_MESSAGE', message: 'Message not understood' });
    return;
  }
  const { appointmentId, role } = claims;
  const room = liveRooms.get(appointmentId);
  if (!room) return;
  const peer = room[other(role)];
  const state = await getRoomState(appointmentId);

  switch (parsed.type) {
    case 'ping':
      send(ws, { type: 'pong' });
      return;
    case 'admit':
      if (role !== 'clinician') return send(ws, { type: 'error', code: 'FORBIDDEN', message: 'Only the clinician can admit' });
      await setRoomState(appointmentId, { ...state, admitted: true });
      send(room.patient, { type: 'admitted' });
      await broadcastWaiting(appointmentId);
      await maybeStart(appointmentId);
      return;
    case 'offer':
    case 'answer':
    case 'ice':
      if (!state.admitted) return send(ws, { type: 'error', code: 'NOT_ADMITTED', message: 'Waiting for the clinician to admit the patient' });
      if (parsed.type === 'ice') send(peer, { type: 'ice', candidate: parsed.candidate });
      else if (parsed.type === 'offer') send(peer, { type: 'offer', sdp: { type: 'offer', sdp: parsed.sdp.sdp } });
      else send(peer, { type: 'answer', sdp: { type: 'answer', sdp: parsed.sdp.sdp } });
      return;
    case 'note':
      // Shared notes are shown live and not stored.
      for (const s of [room.patient, room.clinician]) send(s, { type: 'note', text: parsed.text, from: claims.name });
      return;
    case 'media':
      send(peer, { type: 'media', audio: parsed.audio, video: parsed.video });
      return;
    case 'end':
      if (role !== 'clinician') return send(ws, { type: 'error', code: 'FORBIDDEN', message: 'Only the clinician can end the visit' });
      await finishCall(appointmentId, true);
      return;
    case 'leave':
      ws.close(1000, 'left');
      return;
  }
}

async function onLeave(ws: WebSocket, claims: RoomToken) {
  const room = liveRooms.get(claims.appointmentId);
  if (!room || room[claims.role] !== ws) return; // replaced or already closed
  delete room[claims.role];
  send(room[other(claims.role)], { type: 'peer-left' });

  const state = await getRoomState(claims.appointmentId);
  if (state.callStartedAt) {
    await finishCall(claims.appointmentId, false);
  } else if (claims.role === 'patient') {
    // Left the waiting room before being seen: back to scheduled.
    await prisma().appointment.updateMany({
      where: { id: claims.appointmentId, status: 'checked_in' },
      data: { status: 'scheduled', patientJoinedAt: null, checkedInAt: null },
    });
    await kv().delPrefix('dashboard:');
    await broadcastWaiting(claims.appointmentId);
  }
  if (!room.patient && !room.clinician) liveRooms.delete(claims.appointmentId);
}

async function markJoined(claims: RoomToken) {
  const now = new Date();
  const appt = await prisma().appointment.findUnique({ where: { id: claims.appointmentId } });
  if (!appt) return;
  if (claims.role === 'patient') {
    await prisma().appointment.update({
      where: { id: appt.id },
      data: {
        patientJoinedAt: now,
        ...(appt.status === 'scheduled' ? { status: 'checked_in', checkedInAt: now } : {}),
      },
    });
  } else {
    await prisma().appointment.update({ where: { id: appt.id }, data: { clinicianJoinedAt: now } });
  }
  await kv().delPrefix('dashboard:');
  await writeAudit({ userId: claims.userId, action: 'join', entity: 'video_room', entityId: appt.id });
}

async function broadcastWaiting(appointmentId: string) {
  const room = liveRooms.get(appointmentId);
  if (!room?.clinician) return;
  const state = await getRoomState(appointmentId);
  send(room.clinician, { type: 'waiting', patientWaiting: !!room.patient && !state.admitted, patientName: room.patientName });
}

/** Both present and admitted: tell them to connect. The clinician makes the offer. */
async function maybeStart(appointmentId: string) {
  const room = liveRooms.get(appointmentId);
  const state = await getRoomState(appointmentId);
  if (!room?.patient || !room.clinician || !state.admitted) return;
  if (!state.callStartedAt) {
    const now = new Date();
    await setRoomState(appointmentId, { ...state, callStartedAt: now.toISOString() });
    const appt = await prisma().appointment.findUnique({ where: { id: appointmentId } });
    await prisma().appointment.update({
      where: { id: appointmentId },
      data: { status: 'in_consult', ...(appt?.callStartedAt ? {} : { callStartedAt: now }) },
    });
    await kv().delPrefix('dashboard:');
  }
  send(room.clinician, { type: 'ready', initiator: true });
  send(room.patient, { type: 'ready', initiator: false });
}

/** Records call end and duration. `final` (clinician pressed End) also completes the visit and closes the room. */
async function finishCall(appointmentId: string, final: boolean) {
  const appt = await prisma().appointment.findUnique({ where: { id: appointmentId } });
  if (!appt) return;
  const end = new Date();
  const durationSec = appt.callStartedAt ? Math.round((end.getTime() - appt.callStartedAt.getTime()) / 1000) : null;
  await prisma().appointment.update({
    where: { id: appointmentId },
    data: { callEndedAt: end, callDurationSec: durationSec, ...(final ? { status: 'completed' } : {}) },
  });
  await kv().delPrefix('dashboard:');
  if (final) {
    const room = liveRooms.get(appointmentId);
    for (const s of [room?.patient, room?.clinician]) send(s, { type: 'ended', durationSec });
    await closeRoom(appointmentId, 'ended');
  }
}

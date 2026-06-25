// server/infra/WebSocketHub.ts
// Manages WebSocket connections grouped by courtId.
// Hono uses the standard browser WebSocket interface on the server side.

import type { MatchSnapshot, WsMessage } from '../../shared/types';

type Conn = WebSocket;

// courtId → set of connected clients
const rooms = new Map<number, Set<Conn>>();

export function join(courtId: number, ws: Conn): void {
  let room = rooms.get(courtId);
  if (!room) {
    room = new Set();
    rooms.set(courtId, room);
  }
  room.add(ws);
}

export function leave(courtId: number, ws: Conn): void {
  rooms.get(courtId)?.delete(ws);
}

export function broadcast(snapshot: MatchSnapshot): void {
  const room = rooms.get(snapshot.courtId);
  if (!room?.size) return;

  const msg: WsMessage = { type: 'snapshot', payload: snapshot };
  const json = JSON.stringify(msg);

  for (const ws of room) {
    if (ws.readyState === 1) {
      ws.send(json);
    }
  }
}

export function broadcastAll(snapshots: MatchSnapshot[]): void {
  for (const s of snapshots) broadcast(s);
}

export function connectionCount(courtId?: number): number {
  if (courtId !== undefined) {
    return rooms.get(courtId)?.size ?? 0;
  }
  let total = 0;
  for (const room of rooms.values()) total += room.size;
  return total;
}

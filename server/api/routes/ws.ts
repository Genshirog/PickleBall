// server/api/routes/ws.ts
// GET /ws?court=N  → WebSocket upgrade
// On connect: sends current snapshot immediately.
// On disconnect: removes from room.

import { Hono } from 'hono';
import type { createNodeWebSocket } from '@hono/node-ws';
import { getCourt } from '../../infra/StateStore';
import { join, leave } from '../../infra/WebSocketHub';
import type { WsMessage } from '../../../shared/types';

type UpgradeWebSocket = ReturnType<typeof createNodeWebSocket>['upgradeWebSocket'];

export function createWsRoute(upgradeWs: UpgradeWebSocket) {
  const ws = new Hono();

  ws.get('/', upgradeWs((c) => {
    const courtId = Number(c.req.query('court') ?? '1');
    const validId = Number.isInteger(courtId) && courtId >= 1 && courtId <= 4
      ? courtId as 1 | 2 | 3 | 4
      : 1;

    return {
      onOpen(_event, wsConn) {
        join(validId, wsConn.raw as WebSocket);

        // Send current state immediately on connect
        try {
          const snapshot = getCourt(validId).snapshot();
          const msg: WsMessage = { type: 'snapshot', payload: snapshot };
          wsConn.send(JSON.stringify(msg));
        } catch {
          // Court not found — send error and let client handle it
          const msg: WsMessage = { type: 'error', payload: { message: `Court ${validId} not found` } };
          wsConn.send(JSON.stringify(msg));
        }
      },

      onMessage(event, wsConn) {
        // Clients can send ping to keep alive
        try {
          const msg = JSON.parse(event.data.toString()) as WsMessage;
          if (msg.type === 'ping') {
            const pong: WsMessage = { type: 'pong' };
            wsConn.send(JSON.stringify(pong));
          }
        } catch {
          // Ignore malformed messages
        }
      },

      onClose(_event, wsConn) {
        leave(validId, wsConn.raw as WebSocket);
      },

      onError(_error, wsConn) {
        leave(validId, wsConn.raw as WebSocket);
      },
    };
  }));

  return ws;
}

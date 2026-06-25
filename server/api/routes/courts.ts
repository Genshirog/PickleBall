// server/api/routes/courts.ts
// GET  /api/courts            → snapshot of all 4 courts
// GET  /api/courts/:id        → snapshot of one court
// POST /api/courts/:id/match  → start a new match on a court

import { Hono } from 'hono';
import { getCourt, allCourts } from '../../infra/StateStore';
import { createMatch, recordEvent } from '../../infra/db';
import { broadcast } from '../../infra/WebSocketHub';
import type { MatchConfig } from '../../../shared/types';

const courts = new Hono();

// GET /api/courts
courts.get('/', (c) => {
  const snapshots = allCourts().map(court => court.snapshot());
  return c.json(snapshots);
});

// GET /api/courts/:id
courts.get('/:id', (c) => {
  const id = Number(c.req.param('id'));
  if (!isValidCourtId(id)) return c.json({ error: 'Invalid court id' }, 400);

  const court = getCourt(id);
  return c.json(court.snapshot());
});

// POST /api/courts/:id/match
courts.post('/:id/match', async (c) => {
  const id = Number(c.req.param('id'));
  if (!isValidCourtId(id)) return c.json({ error: 'Invalid court id' }, 400);

  let body: Partial<MatchConfig>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const court = getCourt(id);
  // ✅ NEW: don't allow starting a new match if one is live and not yet over
  if (court.hasMatch && !court.isOver) {
    return c.json({ error: 'A match is already in progress on this court' }, 409);
  }

  const config: MatchConfig = {
    p1Name:      String(body.p1Name      ?? 'Team 1'),
    p2Name:      String(body.p2Name      ?? 'Team 2'),
    pointsToWin: Number(body.pointsToWin ?? 11),
    winBy:       Number(body.winBy       ?? 2),
    bestOf:      Number(body.bestOf      ?? 1),
    doubles:     Boolean(body.doubles    ?? false),
  };

  const matchId = createMatch(id, config);
  court.startMatch(config, matchId);
  recordEvent(matchId, 'match_started', { config });

  const snapshot = court.snapshot();
  broadcast(snapshot);

  return c.json(snapshot, 201);
});

function isValidCourtId(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= 4;
}

export default courts;

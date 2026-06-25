// server/api/routes/scoring.ts
// POST /api/courts/:id/point  → award a point (body: { rallyWinner: 0 | 1 })
// POST /api/courts/:id/undo   → undo last action

import { Hono } from 'hono';
import { getCourt } from '../../infra/StateStore';
import { recordEvents, endMatch, reopenMatch } from '../../infra/db';
import { broadcast } from '../../infra/WebSocketHub';

const scoring = new Hono();

// POST /api/courts/:id/point
scoring.post('/:id/point', async (c) => {
  const id = Number(c.req.param('id'));
  if (!isValidCourtId(id)) return c.json({ error: 'Invalid court id' }, 400);

  let body: { rallyWinner?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const rallyWinner = body.rallyWinner;
  if (rallyWinner !== 0 && rallyWinner !== 1) {
    return c.json({ error: 'rallyWinner must be 0 or 1' }, 400);
  }

  const court = getCourt(id);
  if (!court.hasMatch) return c.json({ error: 'No active match on this court' }, 409);
  // ✅ NEW: block points after match is already decided
  if (court.isOver) return c.json({ error: 'Match is already over' }, 409);

  const events = court.awardPoint(rallyWinner);

  if (events.length > 0) {
    recordEvents(court.matchId, events);

    if (court.isOver) {
      endMatch(court.matchId);
    }
  }

  const snapshot = court.snapshot();
  broadcast(snapshot);

  return c.json(snapshot);
});

// POST /api/courts/:id/undo
scoring.post('/:id/undo', (c) => {
  const id = Number(c.req.param('id'));
  if (!isValidCourtId(id)) return c.json({ error: 'Invalid court id' }, 400);

  const court = getCourt(id);
  if (!court.hasMatch) return c.json({ error: 'No active match on this court' }, 409);

  // Capture isOver BEFORE undo so we know if we're crossing the boundary
  const wasOver = court.isOver;
  
  const undone = court.undo();
  if (!undone) return c.json({ error: 'Nothing to undo' }, 409);

  // If undo reversed a completed match back to in-progress, reopen it in DB
  if (wasOver && !court.isOver) {
    reopenMatch(court.matchId);
  }

  recordEvents(court.matchId, [{ kind: 'undo', payload: {} }]);

  const snapshot = court.snapshot();
  broadcast(snapshot);

  return c.json(snapshot);
});

function isValidCourtId(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= 4;
}

export default scoring;

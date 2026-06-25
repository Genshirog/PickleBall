// shared/types.ts
// Types shared between server and client.
// Keep this file free of runtime dependencies — pure type definitions only.

// ── Match configuration ────────────────────────────────────────────────────

export interface MatchConfig {
  p1Name: string;
  p2Name: string;
  pointsToWin: number;
  winBy: number;
  bestOf: number;      // must be odd: 1, 3, 5, 7, 9
  doubles: boolean;
}

// ── Live snapshot broadcast to scoreboard clients ─────────────────────────
// This is what goes over WebSocket. Immutable view of current state.

export interface MatchSnapshot {
  courtId: number;
  matchId: number;           // DB row id — 0 if no active match
  config: MatchConfig;

  scores: [number, number];  // current game scores
  games: [number, number];   // games won (for best-of series)
  serving: 0 | 1;            // which player/team is currently serving
  serverNum: 1 | 2;          // doubles server number (always 1 for singles)

  callStr: string;           // e.g. "5 – 3 – 2"
  serverLabel: string;       // e.g. "Team A · Server 2"
  lastEvent: string;         // human-readable description of last action

  matchOver: boolean;
  winner: 0 | 1 | null;
}

// ── WebSocket message envelope ─────────────────────────────────────────────
// All WS messages follow this shape so we can add types without breaking clients.

export type WsMessage =
  | { type: 'snapshot'; payload: MatchSnapshot }
  | { type: 'error';    payload: { message: string } }
  | { type: 'ping' }
  | { type: 'pong' };

// ── Court event (stored in DB) ─────────────────────────────────────────────
// Event sourcing: every state change is an event row.

export type CourtEventKind =
  | 'match_started'
  | 'point_awarded'   // payload: { rallyWinner: 0 | 1 }
  | 'side_out'
  | 'second_server'
  | 'game_won'        // payload: { gameWinner: 0 | 1 }
  | 'match_won'       // payload: { matchWinner: 0 | 1 }
  | 'undo';

export interface CourtEvent {
  id: number;
  matchId: number;
  kind: CourtEventKind;
  payload: Record<string, unknown>;
  createdAt: number;  // Unix ms
}

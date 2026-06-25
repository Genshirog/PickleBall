// client/src/stores/courtStore.ts
// Manages WebSocket connection and live MatchSnapshot state for one court.
// No framework dependency — plain pub/sub so it works with any view layer.

import type { MatchSnapshot, WsMessage } from '../../../shared/types';

type Listener = (snapshot: MatchSnapshot) => void;

// ── Default idle snapshot shown before first WS message ───────────────────
function idleSnapshot(courtId: number): MatchSnapshot {
  return {
    courtId,
    matchId: 0,
    config: {
      p1Name: 'Team 1', p2Name: 'Team 2',
      pointsToWin: 11, winBy: 2, bestOf: 1, doubles: false,
    },
    scores: [0, 0],
    games: [0, 0],
    serving: 0,
    serverNum: 1,
    callStr: '0 – 0',
    serverLabel: 'Team 1',
    lastEvent: 'Waiting for match',
    matchOver: false,
    winner: null,
  };
}

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export class CourtStore {
  readonly courtId: number;

  private _snapshot: MatchSnapshot;
  private _status: ConnectionStatus = 'disconnected';
  private _listeners: Set<Listener> = new Set();
  private _statusListeners: Set<(s: ConnectionStatus) => void> = new Set();

  private _ws: WebSocket | null = null;
  private _retryTimer: ReturnType<typeof setTimeout> | null = null;
  private _pingTimer: ReturnType<typeof setInterval> | null = null;
  private _destroyed = false;

  constructor(courtId: number) {
    this.courtId = courtId;
    this._snapshot = idleSnapshot(courtId);
  }

  // ── Subscriptions ─────────────────────────────────────────────────────────

  subscribe(fn: Listener): () => void {
    this._listeners.add(fn);
    // Immediately deliver current state
    fn(this._snapshot);
    return () => this._listeners.delete(fn);
  }

  onStatusChange(fn: (s: ConnectionStatus) => void): () => void {
    this._statusListeners.add(fn);
    fn(this._status);
    return () => this._statusListeners.delete(fn);
  }

  get snapshot(): MatchSnapshot { return this._snapshot; }
  get status(): ConnectionStatus { return this._status; }

  // ── Connection ────────────────────────────────────────────────────────────

  connect(): void {
    if (this._destroyed) return;
    this._setStatus('connecting');

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws?court=${this.courtId}`;
    const ws = new WebSocket(url);
    this._ws = ws;

    ws.onopen = () => {
      this._setStatus('connected');
      this._startPing();
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data) as WsMessage;
        if (msg.type === 'snapshot') {
          this._snapshot = msg.payload;
          this._notify();
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = () => {
      this._stopPing();
      this._setStatus('disconnected');
      if (!this._destroyed) {
        this._retryTimer = setTimeout(() => this.connect(), 2500);
      }
    };

    ws.onerror = () => ws.close();
  }

  disconnect(): void {
    this._destroyed = true;
    this._stopPing();
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._ws?.close();
    this._ws = null;
  }

  // ── Referee actions (POST to REST API) ────────────────────────────────────

  async awardPoint(rallyWinner: 0 | 1): Promise<void> {
    await this._post(`/api/courts/${this.courtId}/point`, { rallyWinner });
  }

  async undo(): Promise<void> {
    await this._post(`/api/courts/${this.courtId}/undo`, {});
  }

  async startMatch(config: {
    p1Name: string;
    p2Name: string;
    pointsToWin: number;
    winBy: number;
    bestOf: number;
    doubles: boolean;
  }): Promise<void> {
    await this._post(`/api/courts/${this.courtId}/match`, config);
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private async _post(url: string, body: unknown): Promise<void> {
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      // Server broadcasts the new snapshot via WS — no need to parse response
    } catch (err) {
      console.error('[CourtStore] POST failed:', err);
    }
  }

  private _notify(): void {
    for (const fn of this._listeners) fn(this._snapshot);
  }

  private _setStatus(s: ConnectionStatus): void {
    this._status = s;
    for (const fn of this._statusListeners) fn(s);
  }

  private _startPing(): void {
    this._stopPing();
    this._pingTimer = setInterval(() => {
      if (this._ws?.readyState === WebSocket.OPEN) {
        this._ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);
  }

  private _stopPing(): void {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }
}

// ── Module-level store cache (one store per court tab) ────────────────────
const cache = new Map<number, CourtStore>();

export function getCourtStore(courtId: number): CourtStore {
  if (!cache.has(courtId)) {
    cache.set(courtId, new CourtStore(courtId));
  }
  return cache.get(courtId)!;
}

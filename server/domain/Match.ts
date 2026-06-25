// server/domain/Match.ts
// Pure pickleball game logic. No I/O, no DB, no WS.
// Ported from the working JS in index.html and extended for multi-game matches.

import type { MatchConfig, MatchSnapshot, CourtEventKind } from '../../shared/types';

export interface MatchEvent {
  kind: CourtEventKind;
  payload: Record<string, unknown>;
}

interface MatchMoment {
  scores: [number, number];
  games: [number, number];
  serving: 0 | 1;
  serverNum: 1 | 2;
  firstServe: boolean;
  matchOver: boolean;
  winner: 0 | 1 | null;
}

export class Match {
  readonly config: MatchConfig;
  readonly setsToWin: number;

  private scores: [number, number];
  private games: [number, number];
  private serving: 0 | 1;
  private serverNum: 1 | 2;
  private firstServe: boolean;   // first serve of the match exception
  private matchOver: boolean;
  private winner: 0 | 1 | null;
  private lastEvent: string;
  private history: MatchMoment[] = [];

  constructor(config: MatchConfig) {
    this.config = config;
    this.setsToWin = Math.floor(config.bestOf / 2) + 1;
    this.scores = [0, 0];
    this.games = [0, 0];
    this.serving = 0;
    this.serverNum = config.doubles ? 2 : 1;
    this.firstServe = true;
    this.matchOver = false;
    this.winner = null;
    this.lastEvent = 'Match started';
  }

  // ── Public commands ──────────────────────────────────────────────────────

  /**
   * Award the rally to `rallyWinner` (0 = p1, 1 = p2).
   * Returns the events that describe what happened so callers can persist them.
   */
  awardPoint(rallyWinner: 0 | 1): MatchEvent[] {
    if (this.matchOver) return [];

    this._pushHistory();
    const events: MatchEvent[] = [];

    if (rallyWinner === this.serving) {
      // Serving team won — score a point
      const name = rallyWinner === 0 ? this.config.p1Name : this.config.p2Name;
      this.lastEvent = `Point → ${name}`;
      this.scores[rallyWinner]++;
      this.firstServe = false;
      events.push({ kind: 'point_awarded', payload: { rallyWinner } });

      const gameEvents = this._checkGame(rallyWinner);
      events.push(...gameEvents);
    } else {
      // Receiving team won the rally — side out (or second server in doubles)
      if (this._willSideOut()) {
        this.lastEvent = 'Side out';
        this._doSideOut();
        events.push({ kind: 'side_out', payload: {} });
      } else {
        // Doubles: first server yields to second server, same team
        this.lastEvent = 'Second server';
        this.serverNum = 2;
        events.push({ kind: 'second_server', payload: {} });
      }
    }

    return events;
  }

undo(): boolean {
  if (!this.history.length) return false;
  this._restoreHistory(this.history.pop()!);
  return true;
}

  // ── Queries ───────────────────────────────────────────────────────────────

  isOver(): boolean { return this.matchOver; }

  snapshot(courtId: number, matchId: number): MatchSnapshot {
    return {
      courtId,
      matchId,
      config: this.config,
      scores: [...this.scores] as [number, number],
      games: [...this.games] as [number, number],
      serving: this.serving,
      serverNum: this.serverNum,
      callStr: this._callStr(),
      serverLabel: this._serverLabel(),
      lastEvent: this.lastEvent,
      matchOver: this.matchOver,
      winner: this.winner,
    };
  }

  isMatchPoint(player: 0 | 1): boolean {
    if (this.matchOver) return false;
    const score = this.scores[player];
    const opp   = this.scores[1 - player as 0 | 1];
    // One point away: next point could win the game
    const nextScore = score + 1;
    return nextScore >= this.config.pointsToWin && (nextScore - opp) >= this.config.winBy;
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private _willSideOut(): boolean {
    if (!this.config.doubles) return true;
    if (this.firstServe) return true;
    if (this.serverNum === 2) return true;
    return false;
  }

  private _doSideOut(): void {
    this.serving = (1 - this.serving) as 0 | 1;
    this.serverNum = 1;
    this.firstServe = false;
  }

  private _checkGame(p: 0 | 1): MatchEvent[] {
    const a = this.scores[p];
    const b = this.scores[1 - p as 0 | 1];
    if (a >= this.config.pointsToWin && (a - b) >= this.config.winBy) {
      return this._winGame(p);
    }
    return [];
  }

  private _winGame(p: 0 | 1): MatchEvent[] {
    const events: MatchEvent[] = [];
    this.games[p]++;
    const name = p === 0 ? this.config.p1Name : this.config.p2Name;
    this.lastEvent = `Game → ${name}`;
    events.push({ kind: 'game_won', payload: { gameWinner: p } });

    if (this.games[p] >= this.setsToWin) {
      this.matchOver = true;
      this.winner = p;
      this.lastEvent = `🏆 ${name} wins the match!`;
      events.push({ kind: 'match_won', payload: { matchWinner: p } });
    } else {
      // Start next game — winner serves first
      this.scores     = [0, 0];
      this.serving    = p;
      this.serverNum  = this.config.doubles ? 2 : 1;
      this.firstServe = this.config.doubles;
    }

    return events;
  }

  private _callStr(): string {
    const s = this.serving;
    const r = (1 - s) as 0 | 1;
    return this.config.doubles
      ? `${this.scores[s]} – ${this.scores[r]} – ${this.serverNum}`
      : `${this.scores[s]} – ${this.scores[r]}`;
  }

  private _serverLabel(): string {
    const name = this.serving === 0 ? this.config.p1Name : this.config.p2Name;
    return this.config.doubles
      ? `${name} · Server ${this.serverNum}`
      : name;
  }

  private _snap(): MatchMoment {
    return {
      scores: [...this.scores] as [number, number],
      games: [...this.games] as [number, number],
      serving: this.serving,
      serverNum: this.serverNum,
      firstServe: this.firstServe,
      matchOver: this.matchOver,
      winner: this.winner,
    };
  }

  private _pushHistory(): void {
    this.history.push(this._snap());
    if (this.history.length > 50) this.history.shift();
  }

  private _restoreHistory(m: MatchMoment): void {
    this.scores = m.scores;
    this.games = m.games;
    this.serving = m.serving;
    this.serverNum = m.serverNum;
    this.firstServe = m.firstServe;
    this.matchOver = m.matchOver;
    this.winner = m.winner;
  }
}

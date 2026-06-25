// server/api/domain/Court.ts
import { Match } from './Match';
import type { MatchConfig, MatchSnapshot } from '../../shared/types';

export class Court {
  readonly id: number;
  private _match: Match | null = null;
  private _matchId: number = 0;

  constructor(id: number) {
    this.id = id;
  }

  startMatch(config: MatchConfig, dbMatchId: number): void {
    this._match = null;       // explicitly clear first
    this._matchId = 0;
    this._match = new Match(config);
    this._matchId = dbMatchId;
  }

  awardPoint(rallyWinner: 0 | 1) {
    if (!this._match) throw new Error(`Court ${this.id} has no active match`);
    return this._match.awardPoint(rallyWinner);
  }

  undo(): boolean {
    if (!this._match) return false;
    return this._match.undo();
  }

  get matchId(): number { return this._matchId; }
  get hasMatch(): boolean { return this._match !== null; }
  get isOver(): boolean { return this._match?.isOver() ?? false; }

  snapshot(): MatchSnapshot {
    if (!this._match) {
      return {
        courtId: this.id,
        matchId: 0,
        config: {
          p1Name: '—', p2Name: '—',
          pointsToWin: 11, winBy: 2, bestOf: 1, doubles: false,
        },
        scores: [0, 0],
        games: [0, 0],
        serving: 0,
        serverNum: 1,
        callStr: '—',
        serverLabel: '—',
        lastEvent: 'Waiting for match',
        matchOver: false,
        winner: null,
      };
    }
    return this._match.snapshot(this.id, this._matchId);
  }
}
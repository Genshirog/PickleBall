// client/src/views/Scoreboard.ts
// Scoreboard view — read-only display for TVs and court monitors.
// Renders MatchSnapshot onto #view-scoreboard.

import type { CourtStore } from '../stores/courtStore';
import type { MatchSnapshot } from '../../../shared/types';

export class ScoreboardView {
  private store: CourtStore;
  private unsub: (() => void) | null = null;
  private onReturnToMenu: (() => void) | null = null;

  constructor(store: CourtStore, onReturnToMenu?: () => void) {
    this.store = store;
    this.onReturnToMenu = onReturnToMenu ?? null;
  }

  mount(): void {
    this.unsub = this.store.subscribe((s) => this._render(s));
    this.store.onStatusChange((status) => {
      const statusEl = document.getElementById('sb-status');
      if (!statusEl) return;
      if (status === 'connecting') statusEl.textContent = 'CONNECTING...';
      if (status === 'disconnected') statusEl.textContent = 'RECONNECTING...';
    });

    // Back button for testing — remove <button id="sb-back-btn"> from HTML for TV deploys
    document.getElementById('sb-back-btn')
      ?.addEventListener('click', () => this._handleReturn());

    this._tryFullscreen();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
  }

  // ── Render ────────────────────────────────────────────────────────────────

  private _render(s: MatchSnapshot): void {
    for (let p = 0 as 0 | 1; p < 2; p++) {
      const name    = p === 0 ? s.config.p1Name : s.config.p2Name;
      const score   = s.scores[p];
      const games   = s.games[p];
      const serving = s.serving === p && !s.matchOver;
      const isWin   = s.matchOver && s.winner === p;
      const isMP    = this._isMatchPoint(s, p);

      const nameEl = this._el(`sb-name-${p}`);
      nameEl.textContent = name.toUpperCase();
      nameEl.classList.toggle('winner-name', isWin);

      const scoreEl = this._el(`sb-score-${p}`);
      scoreEl.textContent = String(score);
      scoreEl.classList.toggle('match-point',  isMP && !s.matchOver);
      scoreEl.classList.toggle('winner-score', isWin);

      const gamesEl = this._el(`sb-games-${p}`);
      if (s.config.bestOf > 1) {
        gamesEl.textContent = isWin ? `${games}G  ✓` : `${games}G`;
        gamesEl.style.display = '';
      } else {
        gamesEl.style.display = 'none';
      }

      this._el(`sb-serve-${p}`).classList.toggle('visible', serving);

      const cardEl = this._el(`sb-card-${p}`);
      cardEl.classList.toggle('winner-card',      isWin);
      cardEl.classList.toggle('match-point-card', isMP && !s.matchOver && !isWin);

      this._el(`sb-mp-${p}`).classList.toggle('visible', isMP && !s.matchOver);
    }

    const serverNumEl = this._el('sb-server-num');
    if (s.config.doubles && !s.matchOver) {
      serverNumEl.textContent = `S${s.serverNum}`;
      serverNumEl.classList.add('visible');
    } else {
      serverNumEl.classList.remove('visible');
    }

    const vsEl = this._el('sb-vs');
    vsEl.style.color = s.matchOver ? 'var(--green)' : 'var(--muted)';

    const statusEl = this._el('sb-status');
    if (s.matchOver && s.winner !== null) {
      const winner = s.winner === 0 ? s.config.p1Name : s.config.p2Name;
      statusEl.textContent = `${winner.toUpperCase()}  WINS`;
      statusEl.classList.add('winner');
    } else {
      statusEl.textContent = `${s.serverLabel.toUpperCase()}  TO SERVE`;
      statusEl.classList.remove('winner');
    }

    this._el('sb-event').textContent = s.lastEvent;

    const overlayEl = this._el('winner-overlay');
    if (s.matchOver && s.winner !== null) {
      const wName  = s.winner === 0 ? s.config.p1Name : s.config.p2Name;
      const wScore = s.scores[s.winner];
      const lScore = s.scores[1 - s.winner as 0 | 1];
      const scoreStr = s.winner === 0
        ? `${wScore}  –  ${lScore}`
        : `${lScore}  –  ${wScore}`;
      this._el('winner-overlay-name').textContent  = wName.toUpperCase();
      this._el('winner-overlay-score').textContent = scoreStr;
      overlayEl.classList.add('visible');
    } else {
      overlayEl.classList.remove('visible');
    }
  }

  // ── Return to CourtSelect ─────────────────────────────────────────────────

  private _handleReturn(): void {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    this.onReturnToMenu?.();
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private _isMatchPoint(s: MatchSnapshot, player: 0 | 1): boolean {
    if (s.matchOver) return false;
    const score = s.scores[player];
    const opp   = s.scores[1 - player as 0 | 1];
    return score >= s.config.pointsToWin - 1 && score >= opp;
  }

  private _el(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Element #${id} not found`);
    return el;
  }

  private _tryFullscreen(): void {
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }
}
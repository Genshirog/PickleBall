// client/src/views/Dashboard.ts
// Dashboard view — shows all 4 courts at a glance for the head referee.
// Manages its own WebSocket connections per court (read-only, no store cache).

import type { MatchSnapshot, WsMessage } from '../../../shared/types';

const COURT_IDS = [1, 2, 3, 4] as const;

export class DashboardView {
  // Track one WS per court
  private sockets: Map<number, WebSocket> = new Map();
  // Latest snapshot per court (undefined until first message arrives)
  private snapshots: Map<number, MatchSnapshot> = new Map();
  private retryTimers: Map<number, ReturnType<typeof setTimeout>> = new Map();
  // Track connection state per court separately so reconnects don't double-count
  private connected: Set<number> = new Set();
  private mounted = false;

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  mount(): void {
    this.mounted = true;
    this._buildGrid();
    this._updateGlobalStatus();
    for (const id of COURT_IDS) {
      this._connect(id);
    }
  }

  unmount(): void {
    this.mounted = false;
    for (const timer of this.retryTimers.values()) clearTimeout(timer);
    this.retryTimers.clear();
    for (const ws of this.sockets.values()) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
    }
    this.sockets.clear();
    this.connected.clear();
    this.snapshots.clear();
  }

  // ── WebSocket ─────────────────────────────────────────────────────────────

  private _connect(courtId: number): void {
    if (!this.mounted) return;

    // Clean up any previous socket for this court
    const old = this.sockets.get(courtId);
    if (old) {
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.onerror = null;
      old.close();
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws?court=${courtId}`);
    this.sockets.set(courtId, ws);

    ws.onopen = () => {
      if (!this.mounted) return;
      this.connected.add(courtId);
      this._updateGlobalStatus();
    };

    ws.onmessage = (evt) => {
      if (!this.mounted) return;
      try {
        const msg = JSON.parse(evt.data as string) as WsMessage;
        if (msg.type === 'snapshot' && msg.payload.courtId === courtId) {
          this.snapshots.set(courtId, msg.payload);
          this._renderCard(courtId);
          this._renderSummary();
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = () => {
      if (!this.mounted) return;
      this.connected.delete(courtId);
      this._updateGlobalStatus();
      // Retry with backoff — clear any existing timer first
      const existing = this.retryTimers.get(courtId);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        this.retryTimers.delete(courtId);
        this._connect(courtId);
      }, 2500);
      this.retryTimers.set(courtId, timer);
    };

    ws.onerror = () => ws.close();
  }

  // ── Initial DOM build ─────────────────────────────────────────────────────

  private _buildGrid(): void {
    const grid = document.getElementById('dash-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const id of COURT_IDS) {
      const card = document.createElement('div');
      card.id = `dash-court-${id}`;
      card.className = 'dash-card';
      card.innerHTML = this._cardSkeleton(id);
      grid.appendChild(card);
    }
  }

  private _cardSkeleton(id: number): string {
    return `
      <div class="dash-card-header">
        <span class="dash-court-label">Court ${id}</span>
        <span class="dash-pill dash-pill-waiting" id="dash-pill-${id}">Waiting</span>
      </div>
      <div class="dash-card-body" id="dash-body-${id}">
        <div class="dash-waiting">
          <span aria-hidden="true">⟳</span>
          Connecting…
        </div>
      </div>
    `;
  }

  // ── Render ────────────────────────────────────────────────────────────────

  private _renderCard(courtId: number): void {
    const s = this.snapshots.get(courtId);
    if (!s) return;

    const card = document.getElementById(`dash-court-${courtId}`);
    const pill = document.getElementById(`dash-pill-${courtId}`);
    const body = document.getElementById(`dash-body-${courtId}`);
    if (!card || !pill || !body) return;

    const hasMatch = s.matchId > 0;
    const isOver   = s.matchOver;
    const isLive   = hasMatch && !isOver;
    const mp0      = this._isMatchPoint(s, 0);
    const mp1      = this._isMatchPoint(s, 1);
    // In pickleball only one player can be at match point at a time
    // (you can't both be serving at match point simultaneously),
    // but handle the edge case gracefully.
    const anyMP    = (mp0 || mp1) && !isOver;

    // Card border state
    card.className = [
      'dash-card',
      isLive ? 'dash-card-live' : '',
      isOver ? 'dash-card-over' : '',
    ].filter(Boolean).join(' ');

    // Status pill
    pill.className = `dash-pill ${isLive ? 'dash-pill-live' : isOver ? 'dash-pill-over' : 'dash-pill-waiting'}`;
    pill.textContent = isLive ? 'Live' : isOver ? 'Finished' : 'Waiting';

    if (!hasMatch) {
      body.innerHTML = `<div class="dash-waiting"><span aria-hidden="true">🏓</span>No active match</div>`;
      return;
    }

    // Determine match-point label
    let mpLabel = '';
    if (anyMP) {
      if (mp0 && mp1) {
        // Both at match point (e.g. 10-10 in an 11-point game win-by-2)
        // This is a deuce-like situation — label neutrally
        mpLabel = `⚡ Match point`;
      } else {
        const mpName = mp0 ? s.config.p1Name : s.config.p2Name;
        mpLabel = `⚡ Match point — ${mpName}`;
      }
    }

    // Build body HTML then wire events imperatively (avoids inline onclick issues)
    body.innerHTML = `
      <div class="dash-players">
        ${this._playerRowHtml(s, 0)}
        ${this._playerRowHtml(s, 1)}
      </div>
      ${anyMP ? `<div class="dash-mp-banner">${mpLabel}</div>` : ''}
      <div class="dash-footer">
        <span class="dash-call">${this._escHtml(s.callStr ?? '')}</span>
        <span class="dash-event" title="${this._escHtml(s.lastEvent ?? '')}">${this._escHtml(s.lastEvent ?? '')}</span>
      </div>
      <div class="dash-actions">
        <button class="dash-btn${isLive ? ' dash-btn-primary' : ''}" id="dash-nav-ref-${courtId}" ${!isLive ? 'disabled' : ''}>
          🎯 Referee
        </button>
        <button class="dash-btn" id="dash-nav-sb-${courtId}">
          📺 Board
        </button>
      </div>
    `;

    // Wire navigation buttons now that they exist in the DOM
    this._wireNavBtn(`dash-nav-ref-${courtId}`, courtId, 'referee');
    this._wireNavBtn(`dash-nav-sb-${courtId}`,  courtId, 'scoreboard');
  }

  private _wireNavBtn(
    btnId: string,
    courtId: number,
    role: 'referee' | 'scoreboard',
  ): void {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    // Replace element to drop any stale listeners from a previous render
    const fresh = btn.cloneNode(true) as HTMLButtonElement;
    btn.replaceWith(fresh);
    fresh.addEventListener('click', () => {
      window.dispatchEvent(
        new CustomEvent('dashboard-navigate', { detail: { courtId, role } }),
      );
    });
  }

  private _playerRowHtml(s: MatchSnapshot, p: 0 | 1): string {
    const name    = this._escHtml(p === 0 ? s.config.p1Name : s.config.p2Name);
    const score   = s.scores[p];
    const serving = s.serving === p && !s.matchOver;
    const winner  = s.matchOver && s.winner === p;
    const mp      = this._isMatchPoint(s, p);
    // Only show games tally when playing best-of-3 or more
    const games   = s.config.bestOf > 1
      ? `<span class="dash-games"> G${s.games[p]}</span>`
      : '';

    const nameClass  = `dash-player-name${winner ? ' winner' : ''}`;
    const scoreClass = `dash-score${winner ? ' winner' : (mp && !s.matchOver ? ' mp' : '')}`;

    return `
      <div class="dash-player-row">
        <span class="dash-serve-dot${serving ? ' visible' : ''}" aria-label="${serving ? 'Serving' : ''}"></span>
        <span class="${nameClass}" title="${name}">${name}${games}</span>
        <span class="${scoreClass}">${score}</span>
      </div>
    `;
  }

  private _renderSummary(): void {
    const all    = Array.from(this.snapshots.values());
    const active = all.filter(s => s.matchId > 0 && !s.matchOver).length;
    const total  = all.filter(s => s.matchId > 0).length;
    const mp     = all.filter(
      s => !s.matchOver && (this._isMatchPoint(s, 0) || this._isMatchPoint(s, 1)),
    ).length;

    this._setText('dash-m-active', String(active));
    this._setText('dash-m-total',  String(total));
    this._setText('dash-m-mp',     String(mp));
    this._setText(
      'dash-updated',
      'Updated ' + new Date().toLocaleTimeString([], {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }),
    );
  }

  private _updateGlobalStatus(): void {
    const dot   = document.getElementById('dash-conn-dot');
    const label = document.getElementById('dash-conn-label');
    if (!dot || !label) return;

    const count = this.connected.size;
    const total = COURT_IDS.length;

    if (count === total) {
      dot.classList.add('ok');
      label.textContent = 'all courts live';
    } else if (count > 0) {
      dot.classList.add('ok');
      label.textContent = `${count} / ${total} courts`;
    } else {
      dot.classList.remove('ok');
      label.textContent = 'connecting…';
    }
  }

  // ── Match-point logic ─────────────────────────────────────────────────────
  //
  // A player is at match point when:
  //   • They are at or above (pointsToWin - 1)  — i.e. one point away
  //   • They are winning or tied (handles the win-by-2 deuce zone)
  //
  // The original code used `pointsToWin - 2` which triggered match-point
  // two points too early (e.g. at 9 in an 11-point game).

  private _isMatchPoint(s: MatchSnapshot, player: 0 | 1): boolean {
    if (s.matchOver) return false;
    const score   = s.scores[player];
    const oppScore = s.scores[(1 - player) as 0 | 1];
    const target  = s.config.pointsToWin;
    const winBy   = s.config.winBy ?? 2;

    // Standard: one point from winning, and already leading (or tied in deuce)
    if (score >= target - 1 && score >= oppScore) return true;

    // Win-by-2 deuce zone: both past (target - winBy), still within reach
    // e.g. 10-10 in an 11/2 game — next point wins for whoever scores
    if (winBy > 1 && score >= target - winBy && score >= oppScore) return true;

    return false;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private _el(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Dashboard: element #${id} not found`);
    return el;
  }

  private _setText(id: string, text: string): void {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  /** Minimal HTML escaping for user-supplied strings rendered via innerHTML */
  private _escHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
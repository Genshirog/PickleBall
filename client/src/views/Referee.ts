// client/src/views/Referee.ts
import type { CourtStore } from '../stores/courtStore';
import type { MatchSnapshot } from '../../../shared/types';

export class RefereeView {
  private store: CourtStore;
  private unsub: (() => void) | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private onReturnToMenu: (() => void) | null = null;

  private modalNums = { pts: 11, winby: 2, bestof: 1 };

  constructor(store: CourtStore, onReturnToMenu?: () => void) {
    this.store = store;
    this.onReturnToMenu = onReturnToMenu ?? null;
    this._bindButtons();
  }

  mount(): void {
    this.unsub = this.store.subscribe((s) => this._render(s));
    this.store.onStatusChange((status) => {
      if (status === 'connected') this._toast('Connected');
    });
    if ('wakeLock' in navigator) {
      (navigator as unknown as { wakeLock: { request(t: string): Promise<unknown> } })
        .wakeLock.request('screen').catch(() => {});
    }
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
  }

  // ── Render ────────────────────────────────────────────────────────────────

  private _render(s: MatchSnapshot): void {
    this._el('ref-title').textContent = s.lastEvent || 'Pickle Podium';

    for (let p = 0 as 0 | 1; p < 2; p++) {
      const name    = p === 0 ? s.config.p1Name : s.config.p2Name;
      const score   = s.scores[p];
      const games   = s.games[p];
      const serving = s.serving === p && !s.matchOver;
      const isWin   = s.matchOver && s.winner === p;
      const isMP    = this._isMatchPoint(s, p);

      this._el(`ref-pip-${p}`).classList.toggle('hidden', !serving || s.matchOver);
      this._el(`ref-name-${p}`).textContent = name.toUpperCase();
      this._el(`ref-name-${p}`).classList.toggle('winner', isWin);
      this._el(`ref-score-${p}`).textContent = String(score);
      this._el(`ref-score-${p}`).classList.toggle('match-point', isMP && !s.matchOver);
      this._el(`ref-ring-${p}`).classList.toggle('match-point', isMP && !s.matchOver);
      this._el(`ref-games-${p}`).textContent = s.config.bestOf > 1 ? `G${games}` : '';

      const row = this._el(`ref-row-${p}`);
      row.classList.toggle('match-point', isMP && !s.matchOver);
      row.classList.toggle('winner-row', isWin);

      this._el(`btn-top-${p}`).textContent = s.serving === p ? '+ POINT' : 'SIDE OUT';
      this._el(`btn-name-${p}`).textContent = name.toUpperCase();
    }

    const mp0 = this._isMatchPoint(s, 0);
    const mp1 = this._isMatchPoint(s, 1);
    const anyMP = (mp0 || mp1) && !s.matchOver;
    const mpEl = this._el('ref-mp-banner');
    mpEl.classList.toggle('visible', anyMP);
    mpEl.classList.toggle('mp-teal', mp1 && !mp0);
    if (anyMP) {
      const who = (mp0 && mp1) ? 'BOTH'
        : (mp0 ? s.config.p1Name.toUpperCase() : s.config.p2Name.toUpperCase());
      mpEl.textContent = `⚡ MATCH POINT — ${who}`;
    }

    this._el('ref-call').textContent = `CALL  ·  ${s.callStr}`;

    this._el('btn-p1').classList.toggle('disabled', s.matchOver);
    this._el('btn-p2').classList.toggle('disabled', s.matchOver);

    const statusEl = this._el('ref-status');
    if (s.matchOver) {
      const winner = s.winner === 0 ? s.config.p1Name : s.config.p2Name;
      statusEl.textContent = `MATCH OVER  ·  ${winner.toUpperCase()} WINS`;
      statusEl.classList.add('over');
    } else {
      statusEl.textContent = `SERVING  ·  ${s.serverLabel.toUpperCase()}`;
      statusEl.classList.remove('over');
    }

    const bannerEl = this._el('ref-winner-banner');
    if (s.matchOver && s.winner !== null) {
      const wName  = s.winner === 0 ? s.config.p1Name : s.config.p2Name;
      const wScore = s.scores[s.winner];
      const lScore = s.scores[1 - s.winner as 0 | 1];
      this._el('rwb-name').textContent  = wName.toUpperCase();
      this._el('rwb-score').textContent = s.winner === 0
        ? `${wScore} – ${lScore}` : `${lScore} – ${wScore}`;
      bannerEl.classList.add('visible');
    } else {
      bannerEl.classList.remove('visible');
    }
  }

  // ── Button wiring ─────────────────────────────────────────────────────────

  private _bindButtons(): void {
    this._el('btn-p1').addEventListener('click', () => {
      if (!this.store.snapshot.matchOver) this.store.awardPoint(0);
    });
    this._el('btn-p2').addEventListener('click', () => {
      if (!this.store.snapshot.matchOver) this.store.awardPoint(1);
    });

    this._el('btn-undo').addEventListener('click', async () => {
      await this.store.undo();
    });

    this._el('btn-new-match').addEventListener('click', () => this._openModal());

    // #btn-back-to-select is the ⇄ button already in the referee HTML header
    this._el('btn-back-to-select').addEventListener('click', () => this.onReturnToMenu?.());

    this._el('modal-cancel').addEventListener('click', () => this._closeModal());
    this._el('modal-overlay').addEventListener('click', (e) => {
      if (e.target === this._el('modal-overlay')) this._closeModal();
    });
    this._el('modal-submit').addEventListener('click', () => this._submitModal());

    for (const [id, min, max] of [
      ['m-pts', 1, 99], ['m-winby', 1, 10], ['m-bestof', 1, 9],
    ] as [string, number, number][]) {
      this._el(`${id}-dec`).addEventListener('click', () => this._adjustNum(id, -1, min, max));
      this._el(`${id}-inc`).addEventListener('click', () => this._adjustNum(id, +1, min, max));
    }

    const chk = this._el('m-doubles') as HTMLInputElement;
    chk.addEventListener('change', () => this._syncCheckbox());
  }

  // ── Modal ─────────────────────────────────────────────────────────────────

  private _openModal(): void {
    const s = this.store.snapshot;
    (this._el('m-p1') as HTMLInputElement).value = s.config.p1Name;
    (this._el('m-p2') as HTMLInputElement).value = s.config.p2Name;
    this.modalNums = {
      pts:    s.config.pointsToWin,
      winby:  s.config.winBy,
      bestof: s.config.bestOf,
    };
    this._el('m-pts-val').textContent    = String(s.config.pointsToWin);
    this._el('m-winby-val').textContent  = String(s.config.winBy);
    this._el('m-bestof-val').textContent = String(s.config.bestOf);
    (this._el('m-doubles') as HTMLInputElement).checked = s.config.doubles;
    this._syncCheckbox();
    this._el('modal-overlay').classList.add('open');
  }

  private _closeModal(): void {
    this._el('modal-overlay').classList.remove('open');
  }

  private async _submitModal(): Promise<void> {
    await this.store.startMatch({
      p1Name:      (this._el('m-p1') as HTMLInputElement).value.trim() || 'Team 1',
      p2Name:      (this._el('m-p2') as HTMLInputElement).value.trim() || 'Team 2',
      pointsToWin: this.modalNums.pts,
      winBy:       this.modalNums.winby,
      bestOf:      this.modalNums.bestof,
      doubles:     (this._el('m-doubles') as HTMLInputElement).checked,
    });
    this._closeModal();
  }

  private _adjustNum(id: string, delta: number, min: number, max: number): void {
    const key = id.replace('m-', '') as keyof typeof this.modalNums;
    const step = key === 'bestof' ? delta * 2 : delta;
    this.modalNums[key] = Math.min(max, Math.max(min, this.modalNums[key] + step));
    this._el(`${id}-val`).textContent = String(this.modalNums[key]);
  }

  private _syncCheckbox(): void {
    const checked = (this._el('m-doubles') as HTMLInputElement).checked;
    const box = this._el('m-doubles-box');
    box.textContent = checked ? '✓' : '';
    (box as HTMLElement).style.background  = checked ? 'var(--teal)' : '';
    (box as HTMLElement).style.borderColor = checked ? 'var(--teal)' : '';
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

  private _toast(msg: string): void {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
}
// client/src/views/CourtSelect.ts
// Landing screen shown when no ?role= or ?court= param is in the URL.
// Lets the user pick a court (1–4) and a role (referee / scoreboard).
//
// Improvements:
//  1. Subscribes to each court's store so cards show live state + score
//  2. Persists the last-used role in localStorage → skips role row on repeat visits
//  3. Gracefully degrades if store doesn't expose onStateChange yet

import { getCourtStore } from '../stores/courtStore';

export type Role = 'referee' | 'scoreboard';

// Shape we read from the store's state snapshot.
// Extend if your store exposes more fields.
interface CourtState {
  phase: 'idle' | 'live' | 'over';
  score: [number, number];
  players?: [string, string];
}

const ROLE_KEY = 'pp-role';
const COURT_COUNT = 4;

export class CourtSelectView {
  private onSelect: (courtId: number, role: Role) => void;
  private unsubscribers: Array<() => void> = [];

  constructor(onSelect: (courtId: number, role: Role) => void) {
    this.onSelect = onSelect;
  }

  mount(): void {
    this._wireCourtCards();
    this._wireRoleButtons();
    this._wireDashboardButton();
  }

  unmount(): void {
    // Clean up any store subscriptions to avoid memory leaks
    this.unsubscribers.forEach(fn => fn());
    this.unsubscribers = [];
  }

  // ── Court cards ────────────────────────────────────────────────────────

  private _wireCourtCards(): void {
    for (let i = 1; i <= COURT_COUNT; i++) {
      const card = document.getElementById(`court-card-${i}`);
      if (!card) continue;

      // Click → select court (or auto-navigate if role is remembered)
      card.addEventListener('click', () => this._selectCourt(i));

      // Subscribe to live state so the card reflects what's happening
      const store = getCourtStore(i);
      if (typeof store.onStateChange === 'function') {
        const unsub = store.onStateChange((state: CourtState) => {
          this._updateCardState(i, state);
        });
        if (typeof unsub === 'function') this.unsubscribers.push(unsub);
      }

      // Also connect so the store starts receiving updates
      store.connect?.();
    }
  }

  private _updateCardState(courtId: number, state: CourtState): void {
    const card = document.getElementById(`court-card-${courtId}`);
    if (!card) return;

    const isLive = state?.phase === 'live';
    const isOver = state?.phase === 'over';

    card.classList.toggle('live', isLive);
    card.classList.toggle('over', isOver);

    const statusEl = card.querySelector<HTMLElement>('.court-status');
    if (!statusEl) return;

    if (isLive) {
      const [s0, s1] = state.score ?? [0, 0];
      statusEl.textContent = `${s0} – ${s1}`;
      statusEl.setAttribute('aria-label', `Live score: ${s0} to ${s1}`);
    } else if (isOver) {
      statusEl.textContent = 'Complete';
    } else {
      statusEl.textContent = 'Ready';
    }
  }

  // ── Court selection ────────────────────────────────────────────────────

  private _selectCourt(id: number): void {
    // Highlight selected card
    for (let i = 1; i <= COURT_COUNT; i++) {
      document.getElementById(`court-card-${i}`)
        ?.classList.toggle('selected', i === id);
    }

    // If the user has a saved role, skip the role row entirely
    const savedRole = this._savedRole();
    if (savedRole) {
      this._confirm(id, savedRole);
      return;
    }

    // Otherwise reveal the role chooser
    const roleRow = document.getElementById('role-row');
    if (roleRow) roleRow.style.display = 'flex';
    roleRow?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  private _selectedCourt(): number | null {
    for (let i = 1; i <= COURT_COUNT; i++) {
      if (document.getElementById(`court-card-${i}`)
          ?.classList.contains('selected')) {
        return i;
      }
    }
    return null;
  }

  // ── Role buttons ───────────────────────────────────────────────────────

  private _wireRoleButtons(): void {
    document.getElementById('role-referee')
      ?.addEventListener('click', () => {
        const court = this._selectedCourt();
        if (court) this._confirm(court, 'referee');
      });

    document.getElementById('role-scoreboard')
      ?.addEventListener('click', () => {
        const court = this._selectedCourt();
        if (court) this._confirm(court, 'scoreboard');
      });

    // "Switch role" link — lets users override their saved role
    document.getElementById('role-switch')
      ?.addEventListener('click', () => {
        localStorage.removeItem(ROLE_KEY);
        const roleRow = document.getElementById('role-row');
        if (roleRow) roleRow.style.display = 'flex';
      });
  }

  // ── Dashboard button ───────────────────────────────────────────────────

  private _wireDashboardButton(): void {
    document.getElementById('btn-dashboard')
      ?.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('show-dashboard'));
      });
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private _confirm(courtId: number, role: Role): void {
    localStorage.setItem(ROLE_KEY, role);
    this.onSelect(courtId, role);
  }

  private _savedRole(): Role | null {
    const val = localStorage.getItem(ROLE_KEY);
    if (val === 'referee' || val === 'scoreboard') return val;
    return null;
  }
}
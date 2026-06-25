// client/src/main.ts

import { getCourtStore } from './stores/courtStore';
import { RefereeView } from './views/Referee';
import { ScoreboardView } from './views/Scoreboard';
import { CourtSelectView } from './views/CourtSelect';
import { DashboardView } from './views/Dashboard';
import type { Role } from './views/CourtSelect';

// ── Types ──────────────────────────────────────────────────────────────────

type ViewId = 'view-select' | 'view-referee' | 'view-scoreboard' | 'view-dashboard';

const VALID_ROLES = ['referee', 'scoreboard', 'dashboard'] as const;
type AppRole = typeof VALID_ROLES[number];

interface DashboardNavigateEvent extends CustomEvent {
  detail: { courtId: number; role: Role };
}

// ── Type guard ─────────────────────────────────────────────────────────────

function isValidRole(r: string | null): r is AppRole {
  return VALID_ROLES.includes(r as AppRole);
}

// ── Wake lock ──────────────────────────────────────────────────────────────

type WakeLockSentinel = { release: () => Promise<void> };
let wakeLock: WakeLockSentinel | null = null;

async function requestWakeLock(): Promise<void> {
  if (!('wakeLock' in navigator)) return;
  try {
    wakeLock = await (navigator as Navigator & {
      wakeLock: { request: (type: string) => Promise<WakeLockSentinel> };
    }).wakeLock.request('screen');
  } catch {
    // Silently ignore — not critical
  }
}

async function releaseWakeLock(): Promise<void> {
  if (wakeLock) {
    await wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

// Re-acquire after tab regains focus (OS releases it on hide)
document.addEventListener('visibilitychange', () => {
  const currentRole = new URLSearchParams(location.search).get('role');
  if (currentRole === 'referee' && document.visibilityState === 'visible') {
    requestWakeLock();
  }
});

// ── Active view cleanup ────────────────────────────────────────────────────

let activeUnmount: (() => void) | null = null;
let activeDashboard: DashboardView | null = null;
let activeCourtSelect: CourtSelectView | null = null;

function cleanupActive(): void {
  activeUnmount?.();
  activeUnmount = null;

  activeDashboard?.unmount();
  activeDashboard = null;

  activeCourtSelect?.unmount();
  activeCourtSelect = null;

  releaseWakeLock();
}

// ── View switcher ──────────────────────────────────────────────────────────

function showView(id: ViewId): void {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(id)?.classList.add('active');
}

// ── Connection dot (referee/scoreboard only) ───────────────────────────────

function watchConnDot(courtId: number): void {
  const dot = document.getElementById('conn-dot');
  if (!dot) return;
  const store = getCourtStore(courtId);
  store.onStatusChange((s) => {
    dot.classList.toggle('ok', s === 'connected');
  });
}

// ── Dashboard ──────────────────────────────────────────────────────────────

function showDashboard(): void {
  cleanupActive();
  showView('view-dashboard');
  history.replaceState(null, '', '/?role=dashboard');

  const dashboard = new DashboardView();
  dashboard.mount();
  activeDashboard = dashboard;
}

// ── Navigate to a role/court ───────────────────────────────────────────────

async function navigate(courtId: number, role: Role): Promise<void> {
  cleanupActive();

  const store = getCourtStore(courtId);
  watchConnDot(courtId);

  const params = new URLSearchParams({ role, court: String(courtId) });
  history.replaceState(null, '', `/?${params}`);

  if (role === 'referee') {
    showView('view-referee');
    store.connect();

    // Request wake lock immediately on referee mount — not just on visibility change
    await requestWakeLock();

    const view = new RefereeView(store, showCourtSelect);
    view.mount();
    activeUnmount = () => view.unmount();
  } else {
    showView('view-scoreboard');
    store.connect();

    const view = new ScoreboardView(store, showCourtSelect);
    view.mount();
    activeUnmount = () => view.unmount();
  }
}

// ── CourtSelect ────────────────────────────────────────────────────────────

function showCourtSelect(): void {
  cleanupActive();
  showView('view-select');
  history.replaceState(null, '', '/');

  const select = new CourtSelectView((courtId, role) => navigate(courtId, role));
  select.mount();
  activeCourtSelect = select;
}

// ── Event listeners ────────────────────────────────────────────────────────

window.addEventListener('dashboard-navigate', (e) => {
  const { courtId, role } = (e as DashboardNavigateEvent).detail;
  activeDashboard?.unmount();
  activeDashboard = null;
  navigate(courtId, role);
});

window.addEventListener('show-dashboard', () => showDashboard());

document.getElementById('btn-back-to-select')?.addEventListener('click', showCourtSelect);
document.getElementById('btn-dash-back')?.addEventListener('click', showCourtSelect);
document.getElementById('btn-dashboard')?.addEventListener('click', showDashboard);
document.getElementById('sb-back-btn')?.addEventListener('click', showCourtSelect);

// ── Boot ───────────────────────────────────────────────────────────────────

const params     = new URLSearchParams(location.search);
const rawRole    = params.get('role');
const initRole   = isValidRole(rawRole) ? rawRole : null;
const initCourt  = Number(params.get('court') ?? '1');
const validCourt = initCourt >= 1 && initCourt <= 4 ? initCourt : 1;

const isDashboard = initRole === 'dashboard'
  || location.pathname === '/dashboard'
  || location.pathname === '/dashboard/';

if (isDashboard) {
  showDashboard();
} else if (initRole === 'referee' || initRole === 'scoreboard') {
  navigate(validCourt, initRole);
} else {
  showCourtSelect();
}

// ── PWA service worker ─────────────────────────────────────────────────────

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
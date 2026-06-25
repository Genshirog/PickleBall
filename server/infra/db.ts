// server/infra/db.ts
// SQLite via sql.js — pure JS, no native build, works on any Node/OS.
// Call initDb() once at startup before anything else touches the DB.

import initSqlJs, { type Database } from 'sql.js';
import fs from 'fs';
import path from 'path';
import type { MatchConfig, CourtEventKind } from '../../shared/types.js';

const DB_PATH = process.env['DB_PATH'] ?? path.join(process.cwd(), 'pickle-podium.db');

let db: Database;

// ── Boot ──────────────────────────────────────────────────────────────────
// Call once from main.ts before the HTTP server starts.

export async function initDb(): Promise<void> {
  const SQL = await initSqlJs();
  db = fs.existsSync(DB_PATH)
    ? new SQL.Database(fs.readFileSync(DB_PATH))
    : new SQL.Database();

  db.run(`
    CREATE TABLE IF NOT EXISTS matches (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      court_id      INTEGER NOT NULL,
      p1_name       TEXT    NOT NULL,
      p2_name       TEXT    NOT NULL,
      points_to_win INTEGER NOT NULL DEFAULT 11,
      win_by        INTEGER NOT NULL DEFAULT 2,
      best_of       INTEGER NOT NULL DEFAULT 1,
      doubles       INTEGER NOT NULL DEFAULT 0,
      started_at    INTEGER NOT NULL,
      ended_at      INTEGER
    );

    CREATE TABLE IF NOT EXISTS events (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id   INTEGER NOT NULL REFERENCES matches(id),
      kind       TEXT    NOT NULL,
      payload    TEXT    NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_events_match  ON events(match_id);
    CREATE INDEX IF NOT EXISTS idx_matches_court ON matches(court_id, started_at DESC);
  `);
  save();
}

// ── Persist ───────────────────────────────────────────────────────────────

function save(): void {
  fs.writeFileSync(DB_PATH, db.export());
}

// ── Public API ────────────────────────────────────────────────────────────

export function createMatch(courtId: number, config: MatchConfig): number {
  db.run(
    `INSERT INTO matches (court_id, p1_name, p2_name, points_to_win, win_by, best_of, doubles, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [courtId, config.p1Name, config.p2Name, config.pointsToWin,
     config.winBy, config.bestOf, config.doubles ? 1 : 0, Date.now()]
  );
  save();
  const row = db.exec('SELECT last_insert_rowid() AS id')[0];
  return row.values[0][0] as number;
}

export function endMatch(matchId: number): void {
  db.run('UPDATE matches SET ended_at = ? WHERE id = ?', [Date.now(), matchId]);
  save();
}

export function recordEvent(
  matchId: number,
  kind: CourtEventKind,
  payload: Record<string, unknown> = {}
): void {
  db.run(
    'INSERT INTO events (match_id, kind, payload, created_at) VALUES (?, ?, ?, ?)',
    [matchId, kind, JSON.stringify(payload), Date.now()]
  );
  save();
}

export function recordEvents(
  matchId: number,
  events: Array<{ kind: CourtEventKind | 'undo'; payload: Record<string, unknown> }>
): void {
  for (const e of events) recordEvent(matchId, e.kind as CourtEventKind, e.payload);
}

export function getMatchHistory(courtId: number) {
  const res = db.exec(
    'SELECT * FROM matches WHERE court_id = ? ORDER BY started_at DESC LIMIT 20',
    [courtId]
  );
  return res[0] ? rowsToObjects(res[0]) : [];
}

export function getMatchEvents(matchId: number) {
  const res = db.exec(
    'SELECT * FROM events WHERE match_id = ? ORDER BY id ASC',
    [matchId]
  );
  return res[0] ? rowsToObjects(res[0]) : [];
}

export function getMatchesToday(): number {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const res = db.exec(
    'SELECT COUNT(*) AS n FROM matches WHERE started_at >= ?',
    [startOfDay.getTime()]
  );
  return (res[0]?.values[0][0] as number) ?? 0;
}

export function getCompletedMatchHistory(limit = 50) {
  const res = db.exec(
    `SELECT m.*,
       (SELECT e.payload FROM events e WHERE e.match_id = m.id AND e.kind = 'match_won' LIMIT 1) AS result
     FROM matches m
     WHERE m.ended_at IS NOT NULL
     ORDER BY m.ended_at DESC
     LIMIT ?`,
    [limit]
  );
  return res[0] ? rowsToObjects(res[0]) : [];
}

export function getActiveMatches(): Array<{ courtId: number; matchId: number; config: MatchConfig }> {
  const res = db.exec(
    `SELECT id, court_id, p1_name, p2_name, points_to_win, win_by, best_of, doubles
     FROM matches WHERE ended_at IS NULL ORDER BY started_at DESC`
  );
  if (!res[0]) return [];
  return (rowsToObjects(res[0]) as Record<string, unknown>[]).map(r => ({
    courtId: r['court_id'] as number,
    matchId: r['id'] as number,
    config: {
      p1Name:      r['p1_name'] as string,
      p2Name:      r['p2_name'] as string,
      pointsToWin: r['points_to_win'] as number,
      winBy:       r['win_by'] as number,
      bestOf:      r['best_of'] as number,
      doubles:     r['doubles'] === 1,
    },
  }));
}

// ── Helper ────────────────────────────────────────────────────────────────

function rowsToObjects(result: { columns: string[]; values: unknown[][] }) {
  return result.values.map(row =>
    Object.fromEntries(result.columns.map((col, i) => [col, row[i]]))
  );
}

export function reopenMatch(matchId: number): void {
  db.run('UPDATE matches SET ended_at = NULL WHERE id = ?', [matchId]);
  save();
}
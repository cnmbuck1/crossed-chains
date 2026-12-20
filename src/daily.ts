// Daily Chain: the schedule, the shared rollover, per-board records, streaks and the share card.
import { DAILY_BOARDS } from './daily-boards.ts';
import type { Puzzle } from './puzzles.ts';

/** One shared rollover for the pilot: 08:00 UTC, which is midnight Pacific (standard time). */
export const ROLLOVER_UTC_HOUR = 8;
const DAY = 86_400_000;
/** Where challenge links point. In the TestFlight app this becomes a universal link. */
export const CHALLENGE_BASE = 'https://claude.ai/artifact/8mwAwAxD3pLDCVvwpdtD2Y';

/** Start of a daily's window (the rollover moment on its scheduled date). */
export const windowStart = (date: string) => Date.parse(`${date}T00:00:00Z`) + ROLLOVER_UTC_HOUR * 3600_000;
export const windowEnd = (date: string) => windowStart(date) + DAY;

/** Testers can move the clock with ?now=2026-12-21T09:00:00Z (kept for the session). */
let clockOffset = 0;
export function initClock(search: string) {
  const v = new URLSearchParams(search).get('now');
  const t = v ? Date.parse(v) : NaN;
  if (!Number.isNaN(t)) { clockOffset = t - Date.now(); try { sessionStorage.setItem('cc-now-offset', String(clockOffset)); } catch { /* ignore */ } }
  else { try { clockOffset = Number(sessionStorage.getItem('cc-now-offset')) || 0; } catch { /* ignore */ } }
}
export const now = () => Date.now() + clockOffset;

export type DailyBoard = (typeof DAILY_BOARDS)[number];
export const dailyById = (id: string) => DAILY_BOARDS.find((d) => d.id === id) ?? null;

/** Index into the schedule of the board whose window contains `t` (may be past the end or before the start). */
export const scheduleIndexAt = (t: number) => Math.floor((t - windowStart(DAILY_BOARDS[0].date)) / DAY);
export const todaysBoard = (t = now()) => DAILY_BOARDS[scheduleIndexAt(t)] ?? null;
/** Up to seven scheduled boards whose window has opened, newest first. */
export function recentBoards(t = now()) {
  const last = Math.min(scheduleIndexAt(t), DAILY_BOARDS.length - 1);
  const out: DailyBoard[] = [];
  for (let i = last; i >= 0 && out.length < 7; i--) out.push(DAILY_BOARDS[i]);
  return out;
}
export const isOpen = (d: DailyBoard, t = now()) => t >= windowStart(d.date);

/** "Sat, Dec 19" for a scheduled date. */
export const prettyDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

// ---------- Records ----------

export interface DailyResult {
  firstCheck: boolean;
  helped: boolean;
  hints: number;
  ms: number;
  onTime: boolean;
  completedAt: number;
}
export interface DailyRecord {
  /** The first Check made with every slot filled: did every link hold? Set once, never changed. */
  firstCheck?: 'pass' | 'fail';
  /** Any Help link reading or Hint before the first completion. */
  helped?: boolean;
  hints?: number;
  /** Active solve time so far (ms). */
  activeMs?: number;
  /** Set when the player first touches the board. */
  started?: boolean;
  /** The first completed result. Replays never change it. */
  result?: DailyResult;
}

export type DailyState = 'today' | 'in-progress' | 'completed' | 'missed' | 'upcoming';
export function dailyState(d: DailyBoard, rec: DailyRecord | undefined, started: boolean, t = now()): DailyState {
  if (rec?.result) return 'completed';
  if (!isOpen(d, t)) return 'upcoming';
  if (started) return 'in-progress';
  return t < windowEnd(d.date) ? 'today' : 'missed';
}

/** On-time completions in a row, ending today (or yesterday, if today's isn't done yet). */
export function streak(records: Record<string, DailyRecord>, t = now()) {
  const onTime = (d: DailyBoard | undefined) => !!d && !!records[d.id]?.result?.onTime;
  let i = Math.min(scheduleIndexAt(t), DAILY_BOARDS.length - 1);
  if (i < 0) return 0;
  if (scheduleIndexAt(t) === i && !onTime(DAILY_BOARDS[i])) i--;
  let n = 0;
  while (i >= 0 && onTime(DAILY_BOARDS[i])) { n++; i--; }
  return n;
}

export const formatTime = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const challengeLink = (d: DailyBoard) => `${CHALLENGE_BASE}?c=${d.id}`;

/** A spoiler-free outline: printed words, open slots and empty cells, no words. */
export function silhouette(p: Puzzle) {
  const cols = Math.max(...p.nodes.map((n) => n.col)) + 1, rows = Math.max(...p.nodes.map((n) => n.row)) + 1;
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const n = p.nodes.find((x) => x.col === c && x.row === r);
      line += !n ? '⬜' : n.kind === 'fixed' ? '🟦' : '🟩';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

export function resultLines(r: DailyResult, withTime: boolean) {
  const facts = [r.firstCheck ? 'First-check solve' : 'Solved', r.helped ? (r.hints ? `${r.hints} hint${r.hints > 1 ? 's' : ''}` : 'Used help') : 'No hints'];
  if (withTime) facts.push(formatTime(r.ms));
  return facts.join(' · ');
}

export function shareText(d: DailyBoard, p: Puzzle, r: DailyResult, withTime: boolean) {
  return [
    `Crossed Chains · Daily #${d.n} · ${prettyDate(d.date)}`,
    resultLines(r, withTime) + (r.onTime ? '' : ' · Catch-up'),
    silhouette(p),
    'Can you solve the same chain?',
  ].join('\n');
}

import { addDays, lastDays, tehranDate } from './dates';
import type { StudyLog } from './types';

// Study chain rules — mirrored exactly by public.current_chain() in
// migration 202612300008_teams_chain.sql:
// consecutive logged days (Asia/Tehran) ending today, or yesterday while
// today is still pending. One single missed day inside the run is forgiven
// (the freeze); it does not count toward the length, and two missed days in
// a row break the chain.
export const CHAIN_MILESTONES: Array<{ days: number; points: number }> = [
  { days: 7, points: 30 },
  { days: 14, points: 70 },
  { days: 30, points: 150 },
  { days: 60, points: 350 },
  { days: 100, points: 700 },
];

export type ChainDayState = 'logged' | 'freeze' | 'missed' | 'pending';

export interface ChainInfo {
  streak: number;
  freezeUsed: boolean;
  freezeDate: string | null;
  todayLogged: boolean;
  /** Last 14 Tehran days, oldest first. */
  days: Array<{ date: string; state: ChainDayState }>;
  nextMilestone: { days: number; points: number } | null;
}

export function computeChain(logs: StudyLog[], today = tehranDate()): ChainInfo {
  const logged = new Set(logs.map((log) => log.log_date));
  const todayLogged = logged.has(today);

  let cursor: string | null = null;
  let freezeUsed = false;
  let freezeDate: string | null = null;
  if (todayLogged) {
    cursor = today;
  } else if (logged.has(addDays(today, -1))) {
    cursor = addDays(today, -1);
  } else if (logged.has(addDays(today, -2))) {
    cursor = addDays(today, -2);
    freezeUsed = true;
    freezeDate = addDays(today, -1);
  }

  let streak = 0;
  while (cursor) {
    if (logged.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    } else if (!freezeUsed && logged.has(addDays(cursor, -1))) {
      freezeUsed = true;
      freezeDate = cursor;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  const days = lastDays(14, today).map((date) => {
    let state: ChainDayState = 'missed';
    if (logged.has(date)) state = 'logged';
    else if (date === freezeDate) state = 'freeze';
    else if (date === today) state = 'pending';
    return { date, state };
  });

  const nextMilestone = CHAIN_MILESTONES.find((milestone) => streak < milestone.days) ?? null;
  return { streak, freezeUsed, freezeDate, todayLogged, days, nextMilestone };
}

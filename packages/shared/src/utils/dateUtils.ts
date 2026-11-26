/**
 * Shared Date Utilities for Smaran
 * Single source of truth for student local date calculations,
 * day boundaries, and session midnight splits.
 * 
 * Rule: Use student's timezone setting if present, otherwise Asia/Kolkata.
 * Never use new Date().toDateString().
 */

export const DEFAULT_STUDENT_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns the local date string in YYYY-MM-DD format for a given date/time and timezone.
 */
export function getLocalDateString(
  date: Date | string | number = new Date(),
  timeZone: string = DEFAULT_STUDENT_TIMEZONE
): string {
  const d = date instanceof Date ? date : new Date(date);
  const tz = timeZone || DEFAULT_STUDENT_TIMEZONE;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(d);
}

/**
 * Returns the UTC Date object for 00:00:00 local time on a given YYYY-MM-DD date in the timezone.
 */
export function getLocalMidnightUtc(
  dateStr: string,
  timeZone: string = DEFAULT_STUDENT_TIMEZONE
): Date {
  const tz = timeZone || DEFAULT_STUDENT_TIMEZONE;
  const [year, month, day] = dateStr.split('-').map(Number);
  
  // Approximate Date in UTC
  const d = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  }).formatToParts(d);
  
  const p: Record<string, string> = {};
  for (const part of parts) {
    p[part.type] = part.value;
  }
  
  let h = parseInt(p.hour, 10);
  if (h === 24) h = 0;
  const m = parseInt(p.minute, 10);
  const s = parseInt(p.second, 10);
  
  const targetLocalTime = Date.UTC(year, month - 1, day, 0, 0, 0);
  const currentLocalTime = Date.UTC(
    parseInt(p.year, 10),
    parseInt(p.month, 10) - 1,
    parseInt(p.day, 10),
    h,
    m,
    s
  );
  const diffMs = currentLocalTime - targetLocalTime;
  
  return new Date(d.getTime() - diffMs);
}

export interface SplitSessionResult {
  started_at: Date;
  ended_at: Date;
  seconds_focused: number;
  plan_date: string;
}

/**
 * Splits a study session at local midnight if started_at and ended_at span across two local days.
 */
export function splitSessionAtMidnight(
  startedAt: Date,
  endedAt: Date,
  totalSeconds: number,
  timeZone: string = DEFAULT_STUDENT_TIMEZONE
): SplitSessionResult[] {
  const date1 = getLocalDateString(startedAt, timeZone);
  const date2 = getLocalDateString(endedAt, timeZone);

  if (date1 === date2) {
    return [
      {
        started_at: startedAt,
        ended_at: endedAt,
        seconds_focused: totalSeconds,
        plan_date: date1,
      },
    ];
  }

  // Crosses local midnight
  const midnight = getLocalMidnightUtc(date2, timeZone);
  
  // Seconds before midnight
  const wallSecondsBeforeMidnight = Math.max(
    0,
    Math.floor((midnight.getTime() - startedAt.getTime()) / 1000)
  );
  
  const secondsDay1 = Math.min(totalSeconds, wallSecondsBeforeMidnight);
  const secondsDay2 = Math.max(0, totalSeconds - secondsDay1);

  return [
    {
      started_at: startedAt,
      ended_at: midnight,
      seconds_focused: secondsDay1,
      plan_date: date1,
    },
    {
      started_at: midnight,
      ended_at: endedAt,
      seconds_focused: secondsDay2,
      plan_date: date2,
    },
  ];
}

/**
 * Adds (or subtracts) days to a YYYY-MM-DD date string using pure UTC calendar math.
 */
export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Computes difference in calendar days between two YYYY-MM-DD strings (date2 - date1).
 */
export function diffCalendarDays(dateStr1: string, dateStr2: string): number {
  const [y1, m1, d1] = dateStr1.split('-').map(Number);
  const [y2, m2, d2] = dateStr2.split('-').map(Number);
  const dt1 = Date.UTC(y1, m1 - 1, d1);
  const dt2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((dt2 - dt1) / (24 * 60 * 60 * 1000));
}

export type RevisionFeedback = 'easy' | 'okay' | 'hard';

/**
 * Calculates next gap days and next step index according to Spaced Repetition rules:
 * - Table: 1, 3, 7, 21 days, then doubling each time capped at 60.
 * - Okay: follows the table.
 * - Easy: next step or 1.5x of previous gap, capped at 60.
 * - Hard: goes back 2 steps, due in 1 to 2 days.
 * - Exam near (within EXAM_NEAR_DAYS): all gaps cut to about half (~0.5x).
 */
export function computeNextRevisionGap(
  currentStepIndex: number,
  lastGapDays: number,
  feedback: RevisionFeedback = 'okay',
  daysToExam?: number | null
): { nextStepIndex: number; gapDays: number } {
  const GAPS = [1, 3, 7, 21];
  let nextStepIndex: number;
  let gap: number;

  if (feedback === 'hard') {
    nextStepIndex = Math.max(0, currentStepIndex - 2);
    gap = nextStepIndex === 0 ? 1 : 2;
  } else if (feedback === 'easy') {
    nextStepIndex = currentStepIndex + 1;
    const baseTableGap = nextStepIndex < GAPS.length ? GAPS[nextStepIndex] : lastGapDays * 2;
    gap = Math.min(60, Math.max(baseTableGap, Math.round(lastGapDays * 1.5)));
  } else {
    // Okay (table)
    nextStepIndex = currentStepIndex + 1;
    if (nextStepIndex < GAPS.length) {
      gap = GAPS[nextStepIndex];
    } else {
      gap = Math.min(60, lastGapDays * 2);
    }
  }

  // Cap at 60
  gap = Math.min(60, Math.max(1, gap));

  // Exam proximity rule: within 30 days of the exam, all gaps are cut to about half
  if (daysToExam !== undefined && daysToExam !== null && daysToExam > 0 && daysToExam <= 30) {
    gap = Math.max(1, Math.round(gap * 0.5));
  }

  return { nextStepIndex, gapDays: gap };
}

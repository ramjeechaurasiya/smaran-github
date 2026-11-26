import { getLocalDateString, getLocalMidnightUtc, DEFAULT_STUDENT_TIMEZONE } from './dateUtils.js';

export const QUOTA_TIMEZONE = 'America/Los_Angeles';

/**
 * Returns the current quota day key in America/Los_Angeles as YYYY-MM-DD.
 * All Gemini limits, student quotas, and daily counters reset at midnight America/Los_Angeles.
 */
export function getQuotaDayKey(date: Date | string | number = new Date()): string {
  return getLocalDateString(date, QUOTA_TIMEZONE);
}

/**
 * Returns the next midnight (00:00:00) UTC Date in America/Los_Angeles relative to the given time.
 * Handles daylight saving transitions correctly.
 */
export function getNextQuotaResetUtc(date: Date | string | number = new Date()): Date {
  const d = date instanceof Date ? date : new Date(date);
  const currentLaDay = getQuotaDayKey(d);
  
  // Approximate next calendar day by adding 24 hours to d
  const nextDayApprox = new Date(d.getTime() + 24 * 60 * 60 * 1000);
  let nextLaDay = getQuotaDayKey(nextDayApprox);

  // If nextLaDay is still same as current (e.g. during 25-hour fall-back day or early morning), advance by 1 calendar day
  if (nextLaDay === currentLaDay) {
    const [y, m, dayNum] = currentLaDay.split('-').map(Number);
    const forcedNext = new Date(Date.UTC(y, m - 1, dayNum + 1, 12, 0, 0));
    nextLaDay = getQuotaDayKey(forcedNext);
  }

  const nextMidnight = getLocalMidnightUtc(nextLaDay, QUOTA_TIMEZONE);
  
  // If due to precision nextMidnight is in the past or equal, advance to the following day
  if (nextMidnight.getTime() <= d.getTime()) {
    const [y, m, dayNum] = nextLaDay.split('-').map(Number);
    const followingDay = getQuotaDayKey(new Date(Date.UTC(y, m - 1, dayNum + 1, 12, 0, 0)));
    return getLocalMidnightUtc(followingDay, QUOTA_TIMEZONE);
  }

  return nextMidnight;
}

/**
 * Formats the reset time in the student's local timezone (for example 12:30 PM).
 */
export function formatResetTimeInTimezone(
  resetUtc: Date,
  timeZone: string = DEFAULT_STUDENT_TIMEZONE
): string {
  if (!resetUtc || isNaN(new Date(resetUtc).getTime())) {
    return '12:30 PM';
  }
  const tz = timeZone || DEFAULT_STUDENT_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(new Date(resetUtc));

    const h = parts.find((p) => p.type === 'hour')?.value || '12';
    const m = parts.find((p) => p.type === 'minute')?.value || '00';
    const dayPeriod = parts.find((p) => p.type === 'dayPeriod')?.value?.toUpperCase() || 'PM';
    return `${h}:${m} ${dayPeriod}`;
  } catch (e) {
    return '12:30 PM';
  }
}

/**
 * Returns milliseconds remaining until next midnight in America/Los_Angeles.
 */
export function getQuotaDayRemainingMs(date: Date | string | number = new Date()): number {
  const d = date instanceof Date ? date : new Date(date);
  const nextReset = getNextQuotaResetUtc(d);
  return Math.max(0, nextReset.getTime() - d.getTime());
}

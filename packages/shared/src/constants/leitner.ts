/**
 * Leitner Box Intervals in days (P6 Section 1.3)
 * Intervals: 1, 2, 4, 8, 16 days.
 * Box 1 -> 1 day
 * Box 2 -> 2 days
 * Box 3 -> 4 days
 * Box 4 -> 8 days
 * Box 5 -> 16 days
 */
export const LEITNER_BOX_INTERVALS_DAYS: Record<number, number> = {
  1: 1,
  2: 2,
  3: 4,
  4: 8,
  5: 16,
};

export const LEITNER_MIN_BOX = 1;
export const LEITNER_MAX_BOX = 5;

/**
 * Calculate due date for a given Leitner box relative to a reference date.
 */
export function getLeitnerDueDate(box: number, fromDate: Date = new Date()): Date {
  const days = LEITNER_BOX_INTERVALS_DAYS[box] ?? 1;
  const due = new Date(fromDate);
  due.setDate(due.getDate() + days);
  return due;
}


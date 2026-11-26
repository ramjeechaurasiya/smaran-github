/**
 * packages/shared/src/constants/heatmap.ts
 *
 * Scoring and intensity constants for Screen 17 (Progress Heatmap) and Home mini-heatmap.
 * Standard GitHub / LeetCode style 12-month calendar grid (Monday-Sunday, 52 weeks).
 */

export const HEATMAP_POINTS = {
  FOCUS_MINUTE: 1,
  QUIZ_QUESTION: 5,
  FLASHCARD_RECALL: 2,
  MISTAKE_RESOLVED: 10,
} as const;

export const HEATMAP_DEFAULT_THRESHOLDS = [1, 15, 35, 65]; // Level 1 (>=1), Level 2 (>=15), Level 3 (>=35), Level 4 (>=65)

export interface HeatmapDayData {
  date: string; // YYYY-MM-DD
  points: number;
  focus_minutes: number;
  quiz_count: number;
  flashcard_count: number;
  mistakes_resolved: number;
  level: 0 | 1 | 2 | 3 | 4;
  details?: {
    focus_minutes: number;
    quiz_questions: number;
    flashcards_reviewed: number;
    mistakes_resolved: number;
    points: number;
  };
}

export interface HeatmapStats {
  current_streak: number;
  longest_streak: number;
  total_active_days: number;
  total_points: number;
}

/**
 * Computes level 0..4 based on points.
 * Level 0 = 0 points.
 * If percentiles are provided, uses them; otherwise uses default thresholds.
 */
export function calculateHeatmapLevel(points: number, thresholds = HEATMAP_DEFAULT_THRESHOLDS): 0 | 1 | 2 | 3 | 4 {
  if (!points || points <= 0) return 0;
  if (points >= thresholds[3]) return 4;
  if (points >= thresholds[2]) return 3;
  if (points >= thresholds[1]) return 2;
  return 1;
}

/**
 * Computes dynamic thresholds from non-zero active days if there are at least 8 active days.
 */
export function computePercentileThresholds(pointsList: number[]): [number, number, number, number] {
  const active = pointsList.filter((p) => p > 0).sort((a, b) => a - b);
  if (active.length < 8) {
    return [
      HEATMAP_DEFAULT_THRESHOLDS[0],
      HEATMAP_DEFAULT_THRESHOLDS[1],
      HEATMAP_DEFAULT_THRESHOLDS[2],
      HEATMAP_DEFAULT_THRESHOLDS[3],
    ];
  }

  const p25 = active[Math.floor(active.length * 0.25)];
  const p50 = active[Math.floor(active.length * 0.50)];
  const p75 = active[Math.floor(active.length * 0.75)];
  return [1, Math.max(2, p25), Math.max(3, p50), Math.max(4, p75)];
}

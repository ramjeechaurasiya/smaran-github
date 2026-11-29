import { Router, Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getActiveExamDetailsForUser } from '../services/examScope.service.js';
import {
  HEATMAP_POINTS,
  calculateHeatmapLevel,
  computePercentileThresholds,
  HeatmapDayData,
  HeatmapStats,
} from '@smaran/shared';

export const progressRouter = Router();

/**
 * Format a Date object to YYYY-MM-DD
 */
function formatDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * GET /api/progress/heatmap
 * Returns 365-day calendar activity data and streak stats for Screen 17.
 */
progressRouter.get('/heatmap', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;

  try {
    const today = new Date();
    // 364 days ago + today = 365 days
    const startDate = new Date(today);
    startDate.setDate(startDate.getDate() - 364);

    const startStr = formatDateKey(startDate);
    const endStr = formatDateKey(today);

    const { examType, examLabel, enrollmentId } = await getActiveExamDetailsForUser(userId);

    // 1. Query Focus Sessions duration grouped by date
    // Scoped by active enrollment_id or legacy JEE fallback
    const focusRes = await pool.query<{ day: string; focus_seconds: number }>(
      `SELECT 
         to_char(started_at, 'YYYY-MM-DD') as day,
         COALESCE(SUM(COALESCE(seconds_focused, duration_seconds, actual_seconds, 0)), 0)::int as focus_seconds
       FROM focus_sessions
       WHERE user_id = $1 
         AND started_at >= $2::date 
         AND (completed = true OR COALESCE(seconds_focused, duration_seconds, actual_seconds, 0) > 0)
         AND (
           enrollment_id = $3
           -- Legacy fallback: Pre-P7 focus sessions without enrollment_id are grouped under default JEE
           OR ($4 = 'JEE' AND enrollment_id IS NULL)
         )
       GROUP BY to_char(started_at, 'YYYY-MM-DD')`,
      [userId, startStr, enrollmentId, examType]
    );

    const focusMap = new Map<string, number>();
    for (const row of focusRes.rows) {
      focusMap.set(row.day, Math.round(row.focus_seconds / 60));
    }

    // 2. Query Study Events grouped by date and type
    // Scoped by active exam_type
    const eventsRes = await pool.query<{
      day: string;
      type: string;
      cnt: number;
    }>(
      `SELECT 
         to_char(occurred_at, 'YYYY-MM-DD') as day,
         type,
         count(*)::int as cnt
       FROM study_events
       WHERE user_id = $1 
         AND occurred_at >= $2::date
         -- Legacy fallback: Pre-P7 study events without exam_type are partitioned under default JEE
         AND (LOWER(exam_type) = LOWER($3) OR (exam_type IS NULL AND LOWER($3) = 'jee'))
       GROUP BY to_char(occurred_at, 'YYYY-MM-DD'), type`,
      [userId, startStr, examType]
    );

    const quizMap = new Map<string, number>();
    const flashcardMap = new Map<string, number>();
    const mistakeMap = new Map<string, number>();

    for (const row of eventsRes.rows) {
      if (row.type === 'quiz_answered') {
        quizMap.set(row.day, (quizMap.get(row.day) || 0) + row.cnt);
      } else if (row.type === 'flashcard_reviewed' || row.type === 'recall_reviewed') {
        flashcardMap.set(row.day, (flashcardMap.get(row.day) || 0) + row.cnt);
      } else if (row.type === 'mistake_resolved') {
        mistakeMap.set(row.day, (mistakeMap.get(row.day) || 0) + row.cnt);
      }
    }

    // 3. Build day entries for all 365 days
    const rawDays: {
      date: string;
      focus_minutes: number;
      quiz_count: number;
      flashcard_count: number;
      mistakes_resolved: number;
      points: number;
    }[] = [];

    const curr = new Date(startDate);
    while (curr <= today) {
      const dateKey = formatDateKey(curr);
      const focusMins = focusMap.get(dateKey) || 0;
      const quizCnt = quizMap.get(dateKey) || 0;
      const fcCnt = flashcardMap.get(dateKey) || 0;
      const mistCnt = mistakeMap.get(dateKey) || 0;

      const pts =
        focusMins * HEATMAP_POINTS.FOCUS_MINUTE +
        quizCnt * HEATMAP_POINTS.QUIZ_QUESTION +
        fcCnt * HEATMAP_POINTS.FLASHCARD_RECALL +
        mistCnt * HEATMAP_POINTS.MISTAKE_RESOLVED;

      rawDays.push({
        date: dateKey,
        focus_minutes: focusMins,
        quiz_count: quizCnt,
        flashcard_count: fcCnt,
        mistakes_resolved: mistCnt,
        points: pts,
      });

      curr.setDate(curr.getDate() + 1);
    }

    // 4. Compute dynamic thresholds from active points
    const pointsList = rawDays.map((d) => d.points);
    const thresholds = computePercentileThresholds(pointsList);

    const days: HeatmapDayData[] = rawDays.map((d) => ({
      ...d,
      details: {
        focus_minutes: d.focus_minutes,
        quiz_questions: d.quiz_count,
        flashcards_reviewed: d.flashcard_count,
        mistakes_resolved: d.mistakes_resolved,
        points: d.points,
      },
      level: calculateHeatmapLevel(d.points, thresholds),
    }));

    // 5. Compute Stats
    let totalActiveDays = 0;
    let examTotalPoints = 0;

    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      examTotalPoints += d.points;
      if (d.points > 0) {
        totalActiveDays++;
      }
    }

    // Overall account-level XP across all exams
    const overallXpRes = await pool.query<{ total: number }>(
      `SELECT COALESCE(SUM(points), 0)::int as total FROM xp_events WHERE user_id = $1`,
      [userId]
    );
    const overallTotalPoints = overallXpRes.rows[0]?.total ?? examTotalPoints;

    // Overall account-level streaks across all exams (from streak_days + current active days)
    const streakRes = await pool.query<{ day: string }>(
      `SELECT DISTINCT day::text as day FROM streak_days WHERE user_id = $1 AND active = true ORDER BY day DESC`,
      [userId]
    );
    const allActiveDaysSet = new Set<string>();
    for (const r of streakRes.rows) {
      allActiveDaysSet.add(String(r.day).slice(0, 10));
    }
    for (const d of days) {
      if (d.points > 0) allActiveDaysSet.add(d.date);
    }

    let overallCurrentStreak = 0;
    let overallLongestStreak = 0;
    const todayKey = endStr;
    const yesterdayDate = new Date(today);
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayKey = formatDateKey(yesterdayDate);

    if (allActiveDaysSet.has(todayKey)) {
      overallCurrentStreak = 1;
      let checkD = new Date(today);
      checkD.setDate(checkD.getDate() - 1);
      while (allActiveDaysSet.has(formatDateKey(checkD))) {
        overallCurrentStreak++;
        checkD.setDate(checkD.getDate() - 1);
      }
    } else if (allActiveDaysSet.has(yesterdayKey)) {
      overallCurrentStreak = 1;
      let checkD = new Date(yesterdayDate);
      checkD.setDate(checkD.getDate() - 1);
      while (allActiveDaysSet.has(formatDateKey(checkD))) {
        overallCurrentStreak++;
        checkD.setDate(checkD.getDate() - 1);
      }
    }

    const sortedAllDays = Array.from(allActiveDaysSet).sort();
    if (sortedAllDays.length > 0) {
      let run = 1;
      let maxRun = 1;
      for (let i = 1; i < sortedAllDays.length; i++) {
        const prev = new Date(sortedAllDays[i - 1]);
        const cur = new Date(sortedAllDays[i]);
        const diffDays = Math.round((cur.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          run++;
          if (run > maxRun) maxRun = run;
        } else if (diffDays > 1) {
          run = 1;
        }
      }
      overallLongestStreak = Math.max(maxRun, overallCurrentStreak);
    }

    const stats: HeatmapStats = {
      current_streak: overallCurrentStreak,
      longest_streak: overallLongestStreak,
      total_active_days: totalActiveDays,
      total_points: overallTotalPoints,
    };

    res.json({
      days,
      stats,
      active_exam: examType,
      active_exam_label: examLabel,
      thresholds,
      range: {
        start: startStr,
        end: endStr,
        total_days: days.length,
      },
    });
  } catch (err: any) {
    console.error('[ProgressRouter] Heatmap error:', err);
    res.status(500).json({ error: 'Failed to compute heatmap data' });
  }
});

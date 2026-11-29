import { Router, Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getActiveExamDetailsForUser } from '../services/examScope.service.js';

export const reportsRouter = Router();

const PALETTE = ['#6DB8FF', '#A8E08A', '#FFC66B', '#B79CFF', '#FF9DC0', '#5FD6C8'];

/**
 * Helper to get ISO week key (e.g. "2026-W44") and bounds (Monday to Sunday)
 */
function getWeekBounds(weekStr?: string): {
  weekKey: string;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
} {
  let target = new Date();
  if (weekStr && /^\d{4}-W\d{2}$/i.test(weekStr)) {
    const [yearPart, weekPart] = weekStr.toUpperCase().split('-W');
    const y = parseInt(yearPart, 10);
    const w = parseInt(weekPart, 10);
    // Simple 4th Jan anchor for ISO week
    const simple = new Date(Date.UTC(y, 0, 4));
    const dayOfWeek = simple.getUTCDay() || 7;
    const monday = new Date(simple.getTime() + ((w - 1) * 7 - (dayOfWeek - 1)) * 86400000);
    target = monday;
  }

  // Calculate Monday of target date
  const day = target.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(target);
  monday.setDate(target.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  // Previous week
  const prevMonday = new Date(monday);
  prevMonday.setDate(monday.getDate() - 7);

  const prevSunday = new Date(monday);
  prevSunday.setMilliseconds(-1);

  // Determine weekKey
  const d = new Date(Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weekKey = `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  return {
    weekKey,
    start: monday,
    end: sunday,
    prevStart: prevMonday,
    prevEnd: prevSunday,
  };
}

/**
 * GET /api/reports/weekly
 * Returns computed metrics, diff with previous week, subject split, deterministic tips, and creates weekly notification.
 */
reportsRouter.get('/weekly', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const requestedWeek = typeof req.query.week === 'string' ? req.query.week : undefined;

  try {
    const { weekKey, start, end, prevStart, prevEnd } = getWeekBounds(requestedWeek);

    // Resolve student's active exam target and enrollment for exam-scoped metrics
    const { examType, examLabel, enrollmentId } = await getActiveExamDetailsForUser(userId);

    // 1. Current Week Focus Minutes & Sessions (Scoped to active exam / enrollment)
    const focusRes = await pool.query<{ day_str: string; focus_mins: number }>(
      `SELECT 
         to_char(started_at, 'YYYY-MM-DD') as day_str,
         COALESCE(SUM(COALESCE(seconds_focused, duration_seconds, actual_seconds, 0)), 0)::int / 60 as focus_mins
       FROM focus_sessions
       WHERE user_id = $1 
         AND started_at >= $2 
         AND started_at <= $3 
         AND (completed = true OR COALESCE(seconds_focused, duration_seconds, actual_seconds, 0) > 0)
         AND (
           enrollment_id = $4
           -- Legacy fallback: Pre-P7 focus sessions without enrollment_id are grouped under default JEE
           OR ($5 = 'JEE' AND enrollment_id IS NULL)
         )
       GROUP BY to_char(started_at, 'YYYY-MM-DD')`,
      [userId, start.toISOString(), end.toISOString(), enrollmentId, examType]
    );

    let studyMinutes = 0;
    const dayMinutesMap = new Map<string, number>();
    for (const r of focusRes.rows) {
      studyMinutes += r.focus_mins;
      dayMinutesMap.set(r.day_str, (dayMinutesMap.get(r.day_str) || 0) + r.focus_mins);
    }

    // Previous Week Focus Minutes (Scoped to active exam / enrollment)
    const prevFocusRes = await pool.query<{ total_mins: number }>(
      `SELECT COALESCE(SUM(COALESCE(seconds_focused, duration_seconds, actual_seconds, 0)), 0)::int / 60 as total_mins
       FROM focus_sessions
       WHERE user_id = $1 
         AND started_at >= $2 
         AND started_at <= $3 
         AND (completed = true OR COALESCE(seconds_focused, duration_seconds, actual_seconds, 0) > 0)
         AND (
           enrollment_id = $4
           -- Legacy fallback: Pre-P7 focus sessions without enrollment_id are grouped under default JEE
           OR ($5 = 'JEE' AND enrollment_id IS NULL)
         )`,
      [userId, prevStart.toISOString(), prevEnd.toISOString(), enrollmentId, examType]
    );
    const prevStudyMinutes = prevFocusRes.rows[0]?.total_mins || 0;

    // 2. Current Week Study Events (scoped to active exam)
    const eventsRes = await pool.query<{
      day_str: string;
      type: string;
      subject_id: string | null;
      payload: any;
      cnt: number;
    }>(
      `SELECT 
         to_char(occurred_at, 'YYYY-MM-DD') as day_str,
         type,
         subject_id,
         payload,
         count(*)::int as cnt
       FROM study_events
       WHERE user_id = $1 
         AND occurred_at >= $2 
         AND occurred_at <= $3
         AND (LOWER(exam_type) = LOWER($4) OR (exam_type IS NULL AND LOWER($4) = 'jee'))
       GROUP BY to_char(occurred_at, 'YYYY-MM-DD'), type, subject_id, payload`,
      [userId, start.toISOString(), end.toISOString(), examType]
    );

    let questionsAnswered = 0;
    let questionsCorrect = 0;
    let flashcardsReviewed = 0;
    let mistakesFixed = 0;
    const activeDates = new Set<string>();

    for (const r of eventsRes.rows) {
      activeDates.add(r.day_str);
      if (r.type === 'quiz_answered') {
        questionsAnswered += r.cnt;
        if (r.payload?.correct) {
          questionsCorrect += r.cnt;
        }
      } else if (r.type === 'flashcard_reviewed' || r.type === 'recall_reviewed') {
        flashcardsReviewed += r.cnt;
      } else if (r.type === 'mistake_resolved') {
        mistakesFixed += r.cnt;
      }
    }

    for (const day of dayMinutesMap.keys()) {
      activeDates.add(day);
    }

    const accuracyPercent =
      questionsAnswered > 0 ? Math.round((questionsCorrect / questionsAnswered) * 100) : 0;

    // Previous week questions answered (scoped to active exam)
    const prevEventsRes = await pool.query<{ cnt: number }>(
      `SELECT count(*)::int as cnt
       FROM study_events
       WHERE user_id = $1 
         AND occurred_at >= $2 
         AND occurred_at <= $3 
         AND type = 'quiz_answered'
         AND (LOWER(exam_type) = LOWER($4) OR (exam_type IS NULL AND LOWER($4) = 'jee'))`,
      [userId, prevStart.toISOString(), prevEnd.toISOString(), examType]
    );
    const prevQuestionsAnswered = prevEventsRes.rows[0]?.cnt || 0;

    // 3. Mistakes Added this week (scoped to active exam)
    const mistakesAddedRes = await pool.query<{ cnt: number }>(
      `SELECT count(*)::int as cnt 
       FROM mistakes
       WHERE user_id = $1 
         AND created_at >= $2 
         AND created_at <= $3
         AND (LOWER(exam_type) = LOWER($4) OR (exam_type IS NULL AND LOWER($4) = 'jee'))`,
      [userId, start.toISOString(), end.toISOString(), examType]
    );
    const mistakesAdded = mistakesAddedRes.rows[0]?.cnt || 0;

    // Previous week mistakes added (scoped to active exam)
    const prevMistakesAddedRes = await pool.query<{ cnt: number }>(
      `SELECT count(*)::int as cnt 
       FROM mistakes
       WHERE user_id = $1 
         AND created_at >= $2 
         AND created_at <= $3
         AND (LOWER(exam_type) = LOWER($4) OR (exam_type IS NULL AND LOWER($4) = 'jee'))`,
      [userId, prevStart.toISOString(), prevEnd.toISOString(), examType]
    );
    const prevMistakesAdded = prevMistakesAddedRes.rows[0]?.cnt || 0;

    // 4. Best Study Day
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    let bestDay = { date: '', day_name: 'None', minutes: 0 };
    for (const [dStr, mins] of dayMinutesMap.entries()) {
      if (mins > bestDay.minutes) {
        const dObj = new Date(dStr + 'T12:00:00Z');
        bestDay = {
          date: dStr,
          day_name: dayNames[dObj.getUTCDay()],
          minutes: mins,
        };
      }
    }

    // 5. Subject Split (scoped to active exam from study_events)
    const subjRes = await pool.query<{
      subject_id: string;
      subject_name: string;
      events_count: number;
    }>(
      `SELECT 
         COALESCE(e.subject_id::text, 'general') as subject_id,
         COALESCE(n.name, s.name, 'General Study') as subject_name,
         count(e.id)::int as events_count
       FROM study_events e
       LEFT JOIN user_nodes n ON e.subject_id = n.id
       LEFT JOIN catalog_subject s ON (n.catalog_id = s.id OR e.subject_id::text = s.id)
       WHERE e.user_id = $1 
         AND e.occurred_at >= $2 
         AND e.occurred_at <= $3
         AND (LOWER(e.exam_type) = LOWER($4) OR (e.exam_type IS NULL AND LOWER($4) = 'jee'))
       GROUP BY COALESCE(e.subject_id::text, 'general'), COALESCE(n.name, s.name, 'General Study')`,
      [userId, start.toISOString(), end.toISOString(), examType]
    );

    let totalSubjEvents = subjRes.rows.reduce((sum, r) => sum + r.events_count, 0);
    const subjectSplit = subjRes.rows.map((r, i) => ({
      subject_id: r.subject_id,
      name: r.subject_name,
      count: r.events_count,
      percent: totalSubjEvents > 0 ? Math.round((r.events_count / totalSubjEvents) * 100) : 0,
      color: PALETTE[i % PALETTE.length],
    }));

    // 6. Previous Week Comparisons (Diffs)
    let studyTimeDiffPercent = 0;
    if (prevStudyMinutes > 0) {
      studyTimeDiffPercent = Math.round(((studyMinutes - prevStudyMinutes) / prevStudyMinutes) * 100);
    } else if (studyMinutes > 0) {
      studyTimeDiffPercent = 100;
    }

    const mistakesDiff = mistakesAdded - prevMistakesAdded;
    const questionsDiff = questionsAnswered - prevQuestionsAnswered;

    // Active streak
    const streakRes = await pool.query<{ cnt: number }>(
      `SELECT count(*)::int as cnt FROM streak_days WHERE user_id = $1 AND active = true`,
      [userId]
    );
    const currentStreak = streakRes.rows[0]?.cnt || 0;

    // Total open mistakes count
    const openMistakesRes = await pool.query<{ cnt: number }>(
      `SELECT count(*)::int as cnt FROM mistakes WHERE user_id = $1 AND status IN ('open', 'revising')`,
      [userId]
    );
    const totalOpenMistakes = openMistakesRes.rows[0]?.cnt || 0;

    // 8. Deterministic Tips (2 to 3 data-driven recommendations)
    const tips: string[] = [];
    if (totalOpenMistakes > 5 || mistakesAdded > 3) {
      tips.push('Focus on revising your open mistakes in the Mistake Notebook before starting new chapters.');
    }
    if (currentStreak < 3) {
      tips.push('Try a 15-minute focus session tomorrow to build and maintain your daily study streak.');
    }
    if (accuracyPercent >= 80 && questionsAnswered >= 5) {
      tips.push('Great quiz accuracy this week! Keep challenging yourself with quick recall reviews.');
    } else if (questionsAnswered > 0 && accuracyPercent < 60) {
      tips.push('Take time to review the explanations for missed quiz questions in your study packs.');
    }
    if (examType && tips.length < 3) {
      tips.push(`Review key ${examType} formulas and high-yield summary points before the end of the week.`);
    }
    if (tips.length < 2) {
      tips.push('Maintain consistent 25-minute focus intervals to maximize recall retention.');
    }

    // 9. Idempotent Notification for Weekly Report
    const notifRes = await pool.query(
      `SELECT id FROM notifications 
       WHERE user_id = $1 
         AND kind = 'weekly_report' 
         AND (payload->>'week_key') = $2`,
      [userId, weekKey]
    );
    if (notifRes.rows.length === 0) {
      await pool.query(
        `INSERT INTO notifications (user_id, kind, payload, channel, sent_at)
         VALUES ($1, 'weekly_report', $2, 'in_app', now())`,
        [
          userId,
          JSON.stringify({
            week_key: weekKey,
            title: 'Your weekly report is ready',
            message: `Review your study progress and recommendations for week ${weekKey}.`,
            link: `/reports/weekly?week=${weekKey}`,
          }),
        ]
      );
    }

    const report = {
      week_key: weekKey,
      start_date: start.toISOString().slice(0, 10),
      end_date: end.toISOString().slice(0, 10),
      study_minutes: studyMinutes,
      active_days: activeDates.size,
      quiz_questions: questionsAnswered,
      quiz_accuracy_pct: accuracyPercent,
      flashcards_reviewed: flashcardsReviewed,
      mistakes_added: mistakesAdded,
      mistakes_fixed: mistakesFixed,
      best_day: bestDay.day_name,
      best_day_minutes: bestDay.minutes,
      subjects: subjectSplit.map((s) => ({
        subject_id: s.subject_id,
        name: s.name,
        minutes: Math.round((s.percent / 100) * studyMinutes),
        color: s.color,
        pct: s.percent,
      })),
      range: {
        start: start.toISOString(),
        end: end.toISOString(),
      },
      metrics: {
        study_minutes: studyMinutes,
        active_days: activeDates.size,
        questions_answered: questionsAnswered,
        accuracy_percent: accuracyPercent,
        flashcards_reviewed: flashcardsReviewed,
        mistakes_added: mistakesAdded,
        mistakes_fixed: mistakesFixed,
        best_day: bestDay,
      },
      diff: {
        study_minutes_diff: Math.round((studyTimeDiffPercent / 100) * studyMinutes),
        active_days_diff: 0,
        quiz_accuracy_diff: 0,
        mistakes_fixed_diff: mistakesDiff,
        study_time_diff_percent: studyTimeDiffPercent,
        mistakes_diff: mistakesDiff,
        questions_diff: questionsDiff,
      },
      subject_split: subjectSplit,
      tips: tips.slice(0, 3),
      active_exam: examType,
      active_exam_label: examLabel,
    };

    // Cache in weekly_reports (idempotent upsert scoped to active exam)
    await pool.query(
      `INSERT INTO weekly_reports (user_id, week_key, report_data, generated_at, exam_type)
       VALUES ($1, $2, $3, now(), $4)
       ON CONFLICT (user_id, week_key, exam_type)
       DO UPDATE SET report_data = $3, generated_at = now()`,
      [userId, weekKey, JSON.stringify(report), examType]
    );

    res.json(report);
  } catch (err: any) {
    console.error('[ReportsRouter] Weekly report error:', err);
    res.status(500).json({ error: 'Failed to generate weekly report' });
  }
});

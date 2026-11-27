import { Router, Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { computeTodaysLoopStatuses } from '../lib/todaysLoop.js';
import {
  getUserEnrolledSubjects,
  getUserEnrolledChapters,
  getUserSyllabusTotals,
  getActiveUserEnrollment,
  getUserArchivedSubjects,
  getUserArchivedChapters,
  archiveUserSubject,
  restoreUserSubject,
  addCustomSubject,
  addCustomChapter,
  addCustomSection,
  addCustomSubtopic,
  updateUserNodeStatus,
  deleteUserCustomNode,
  updateUserNodeName,
  changeUserEnrollment,
  getCatalogImportReports,
  getStudyWorkspaceData,
  resyncFromSyllabus,
} from '../lib/syllabusQueries.js';
import { validateStudentEligibility } from '../lib/eligibility.js';
import { normalizeItemName, areNamesEqual, SECTIONS_ENABLED, getLocalDateString, STREAK_MIN_MINUTES } from '@smaran/shared';
import { getStudentStreakAndXp, getUserTimezone } from './planAndTimer.routes.js';
import { triggerFirstRevisionIfNeeded } from './revisions.routes.js';
import { getIstWeekBounds } from './leaderboard.routes.js';
import { getActiveExamForUser, getExamScopeSql } from '../services/examScope.service.js';

export const dashboardRouter = Router();

export async function getFocusSummaryForUser(userId: string, period: string = 'today', enrollmentId?: string) {
  let dateFilter = 'fs.started_at >= CURRENT_DATE';
  if (period === 'week') {
    dateFilter = "fs.started_at >= NOW() - INTERVAL '7 days'";
  } else if (period === 'month') {
    dateFilter = "fs.started_at >= NOW() - INTERVAL '30 days'";
  } else if (period === 'all') {
    dateFilter = '1=1';
  }

  let enrollmentFilter = '';
  const params: any[] = [userId];
  if (enrollmentId) {
    params.push(enrollmentId);
    enrollmentFilter = `AND fs.enrollment_id = $${params.length}`;
  }

  const queryText = `
    SELECT 
      COALESCE(s.name, cs.display_label, cs.name, sec.name, 'Subject') as subject_name,
      COALESCE(ch.name, cc.display_label, cc.name, 'Chapter') as chapter_name,
      SUM(COALESCE(fs.duration_seconds, fs.actual_seconds, 0)) as total_seconds
    FROM focus_sessions fs
    JOIN user_nodes ch ON (fs.chapter_id = ch.id OR fs.node_id = ch.id)
    LEFT JOIN catalog_chapter cc ON ch.catalog_id = cc.id
    LEFT JOIN user_nodes sec ON ch.parent_id = sec.id AND sec.level = 'section'
    LEFT JOIN user_nodes s ON (s.id = ch.parent_id OR s.id = sec.parent_id) AND s.level = 'subject'
    LEFT JOIN catalog_subject cs ON s.catalog_id = cs.id
    WHERE fs.user_id = $1
      AND fs.completed = true
      AND COALESCE(fs.duration_seconds, fs.actual_seconds, 0) >= 60
      ${enrollmentFilter}
      AND ${dateFilter}
    GROUP BY COALESCE(s.name, cs.display_label, cs.name, sec.name, 'Subject'), COALESCE(ch.name, cc.display_label, cc.name, 'Chapter')
    ORDER BY total_seconds DESC
  `;

  const result = await pool.query(queryText, params);
  const rows = result.rows.map((r) => {
    const totalSecs = parseInt(r.total_seconds, 10) || 0;
    const minutes = Math.floor(totalSecs / 60);
    let formattedDuration = `${minutes} min`;
    if (minutes >= 60) {
      const hrs = Math.floor(minutes / 60);
      const remMins = minutes % 60;
      formattedDuration = remMins > 0 ? `${hrs} hr ${remMins} min` : `${hrs} hr`;
    }
    return {
      subject: r.subject_name,
      chapter: r.chapter_name,
      minutes,
      formattedDuration,
    };
  });

  const topRows = rows.slice(0, 5);
  const moreCount = Math.max(0, rows.length - 5);

  return {
    period,
    rows: topRows,
    totalRows: rows.length,
    moreCount,
  };
}

// GET /api/dashboard/summary
// Returns all structured data required for Screen 7 Home Dashboard
dashboardRouter.get('/summary', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    // 1. Get user profile and exam details
    const userRes = await pool.query(
      `SELECT u.email, u.onboarded_at, p.first_name, p.last_name, p.exam_type, p.class_grade, p.target_exam_date, p.student_type, p.stream,
              p.avatar_type, p.avatar_value, p.avatar_bg,
              ce.display_label as active_exam_label, ce.name as active_exam_name,
              ue.student_type as active_student_type, ue.stream as active_stream
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
       LEFT JOIN catalog_exam ce ON ue.exam_id = ce.id
       WHERE u.id = $1`,
      [userId]
    );

    const userProfile = userRes.rows[0] || {};
    const firstName = userProfile.first_name || req.user?.first_name || req.user!.email.split('@')[0];
    const lastName = userProfile.last_name || req.user?.last_name || '';
    const fullName = [firstName, lastName].filter(Boolean).join(' ') || firstName;
    const examType = userProfile.exam_type || userProfile.active_exam_label || userProfile.active_exam_name || null;

    // Compute days to target exam
    let daysRemaining = 0;
    if (userProfile.target_exam_date) {
      const target = new Date(userProfile.target_exam_date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      target.setHours(0, 0, 0, 0);
      const diffMs = target.getTime() - today.getTime();
      daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    }

    // 2. Fetch user subjects through single query layer (dynamic catalog read, archived excluded)
    const enrolledSubjects = await getUserEnrolledSubjects(userId);
    const archivedSubjects = await getUserArchivedSubjects(userId);
    const archivedChapters = await getUserArchivedChapters(userId);

    // 3. Compute dynamic syllabus totals from the database at read time
    const totals = await getUserSyllabusTotals(userId);
    const isNewStudent = enrolledSubjects.length === 0 || totals.completedChapters === 0;

    // 4. Streak & XP and Timezone
    const activeEnr = await getActiveUserEnrollment(userId);
    const timeZone = await getUserTimezone(userId);
    const localToday = getLocalDateString(new Date(), timeZone);
    const streakInfo = await getStudentStreakAndXp(userId, activeEnr?.id, timeZone);
    const currentStreak = streakInfo.streak;
    const totalXp = streakInfo.totalXp;

    // 5. Spaced revision reminders driven by REAL chapter_revisions
    // Spec: "Home: 'Topics at risk of being forgotten' lists overdue revisions only. It stays empty (with the current friendly message) until a real revision is overdue. Overdue 5 se zyada ho to 5 sabse purane + 'Show all'."
    let dueTopics: Array<{
      id: string;
      name: string;
      subject: string;
      class_name?: string;
      last_studied_date?: string;
      scheduled_date?: string;
    }> = [];
    let overdueTopics: Array<{
      id: string;
      name: string;
      subject: string;
      class_name?: string;
      last_studied_date?: string;
      scheduled_date?: string;
    }> = [];
    let dueCount = 0;
    let totalOverdueCount = 0;

    try {
      if (activeEnr) {
        const revRes = await pool.query(
          `SELECT cr.id, cr.node_id, cr.scheduled_date::text as scheduled_date,
                  COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as topic_name,
                  COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
                  COALESCE(sub.name, cs.display_label, cs.name, 'Subject') as subject_name,
                  (
                    SELECT (fs.started_at AT TIME ZONE $3)::date::text
                    FROM focus_sessions fs
                    WHERE fs.user_id = cr.user_id AND (fs.node_id = cr.node_id OR fs.chapter_id = cr.node_id)
                    ORDER BY fs.started_at DESC
                    LIMIT 1
                  ) as last_studied_date
           FROM chapter_revisions cr
           JOIN user_nodes un ON cr.node_id = un.id
           LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
           LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
           LEFT JOIN catalog_class cls ON off.class_id = cls.id
           LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
           LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
           LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
           LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
           WHERE cr.user_id = $1
             AND cr.enrollment_id = $2
             AND cr.status = 'pending'
             AND un.deleted_at IS NULL
             AND un.status != 'archived'
           ORDER BY cr.scheduled_date ASC, cr.created_at ASC`,
          [userId, activeEnr.id, timeZone]
        );

        for (const r of revRes.rows) {
          if (r.scheduled_date === localToday) {
            dueCount++;
            dueTopics.push({
              id: r.id,
              name: r.topic_name,
              subject: r.subject_name,
              class_name: r.class_name,
              last_studied_date: r.last_studied_date,
              scheduled_date: r.scheduled_date,
            });
          } else if (r.scheduled_date < localToday) {
            dueCount++;
            totalOverdueCount++;
            overdueTopics.push({
              id: r.id,
              name: r.topic_name,
              subject: r.subject_name,
              class_name: r.class_name,
              last_studied_date: r.last_studied_date,
              scheduled_date: r.scheduled_date,
            });
          }
        }
      }
    } catch (err) {
      console.warn('Error fetching revisions for dashboard:', err);
    }

    // 6. Enrolled chapters for Focus Timer and Today's Plan in strict serial order through single query layer
    const studentChapters = await getUserEnrolledChapters(userId);

    // 7. Focus Sessions Grouped Summary (Default period: today)
    let focusSummary = { period: 'today', rows: [] as any[], totalRows: 0, moreCount: 0 };
    try {
      focusSummary = await getFocusSummaryForUser(userId, 'today', activeEnr?.id);
    } catch (err) {
      console.warn('Error fetching focus summary:', err);
    }

    // 8. Today's Plan items (from plan_items table, single source of truth)
    let plannedTopics: Array<{ id: string; name: string; subject: string; completed: boolean }> = [];
    try {
      const planRes = await pool.query(
        `SELECT pi.id, pi.node_id, pi.target_minutes,
                COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as chapter_name, 
                COALESCE(sub.name, cs.display_label, cs.name, 'Subject') as subject_name
         FROM plan_items pi
         JOIN user_nodes un ON pi.node_id = un.id
         LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
         LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
         LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
         LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
         WHERE pi.user_id = $1 
           AND (pi.enrollment_id = $3 OR $3 IS NULL)
           AND pi.plan_date = $2
           AND pi.deleted_at IS NULL
           AND un.status != 'archived'
           AND (sub.status IS NULL OR sub.status != 'archived')
         ORDER BY pi.sort_order ASC, pi.id ASC`,
        [userId, localToday, activeEnr?.id || null]
      );
      plannedTopics = planRes.rows.map((r) => ({
        id: r.id,
        name: r.chapter_name,
        subject: r.subject_name,
        completed: false,
      }));
      if (plannedTopics.length === 0) {
        const legacyPlanRes = await pool.query(
          `SELECT pi.id, pi.node_id, pi.planned_minutes as target_minutes,
                  COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as chapter_name,
                  COALESCE(sub.name, cs.display_label, cs.name, 'Subject') as subject_name,
                  pi.completed
           FROM planner_items pi
           JOIN planner_days pd ON pi.day_id = pd.id
           JOIN user_nodes un ON pi.node_id = un.id
           LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
           LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
           LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
           LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
           WHERE pd.user_id = $1
             AND pd.plan_date = $2::date
             AND un.deleted_at IS NULL
             AND un.status != 'archived'
           ORDER BY pi.sort_order ASC, pi.id ASC`,
          [userId, localToday]
        );
        for (const r of legacyPlanRes.rows) {
          plannedTopics.push({
            id: r.id,
            name: r.chapter_name,
            subject: r.subject_name,
            completed: r.completed || false,
          });
        }
      }
    } catch (err) {
      console.warn('Error fetching planner items:', err);
    }

    // 9. Real progress today for Today's Loop
    // Plan: Done when >= 1 plan item today
    // Study: Done when >= 15 focus minutes total today
    // Revise: Done when all due revisions are done (or auto-skipped if none due)
    // Quiz: Hidden
    let hasPlannedTopicToday = plannedTopics.length > 0;
    let hasCompletedStudyToday = false;
    let hasCompletedRevisionToday = dueTopics.length === 0;
    let hasCompletedQuizToday = false;

    try {
      const studySecRes = await pool.query(
        `SELECT COALESCE(SUM(COALESCE(seconds_focused, actual_seconds, duration_seconds, 0)), 0) as total_sec
         FROM focus_sessions
         WHERE user_id = $1 AND (enrollment_id = $2 OR enrollment_id IS NULL OR $2 IS NULL) AND (started_at AT TIME ZONE $3)::date = $4::date`,
        [userId, activeEnr?.id || null, timeZone, localToday]
      );
      const totalStudySec = parseInt(studySecRes.rows[0]?.total_sec || '0', 10);
      hasCompletedStudyToday = totalStudySec >= STREAK_MIN_MINUTES * 60;
    } catch {}

    try {
      const quizRes = await pool.query(
        `SELECT COUNT(*) as count FROM quiz_sessions WHERE user_id = $1 AND (quiz_date = $2::date OR (created_at AT TIME ZONE $3)::date = $2::date)`,
        [userId, localToday, timeZone]
      );
      hasCompletedQuizToday = parseInt(quizRes.rows[0]?.count || '0', 10) > 0;
    } catch {}

    const todaysLoop = computeTodaysLoopStatuses({
      hasPlannedTopicToday,
      hasCompletedStudyToday,
      hasCompletedRevisionToday,
      hasCompletedQuizToday,
    });

    // P6: Mistakes to fix and Recall due counts (scoped to active exam target)
    const activeExam = await getActiveExamForUser(userId);
    const mistakesCountRes = await pool.query(
      `SELECT COUNT(*)::int as count FROM mistakes WHERE user_id = $1 AND status IN ('open', 'revising') AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );
    const mistakesToFix = mistakesCountRes.rows[0]?.count || 0;

    const recallDueRes = await pool.query(
      `SELECT COUNT(*)::int as count FROM recall_state WHERE user_id = $1 AND due_at <= now() AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );
    const recallDue = recallDueRes.rows[0]?.count || 0;

    // P7: Weekly points and Leaderboard Rank for Home card
    const { start: weekStart, end: weekEnd } = getIstWeekBounds();
    const rankRes = await pool.query(
      `WITH user_weekly_points AS (
         SELECT u.id as user_id, COALESCE(SUM(COALESCE(x.xp_amount, x.points, 0)), 0)::int as points,
                COUNT(DISTINCT (x.created_at AT TIME ZONE 'Asia/Kolkata')::date)::int as active_days,
                MIN(x.created_at) as first_point_time
         FROM users u
         LEFT JOIN xp_events x ON x.user_id = u.id AND x.created_at >= $1 AND x.created_at <= $2
         WHERE u.email IS NULL OR lower(u.email) NOT LIKE '%cramjee%'
         GROUP BY u.id
       ),
       ranked AS (
         SELECT user_id, points,
                ROW_NUMBER() OVER (ORDER BY points DESC, active_days DESC, first_point_time ASC NULLS LAST, user_id ASC) as rank
         FROM user_weekly_points
       )
       SELECT rank, points FROM ranked WHERE user_id = $3`,
      [weekStart.toISOString(), weekEnd.toISOString(), userId]
    );
    const leaderboardRank = rankRes.rows[0]?.points > 0 ? parseInt(rankRes.rows[0].rank, 10) : null;
    const weeklyPoints = rankRes.rows[0] ? parseInt(rankRes.rows[0].points, 10) : 0;

    res.status(200).json({
      mistakes_to_fix: mistakesToFix,
      recall_due: recallDue,
      leaderboard_rank: leaderboardRank,
      weekly_points: weeklyPoints,
      greeting: {
        studentName: firstName,
        firstName,
        lastName,
        fullName,
        avatarType: userProfile.avatar_type || null,
        avatarValue: userProfile.avatar_value || null,
        avatarBg: userProfile.avatar_bg || null,
        examType: examType || null,
        studentType: userProfile.student_type || userProfile.active_student_type || null,
        stream: userProfile.stream || userProfile.active_stream || null,
        classGrade: userProfile.class_grade || null,
        targetExamDate: userProfile.target_exam_date || null,
        daysRemaining,
      },
      userProfile: {
        student_type: userProfile.student_type || userProfile.active_student_type || null,
        stream: userProfile.stream || userProfile.active_stream || null,
        class_grade: userProfile.class_grade || null,
        exam_type: examType || null,
        avatar_type: userProfile.avatar_type || null,
        avatar_value: userProfile.avatar_value || null,
        avatar_bg: userProfile.avatar_bg || null,
      },
      user: {
        id: userId,
        email: userProfile.email || req.user!.email,
        firstName,
        lastName,
        fullName,
        avatar_type: userProfile.avatar_type || null,
        avatar_value: userProfile.avatar_value || null,
        avatar_bg: userProfile.avatar_bg || null,
      },
      signals: {
        streakDays: currentStreak,
        bestStreakDays: streakInfo.bestStreak,
        totalXp,
        level: Math.floor(totalXp / 100) + 1,
        totalChapters: totals.totalChapters,
        completedChapters: totals.completedChapters,
        syllabusCoveredPercent: totals.syllabusCoveredPercent,
      },
      revisionReminder: {
        dueCount,
        topics: overdueTopics,
        dueToday: dueTopics,
        totalOverdueCount,
        hasMoreOverdue: totalOverdueCount > 5,
      },
      subjects: enrolledSubjects,
      archivedSubjects,
      archivedChapters,
      chapters: studentChapters.map((c) => ({
        id: c.id,
        name: c.name,
        subject: c.subjectName,
        section: c.sectionName,
        class: c.className,
        classId: c.classId,
        className: c.className,
        classSortOrder: c.classSortOrder,
        catalogId: c.catalogId,
        status: c.status,
        isCustom: c.isCustom,
      })),
      focusSessions: focusSummary.rows,
      focusSummary,
      plannedTopics,
      newStudent: isNewStudent,
      todaysLoop,
    });
  } catch (err: any) {
    console.error('Error fetching dashboard summary:', err);
    res.status(500).json({ error: 'Failed to fetch dashboard summary' });
  }
});

// GET /api/dashboard/study
// Returns all structured data required for Screen 8 Study > Subjects
dashboardRouter.get('/study', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const subjectId = (req.query.subjectId as string) || (req.query.subject as string) || undefined;
    const studyData = await getStudyWorkspaceData(userId, subjectId);
    res.status(200).json(studyData);
  } catch (err: any) {
    console.error('Error fetching study workspace data:', err);
    res.status(500).json({ error: 'Failed to fetch study workspace data' });
  }
});

// POST /api/dashboard/study/resync
// Re-syncs missing catalog chapters for active enrollment without touching edits or archived items
dashboardRouter.post('/study/resync', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }
    const reqEnrId = req.body?.enrollmentId || req.body?.enrollment_id;
    if (reqEnrId && reqEnrId !== activeEnr.id) {
      res.status(403).json({ error: 'Forbidden: Enrollment ID does not match active enrollment' });
      return;
    }
    const { addedCount } = await resyncFromSyllabus(userId);
    res.status(200).json({
      success: true,
      addedCount,
      message: `Re-synced from syllabus. ${addedCount} missing chapter${addedCount === 1 ? '' : 's'} added.`,
    });
  } catch (err: any) {
    console.error('Error re-syncing from syllabus:', err);
    if (err.message === 'No active enrollment found') {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }
    res.status(500).json({ error: 'Failed to re-sync from syllabus' });
  }
});

// POST /api/dashboard/focus-sessions
// Saves a completed focus session to the database with validation
dashboardRouter.post('/focus-sessions', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { nodeId, chapterId, mode, durationSeconds, actualSeconds, plannedSeconds } = req.body;

    const targetChapterId = chapterId || nodeId;
    if (!targetChapterId) {
      res.status(400).json({ error: 'chapterId is required' });
      return;
    }

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }

    // Validate that the chapter exists, belongs to user, and belongs to active enrollment
    const nodeRes = await pool.query(
      `SELECT ch.id as chapter_id,
              ch.level,
              ch.catalog_id,
              ch.is_custom,
              ch.enrollment_id,
              ch.status,
              ch.deleted_at,
              COALESCE(ch.name, cc.display_label, cc.name, 'Chapter') as chapter_name,
              COALESCE(s.id, sec.id) as subject_id,
              COALESCE(s.name, cs.display_label, cs.name, sec.name, 'Subject') as subject_name,
              cc.offering_id
       FROM user_nodes ch
       LEFT JOIN catalog_chapter cc ON ch.catalog_id = cc.id
       LEFT JOIN user_nodes sec ON ch.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes s ON (s.id = ch.parent_id OR s.id = sec.parent_id) AND s.level = 'subject'
       LEFT JOIN catalog_subject cs ON s.catalog_id = cs.id
       WHERE ch.id = $1 AND ch.user_id = $2`,
      [targetChapterId, userId]
    );

    if (nodeRes.rows.length === 0 || nodeRes.rows[0].deleted_at !== null) {
      res.status(404).json({ error: 'Chapter not found', code: 'NOT_FOUND' });
      return;
    }

    const chapterNode = nodeRes.rows[0];

    if (chapterNode.level !== 'chapter') {
      res.status(400).json({ error: 'Focus session target must be a chapter', code: 'INVALID_NODE_LEVEL' });
      return;
    }

    if (chapterNode.status === 'archived') {
      res.status(403).json({ error: 'Chapter is archived and does not belong to active enrollment', code: 'FORBIDDEN' });
      return;
    }

    if (chapterNode.catalog_id === null || chapterNode.is_custom) {
      if (!chapterNode.enrollment_id || chapterNode.enrollment_id !== activeEnr.id) {
        res.status(403).json({ error: 'Chapter belongs to a different enrollment', code: 'FORBIDDEN' });
        return;
      }
    } else {
      const offRes = await pool.query(
        `SELECT id FROM catalog_offering 
         WHERE id = $1 AND exam_id = $2 
           AND ($3::text IS NULL OR stage_id = $3) 
           AND ($4::text IS NULL OR stream_id = $4) 
           AND ($5::text[] IS NULL OR class_id = ANY($5)) 
           AND status = 'active' LIMIT 1`,
        [chapterNode.offering_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
      );
      if (offRes.rows.length === 0) {
        res.status(403).json({ error: 'Chapter belongs to a different exam enrollment', code: 'FORBIDDEN' });
        return;
      }
    }

    const { subject_id, chapter_name, subject_name } = chapterNode;

    // Duration validation: sensible duration 0 to 86400 seconds
    const duration = parseInt(durationSeconds ?? actualSeconds ?? 0, 10);
    if (isNaN(duration) || duration < 0 || duration > 86400) {
      res.status(400).json({ error: 'Sensible duration is required (0 to 86400 seconds)' });
      return;
    }

    const isCompleted = duration >= 60;
    const sessionMode = ['pomodoro', 'countdown', 'stopwatch'].includes(mode) ? mode : 'pomodoro';
    const planned = parseInt(plannedSeconds || 1500, 10) || 1500;

    const now = new Date();
    const startedAt = new Date(now.getTime() - duration * 1000);

    const insertRes = await pool.query(
      `INSERT INTO focus_sessions (
         user_id, node_id, subject_id, chapter_id, mode,
         planned_seconds, actual_seconds, duration_seconds,
         started_at, ended_at, completed
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, started_at, ended_at, duration_seconds, completed`,
      [
        userId,
        targetChapterId,
        subject_id || null,
        targetChapterId,
        sessionMode,
        planned,
        duration,
        duration,
        startedAt,
        now,
        isCompleted,
      ]
    );

    res.status(201).json({
      success: true,
      session: {
        id: insertRes.rows[0].id,
        subject: subject_name,
        chapter: chapter_name,
        durationMinutes: Math.round(duration / 60),
        durationSeconds: duration,
        completed: isCompleted,
      },
    });
  } catch (err: any) {
    console.error('Error saving focus session:', err);
    res.status(500).json({ error: 'Failed to save focus session' });
  }
});

// GET /api/dashboard/focus-summary
dashboardRouter.get('/focus-summary', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const period = (req.query.period as string) || 'today';
    const activeEnr = await getActiveUserEnrollment(userId);
    const summary = await getFocusSummaryForUser(userId, period, activeEnr?.id);
    res.status(200).json(summary);
  } catch (err: any) {
    console.error('Error fetching focus summary:', err);
    res.status(500).json({ error: 'Failed to fetch focus summary' });
  }
});

// GET /api/dashboard/focus-sessions/summary
dashboardRouter.get('/focus-sessions/summary', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const period = (req.query.period as string) || 'today';
    const activeEnr = await getActiveUserEnrollment(userId);
    const summary = await getFocusSummaryForUser(userId, period, activeEnr?.id);
    res.status(200).json(summary);
  } catch (err: any) {
    console.error('Error fetching focus sessions summary:', err);
    res.status(500).json({ error: 'Failed to fetch focus sessions summary' });
  }
});

// POST /api/dashboard/subjects/:id/archive
// Archive subject: removes from active totals, but keeps progress & session history intact
dashboardRouter.post('/subjects/:id/archive', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const subjectId = req.params.id;
    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }
    const nodeRes = await pool.query<{ id: string; catalog_id: string | null; enrollment_id: string | null }>(
      `SELECT id, catalog_id, enrollment_id FROM user_nodes WHERE id = $1 AND user_id = $2 AND level = 'subject' AND deleted_at IS NULL`,
      [subjectId, userId]
    );
    if (nodeRes.rows.length === 0) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    const node = nodeRes.rows[0];
    if (node.catalog_id === null) {
      if (node.enrollment_id !== activeEnr.id) {
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    } else {
      const offRes = await pool.query(
        `SELECT id FROM catalog_offering WHERE subject_id = $1 AND exam_id = $2 AND ($3::text IS NULL OR stage_id = $3) AND ($4::text IS NULL OR stream_id = $4) AND ($5::text[] IS NULL OR class_id = ANY($5)) AND status = 'active' LIMIT 1`,
        [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
      );
      if (offRes.rows.length === 0) {
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    }

    await archiveUserSubject(userId, subjectId);
    res.status(200).json({ success: true, message: 'Subject archived successfully' });
  } catch (err: any) {
    console.error('Error archiving subject:', err);
    res.status(500).json({ error: 'Failed to archive subject' });
  }
});

// POST /api/dashboard/subjects/:id/restore
// Restore archived subject: brings back subject and all its chapters with existing progress
dashboardRouter.post('/subjects/:id/restore', requireAuth, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    const subjectId = req.params.id;
    const activeEnr = await getActiveUserEnrollment(userId, client);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }

    await client.query('BEGIN');

    const nodeRes = await client.query<{
      id: string;
      catalog_id: string | null;
      enrollment_id: string | null;
      status: string;
      name: string | null;
    }>(
      `SELECT id, catalog_id, enrollment_id, status, name
       FROM user_nodes
       WHERE id = $1 AND user_id = $2 AND level = 'subject' AND deleted_at IS NULL
       FOR UPDATE`,
      [subjectId, userId]
    );

    if (nodeRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    const node = nodeRes.rows[0];
    let resolvedSubjectName = node.name || '';
    if (node.catalog_id) {
      const catSubRes = await client.query<{ name: string; display_label: string | null }>(
        `SELECT name, display_label FROM catalog_subject WHERE id = $1`,
        [node.catalog_id]
      );
      if (catSubRes.rows.length > 0) {
        resolvedSubjectName = catSubRes.rows[0].display_label || catSubRes.rows[0].name || resolvedSubjectName;
      }
    }

    if (node.catalog_id === null) {
      if (node.enrollment_id !== activeEnr.id) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    } else {
      const offRes = await client.query(
        `SELECT id FROM catalog_offering WHERE subject_id = $1 AND exam_id = $2 AND ($3::text IS NULL OR stage_id = $3) AND ($4::text IS NULL OR stream_id = $4) AND ($5::text[] IS NULL OR class_id = ANY($5)) AND status = 'active' LIMIT 1`,
        [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
      );
      if (offRes.rows.length === 0) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    }

    if (node.status !== 'archived') {
      await client.query('ROLLBACK');
      res.status(409).json({ error: 'Subject is already active', code: 'ALREADY_ACTIVE' });
      return;
    }

    // Collision check
    const restoreName = resolvedSubjectName;
    const activeSiblings = await client.query<{ id: string; name: string }>(
      `SELECT un.id, COALESCE(un.name, cs.name, cs.display_label) as name
       FROM user_nodes un
       LEFT JOIN catalog_subject cs ON un.catalog_id = cs.id
       WHERE un.user_id = $1 
         AND un.level = 'subject'
         AND un.deleted_at IS NULL
         AND un.status != 'archived'
         AND un.id != $2`,
      [userId, subjectId]
    );
    const match = activeSiblings.rows.find((r) => areNamesEqual(r.name, restoreName));
    if (match) {
      await client.query('ROLLBACK');
      res.status(409).json({
        error: `Cannot restore: an active subject named "${match.name}" already exists.`,
        code: 'DUPLICATE_SUBJECT_COLLISION',
      });
      return;
    }

    await restoreUserSubject(userId, subjectId, client);
    await client.query('COMMIT');
    res.status(200).json({ success: true, message: 'Subject restored successfully' });
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error restoring subject:', err);
    res.status(500).json({ error: 'Failed to restore subject' });
  } finally {
    client.release();
  }
});

// POST /api/dashboard/nodes/:id/archive
dashboardRouter.post('/nodes/:id/archive', requireAuth, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    const nodeId = req.params.id;
    const activeEnr = await getActiveUserEnrollment(userId, client);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }

    await client.query('BEGIN');

    const nodeRes = await client.query<{
      id: string;
      level: string;
      catalog_id: string | null;
      enrollment_id: string | null;
      status: string;
      is_custom: boolean;
    }>(
      `SELECT id, level, catalog_id, enrollment_id, status, is_custom 
       FROM user_nodes 
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL 
       FOR UPDATE`,
      [nodeId, userId]
    );

    if (nodeRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Node not found' });
      return;
    }
    const node = nodeRes.rows[0];

    // Reject archiving custom chapters (custom items are deleted, never archived)
    if (node.level === 'chapter' && (node.catalog_id === null || node.is_custom)) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Only official catalog chapters can be archived', code: 'CANNOT_ARCHIVE_CUSTOM_ITEM' });
      return;
    }

    if (node.catalog_id === null) {
      if (node.enrollment_id !== activeEnr.id) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
        return;
      }
    } else {
      if (node.level === 'subject') {
        const offRes = await client.query(
          `SELECT id FROM catalog_offering WHERE subject_id = $1 AND exam_id = $2 AND ($3::text IS NULL OR stage_id = $3) AND ($4::text IS NULL OR stream_id = $4) AND ($5::text[] IS NULL OR class_id = ANY($5)) AND status = 'active' LIMIT 1`,
          [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
        );
        if (offRes.rows.length === 0) {
          await client.query('ROLLBACK');
          res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
          return;
        }
      } else if (node.level === 'chapter') {
        const offRes = await client.query(
          `SELECT cc.id FROM catalog_chapter cc
           JOIN catalog_offering co ON cc.offering_id = co.id
           WHERE cc.id = $1 AND co.exam_id = $2 AND ($3::text IS NULL OR co.stage_id = $3) AND ($4::text IS NULL OR co.stream_id = $4) AND ($5::text[] IS NULL OR co.class_id = ANY($5)) AND co.status = 'active' LIMIT 1`,
          [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
        );
        if (offRes.rows.length === 0) {
          await client.query('ROLLBACK');
          res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
          return;
        }
      }
    }

    if (node.status === 'archived') {
      await client.query('ROLLBACK');
      res.status(409).json({ error: 'Item is already archived', code: 'ALREADY_ARCHIVED' });
      return;
    }

    if (node.level === 'subject') {
      await archiveUserSubject(userId, nodeId, client);
    } else {
      await client.query(
        `UPDATE user_nodes 
         SET source_note = CASE 
               WHEN status != 'archived' THEN 'prev_status:' || status 
               ELSE source_note 
             END,
             status = 'archived' 
         WHERE id = $1 AND user_id = $2`,
        [nodeId, userId]
      );
    }

    await client.query('COMMIT');
    res.status(200).json({ success: true, message: 'Node archived successfully' });
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error archiving node:', err);
    res.status(500).json({ error: 'Failed to archive node' });
  } finally {
    client.release();
  }
});

// POST /api/dashboard/nodes/:id/restore
dashboardRouter.post('/nodes/:id/restore', requireAuth, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    const nodeId = req.params.id;
    const activeEnr = await getActiveUserEnrollment(userId, client);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }

    await client.query('BEGIN');

    const nodeRes = await client.query<{
      id: string;
      level: string;
      catalog_id: string | null;
      enrollment_id: string | null;
      status: string;
      parent_id: string | null;
      source_note: string | null;
      name: string | null;
    }>(
      `SELECT id, level, catalog_id, enrollment_id, status, parent_id, source_note, name
       FROM user_nodes
       WHERE id = $1 AND user_id = $2 AND (deleted_at IS NULL OR status = 'archived')
       FOR UPDATE`,
      [nodeId, userId]
    );

    if (nodeRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Node not found' });
      return;
    }
    const node = nodeRes.rows[0];
    let resolvedNodeName = node.name || '';
    if (node.catalog_id) {
      if (node.level === 'chapter') {
        const catChapRes = await client.query<{ name: string; display_label: string | null }>(
          `SELECT name, display_label FROM catalog_chapter WHERE id = $1`,
          [node.catalog_id]
        );
        if (catChapRes.rows.length > 0) {
          resolvedNodeName = catChapRes.rows[0].display_label || catChapRes.rows[0].name || resolvedNodeName;
        }
      } else if (node.level === 'subject') {
        const catSubRes = await client.query<{ name: string; display_label: string | null }>(
          `SELECT name, display_label FROM catalog_subject WHERE id = $1`,
          [node.catalog_id]
        );
        if (catSubRes.rows.length > 0) {
          resolvedNodeName = catSubRes.rows[0].display_label || catSubRes.rows[0].name || resolvedNodeName;
        }
      }
    }

    if (node.catalog_id === null) {
      if (node.enrollment_id !== activeEnr.id) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
        return;
      }
    } else {
      if (node.level === 'subject') {
        const offRes = await client.query(
          `SELECT id FROM catalog_offering WHERE subject_id = $1 AND exam_id = $2 AND ($3::text IS NULL OR stage_id = $3) AND ($4::text IS NULL OR stream_id = $4) AND ($5::text[] IS NULL OR class_id = ANY($5)) AND status = 'active' LIMIT 1`,
          [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
        );
        if (offRes.rows.length === 0) {
          await client.query('ROLLBACK');
          res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
          return;
        }
      } else if (node.level === 'chapter') {
        const offRes = await client.query(
          `SELECT cc.id FROM catalog_chapter cc
           JOIN catalog_offering co ON cc.offering_id = co.id
           WHERE cc.id = $1 AND co.exam_id = $2 AND ($3::text IS NULL OR co.stage_id = $3) AND ($4::text IS NULL OR co.stream_id = $4) AND ($5::text[] IS NULL OR co.class_id = ANY($5)) AND co.status = 'active' LIMIT 1`,
          [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
        );
        if (offRes.rows.length === 0) {
          await client.query('ROLLBACK');
          res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
          return;
        }
      }
    }

    if (node.status !== 'archived') {
      await client.query('ROLLBACK');
      res.status(409).json({ error: 'Item is already active', code: 'ALREADY_ACTIVE' });
      return;
    }

    // Name collision check on restore (Rule 7, Test A5)
    if (node.level === 'chapter') {
      const restoreName = resolvedNodeName;
      const activeSiblings = await client.query<{ id: string; name: string }>(
        `SELECT un.id, COALESCE(un.name, cc.name, cc.display_label) as name
         FROM user_nodes un
         LEFT JOIN catalog_chapter cc ON un.catalog_id = cc.id
         WHERE un.user_id = $1 
           AND (un.parent_id = $2 OR un.parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2 AND level = 'section'))
           AND un.level = 'chapter'
           AND un.deleted_at IS NULL
           AND un.status != 'archived'
           AND un.id != $3`,
        [userId, node.parent_id, nodeId]
      );
      const match = activeSiblings.rows.find((r) => areNamesEqual(r.name, restoreName));
      if (match) {
        await client.query('ROLLBACK');
        res.status(409).json({
          error: `Cannot restore: an active chapter named "${match.name}" already exists.`,
          code: 'DUPLICATE_CHAPTER_COLLISION',
        });
        return;
      }
    } else if (node.level === 'subject') {
      const restoreName = node.name || '';
      const activeSiblings = await client.query<{ id: string; name: string }>(
        `SELECT un.id, COALESCE(un.name, cs.name, cs.display_label) as name
         FROM user_nodes un
         LEFT JOIN catalog_subject cs ON un.catalog_id = cs.id
         WHERE un.user_id = $1 
           AND un.level = 'subject'
           AND un.deleted_at IS NULL
           AND un.status != 'archived'
           AND un.id != $2`,
        [userId, nodeId]
      );
      const match = activeSiblings.rows.find((r) => areNamesEqual(r.name, restoreName));
      if (match) {
        await client.query('ROLLBACK');
        res.status(409).json({
          error: `Cannot restore: an active subject named "${match.name}" already exists.`,
          code: 'DUPLICATE_SUBJECT_COLLISION',
        });
        return;
      }
    }

    if (node.level === 'subject') {
      await restoreUserSubject(userId, nodeId, client);
    } else {
      await client.query(
        `UPDATE user_nodes 
         SET status = CASE 
               WHEN source_note LIKE 'prev_status:done%' THEN 'done'
               WHEN source_note LIKE 'prev_status:in_progress%' THEN 'in_progress'
               ELSE 'untouched'
             END,
             deleted_at = NULL,
             source_note = CASE 
               WHEN source_note LIKE 'prev_status:%' THEN NULL 
               ELSE source_note 
             END,
             status_changed_at = now()
         WHERE id = $1 AND user_id = $2`,
        [nodeId, userId]
      );
    }

    await client.query('COMMIT');
    res.status(200).json({ success: true, message: 'Node restored successfully' });
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error restoring node:', err);
    res.status(500).json({ error: 'Failed to restore node' });
  } finally {
    client.release();
  }
});

// POST /api/dashboard/subjects/custom
// Add custom subject: creates user-owned subject with is_custom = true, catalog_id = NULL
dashboardRouter.post('/subjects/custom', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { name, color } = req.body;
    if (!name || typeof name !== 'string' || !normalizeItemName(name)) {
      res.status(400).json({ error: 'Subject name is required' });
      return;
    }
    const cleanName = name.trim().replace(/\s+/g, ' ');

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }
    const reqEnrId = req.body?.enrollmentId || req.body?.enrollment_id;
    if (reqEnrId && reqEnrId !== activeEnr.id) {
      res.status(403).json({ error: 'Forbidden: Enrollment ID does not match active enrollment' });
      return;
    }

    // 1. Fetch user's existing subjects for THIS active enrollment (both custom and catalog-linked, active and archived)
    const existing = await pool.query<{ id: string; name: string; status: string; is_custom: boolean; catalog_id: string | null; enrollment_id: string | null }>(`
      SELECT un.id, COALESCE(un.name, cs.display_label, cs.name) as name, un.status, un.is_custom, un.catalog_id, un.enrollment_id
      FROM user_nodes un
      LEFT JOIN catalog_subject cs ON un.catalog_id = cs.id
      WHERE un.user_id = $1 
        AND un.level = 'subject' 
        AND un.deleted_at IS NULL
        AND (
          (un.catalog_id IS NOT NULL AND un.catalog_id IN (
            SELECT DISTINCT co.subject_id FROM catalog_offering co 
            WHERE co.exam_id = $2
              AND ($3::text IS NULL OR co.stage_id = $3)
              AND ($4::text IS NULL OR co.stream_id = $4)
              AND ($5::text[] IS NULL OR co.class_id = ANY($5))
              AND co.status = 'active'
          ))
          OR (un.catalog_id IS NULL AND un.enrollment_id = $6)
        )
    `, [
      userId,
      activeEnr.exam_id,
      activeEnr.stage_id || null,
      activeEnr.stream_id || null,
      activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
      activeEnr.id,
    ]);

    const activeSubjects = existing.rows.filter(r => r.status !== 'archived');
    const archivedSubjects = existing.rows.filter(r => r.status === 'archived');

    // Check active subjects
    const activeMatch = activeSubjects.find(r => areNamesEqual(r.name, cleanName));
    if (activeMatch) {
      res.status(409).json({
        error: `${activeMatch.name} is already added`,
        code: 'DUPLICATE_SUBJECT',
      });
      return;
    }

    // Check archived subjects
    const archivedMatch = archivedSubjects.find(r => areNamesEqual(r.name, cleanName));
    if (archivedMatch) {
      const storedName = archivedMatch.name;
      const sentenceName = storedName.charAt(0).toUpperCase() + storedName.slice(1);
      res.status(409).json({
        error: `${sentenceName} is archived. Restore it?`,
        code: 'DUPLICATE_SUBJECT_ARCHIVED',
        archivedId: archivedMatch.id,
        storedName: storedName,
      });
      return;
    }

    const created = await addCustomSubject(userId, cleanName, color, activeEnr.id);
    res.status(201).json({ success: true, subject: created });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({
        error: 'Subject is already added',
        code: 'DUPLICATE_SUBJECT',
      });
      return;
    }
    console.error('Error adding custom subject:', err);
    res.status(500).json({ error: 'Failed to add custom subject' });
  }
});

// POST /api/dashboard/sections/custom
// Add custom section: creates user-owned section under a subject with is_custom = true, catalog_id = NULL
dashboardRouter.post('/sections/custom', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!SECTIONS_ENABLED) {
      res.status(404).json({ error: 'Sections feature is disabled', code: 'SECTIONS_DISABLED' });
      return;
    }
    const userId = req.user!.id;
    const { subjectId, name } = req.body;
    if (!subjectId || !name || typeof name !== 'string' || !normalizeItemName(name)) {
      res.status(400).json({ error: 'subjectId and name are required' });
      return;
    }
    const cleanName = name.trim().replace(/\s+/g, ' ');

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(403).json({ error: 'No active enrollment found' });
      return;
    }
    const reqEnrId = req.body?.enrollmentId || req.body?.enrollment_id;
    if (reqEnrId && reqEnrId !== activeEnr.id) {
      res.status(403).json({ error: 'Forbidden: Enrollment ID does not match active enrollment' });
      return;
    }

    // Verify parent subject
    const parentSub = await pool.query<{ id: string; level: string; catalog_id: string | null; enrollment_id: string | null }>(
      `SELECT id, level, catalog_id, enrollment_id FROM user_nodes WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [subjectId, userId]
    );
    if (parentSub.rows.length === 0) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    const pNode = parentSub.rows[0];
    if (pNode.level !== 'subject') {
      res.status(400).json({ error: 'Parent must be a subject', code: 'INVALID_PARENT_LEVEL' });
      return;
    }
    if (pNode.catalog_id === null) {
      if (pNode.enrollment_id !== activeEnr.id) {
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    } else {
      const offRes = await pool.query(
        `SELECT id FROM catalog_offering WHERE subject_id = $1 AND exam_id = $2 AND ($3::text IS NULL OR stage_id = $3) AND ($4::text IS NULL OR stream_id = $4) AND ($5::text[] IS NULL OR class_id = ANY($5)) AND status = 'active' LIMIT 1`,
        [pNode.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
      );
      if (offRes.rows.length === 0) {
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    }

    // Sibling duplicate check
    const existing = await pool.query<{ id: string; name: string }>(
      `SELECT id, name FROM user_nodes WHERE user_id = $1 AND parent_id = $2 AND level = 'section' AND deleted_at IS NULL AND enrollment_id = $3`,
      [userId, subjectId, activeEnr.id]
    );
    const match = existing.rows.find((r) => areNamesEqual(r.name, cleanName));
    if (match) {
      res.status(409).json({
        error: `${match.name} is already added`,
        code: 'DUPLICATE_SECTION',
      });
      return;
    }

    const created = await addCustomSection(userId, subjectId, cleanName, activeEnr.id);
    res.status(201).json({ success: true, section: created });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({
        error: 'Section is already added',
        code: 'DUPLICATE_SECTION',
      });
      return;
    }
    console.error('Error adding custom section:', err);
    res.status(500).json({ error: 'Failed to add custom section' });
  }
});

// POST /api/dashboard/subtopics/custom
// Add custom subtopic: creates user-owned subtopic under a chapter with is_custom = true, catalog_id = NULL
dashboardRouter.post('/subtopics/custom', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { chapterId, name } = req.body;
    if (!chapterId || !name || typeof name !== 'string' || !normalizeItemName(name)) {
      res.status(400).json({ error: 'chapterId and name are required' });
      return;
    }
    const cleanName = name.trim().replace(/\s+/g, ' ');

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(403).json({ error: 'No active enrollment found' });
      return;
    }
    const reqEnrId = req.body?.enrollmentId || req.body?.enrollment_id;
    if (reqEnrId && reqEnrId !== activeEnr.id) {
      res.status(403).json({ error: 'Forbidden: Enrollment ID does not match active enrollment' });
      return;
    }

    // Verify parent chapter
    const parentCh = await pool.query<{ id: string; level: string; catalog_id: string | null; enrollment_id: string | null }>(
      `SELECT id, level, catalog_id, enrollment_id FROM user_nodes WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [chapterId, userId]
    );
    if (parentCh.rows.length === 0) {
      res.status(404).json({ error: 'Chapter not found' });
      return;
    }
    const pNode = parentCh.rows[0];
    if (pNode.level !== 'chapter') {
      res.status(400).json({ error: 'Parent must be a chapter', code: 'INVALID_PARENT_LEVEL' });
      return;
    }
    if (pNode.catalog_id === null) {
      if (pNode.enrollment_id !== activeEnr.id) {
        res.status(403).json({ error: 'Forbidden: Chapter belongs to a different exam enrollment' });
        return;
      }
    } else {
      const offRes = await pool.query(
        `SELECT cc.id FROM catalog_chapter cc
         JOIN catalog_offering co ON cc.offering_id = co.id
         WHERE cc.id = $1 AND co.exam_id = $2 AND ($3::text IS NULL OR co.stage_id = $3) AND ($4::text IS NULL OR co.stream_id = $4) AND ($5::text[] IS NULL OR co.class_id = ANY($5)) AND co.status = 'active' LIMIT 1`,
        [pNode.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
      );
      if (offRes.rows.length === 0) {
        res.status(403).json({ error: 'Forbidden: Chapter belongs to a different exam enrollment' });
        return;
      }
    }

    // Sibling duplicate check
    const existing = await pool.query<{ id: string; name: string }>(
      `SELECT id, name FROM user_nodes WHERE user_id = $1 AND parent_id = $2 AND level = 'subtopic' AND deleted_at IS NULL AND enrollment_id = $3`,
      [userId, chapterId, activeEnr.id]
    );
    const match = existing.rows.find((r) => areNamesEqual(r.name, cleanName));
    if (match) {
      res.status(409).json({
        error: `${match.name} is already added`,
        code: 'DUPLICATE_SUBTOPIC',
      });
      return;
    }

    const result = await addCustomSubtopic(userId, chapterId, cleanName, activeEnr.id);
    res.status(201).json({
      success: true,
      subtopic: result.subtopic,
      chapterDemotedToInProgress: result.chapterDemotedToInProgress,
    });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({
        error: 'Subtopic is already added',
        code: 'DUPLICATE_SUBTOPIC',
      });
      return;
    }
    console.error('Error adding custom subtopic:', err);
    res.status(500).json({ error: 'Failed to add custom subtopic' });
  }
});

// POST /api/dashboard/chapters/custom
// Add custom chapter: creates user-owned chapter with is_custom = true, catalog_id = NULL
// Optionally accepts sectionId to place chapter inside a section
dashboardRouter.post('/chapters/custom', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const subjectId = req.body?.subjectId || req.body?.parent_id || req.body?.parentId;
    const sectionId = req.body?.sectionId || req.body?.section_id;
    const name = req.body?.name;
    if (!subjectId || !name || typeof name !== 'string' || !normalizeItemName(name)) {
      res.status(400).json({ error: 'subjectId and name are required' });
      return;
    }
    const cleanName = name.trim().replace(/\s+/g, ' ');

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }
    const reqEnrId = req.body?.enrollmentId || req.body?.enrollment_id;
    if (reqEnrId && reqEnrId !== activeEnr.id) {
      res.status(403).json({ error: 'Forbidden: Enrollment ID does not match active enrollment' });
      return;
    }

    // Verify parent subject belongs to active enrollment
    const parentSub = await pool.query<{ id: string; level: string; catalog_id: string | null; enrollment_id: string | null }>(
      `SELECT id, level, catalog_id, enrollment_id FROM user_nodes WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [subjectId, userId]
    );
    if (parentSub.rows.length === 0) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    const pNode = parentSub.rows[0];
    if (pNode.level !== 'subject') {
      res.status(400).json({ error: 'Parent must be a subject', code: 'INVALID_PARENT_LEVEL' });
      return;
    }
    if (pNode.catalog_id === null) {
      if (pNode.enrollment_id !== activeEnr.id) {
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    } else {
      const offRes = await pool.query(
        `SELECT id FROM catalog_offering WHERE subject_id = $1 AND exam_id = $2 AND ($3::text IS NULL OR stage_id = $3) AND ($4::text IS NULL OR stream_id = $4) AND ($5::text[] IS NULL OR class_id = ANY($5)) AND status = 'active' LIMIT 1`,
        [pNode.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
      );
      if (offRes.rows.length === 0) {
        res.status(403).json({ error: 'Forbidden: Subject belongs to a different exam enrollment' });
        return;
      }
    }

    // If sectionId is provided, verify it belongs to this subject and active enrollment (if sections enabled)
    let effectiveParentId = subjectId;
    if (SECTIONS_ENABLED && sectionId) {
      const secRes = await pool.query<{ id: string; level: string; parent_id: string | null; enrollment_id: string | null }>(
        `SELECT id, level, parent_id, enrollment_id FROM user_nodes WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [sectionId, userId]
      );
      if (secRes.rows.length === 0) {
        res.status(404).json({ error: 'Section not found' });
        return;
      }
      const secNode = secRes.rows[0];
      if (secNode.level !== 'section') {
        res.status(400).json({ error: 'sectionId must be a section', code: 'INVALID_PARENT_LEVEL' });
        return;
      }
      if (secNode.parent_id !== subjectId) {
        res.status(400).json({ error: 'Section does not belong to specified subject' });
        return;
      }
      if (secNode.enrollment_id !== activeEnr.id) {
        res.status(403).json({ error: 'Forbidden: Section belongs to a different exam enrollment' });
        return;
      }
      effectiveParentId = sectionId;
    }

    // Query official classes for parent subject in active enrollment
    let officialClasses: Array<{ id: string; name: string }> = [];
    if (pNode.catalog_id) {
      const clsRes = await pool.query<{ id: string; name: string }>(
        `SELECT DISTINCT cls.id, cls.name
         FROM catalog_offering co
         JOIN catalog_class cls ON co.class_id = cls.id
         WHERE co.exam_id = $1
           AND ($2::text IS NULL OR co.stage_id = $2)
           AND ($3::text IS NULL OR co.stream_id = $3)
           AND ($4::text[] IS NULL OR co.class_id = ANY($4))
           AND co.status = 'active'
           AND co.subject_id = $5
         ORDER BY cls.id`,
        [activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null, pNode.catalog_id]
      );
      officialClasses = clsRes.rows;
    }

    const rawClassId = req.body?.class_id || req.body?.classId;
    const clientClassId = typeof rawClassId === 'string' && rawClassId.trim().length > 0 ? rawClassId.trim() : null;

    let resolvedClassId: string | null = null;
    if (officialClasses.length >= 2) {
      if (!clientClassId) {
        res.status(400).json({ error: 'Choose a class', code: 'CLASS_REQUIRED' });
        return;
      }
      const matched = officialClasses.find(c => c.id === clientClassId);
      if (!matched) {
        res.status(400).json({ error: 'Invalid class for this subject', code: 'INVALID_CLASS' });
        return;
      }
      resolvedClassId = matched.id;
    } else if (officialClasses.length === 1) {
      if (clientClassId && clientClassId !== officialClasses[0].id) {
        res.status(400).json({ error: 'Invalid class for this subject', code: 'INVALID_CLASS' });
        return;
      }
      resolvedClassId = officialClasses[0].id;
    } else {
      if (clientClassId) {
        res.status(400).json({ error: 'Subject does not have classes', code: 'INVALID_CLASS' });
        return;
      }
      resolvedClassId = null;
    }

    // Fetch sibling chapters within the subject (including chapters in any legacy section)
    const existing = await pool.query<{ id: string; name: string; status: string }>(`
      SELECT un.id, COALESCE(un.name, cc.name, cc.display_label) as name, un.status
      FROM user_nodes un
      LEFT JOIN catalog_chapter cc ON un.catalog_id = cc.id
      WHERE un.user_id = $1 
        AND (un.parent_id = $2 OR un.parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2 AND level = 'section' AND user_id = $1))
        AND un.level = 'chapter' 
        AND un.deleted_at IS NULL
        AND (
          (un.catalog_id IS NOT NULL AND cc.offering_id IN (
            SELECT co.id FROM catalog_offering co 
            WHERE co.exam_id = $4
              AND ($5::text IS NULL OR co.stage_id = $5)
              AND ($6::text IS NULL OR co.stream_id = $6)
              AND ($7::text[] IS NULL OR co.class_id = ANY($7))
              AND co.status = 'active'
          ))
          OR (un.catalog_id IS NULL AND un.enrollment_id = $3)
        )
    `, [
      userId,
      subjectId,
      activeEnr.id,
      activeEnr.exam_id,
      activeEnr.stage_id || null,
      activeEnr.stream_id || null,
      activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
    ]);

    const activeChapters = existing.rows.filter(r => r.status !== 'archived');
    const archivedChapters = existing.rows.filter(r => r.status === 'archived');

    const activeMatch = activeChapters.find(r => areNamesEqual(r.name, cleanName));
    if (activeMatch) {
      res.status(409).json({
        error: `${activeMatch.name} is already added`,
        code: 'DUPLICATE_CHAPTER',
      });
      return;
    }

    const archivedMatch = archivedChapters.find(r => areNamesEqual(r.name, cleanName));
    if (archivedMatch) {
      const storedName = archivedMatch.name;
      const sentenceName = storedName.charAt(0).toUpperCase() + storedName.slice(1);
      res.status(409).json({
        error: `${sentenceName} is archived. Restore it?`,
        code: 'DUPLICATE_CHAPTER_ARCHIVED',
        archivedId: archivedMatch.id,
        storedName: storedName,
      });
      return;
    }

    const created = await addCustomChapter(userId, subjectId, cleanName, activeEnr.id, undefined, SECTIONS_ENABLED ? (sectionId || null) : null, resolvedClassId);
    res.status(201).json({ success: true, chapter: created });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({
        error: 'Chapter is already added',
        code: 'DUPLICATE_CHAPTER',
      });
      return;
    }
    console.error('Error adding custom chapter:', err);
    res.status(500).json({ error: 'Failed to add custom chapter' });
  }
});

// PATCH /api/dashboard/nodes/:id/status
// Updates chapter or subtopic status: untouched (not started), in_progress, done
dashboardRouter.patch('/nodes/:id/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const nodeId = req.params.id;
    const { status } = req.body;
    if (!status || typeof status !== 'string') {
      res.status(400).json({ error: 'status is required' });
      return;
    }
    let normalizedStatus = status.toLowerCase().trim();
    if (normalizedStatus === 'not_started' || normalizedStatus === 'not started') {
      normalizedStatus = 'untouched';
    }
    if (!['untouched', 'in_progress', 'done'].includes(normalizedStatus)) {
      res.status(400).json({ error: 'Invalid status value', code: 'INVALID_STATUS' });
      return;
    }

    const result = await updateUserNodeStatus(userId, nodeId, normalizedStatus);
    if (normalizedStatus === 'done' && result.node?.level === 'chapter') {
      try {
        const timeZone = await getUserTimezone(userId);
        await triggerFirstRevisionIfNeeded(userId, nodeId, timeZone);
      } catch (revErr) {
        console.warn('Could not trigger first revision on done:', revErr);
      }
    }
    res.status(200).json({
      success: true,
      node: result.node,
      allSubtopicsDone: result.allSubtopicsDone,
    });
  } catch (err: any) {
    if (err.message === 'Node not found') {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    if (err.message?.includes('Access denied')) {
      res.status(403).json({ error: 'Forbidden: Item belongs to another enrollment' });
      return;
    }
    console.error('Error updating status:', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// PATCH /api/dashboard/nodes/:id/rename
dashboardRouter.patch('/nodes/:id/rename', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const nodeId = req.params.id;
    const rawName = (req.body.name || '').trim();
    const cleanName = rawName.replace(/\s+/g, ' ');

    if (!cleanName || !normalizeItemName(cleanName)) {
      res.status(400).json({ error: 'Name is required' });
      return;
    }

    const nodeRes = await pool.query<{
      id: string;
      level: string;
      name: string | null;
      parent_id: string | null;
      catalog_id: string | null;
      enrollment_id: string | null;
    }>(
      `SELECT id, level, name, parent_id, catalog_id, enrollment_id
       FROM user_nodes 
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [nodeId, userId]
    );

    if (nodeRes.rows.length === 0) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const node = nodeRes.rows[0];
    if (!SECTIONS_ENABLED && node.level === 'section') {
      res.status(404).json({ error: 'Sections feature is disabled', code: 'SECTIONS_DISABLED' });
      return;
    }

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }
    const reqEnrId = req.body?.enrollmentId || req.body?.enrollment_id;
    if (reqEnrId && reqEnrId !== activeEnr.id) {
      res.status(403).json({ error: 'Forbidden: Enrollment ID does not match active enrollment' });
      return;
    }

    // Verify item belongs to active enrollment
    if (node.catalog_id === null) {
      if (node.enrollment_id !== activeEnr.id) {
        res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
        return;
      }
    } else {
      if (node.level === 'subject') {
        const offRes = await pool.query(
          `SELECT id FROM catalog_offering WHERE subject_id = $1 AND exam_id = $2 AND ($3::text IS NULL OR stage_id = $3) AND ($4::text IS NULL OR stream_id = $4) AND ($5::text[] IS NULL OR class_id = ANY($5)) AND status = 'active' LIMIT 1`,
          [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
        );
        if (offRes.rows.length === 0) {
          res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
          return;
        }
      } else if (node.level === 'chapter') {
        const offRes = await pool.query(
          `SELECT cc.id FROM catalog_chapter cc
           JOIN catalog_offering co ON cc.offering_id = co.id
           WHERE cc.id = $1 AND co.exam_id = $2 AND ($3::text IS NULL OR co.stage_id = $3) AND ($4::text IS NULL OR co.stream_id = $4) AND ($5::text[] IS NULL OR co.class_id = ANY($5)) AND co.status = 'active' LIMIT 1`,
          [node.catalog_id, activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null]
        );
        if (offRes.rows.length === 0) {
          res.status(403).json({ error: 'Forbidden: Item belongs to a different exam enrollment' });
          return;
        }
      }
    }

    // Self / Case-only rename: if names are equal under case-insensitive comparison, allow directly!
    const currentName = node.name || '';
    if (areNamesEqual(currentName, cleanName)) {
      await pool.query(
        `UPDATE user_nodes SET name = $1, edited = true WHERE id = $2`,
        [cleanName, nodeId]
      );
      res.json({ success: true, node: { id: nodeId, name: cleanName } });
      return;
    }

    // Check sibling duplicates
    if (node.level === 'subject') {
      const existing = await pool.query<{ id: string; name: string; status: string }>(`
        SELECT un.id, COALESCE(un.name, cs.name, cs.display_label) as name, un.status
        FROM user_nodes un
        LEFT JOIN catalog_subject cs ON un.catalog_id = cs.id
        WHERE un.user_id = $1 AND un.parent_id IS NULL AND un.level = 'subject' AND un.deleted_at IS NULL
          AND un.id != $2
          AND (
            (un.catalog_id IS NOT NULL)
            OR (un.catalog_id IS NULL AND un.enrollment_id = $3)
          )
      `, [userId, nodeId, activeEnr.id]);

      const match = existing.rows.find(r => areNamesEqual(r.name, cleanName));
      if (match) {
        if (match.status === 'archived') {
          res.status(409).json({
            error: `${match.name} is archived. Restore it?`,
            code: 'DUPLICATE_SUBJECT_ARCHIVED',
            archivedId: match.id,
            storedName: match.name,
          });
          return;
        }
        res.status(409).json({
          error: `${match.name} is already added`,
          code: 'DUPLICATE_SUBJECT',
        });
        return;
      }
    } else if (node.level === 'chapter') {
      const existing = await pool.query<{ id: string; name: string; status: string }>(`
        SELECT un.id, COALESCE(un.name, cc.name, cc.display_label) as name, un.status
        FROM user_nodes un
        LEFT JOIN catalog_chapter cc ON un.catalog_id = cc.id
        WHERE un.user_id = $1 AND un.parent_id = $2 AND un.level = 'chapter' AND un.deleted_at IS NULL
          AND un.id != $3
          AND (
            (un.catalog_id IS NOT NULL)
            OR (un.catalog_id IS NULL AND un.enrollment_id = $4)
          )
      `, [userId, node.parent_id, nodeId, activeEnr.id]);

      const match = existing.rows.find(r => areNamesEqual(r.name, cleanName));
      if (match) {
        if (match.status === 'archived') {
          res.status(409).json({
            error: `${match.name} is archived. Restore it?`,
            code: 'DUPLICATE_CHAPTER_ARCHIVED',
            archivedId: match.id,
            storedName: match.name,
          });
          return;
        }
        res.status(409).json({
          error: `${match.name} is already added`,
          code: 'DUPLICATE_CHAPTER',
        });
        return;
      }
    } else if (node.level === 'section') {
      const existing = await pool.query<{ id: string; name: string }>(`
        SELECT id, name
        FROM user_nodes
        WHERE user_id = $1 AND parent_id = $2 AND level = 'section' AND deleted_at IS NULL
          AND id != $3 AND enrollment_id = $4
      `, [userId, node.parent_id, nodeId, activeEnr.id]);

      const match = existing.rows.find((r) => areNamesEqual(r.name, cleanName));
      if (match) {
        res.status(409).json({
          error: `${match.name} is already added`,
          code: 'DUPLICATE_SECTION',
        });
        return;
      }
    } else if (node.level === 'subtopic') {
      const existing = await pool.query<{ id: string; name: string }>(`
        SELECT id, name
        FROM user_nodes
        WHERE user_id = $1 AND parent_id = $2 AND level = 'subtopic' AND deleted_at IS NULL
          AND id != $3 AND enrollment_id = $4
      `, [userId, node.parent_id, nodeId, activeEnr.id]);

      const match = existing.rows.find((r) => areNamesEqual(r.name, cleanName));
      if (match) {
        res.status(409).json({
          error: `${match.name} is already added`,
          code: 'DUPLICATE_SUBTOPIC',
        });
        return;
      }
    }

    await pool.query(
      `UPDATE user_nodes SET name = $1, edited = true WHERE id = $2`,
      [cleanName, nodeId]
    );

    res.json({ success: true, node: { id: nodeId, name: cleanName } });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Name is already added', code: 'DUPLICATE_NAME' });
      return;
    }
    console.error('Error renaming node:', err);
    res.status(500).json({ error: 'Failed to rename item' });
  }
});

// PATCH /api/dashboard/nodes/:id/class
// Changes the class of a custom chapter in a multi-class subject.
// Validates target class_id against official classes in active enrollment.
// Scoped to active enrollment (403/404). Rejects official chapters (403).
// Places chapter at the end of the new class group in a single transaction.
dashboardRouter.patch('/nodes/:id/class', requireAuth, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    const nodeId = req.params.id;
    const rawClassId = req.body?.class_id || req.body?.classId;
    const targetClassId = typeof rawClassId === 'string' && rawClassId.trim().length > 0 ? rawClassId.trim() : null;

    if (!targetClassId) {
      res.status(400).json({ error: 'Choose a class', code: 'CLASS_REQUIRED' });
      return;
    }

    const activeEnr = await getActiveUserEnrollment(userId, client);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }

    await client.query('BEGIN');

    // 1. Fetch node with row lock
    const nodeRes = await client.query<{
      id: string;
      level: string;
      is_custom: boolean;
      catalog_id: string | null;
      enrollment_id: string | null;
      parent_id: string;
      class_id: string | null;
    }>(
      `SELECT id, level, is_custom, catalog_id, enrollment_id, parent_id, class_id
       FROM user_nodes
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       FOR UPDATE`,
      [nodeId, userId]
    );

    if (nodeRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Chapter not found' });
      return;
    }

    const node = nodeRes.rows[0];

    if (node.level !== 'chapter') {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Node must be a chapter', code: 'INVALID_LEVEL' });
      return;
    }

    if (!node.is_custom || node.catalog_id !== null) {
      await client.query('ROLLBACK');
      res.status(403).json({ error: 'Official chapters cannot change class', code: 'OFFICIAL_CHAPTER_IMMUTABLE' });
      return;
    }

    if (node.enrollment_id !== activeEnr.id) {
      await client.query('ROLLBACK');
      res.status(403).json({ error: 'Forbidden: Chapter belongs to a different exam enrollment' });
      return;
    }

    // Resolve subject node to check its official catalog offering classes
    let subjectNodeId = node.parent_id;
    const parentRes = await client.query<{ id: string; level: string; parent_id: string | null; catalog_id: string | null }>(
      `SELECT id, level, parent_id, catalog_id FROM user_nodes WHERE id = $1 AND user_id = $2`,
      [node.parent_id, userId]
    );
    if (parentRes.rows[0]?.level === 'section' && parentRes.rows[0].parent_id) {
      subjectNodeId = parentRes.rows[0].parent_id;
    }

    // Row lock on parent subject to synchronize position allocation
    await client.query(
      `SELECT id FROM user_nodes WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [subjectNodeId, userId]
    );

    const subRes = await client.query<{ catalog_id: string | null }>(
      `SELECT catalog_id FROM user_nodes WHERE id = $1 AND user_id = $2`,
      [subjectNodeId, userId]
    );
    const subCatalogId = subRes.rows[0]?.catalog_id;

    if (!subCatalogId) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Cannot assign class to chapter in custom subject', code: 'INVALID_SUBJECT' });
      return;
    }

    // Fetch subject's official classes in this active enrollment
    const clsRes = await client.query<{ id: string; name: string }>(
      `SELECT DISTINCT cls.id, cls.name
       FROM catalog_offering co
       JOIN catalog_class cls ON co.class_id = cls.id
       WHERE co.exam_id = $1
         AND ($2::text IS NULL OR co.stage_id = $2)
         AND ($3::text IS NULL OR co.stream_id = $3)
         AND ($4::text[] IS NULL OR co.class_id = ANY($4))
         AND co.status = 'active'
         AND co.subject_id = $5
       ORDER BY cls.id`,
      [activeEnr.exam_id, activeEnr.stage_id || null, activeEnr.stream_id || null, activeEnr.class_ids?.length ? activeEnr.class_ids : null, subCatalogId]
    );

    const officialClasses = clsRes.rows;
    if (officialClasses.length < 2) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Class headings are not enabled for this subject', code: 'CLASS_CHANGE_NOT_ALLOWED' });
      return;
    }

    const validClass = officialClasses.find(c => c.id === targetClassId);
    if (!validClass) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Invalid class for this subject', code: 'INVALID_CLASS' });
      return;
    }

    // Position goes to the end of the new class group
    const sortOrderRes = await client.query<{ next_order: string }>(
      `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order
       FROM user_nodes
       WHERE user_id = $1
         AND (parent_id = $2 OR parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2 AND level = 'section' AND user_id = $1))
         AND level = 'chapter'
         AND deleted_at IS NULL
         AND class_id = $3`,
      [userId, subjectNodeId, targetClassId]
    );
    const newSortOrder = parseInt(sortOrderRes.rows[0]?.next_order || '1', 10);

    const updateRes = await client.query(
      `UPDATE user_nodes
       SET class_id = $1, sort_order = $2, status_changed_at = now()
       WHERE id = $3 AND user_id = $4
       RETURNING id, name, level, class_id, sort_order, status, status_changed_at`,
      [targetClassId, newSortOrder, nodeId, userId]
    );

    await client.query('COMMIT');
    res.status(200).json({ success: true, node: updateRes.rows[0] });
  } catch (err: any) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    console.error('Error changing chapter class:', err);
    res.status(500).json({ error: 'Failed to change chapter class' });
  } finally {
    client.release();
  }
});
// DELETE /api/dashboard/nodes/:id
// Sub-phase 3E: Soft-delete for student-added (custom) items.
// Rejects catalog items with 409 CANNOT_DELETE_CATALOG_ITEM.
// Rejects cross-enrollment with 403.
// Double click / race returns 404 cleanly (never 500).
dashboardRouter.delete('/nodes/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const nodeId = req.params.id;
    const nodeCheck = await pool.query<{ level: string }>(
      `SELECT level FROM user_nodes WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [nodeId, userId]
    );
    if (nodeCheck.rows.length > 0 && !SECTIONS_ENABLED && nodeCheck.rows[0].level === 'section') {
      res.status(404).json({ error: 'Sections feature is disabled', code: 'SECTIONS_DISABLED' });
      return;
    }
    const result = await deleteUserCustomNode(userId, nodeId);
    if (!result.success) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.status(200).json(result);
  } catch (err: any) {
    console.error('Error deleting node:', err);
    res.status(500).json({ error: 'Failed to delete node' });
  }
});

// GET /api/dashboard/nodes/:id/delete-preview
// Returns node name, level, is_custom, and child chapters count for confirmation modal
dashboardRouter.get('/nodes/:id/delete-preview', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const nodeId = req.params.id;
    const nodeRes = await pool.query(
      `SELECT id, name, level, catalog_id, is_custom, enrollment_id, deleted_at
       FROM user_nodes
       WHERE id = $1 AND user_id = $2`,
      [nodeId, userId]
    );
    if (nodeRes.rows.length === 0 || nodeRes.rows[0].deleted_at !== null) {
      res.status(404).json({ error: 'Node not found', code: 'NOT_FOUND' });
      return;
    }
    const node = nodeRes.rows[0];
    if (!SECTIONS_ENABLED && node.level === 'section') {
      res.status(404).json({ error: 'Sections feature is disabled', code: 'SECTIONS_DISABLED' });
      return;
    }
    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(400).json({ error: 'No active enrollment found' });
      return;
    }
    if (node.enrollment_id === null || node.enrollment_id !== activeEnr.id) {
      res.status(403).json({ error: 'Forbidden: Node belongs to a different exam enrollment', code: 'FORBIDDEN' });
      return;
    }
    let childCount = 0;
    if (node.level === 'subject') {
      const cRes = await pool.query(
        `SELECT COUNT(*) as cnt FROM user_nodes
         WHERE user_id = $1 AND deleted_at IS NULL AND level = 'chapter'
           AND (parent_id = $2 OR parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2 AND user_id = $1))`,
        [userId, nodeId]
      );
      childCount = parseInt(cRes.rows[0]?.cnt || '0', 10);
    } else if (node.level === 'section') {
      const cRes = await pool.query(
        `SELECT COUNT(*) as cnt FROM user_nodes
         WHERE user_id = $1 AND deleted_at IS NULL AND level = 'chapter' AND parent_id = $2`,
        [userId, nodeId]
      );
      childCount = parseInt(cRes.rows[0]?.cnt || '0', 10);
    } else if (node.level === 'chapter') {
      const cRes = await pool.query(
        `SELECT COUNT(*) as cnt FROM user_nodes
         WHERE user_id = $1 AND deleted_at IS NULL AND level = 'subtopic' AND parent_id = $2`,
        [userId, nodeId]
      );
      childCount = parseInt(cRes.rows[0]?.cnt || '0', 10);
    }
    res.status(200).json({
      id: node.id,
      name: node.name,
      level: node.level,
      isCustom: node.is_custom,
      catalogId: node.catalog_id,
      childCount,
    });
  } catch (err: any) {
    console.error('Error fetching delete preview:', err);
    res.status(500).json({ error: 'Failed to fetch delete preview' });
  }
});

// POST /api/dashboard/profile/enrollment
// Changing exam/stream/class in Settings: re-links records without deleting old progress
dashboardRouter.post('/profile/enrollment', requireAuth, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    let examId = req.body.examId || req.body.exam_id;
    if (examId === 'jee') examId = 'jee-main';
    const stageId = req.body.stageId || req.body.stage_id;
    const streamId = req.body.streamId || req.body.stream_id;
    const classId = req.body.classId || req.body.class_id;
    const classIds = req.body.classIds || req.body.class_ids;
    const classes = req.body.classes;
    const allowedSubjectNames = req.body.allowedSubjectNames || req.body.allowed_subject_names;
    if (!examId) {
      res.status(400).json({ error: 'examId is required' });
      return;
    }

    let resolvedClassIds: string[] | undefined = undefined;
    if (Array.isArray(classIds) && classIds.length > 0) {
      resolvedClassIds = classIds.map(String);
    } else if (Array.isArray(classes) && classes.length > 0) {
      resolvedClassIds = classes.map(String);
    } else if (classId) {
      resolvedClassIds = [String(classId)];
    }

    const userProfRes = await pool.query(
      `SELECT p.student_type, p.stream, p.exam_type, p.class_grade,
              ue.student_type as active_student_type, ue.stream as active_stream
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
       WHERE u.id = $1`,
      [userId]
    );
    const profRow = userProfRes.rows[0];
    const student_type = req.body.student_type || req.body.studentType || profRow?.student_type || profRow?.active_student_type || '';
    const stream = req.body.stream || profRow?.stream || profRow?.active_stream || null;
    const resolvedStreamId = streamId || (stream && ['cbse', 'icse', 'up-board'].includes(examId.toLowerCase()) ? stream : null);

    if (!resolvedClassIds && (student_type === 'class_9' || student_type === 'class_10' || student_type === 'class_11' || student_type === 'class_12')) {
      const clsNum = student_type.replace('class_', '');
      resolvedClassIds = [clsNum];
    }

    // Validate student eligibility
    const validation = await validateStudentEligibility({
      student_type,
      stream,
      exam_id: examId,
      stage_id: stageId,
      classes: resolvedClassIds,
      db: pool,
    });

    if (!validation.valid) {
      res.status(validation.status).json({
        error: validation.error,
        code: 'INELIGIBLE_EXAM_COMBINATION',
      });
      return;
    }

    await client.query('BEGIN');

    // Archive current active enrollment
    await client.query(
      `UPDATE user_enrollments 
       SET is_active = false, archived_at = now() 
       WHERE user_id = $1 AND is_active = true`,
      [userId]
    );

    await changeUserEnrollment(
      {
        userId,
        examId,
        stageId,
        streamId: resolvedStreamId || undefined,
        classId: resolvedClassIds?.[0],
        classIds: resolvedClassIds,
        allowedSubjectNames,
      },
      client
    );

    // Resolve target exam details
    const examInfoRes = await client.query(
      `SELECT e.name, e.display_label, ef.name as family_name
       FROM catalog_exam e
       JOIN catalog_exam_family ef ON e.exam_family_id = ef.id
       WHERE e.id = $1`,
      [examId]
    );
    const examLabel = examInfoRes.rows[0]?.display_label || examInfoRes.rows[0]?.name || examId;
    const examFamily = examInfoRes.rows[0]?.family_name || 'Board';

    // Record new active enrollment or reactivate prior enrollment
    const existingEnr = await client.query<{ id: string }>(
      `SELECT id FROM user_enrollments 
       WHERE user_id = $1 AND exam_id = $2 
         AND stage_id IS NOT DISTINCT FROM $3 
         AND stream_id IS NOT DISTINCT FROM $4 
         AND class_ids = $5 
         AND is_active = false 
       ORDER BY enrolled_at DESC LIMIT 1`,
      [userId, examId, stageId || null, resolvedStreamId || null, resolvedClassIds || []]
    );

    let activeEnrollmentId: string;
    if (existingEnr.rows.length > 0) {
      activeEnrollmentId = existingEnr.rows[0].id;
      await client.query(
        `UPDATE user_enrollments SET is_active = true, archived_at = NULL, enrolled_at = now() WHERE id = $1`,
        [activeEnrollmentId]
      );
      // Restore custom chapters/subjects belonging to this reactivated enrollment
      await client.query(
        `UPDATE user_nodes
         SET status = CASE 
               WHEN source_note LIKE 'prev_status:done%' THEN 'done'
               WHEN source_note LIKE 'prev_status:in_progress%' THEN 'in_progress'
               ELSE 'untouched'
             END,
             source_note = CASE 
               WHEN source_note LIKE 'prev_status:%' THEN NULL 
               ELSE source_note 
             END
         WHERE user_id = $1 AND enrollment_id = $2 AND deleted_at IS NULL AND status = 'archived'`,
        [userId, activeEnrollmentId]
      );
    } else {
      const insRes = await client.query<{ id: string }>(
        `INSERT INTO user_enrollments (user_id, student_type, stream, exam_family, exam_id, stage_id, stream_id, class_ids, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
         RETURNING id`,
        [
          userId,
          student_type,
          stream,
          examFamily,
          examId,
          stageId || null,
          resolvedStreamId || null,
          resolvedClassIds || [],
        ]
      );
      activeEnrollmentId = insRes.rows[0].id;
    }

    // Update user_profiles exam_type and class_grade
    let classGrade: string | null = null;
    if (resolvedClassIds && resolvedClassIds.length > 0) {
      classGrade = resolvedClassIds.length > 1
        ? `Class ${resolvedClassIds.join(' & ')}`
        : `Class ${resolvedClassIds[0]}`;
    }
    const isCollegeOther = student_type === 'college_other';
    const targetClassGrade = isCollegeOther ? null : (classGrade || null);

    await client.query(
      `UPDATE user_profiles 
       SET exam_type = $1, 
           class_grade = $2,
           student_type = COALESCE($3, student_type),
           stream = COALESCE($4, stream)
       WHERE user_id = $5`,
      [examLabel, targetClassGrade, student_type || null, stream || null, userId]
    );

    await client.query('COMMIT');

    res.status(200).json({ success: true, message: 'Enrollment updated successfully' });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Error changing enrollment:', err);
    res.status(500).json({ error: 'Failed to change enrollment' });
  } finally {
    client.release();
  }
});

// GET /api/dashboard/catalog-reports
// Read-only import reports list
dashboardRouter.get('/catalog-reports', requireAuth, async (_req: Request, res: Response) => {
  try {
    const reports = await getCatalogImportReports();
    res.status(200).json({ reports });
  } catch (err: any) {
    console.error('Error fetching catalog reports:', err);
    res.status(500).json({ error: 'Failed to fetch catalog reports' });
  }
});

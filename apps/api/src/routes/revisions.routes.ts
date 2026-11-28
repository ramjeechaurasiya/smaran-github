import express, { Request, Response } from 'express';
import { Pool, PoolClient } from 'pg';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getActiveUserEnrollment } from '../lib/syllabusQueries.js';
import { verifyActiveEnrollmentNode } from './notes.routes.js';
import { getUserTimezone } from './planAndTimer.routes.js';
import { isTestHookAllowed } from '../server.js';
import {
  getLocalDateString,
  addDaysToDateStr,
  diffCalendarDays,
  computeNextRevisionGap,
  RevisionFeedback,
  FIRST_REVISION_MIN_MINUTES,
  REVISION_MIN_SESSION_MINUTES,
  REVISION_XP,
  REVISION_XP_DAILY_CAP,
  EXAM_NEAR_DAYS,
  REVISION_GAPS,
  formatClassLabel,
  REVISION_SESSION_DEFAULT_MINUTES,
  REVISION_SESSION_MIN_SET,
  REVISION_SESSION_MAX_SET,
  TEST_HOOK_HEADERS,
} from '@smaran/shared';

export const revisionsRouter = express.Router();

/**
 * Triggers the first automatic spaced repetition revision if chapter had real study >= 10m or Done.
 * Checks for existing automatic schedule to prevent duplicates.
 */
export async function triggerFirstRevisionIfNeeded(
  userId: string,
  nodeId: string,
  timeZone: string,
  client?: Pool | PoolClient
): Promise<boolean> {
  const db = client || pool;
  try {
    const activeEnr = await getActiveUserEnrollment(userId, db);
    if (!activeEnr) return false;

    // Check if chapter already has an automatic revision (pending or completed)
    const existing = await db.query(
      `SELECT id FROM chapter_revisions
       WHERE user_id = $1 AND enrollment_id = $2 AND node_id = $3 AND is_manual = false`,
      [userId, activeEnr.id, nodeId]
    );

    if (existing.rows.length > 0) {
      return false;
    }

    const todayStr = getLocalDateString(new Date(), timeZone);
    const tomorrowStr = addDaysToDateStr(todayStr, 1);

    await db.query(
      `INSERT INTO chapter_revisions (
         user_id, enrollment_id, node_id, is_manual, scheduled_date, step_index, last_gap_days, status
       )
       VALUES ($1, $2, $3, false, $4, 0, 1, 'pending')
       ON CONFLICT (user_id, enrollment_id, node_id) WHERE is_manual = false AND status = 'pending' DO NOTHING`,
      [userId, activeEnr.id, nodeId, tomorrowStr]
    );

    return true;
  } catch (err) {
    console.error('[triggerFirstRevisionIfNeeded error]', err);
    return false;
  }
}

/**
 * GET /api/revisions
 * Returns due_today, overdue, upcoming, total_overdue_count.
 * Automatically scopes to student and active enrollment.
 * Excludes archived chapters.
 */
revisionsRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);
    const todayStr = getLocalDateString(new Date(), timeZone);

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(200).json({
        due_today: [],
        overdue: [],
        upcoming: [],
        total_overdue_count: 0,
        has_more_overdue: false,
      });
      return;
    }

    const showAllOverdue = req.query.show_all_overdue === 'true';

    // Query pending revisions joined with chapter details
    const revisionsRes = await pool.query(
      `SELECT cr.id, cr.node_id, cr.is_manual, cr.scheduled_date::text as scheduled_date,
              cr.repeat_pattern, cr.step_index, cr.last_gap_days, cr.status,
              cr.created_at,
              COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as chapter_name,
              un.status as chapter_status,
              COALESCE(off.class_id, un.class_id) as class_id,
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
       ORDER BY cr.scheduled_date ASC, cr.is_manual DESC, cr.created_at ASC`,
      [userId, activeEnr.id, timeZone]
    );

    const sevenDaysLater = addDaysToDateStr(todayStr, 7);

    const dueToday: any[] = [];
    const allOverdue: any[] = [];
    const upcoming: any[] = [];

    for (const r of revisionsRes.rows) {
      const schDate = r.scheduled_date;
      if (schDate === todayStr) {
        dueToday.push(r);
      } else if (schDate < todayStr) {
        allOverdue.push(r);
      } else if (schDate > todayStr && schDate <= sevenDaysLater) {
        upcoming.push(r);
      }
    }

    // Sort dueToday with student's manual dates first per spec:
    // "Today lists everything due that day, sorted with the student's own dates first."
    dueToday.sort((a, b) => {
      if (a.is_manual && !b.is_manual) return -1;
      if (!a.is_manual && b.is_manual) return 1;
      return 0;
    });

    const totalOverdueCount = allOverdue.length;
    const hasMoreOverdue = totalOverdueCount > 5;
    const overdue = showAllOverdue ? allOverdue : allOverdue.slice(0, 5);

    res.status(200).json({
      due_today: dueToday,
      overdue,
      upcoming,
      total_overdue_count: totalOverdueCount,
      has_more_overdue: hasMoreOverdue,
    });
  } catch (err: any) {
    console.error('[Revisions GET error]', err);
    res.status(500).json({ error: 'Failed to retrieve revisions' });
  }
});

/**
 * POST /api/revisions
 * Student schedules a revision.
 * Body: { node_id, date, repeat_pattern?: 'none' | 'every_3_days' | 'weekly' }
 * Rejects past date with 400 PAST_DATE_REFUSED.
 */
revisionsRouter.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { node_id, date, repeat_pattern } = req.body || {};

    if (!node_id || !date) {
      res.status(400).json({ error: 'node_id and date are required' });
      return;
    }

    const timeZone = await getUserTimezone(userId);
    const todayStr = getLocalDateString(new Date(), timeZone);

    // Rule: "Past dates: not allowed. Today or later only."
    if (String(date) < todayStr) {
      res.status(400).json({
        error: 'PAST_DATE_REFUSED',
        message: 'Revisions must be scheduled for today or a future date',
      });
      return;
    }

    // Verify chapter belongs to active enrollment and is not archived
    const verified = await verifyActiveEnrollmentNode(userId, node_id);
    if (!verified) {
      res.status(404).json({ error: 'Chapter not found in active enrollment or is archived' });
      return;
    }

    const validRepeat = ['every_3_days', 'weekly'].includes(repeat_pattern) ? repeat_pattern : null;

    const insertRes = await pool.query(
      `INSERT INTO chapter_revisions (
         user_id, enrollment_id, node_id, is_manual, scheduled_date, repeat_pattern, status
       )
       VALUES ($1, $2, $3, true, $4, $5, 'pending')
       RETURNING id, node_id, is_manual, scheduled_date::text as scheduled_date, repeat_pattern, status, created_at`,
      [userId, verified.activeEnrollmentId, verified.chapterId, String(date), validRepeat]
    );

    res.status(201).json({ success: true, revision: insertRes.rows[0] });
  } catch (err: any) {
    console.error('[Revisions POST error]', err);
    res.status(500).json({ error: 'Failed to schedule revision' });
  }
});

/**
 * DELETE /api/revisions/:id
 * Student can remove/delete their manual revision anytime.
 * Rule: "delete automatic schedule ko nahi chhuta" -> automatic schedules cannot be deleted via this endpoint.
 */
revisionsRouter.delete('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const revisionId = req.params.id;

    const delRes = await pool.query(
      `DELETE FROM chapter_revisions
       WHERE id = $1 AND user_id = $2 AND is_manual = true
       RETURNING id`,
      [revisionId, userId]
    );

    if (delRes.rows.length === 0) {
      res.status(404).json({
        error: 'NOT_FOUND_OR_NOT_MANUAL',
        message: 'Manual revision not found or cannot delete automatic schedule',
      });
      return;
    }

    res.status(200).json({ success: true, id: revisionId });
  } catch (err: any) {
    console.error('[Revisions DELETE error]', err);
    res.status(500).json({ error: 'Failed to delete revision' });
  }
});

/**
 * GET /api/revisions/chapter/:nodeId
 * Returns full chapter content for revision session:
 * - breadcrumb (Exam, Class if real, Subject, Chapter)
 * - subtopics list (id, name, status, sort_order)
 * Scoped strictly to active enrollment; other user/enrollment returns 404.
 */
revisionsRouter.get('/chapter/:nodeId', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const nodeId = req.params.nodeId;

    const nodeCheck = await verifyActiveEnrollmentNode(userId, nodeId);
    if (!nodeCheck) {
      res.status(404).json({ error: 'Chapter not found in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    // Query chapter details + offering / class / subject / exam
    const detailsRes = await pool.query(
      `SELECT un.id, un.name, un.status, un.enrollment_id,
              COALESCE(off.class_id, un.class_id) as class_id,
              COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
              COALESCE(sub.name, cs.display_label, cs.name, '') as subject_name,
              COALESCE(e.display_label, e.name, ue.exam_family, '') as exam_name
       FROM user_nodes un
       JOIN user_enrollments ue ON un.enrollment_id = ue.id
       LEFT JOIN catalog_exam e ON ue.exam_id = e.id
       LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
       LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
       LEFT JOIN catalog_class cls ON off.class_id = cls.id
       LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
       LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
       LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
       WHERE un.id = $1 AND un.user_id = $2 AND un.deleted_at IS NULL AND un.status != 'archived'`,
      [nodeId, userId]
    );

    if (detailsRes.rows.length === 0) {
      res.status(404).json({ error: 'Chapter not found or is archived', code: 'NOT_FOUND' });
      return;
    }

    const row = detailsRes.rows[0];

    // Query active subtopics
    const subRes = await pool.query(
      `SELECT id, name, status, sort_order, created_at
       FROM user_nodes
       WHERE user_id = $1 AND parent_id = $2 AND level = 'subtopic' AND deleted_at IS NULL AND status != 'archived'
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
      [userId, nodeId]
    );

    // Build breadcrumb
    // Exam > Class (only when real) > Subject > Chapter
    const classLabel = formatClassLabel(row.class_name || row.class_id);
    const breadcrumb = [
      row.exam_name || 'Exam',
      ...(classLabel ? [classLabel] : []),
      row.subject_name || 'Subject',
      row.name,
    ];

    res.status(200).json({
      success: true,
      chapter: {
        id: row.id,
        name: row.name,
        status: row.status,
        class_id: row.class_id,
        class_name: row.class_name,
        subject_name: row.subject_name,
        exam_name: row.exam_name,
      },
      breadcrumb,
      subtopics: subRes.rows,
    });
  } catch (err: any) {
    console.error('[Revision chapter content error]', err);
    res.status(500).json({ error: 'Failed to retrieve chapter content' });
  }
});

/**
 * POST /api/revisions/:id/complete
 * Completes a revision session.
 * Body: { feedback?: 'easy' | 'okay' | 'hard', session_id?, seconds_studied? }
 * Rule: "Completing a revision always needs a revision session of at least 5 focus minutes. Sirf tick se nahi."
 * Awards 10 XP (daily cap 50).
 */
revisionsRouter.post('/:id/complete', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const revisionId = req.params.id;
    const { feedback, session_id, seconds_studied } = req.body || {};

    const revRes = await pool.query(
      `SELECT * FROM chapter_revisions WHERE id = $1 AND user_id = $2 AND status = 'pending'`,
      [revisionId, userId]
    );

    if (revRes.rows.length === 0) {
      res.status(404).json({ error: 'Revision not found or already completed' });
      return;
    }

    const rev = revRes.rows[0];
    const timeZone = await getUserTimezone(userId);
    const todayStr = getLocalDateString(new Date(), timeZone);

    // Rule: Must have at least 5 focus minutes (300 seconds), or test override
    const allowTest = isTestHookAllowed(req);
    const testMinSeconds = allowTest && req.headers[TEST_HOOK_HEADERS.MIN_SECONDS]
      ? Number(req.headers[TEST_HOOK_HEADERS.MIN_SECONDS])
      : REVISION_MIN_SESSION_MINUTES * 60;

    let eligibleSeconds = 0;
    if (seconds_studied !== undefined && seconds_studied !== null) {
      eligibleSeconds = Number(seconds_studied);
    } else if (session_id) {
      const sessRes = await pool.query(
        `SELECT seconds_focused FROM focus_sessions WHERE id = $1 AND user_id = $2`,
        [session_id, userId]
      );
      eligibleSeconds = sessRes.rows[0]?.seconds_focused || 0;
    } else {
      // Check focus sessions on this chapter today
      const todaySessRes = await pool.query(
        `SELECT COALESCE(SUM(COALESCE(seconds_focused, actual_seconds, 0)), 0) as total_seconds
         FROM focus_sessions
         WHERE user_id = $1 AND (node_id = $2 OR chapter_id = $2)
           AND (started_at AT TIME ZONE $3)::date = $4::date`,
        [userId, rev.node_id, timeZone, todayStr]
      );
      eligibleSeconds = parseInt(todaySessRes.rows[0]?.total_seconds || '0', 10);
    }

    if (eligibleSeconds < testMinSeconds) {
      res.status(400).json({
        error: 'MIN_REVISION_TIME_NOT_MET',
        message: 'A revision requires at least 5 focus minutes to count',
      });
      return;
    }

    // 1. Mark this revision completed
    const fb: RevisionFeedback = ['easy', 'okay', 'hard'].includes(feedback) ? feedback : 'okay';
    await pool.query(
      `UPDATE chapter_revisions
       SET status = 'completed', completed_at = now(), last_feedback = $2, updated_at = now()
       WHERE id = $1`,
      [revisionId, fb]
    );

    // 2. Award Revision XP (10 XP, capped at 50/day per exam)
    let enrollmentId = rev.enrollment_id;
    if (!enrollmentId) {
      const activeEnr = await getActiveUserEnrollment(userId);
      enrollmentId = activeEnr?.id || null;
    }

    let xpAwarded = 0;
    const todayRevXpRes = await pool.query(
      `SELECT COALESCE(SUM(points), 0) as total_xp
       FROM xp_events
       WHERE user_id = $1
         AND enrollment_id = $2
         AND reason = 'revision'
         AND (created_at AT TIME ZONE $3)::date = $4::date`,
      [userId, enrollmentId, timeZone, todayStr]
    );
    const existingRevXp = parseInt(todayRevXpRes.rows[0]?.total_xp || '0', 10);
    const remainingCap = Math.max(0, REVISION_XP_DAILY_CAP - existingRevXp);
    xpAwarded = Math.min(REVISION_XP, remainingCap);

    if (xpAwarded > 0) {
      const eventKey = `revision_xp_${revisionId}`;
      await pool.query(
        `INSERT INTO xp_events (user_id, enrollment_id, reason, points, xp_amount, event_key)
         VALUES ($1, $2, 'revision', $3, $3, $4)
         ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING`,
        [userId, enrollmentId, xpAwarded, eventKey]
      );
    }

    // 3. Mark active streak day for today (>=1 completed revision counts for streak!)
    if (enrollmentId) {
      await pool.query(
        `INSERT INTO streak_days (user_id, enrollment_id, day, active)
         VALUES ($1, $2, $3::date, true)
         ON CONFLICT (user_id, enrollment_id, day) WHERE enrollment_id IS NOT NULL
         DO UPDATE SET active = true`,
        [userId, enrollmentId, todayStr]
      );
    }

    // 4. Schedule next revision
    // Query student's target exam date from user_profiles for exam proximity rule
    const profRes = await pool.query<{ target_exam_date: Date | string | null }>(
      `SELECT target_exam_date FROM user_profiles WHERE user_id = $1`,
      [userId]
    );
    let daysToExam: number | null = null;
    const examDateVal = profRes.rows[0]?.target_exam_date;
    if (examDateVal) {
      const examDateStr = examDateVal instanceof Date ? examDateVal.toISOString().slice(0, 10) : String(examDateVal).slice(0, 10);
      daysToExam = diffCalendarDays(todayStr, examDateStr);
    }

    if (!rev.is_manual) {
      // Automatic schedule advance
      const nextGapInfo = computeNextRevisionGap(rev.step_index, rev.last_gap_days, fb, daysToExam);
      const nextDate = addDaysToDateStr(todayStr, nextGapInfo.gapDays);

      await pool.query(
        `INSERT INTO chapter_revisions (
           user_id, enrollment_id, node_id, is_manual, scheduled_date, step_index, last_gap_days, status
         )
         VALUES ($1, $2, $3, false, $4, $5, $6, 'pending')
         ON CONFLICT (user_id, enrollment_id, node_id) WHERE is_manual = false AND status = 'pending'
         DO UPDATE SET scheduled_date = $4, step_index = $5, last_gap_days = $6, updated_at = now()`,
        [userId, rev.enrollment_id, rev.node_id, nextDate, nextGapInfo.nextStepIndex, nextGapInfo.gapDays]
      );
    } else {
      // Manual schedule:
      // If repeat, schedule next occurrence
      if (rev.repeat_pattern === 'every_3_days') {
        const nextDate = addDaysToDateStr(todayStr, 3);
        await pool.query(
          `INSERT INTO chapter_revisions (
             user_id, enrollment_id, node_id, is_manual, scheduled_date, repeat_pattern, status
           )
           VALUES ($1, $2, $3, true, $4, 'every_3_days', 'pending')`,
          [userId, rev.enrollment_id, rev.node_id, nextDate]
        );
      } else if (rev.repeat_pattern === 'weekly') {
        const nextDate = addDaysToDateStr(todayStr, 7);
        await pool.query(
          `INSERT INTO chapter_revisions (
             user_id, enrollment_id, node_id, is_manual, scheduled_date, repeat_pattern, status
           )
           VALUES ($1, $2, $3, true, $4, 'weekly', 'pending')`,
          [userId, rev.enrollment_id, rev.node_id, nextDate]
        );
      }

      // Rule: "Easy / Okay / Hard after a manual revision adjusts only the automatic schedule if one exists for that chapter."
      if (feedback) {
        const autoCheck = await pool.query(
          `SELECT * FROM chapter_revisions
           WHERE user_id = $1 AND enrollment_id = $2 AND node_id = $3 AND is_manual = false AND status = 'pending'`,
          [userId, rev.enrollment_id, rev.node_id]
        );
        if (autoCheck.rows.length > 0) {
          const autoRev = autoCheck.rows[0];
          const nextGapInfo = computeNextRevisionGap(autoRev.step_index, autoRev.last_gap_days, fb, daysToExam);
          const nextDate = addDaysToDateStr(todayStr, nextGapInfo.gapDays);
          await pool.query(
            `UPDATE chapter_revisions
             SET scheduled_date = $2, step_index = $3, last_gap_days = $4, updated_at = now()
             WHERE id = $1`,
            [autoRev.id, nextDate, nextGapInfo.nextStepIndex, nextGapInfo.gapDays]
          );
        }
      }
    }

    res.status(200).json({
      success: true,
      revision_id: revisionId,
      xp_awarded: xpAwarded,
      streak_active: true,
    });
  } catch (err: any) {
    console.error('[Revisions Complete error]', err);
    res.status(500).json({ error: 'Failed to complete revision' });
  }
});

/**
 * POST /api/revisions/plan-today
 * One-tap "Add to today" from Revise due items in Today.
 * Adds a plan item marked as revision (is_revision = true).
 */
revisionsRouter.post('/plan-today', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { node_id, target_minutes } = req.body || {};

    if (!node_id) {
      res.status(400).json({ error: 'node_id is required' });
      return;
    }

    const verified = await verifyActiveEnrollmentNode(userId, node_id);
    if (!verified) {
      res.status(404).json({ error: 'Chapter not found in active enrollment or is archived' });
      return;
    }

    const timeZone = await getUserTimezone(userId);
    const planDate = getLocalDateString(new Date(), timeZone);

    // Check if already planned
    const dupeCheck = await pool.query(
      `SELECT id FROM plan_items
       WHERE user_id = $1 AND plan_date = $2 AND node_id = $3 AND deleted_at IS NULL`,
      [userId, planDate, verified.chapterId]
    );

    if (dupeCheck.rows.length > 0) {
      res.status(200).json({
        success: true,
        already_planned: true,
        item: dupeCheck.rows[0],
      });
      return;
    }

    const sortRes = await pool.query<{ next_sort: number }>(
      `SELECT COALESCE(MAX(sort_order), -1) + 1 as next_sort
       FROM plan_items
       WHERE user_id = $1 AND plan_date = $2 AND deleted_at IS NULL`,
      [userId, planDate]
    );
    const sortOrder = sortRes.rows[0]?.next_sort || 0;

    const insertRes = await pool.query(
      `INSERT INTO plan_items (
         user_id, enrollment_id, plan_date, node_id, target_minutes, sort_order, is_revision
       )
       VALUES ($1, $2, $3, $4, $5, $6, true)
       RETURNING id, user_id, enrollment_id, plan_date, node_id, target_minutes, sort_order, is_revision, created_at`,
      [userId, verified.activeEnrollmentId, planDate, verified.chapterId, target_minutes || 15, sortOrder]
    );

    res.status(201).json({ success: true, item: insertRes.rows[0] });
  } catch (err: any) {
    console.error('[Plan revision for today error]', err);
    res.status(500).json({ error: 'Failed to add revision to today plan' });
  }
});

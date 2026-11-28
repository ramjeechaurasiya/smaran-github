import express, { Request, Response } from 'express';
import { Pool, PoolClient } from 'pg';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  getActiveUserEnrollment,
  getUserEnrolledChapters,
  getUserEnrolledSubjects,
} from '../lib/syllabusQueries.js';
import { verifyActiveEnrollmentNode, applyRealActivityRule } from './notes.routes.js';
import {
  getLocalDateString,
  splitSessionAtMidnight,
  DEFAULT_STUDENT_TIMEZONE,
  MIN_SESSION_SECONDS,
  STALE_TIMER_HOURS,
  FOCUS_XP_DAILY_CAP,
  STREAK_MIN_MINUTES,
  PLAN_BONUS_XP,
  FIRST_REVISION_MIN_MINUTES,
  REVISION_SESSION_MIN_SET,
  REVISION_SESSION_MAX_SET,
  TEST_HOOK_HEADERS,
} from '@smaran/shared';
import { triggerFirstRevisionIfNeeded } from './revisions.routes.js';
import { isTestHookAllowed } from '../server.js';

export const planRouter = express.Router();
export const timerRouter = express.Router();
export const todayRouter = express.Router();

/**
 * Returns student's configured timezone from user_settings, or Asia/Kolkata default.
 */
export async function getUserTimezone(userId: string, client?: Pool | PoolClient): Promise<string> {
  const db = client || pool;
  try {
    const res = await db.query<{ timezone: string }>(
      `SELECT timezone FROM user_settings WHERE user_id = $1`,
      [userId]
    );
    return res.rows[0]?.timezone || DEFAULT_STUDENT_TIMEZONE;
  } catch {
    return DEFAULT_STUDENT_TIMEZONE;
  }
}

export function getPreviousDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function getNextDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Awards focus session XP (1 XP/min, daily cap 120 per exam) and updates streak day (>=15 min total per exam).
 * Idempotent: keyed by focus_session_{sessionId} in xp_events.
 */
export async function awardFocusSessionXpAndStreak(
  userId: string,
  sessionId: string,
  secondsFocused: number,
  planDate: string,
  timeZone: string,
  enrollmentId?: string | null
): Promise<{ xpAwarded: number; streakActive: boolean }> {
  let resolvedEnrollmentId = enrollmentId;
  if (!resolvedEnrollmentId) {
    const activeEnr = await getActiveUserEnrollment(userId);
    resolvedEnrollmentId = activeEnr?.id || null;
  }
  if (!resolvedEnrollmentId) {
    return { xpAwarded: 0, streakActive: false };
  }

  let xpAwarded = 0;
  let streakActive = false;
  const focusMinutes = Math.floor(secondsFocused / 60);

  // 1. Award Focus XP (1 XP/min, up to FOCUS_XP_DAILY_CAP per day for this enrollment)
  if (focusMinutes > 0) {
    const todayXpRes = await pool.query(
      `SELECT COALESCE(SUM(points), 0) as total_xp
       FROM xp_events
       WHERE user_id = $1
         AND enrollment_id = $2
         AND reason = 'focus'
         AND (created_at AT TIME ZONE $3)::date = $4::date`,
      [userId, resolvedEnrollmentId, timeZone, planDate]
    );
    const existingXp = parseInt(todayXpRes.rows[0]?.total_xp || '0', 10);
    const capRemaining = Math.max(0, FOCUS_XP_DAILY_CAP - existingXp);
    xpAwarded = Math.min(focusMinutes, capRemaining);

    if (xpAwarded > 0) {
      const eventKey = `focus_session_${sessionId}`;
      await pool.query(
        `INSERT INTO xp_events (user_id, enrollment_id, reason, points, xp_amount, event_key)
         VALUES ($1, $2, 'focus', $3, $3, $4)
         ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING`,
        [userId, resolvedEnrollmentId, xpAwarded, eventKey]
      );
    }
  }

  // 2. Check Streak Day: counts if >= STREAK_MIN_MINUTES (15 min) total on that date for this enrollment
  const totalSecsRes = await pool.query(
    `SELECT COALESCE(SUM(COALESCE(seconds_focused, actual_seconds, duration_seconds, 0)), 0) as total_seconds
     FROM focus_sessions
     WHERE user_id = $1
       AND enrollment_id = $2
       AND (started_at AT TIME ZONE $3)::date = $4::date`,
    [userId, resolvedEnrollmentId, timeZone, planDate]
  );
  const totalSecs = parseInt(totalSecsRes.rows[0]?.total_seconds || '0', 10);
  if (totalSecs >= STREAK_MIN_MINUTES * 60) {
    await pool.query(
      `INSERT INTO streak_days (user_id, enrollment_id, day, active)
       VALUES ($1, $2, $3::date, true)
       ON CONFLICT (user_id, enrollment_id, day) WHERE enrollment_id IS NOT NULL
       DO UPDATE SET active = true`,
      [userId, resolvedEnrollmentId, planDate]
    );
    streakActive = true;
  }

  return { xpAwarded, streakActive };
}

/**
 * Computes current consecutive active days, best historical streak, and lifetime total XP
 * for a student scoped to the active (or specified) exam enrollment.
 * Single source of truth for Home cards, Streak/XP panel, and Close the day.
 */
export async function getStudentStreakAndXp(
  userId: string,
  enrollmentIdOrTimeZone?: string | null,
  timeZoneParam?: string
): Promise<{ streak: number; bestStreak: number; totalXp: number }> {
  let targetEnrollmentId: string | null = null;
  let tz = DEFAULT_STUDENT_TIMEZONE;

  if (typeof enrollmentIdOrTimeZone === 'string' && enrollmentIdOrTimeZone.includes('/')) {
    // Legacy invocation: getStudentStreakAndXp(userId, timeZone)
    tz = enrollmentIdOrTimeZone;
    const activeEnr = await getActiveUserEnrollment(userId);
    targetEnrollmentId = activeEnr?.id || null;
  } else {
    targetEnrollmentId = enrollmentIdOrTimeZone || (await getActiveUserEnrollment(userId))?.id || null;
    tz = timeZoneParam || DEFAULT_STUDENT_TIMEZONE;
  }

  if (!targetEnrollmentId) {
    return { streak: 0, bestStreak: 0, totalXp: 0 };
  }

  // 1. Total XP sum for this enrollment
  const xpRes = await pool.query(
    `SELECT COALESCE(SUM(COALESCE(xp_amount, points, 0)), 0) as total
     FROM xp_events
     WHERE user_id = $1 AND enrollment_id = $2`,
    [userId, targetEnrollmentId]
  );
  const totalXp = parseInt(xpRes.rows[0]?.total || '0', 10);

  // 2. Consecutive active streak days for this enrollment
  const streakRes = await pool.query(
    `SELECT day::text as day FROM streak_days
     WHERE user_id = $1 AND enrollment_id = $2 AND active = true
     ORDER BY day DESC`,
    [userId, targetEnrollmentId]
  );

  const activeDaysSet = new Set<string>();
  for (const r of streakRes.rows) {
    const dayStr = String(r.day).slice(0, 10);
    activeDaysSet.add(dayStr);
  }

  const todayStr = getLocalDateString(new Date(), tz);
  let streak = 0;

  if (activeDaysSet.has(todayStr)) {
    streak = 1;
    let curr = getPreviousDateStr(todayStr);
    while (activeDaysSet.has(curr)) {
      streak++;
      curr = getPreviousDateStr(curr);
    }
  } else {
    // Today not yet active, check yesterday
    const yesterdayStr = getPreviousDateStr(todayStr);
    if (activeDaysSet.has(yesterdayStr)) {
      streak = 1;
      let curr = getPreviousDateStr(yesterdayStr);
      while (activeDaysSet.has(curr)) {
        streak++;
        curr = getPreviousDateStr(curr);
      }
    } else {
      streak = 0;
    }
  }

  // 3. Best streak across all recorded active days for this enrollment
  let bestStreak = streak;
  const sortedDays = Array.from(activeDaysSet).sort();
  if (sortedDays.length > 0) {
    let currentRun = 1;
    let maxRun = 1;
    for (let i = 1; i < sortedDays.length; i++) {
      const prev = sortedDays[i - 1];
      const curr = sortedDays[i];
      if (getNextDateStr(prev) === curr) {
        currentRun++;
      } else {
        currentRun = 1;
      }
      if (currentRun > maxRun) maxRun = currentRun;
    }
    bestStreak = Math.max(bestStreak, maxRun);
  }

  return { streak, bestStreak, totalXp };
}

/**
 * Automatically carries over unfinished items from past unclosed days with default (move to tomorrow).
 */
export async function autoCloseUnclosedPastDays(
  userId: string,
  enrollmentId: string,
  timeZone: string
): Promise<number> {
  const todayStr = getLocalDateString(new Date(), timeZone);
  const pastDatesRes = await pool.query(
    `SELECT DISTINCT pi.plan_date::text as plan_date
     FROM plan_items pi
     LEFT JOIN closed_days cd ON cd.user_id = pi.user_id AND cd.day = pi.plan_date
     WHERE pi.user_id = $1
       AND pi.enrollment_id = $2
       AND pi.plan_date < $3
       AND pi.deleted_at IS NULL
       AND cd.id IS NULL
     ORDER BY pi.plan_date::text ASC`,
    [userId, enrollmentId, todayStr]
  );

  let closedCount = 0;
  for (const row of pastDatesRes.rows) {
    const pastDate = String(row.plan_date).slice(0, 10);
    const itemsRes = await pool.query(
      `SELECT pi.*, 
              COALESCE(SUM(COALESCE(fs.seconds_focused, fs.actual_seconds, 0)), 0) as studied_seconds
       FROM plan_items pi
       LEFT JOIN focus_sessions fs ON (fs.node_id = pi.node_id OR fs.chapter_id = pi.node_id)
         AND fs.user_id = pi.user_id
         AND (fs.started_at AT TIME ZONE $3)::date = pi.plan_date
       WHERE pi.user_id = $1
         AND pi.enrollment_id = $2
         AND pi.plan_date = $4
         AND pi.deleted_at IS NULL
       GROUP BY pi.id`,
      [userId, enrollmentId, timeZone, pastDate]
    );

    let plannedDone = 0;
    const tomorrowStr = todayStr; // Carry over unclosed items to today

    for (const item of itemsRes.rows) {
      const studiedMins = Math.floor(parseInt(item.studied_seconds || '0', 10) / 60);
      const targetMins = item.target_minutes || 1;
      if (studiedMins >= targetMins) {
        plannedDone++;
      } else {
        const existingCheck = await pool.query(
          `SELECT id FROM plan_items
           WHERE user_id = $1 AND enrollment_id = $2 AND node_id = $3 AND plan_date = $4 AND deleted_at IS NULL`,
          [userId, enrollmentId, item.node_id, tomorrowStr]
        );
        if (existingCheck.rows.length === 0) {
          await pool.query(
            `INSERT INTO plan_items (user_id, enrollment_id, node_id, subtopic_id, plan_date, target_minutes, sort_order, carried_from_date)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              userId,
              enrollmentId,
              item.node_id,
              item.subtopic_id,
              tomorrowStr,
              item.target_minutes,
              item.sort_order,
              pastDate,
            ]
          );
        }
      }
    }

    const streakInfo = await getStudentStreakAndXp(userId, enrollmentId, timeZone);
    await pool.query(
      `INSERT INTO closed_days (
         user_id, enrollment_id, day, total_focus_minutes,
         planned_done, planned_total, unplanned_studied,
         xp_earned, streak_days
       )
       VALUES ($1, $2, $3, 0, $4, $5, 0, 0, $6)
       ON CONFLICT (user_id, enrollment_id, day) DO NOTHING`,
      [userId, enrollmentId, pastDate, plannedDone, itemsRes.rows.length, streakInfo.streak]
    );
    closedCount++;
  }

  return closedCount;
}

/**
 * Checks for a stale running timer (> STALE_TIMER_HOURS since last_ping_at).
 * If stale, automatically closes it and saves the session up to its last ping.
 */
export async function checkAndCloseStaleTimer(
  userId: string,
  timeZone: string,
  staleHoursOverride?: number,
  minSecondsOverride?: number
): Promise<{ wasStale: boolean; savedSeconds?: number }> {
  const timerRes = await pool.query(
    `SELECT at.*, un.status as node_status
     FROM active_timers at
     JOIN user_nodes un ON at.node_id = un.id
     WHERE at.user_id = $1`,
    [userId]
  );

  if (timerRes.rows.length === 0) {
    return { wasStale: false };
  }

  const row = timerRes.rows[0];
  const now = new Date();
  const lastPing = new Date(row.last_ping_at);
  const staleLimitHours = staleHoursOverride || STALE_TIMER_HOURS;
  const staleLimitMs = staleLimitHours * 3600 * 1000;

  if (now.getTime() - lastPing.getTime() < staleLimitMs) {
    return { wasStale: false };
  }

  // Timer is stale! Close it up to last ping
  await pool.query(`DELETE FROM active_timers WHERE user_id = $1`, [userId]);

  // Compute elapsed up to last ping
  const startedAt = new Date(row.started_at);
  let effectiveEnd = lastPing;
  if (row.paused_at) {
    const pausedAt = new Date(row.paused_at);
    if (pausedAt < effectiveEnd) {
      effectiveEnd = pausedAt;
    }
  }

  const elapsedSeconds = Math.max(
    0,
    Math.floor((effectiveEnd.getTime() - startedAt.getTime()) / 1000) - (row.paused_total_seconds || 0)
  );

  const minSec = minSecondsOverride || MIN_SESSION_SECONDS;
  if (elapsedSeconds >= minSec) {
    const splitParts = splitSessionAtMidnight(startedAt, effectiveEnd, elapsedSeconds, timeZone);
    for (const part of splitParts) {
      const insertRes = await pool.query(
        `INSERT INTO focus_sessions (
           user_id, enrollment_id, node_id, subject_id, chapter_id, mode,
           planned_seconds, actual_seconds, duration_seconds, seconds_focused,
           started_at, ended_at, completed
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id`,
        [
          userId,
          row.enrollment_id,
          row.node_id,
          null,
          row.node_id,
          row.mode,
          row.target_seconds || 1500,
          part.seconds_focused,
          part.seconds_focused,
          part.seconds_focused,
          part.started_at,
          part.ended_at,
          true,
        ]
      );
      const sId = insertRes.rows[0]?.id;
      if (sId) {
        await awardFocusSessionXpAndStreak(userId, sId, part.seconds_focused, part.plan_date, timeZone, row.enrollment_id);
      }
    }
    await applyRealActivityRule(userId, row.node_id);
    if (elapsedSeconds >= FIRST_REVISION_MIN_MINUTES * 60) {
      await triggerFirstRevisionIfNeeded(userId, row.node_id, timeZone);
    }
    return { wasStale: true, savedSeconds: elapsedSeconds };
  }

  return { wasStale: true, savedSeconds: 0 };
}

// ============================================================================
// PLAN API: /api/plan
// ============================================================================

/**
 * GET /api/plan?date=
 * Returns plan items for the student on the specified local date.
 * Filtered to active enrollment and excludes archived/deleted chapters.
 */
planRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);
    const date = req.query.date ? String(req.query.date) : getLocalDateString(new Date(), timeZone);

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(200).json({ success: true, date, items: [] });
      return;
    }

    const itemsRes = await pool.query(
      `SELECT pi.id, pi.plan_date, pi.node_id, pi.subtopic_id, pi.target_minutes, pi.sort_order,
              pi.carried_from_date, pi.created_at,
              COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as chapter_name,
              un.status as chapter_status,
              COALESCE(off.class_id, un.class_id) as class_id,
              COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
              COALESCE(sub.name, cs.display_label, cs.name, 'Subject') as subject_name
       FROM plan_items pi
       JOIN user_nodes un ON pi.node_id = un.id
       LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
       LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
       LEFT JOIN catalog_class cls ON off.class_id = cls.id
       LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
       LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
       LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
       WHERE pi.user_id = $1
         AND pi.enrollment_id = $2
         AND pi.plan_date = $3
         AND pi.deleted_at IS NULL
         AND un.deleted_at IS NULL
         AND un.status != 'archived'
         AND (sub.status IS NULL OR sub.status != 'archived')
       ORDER BY pi.sort_order ASC, pi.created_at ASC`,
      [userId, activeEnr.id, date]
    );

    res.status(200).json({ success: true, date, items: itemsRes.rows });
  } catch (err: any) {
    console.error('[Plan GET error]', err);
    res.status(500).json({ error: 'Failed to retrieve plan items' });
  }
});

/**
 * GET /api/plan/available-chapters
 * Returns enrolled subjects and active chapters for the plan picker.
 * Excludes archived chapters automatically.
 */
planRouter.get('/available-chapters', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const chapters = await getUserEnrolledChapters(userId);
    const subjects = await getUserEnrolledSubjects(userId);
    res.status(200).json({ success: true, subjects, chapters });
  } catch (err: any) {
    console.error('[Available chapters GET error]', err);
    res.status(500).json({ error: 'Failed to retrieve available chapters' });
  }
});

/**
 * POST /api/plan
 * Body: { node_id, subtopic_id?, target_minutes?, date? }
 * Chapter must belong to active enrollment and not be archived.
 * Same chapter twice on a day -> 409 DUPLICATE_PLAN_ITEM.
 */
planRouter.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { node_id, subtopic_id, target_minutes, date } = req.body || {};

    if (!node_id) {
      res.status(400).json({ error: 'node_id is required' });
      return;
    }

    // 1. Verify chapter belongs to active enrollment and is not archived
    const verified = await verifyActiveEnrollmentNode(userId, node_id);
    if (!verified) {
      res.status(404).json({ error: 'Chapter not found in active enrollment or is archived' });
      return;
    }

    const timeZone = await getUserTimezone(userId);
    const planDate = date ? String(date) : getLocalDateString(new Date(), timeZone);

    // 2. Check duplicate per (user, plan_date, node_id) among non-deleted rows
    const dupeCheck = await pool.query(
      `SELECT id FROM plan_items
       WHERE user_id = $1 AND plan_date = $2 AND node_id = $3 AND deleted_at IS NULL`,
      [userId, planDate, verified.chapterId]
    );

    if (dupeCheck.rows.length > 0) {
      res.status(409).json({
        error: 'DUPLICATE_PLAN_ITEM',
        message: 'This chapter is already planned for this day',
      });
      return;
    }

    // 3. Compute next sort order
    const sortRes = await pool.query<{ next_sort: number }>(
      `SELECT COALESCE(MAX(sort_order), -1) + 1 as next_sort
       FROM plan_items
       WHERE user_id = $1 AND plan_date = $2 AND deleted_at IS NULL`,
      [userId, planDate]
    );
    const sortOrder = sortRes.rows[0]?.next_sort || 0;

    const insertRes = await pool.query(
      `INSERT INTO plan_items (
         user_id, enrollment_id, plan_date, node_id, subtopic_id, target_minutes, sort_order
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, user_id, enrollment_id, plan_date, node_id, subtopic_id, target_minutes, sort_order, created_at`,
      [
        userId,
        verified.activeEnrollmentId,
        planDate,
        verified.chapterId,
        subtopic_id || null,
        target_minutes !== undefined && target_minutes !== null ? parseInt(target_minutes, 10) : null,
        sortOrder,
      ]
    );

    res.status(201).json({ success: true, item: insertRes.rows[0] });
  } catch (err: any) {
    console.error('[Plan POST error]', err);
    res.status(500).json({ error: 'Failed to create plan item' });
  }
});

/**
 * DELETE /api/plan/:id
 * Soft deletes the plan item.
 */
planRouter.delete('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const planItemId = req.params.id;
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!UUID_REGEX.test(planItemId)) {
      res.status(404).json({ error: 'Plan item not found' });
      return;
    }

    const delRes = await pool.query(
      `UPDATE plan_items
       SET deleted_at = now()
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       RETURNING id`,
      [planItemId, userId]
    );

    if (delRes.rows.length === 0) {
      res.status(404).json({ error: 'Plan item not found or already deleted' });
      return;
    }

    res.status(200).json({ success: true, id: planItemId });
  } catch (err: any) {
    console.error('[Plan DELETE error]', err);
    res.status(500).json({ error: 'Failed to delete plan item' });
  }
});

// ============================================================================
// TIMER API: /api/timer
// ============================================================================

/**
 * GET /api/timer
 * Returns current running timer for student, or null.
 * Server computes exact elapsed seconds and checks for stale timers.
 */
timerRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);

    const allowTest = isTestHookAllowed(req);
    const testStaleOverride = allowTest && req.headers[TEST_HOOK_HEADERS.STALE_HOURS]
      ? Number(req.headers[TEST_HOOK_HEADERS.STALE_HOURS])
      : undefined;
    const testMinOverride = allowTest && req.headers[TEST_HOOK_HEADERS.MIN_SECONDS]
      ? Number(req.headers[TEST_HOOK_HEADERS.MIN_SECONDS])
      : undefined;

    await checkAndCloseStaleTimer(userId, timeZone, testStaleOverride, testMinOverride);

    const timerRes = await pool.query(
      `SELECT at.user_id, at.enrollment_id, at.node_id, at.mode, at.started_at,
              at.paused_total_seconds, at.paused_at, at.target_seconds, at.last_ping_at,
              un.name as chapter_name, un.status as chapter_status,
              COALESCE(off.class_id, un.class_id) as class_id,
              COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
              COALESCE(sub.name, cs.display_label, cs.name, '') as subject_name
       FROM active_timers at
       JOIN user_nodes un ON at.node_id = un.id
       LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
       LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
       LEFT JOIN catalog_class cls ON off.class_id = cls.id
       LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
       LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
       LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
       WHERE at.user_id = $1
         AND un.deleted_at IS NULL
         AND un.status != 'archived'`,
      [userId]
    );

    if (timerRes.rows.length === 0) {
      res.status(200).json({ timer: null });
      return;
    }

    const row = timerRes.rows[0];
    const now = new Date();
    const effectiveEnd = row.paused_at ? new Date(row.paused_at) : now;
    const elapsedSeconds = Math.max(
      0,
      Math.floor((effectiveEnd.getTime() - new Date(row.started_at).getTime()) / 1000) - (row.paused_total_seconds || 0)
    );

    res.status(200).json({
      timer: {
        user_id: row.user_id,
        enrollment_id: row.enrollment_id,
        node_id: row.node_id,
        mode: row.mode,
        started_at: row.started_at,
        target_seconds: row.target_seconds,
        elapsed_seconds: elapsedSeconds,
        is_paused: row.paused_at !== null,
        paused_total_seconds: row.paused_total_seconds,
        last_ping_at: row.last_ping_at,
        chapter: {
          id: row.node_id,
          name: row.chapter_name,
          subject: row.subject_name || '',
          class_id: row.class_id,
          class_name: row.class_name || null,
          status: row.chapter_status,
        },
      },
    });
  } catch (err: any) {
    console.error('[Timer GET error]', err);
    res.status(500).json({ error: 'Failed to retrieve running timer' });
  }
});

/**
 * POST /api/timer/start
 * Body: { node_id, mode, target_seconds? }
 * Refuses second timer with 409 TIMER_ALREADY_RUNNING.
 */
timerRouter.post('/start', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { node_id, mode, target_seconds } = req.body || {};

    if (!node_id) {
      res.status(400).json({ error: 'node_id is required' });
      return;
    }

    const timeZone = await getUserTimezone(userId);
    const allowTest = isTestHookAllowed(req);
    const testStaleOverride = allowTest && req.headers[TEST_HOOK_HEADERS.STALE_HOURS]
      ? Number(req.headers[TEST_HOOK_HEADERS.STALE_HOURS])
      : undefined;
    const testMinOverride = allowTest && req.headers[TEST_HOOK_HEADERS.MIN_SECONDS]
      ? Number(req.headers[TEST_HOOK_HEADERS.MIN_SECONDS])
      : undefined;

    await checkAndCloseStaleTimer(userId, timeZone, testStaleOverride, testMinOverride);

    // 1. Check if user already has an active timer
    const existingRes = await pool.query(
      `SELECT at.*, un.name as chapter_name
       FROM active_timers at
       JOIN user_nodes un ON at.node_id = un.id
       WHERE at.user_id = $1`,
      [userId]
    );

    if (existingRes.rows.length > 0) {
      const existing = existingRes.rows[0];
      const now = new Date();
      const effectiveEnd = existing.paused_at ? new Date(existing.paused_at) : now;
      const elapsed = Math.max(
        0,
        Math.floor((effectiveEnd.getTime() - new Date(existing.started_at).getTime()) / 1000) - (existing.paused_total_seconds || 0)
      );

      res.status(409).json({
        error: 'TIMER_ALREADY_RUNNING',
        message: 'A focus timer is already running for this student',
        timer: {
          ...existing,
          elapsed_seconds: elapsed,
          is_paused: existing.paused_at !== null,
        },
      });
      return;
    }

    // 2. Verify chapter belongs to active enrollment and is not archived
    const verified = await verifyActiveEnrollmentNode(userId, node_id);
    if (!verified) {
      res.status(404).json({ error: 'Chapter not found in active enrollment or is archived' });
      return;
    }

    const validModes = ['pomodoro', 'countdown', 'stopwatch'];
    const timerMode = validModes.includes(mode) ? mode : 'pomodoro';
    const targetSec = target_seconds ? parseInt(target_seconds, 10) : null;

    if (targetSec !== null) {
      if (targetSec < REVISION_SESSION_MIN_SET * 60 || targetSec > REVISION_SESSION_MAX_SET * 60) {
        res.status(400).json({
          error: 'INVALID_DURATION',
          message: `Timer duration must be between ${REVISION_SESSION_MIN_SET} and ${REVISION_SESSION_MAX_SET} minutes`,
        });
        return;
      }
    }

    await pool.query(
      `INSERT INTO active_timers (
         user_id, enrollment_id, node_id, mode, started_at, paused_total_seconds, target_seconds, last_ping_at
       )
       VALUES ($1, $2, $3, $4, now(), 0, $5, now())`,
      [userId, verified.activeEnrollmentId, verified.chapterId, timerMode, targetSec]
    );

    const timerRowRes = await pool.query(
      `SELECT at.user_id, at.enrollment_id, at.node_id, at.mode, at.started_at,
              at.paused_total_seconds, at.paused_at, at.target_seconds, at.last_ping_at,
              un.name as chapter_name, un.status as chapter_status,
              COALESCE(off.class_id, un.class_id) as class_id,
              COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
              COALESCE(sub.name, cs.display_label, cs.name, '') as subject_name
       FROM active_timers at
       JOIN user_nodes un ON at.node_id = un.id
       LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
       LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
       LEFT JOIN catalog_class cls ON off.class_id = cls.id
       LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
       LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
       LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
       WHERE at.user_id = $1`,
      [userId]
    );

    const row = timerRowRes.rows[0];

    res.status(201).json({
      success: true,
      timer: {
        user_id: row.user_id,
        enrollment_id: row.enrollment_id,
        node_id: row.node_id,
        mode: row.mode,
        started_at: row.started_at,
        target_seconds: row.target_seconds,
        elapsed_seconds: 0,
        is_paused: false,
        paused_total_seconds: 0,
        last_ping_at: row.last_ping_at,
        chapter: {
          id: row.node_id,
          name: row.chapter_name,
          subject: row.subject_name || '',
          class_id: row.class_id,
          class_name: row.class_name || null,
          status: row.chapter_status,
        },
      },
    });
  } catch (err: any) {
    console.error('[Timer Start error]', err);
    res.status(500).json({ error: 'Failed to start timer' });
  }
});

/**
 * POST /api/timer/pause
 */
timerRouter.post('/pause', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const existing = await pool.query(
      `SELECT * FROM active_timers WHERE user_id = $1`,
      [userId]
    );

    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'No active timer found' });
      return;
    }

    if (existing.rows[0].paused_at !== null) {
      res.status(200).json({ success: true, timer: existing.rows[0], is_paused: true });
      return;
    }

    const updateRes = await pool.query(
      `UPDATE active_timers
       SET paused_at = now(), last_ping_at = now()
       WHERE user_id = $1
       RETURNING *`,
      [userId]
    );

    res.status(200).json({ success: true, timer: updateRes.rows[0], is_paused: true });
  } catch (err: any) {
    console.error('[Timer Pause error]', err);
    res.status(500).json({ error: 'Failed to pause timer' });
  }
});

/**
 * POST /api/timer/resume
 */
timerRouter.post('/resume', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const existing = await pool.query(
      `SELECT * FROM active_timers WHERE user_id = $1`,
      [userId]
    );

    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'No active timer found' });
      return;
    }

    const row = existing.rows[0];
    if (row.paused_at === null) {
      res.status(200).json({ success: true, timer: row, is_paused: false });
      return;
    }

    const additionalPaused = Math.max(
      0,
      Math.floor((Date.now() - new Date(row.paused_at).getTime()) / 1000)
    );

    const updateRes = await pool.query(
      `UPDATE active_timers
       SET paused_total_seconds = paused_total_seconds + $2,
           paused_at = NULL,
           last_ping_at = now()
       WHERE user_id = $1
       RETURNING *`,
      [userId, additionalPaused]
    );

    res.status(200).json({ success: true, timer: updateRes.rows[0], is_paused: false });
  } catch (err: any) {
    console.error('[Timer Resume error]', err);
    res.status(500).json({ error: 'Failed to resume timer' });
  }
});

/**
 * POST /api/timer/ping
 */
timerRouter.post('/ping', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const updateRes = await pool.query(
      `UPDATE active_timers
       SET last_ping_at = now()
       WHERE user_id = $1
       RETURNING user_id`,
      [userId]
    );

    if (updateRes.rows.length === 0) {
      res.status(404).json({ error: 'No active timer found' });
      return;
    }

    res.status(200).json({ success: true });
  } catch (err: any) {
    console.error('[Timer Ping error]', err);
    res.status(500).json({ error: 'Failed to ping timer' });
  }
});

/**
 * POST /api/timer/stop
 * Saves the session with real focused seconds, deletes active timer.
 * If elapsed < MIN_SESSION_SECONDS, discards session and saves nothing.
 * Splits sessions crossing local midnight into two sessions.
 * Sets chapter status: untouched -> in_progress (never sets done).
 */
timerRouter.post('/stop', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);

    const existing = await pool.query(
      `SELECT * FROM active_timers WHERE user_id = $1`,
      [userId]
    );

    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'No active timer found to stop' });
      return;
    }

    const row = existing.rows[0];
    const now = new Date();
    const effectiveEnd = row.paused_at ? new Date(row.paused_at) : now;
    const actualSeconds = Math.max(
      0,
      Math.floor((effectiveEnd.getTime() - new Date(row.started_at).getTime()) / 1000) - (row.paused_total_seconds || 0)
    );

    // Always delete the active timer upon stop
    await pool.query(`DELETE FROM active_timers WHERE user_id = $1`, [userId]);

    const allowTest = isTestHookAllowed(req);
    const minSec = allowTest && req.headers[TEST_HOOK_HEADERS.MIN_SECONDS]
      ? Number(req.headers[TEST_HOOK_HEADERS.MIN_SECONDS])
      : MIN_SESSION_SECONDS;

    if (actualSeconds < minSec) {
      res.status(200).json({
        success: true,
        discarded: true,
        seconds: actualSeconds,
        message: 'Session under minimum threshold discarded',
      });
      return;
    }

    // Split at local midnight if applicable
    const splitParts = splitSessionAtMidnight(new Date(row.started_at), effectiveEnd, actualSeconds, timeZone);
    const savedSessions = [];

    for (const part of splitParts) {
      const insertRes = await pool.query(
        `INSERT INTO focus_sessions (
           user_id, enrollment_id, node_id, subject_id, chapter_id, mode,
           planned_seconds, actual_seconds, duration_seconds, seconds_focused,
           started_at, ended_at, completed
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id, started_at, ended_at, seconds_focused, mode`,
        [
          userId,
          row.enrollment_id,
          row.node_id,
          null,
          row.node_id,
          row.mode,
          row.target_seconds || 1500,
          part.seconds_focused,
          part.seconds_focused,
          part.seconds_focused,
          part.started_at,
          part.ended_at,
          true,
        ]
      );
      const sId = insertRes.rows[0]?.id;
      if (sId) {
        await awardFocusSessionXpAndStreak(userId, sId, part.seconds_focused, part.plan_date, timeZone, row.enrollment_id);
      }
      savedSessions.push({ ...insertRes.rows[0], plan_date: part.plan_date });
    }

    // Real-activity rule: move untouched -> in_progress (never sets done)
    await applyRealActivityRule(userId, row.node_id);

    const firstRevMinSec = allowTest && req.headers[TEST_HOOK_HEADERS.FIRST_REV_SECONDS]
      ? Number(req.headers[TEST_HOOK_HEADERS.FIRST_REV_SECONDS])
      : FIRST_REVISION_MIN_MINUTES * 60;
    if (actualSeconds >= firstRevMinSec) {
      await triggerFirstRevisionIfNeeded(userId, row.node_id, timeZone);
    }

    res.status(200).json({
      success: true,
      discarded: false,
      seconds: actualSeconds,
      sessions: savedSessions,
    });
  } catch (err: any) {
    console.error('[Timer Stop error]', err);
    res.status(500).json({ error: 'Failed to stop timer', details: err.message });
  }
});

// ============================================================================
// TODAY API: /api/today
// ============================================================================

/**
 * GET /api/today?date=
 * Returns in ONE call:
 * - plan items (each with minutes studied that day)
 * - also_studied (sessions that day on chapters NOT in the plan)
 * - total_focus_seconds
 * - active_timer
 * All numbers derived from session rows (one source of truth).
 */
todayRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);
    const targetDate = req.query.date ? String(req.query.date) : getLocalDateString(new Date(), timeZone);

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(200).json({
        date: targetDate,
        total_focus_seconds: 0,
        total_focus_minutes: 0,
        plan_items: [],
        also_studied: [],
        active_timer: null,
      });
      return;
    }

    // Check stale timer
    const allowTest = isTestHookAllowed(req);
    const testStaleOverride = allowTest && req.headers[TEST_HOOK_HEADERS.STALE_HOURS]
      ? Number(req.headers[TEST_HOOK_HEADERS.STALE_HOURS])
      : undefined;
    const testMinOverride = allowTest && req.headers[TEST_HOOK_HEADERS.MIN_SECONDS]
      ? Number(req.headers[TEST_HOOK_HEADERS.MIN_SECONDS])
      : undefined;
    await checkAndCloseStaleTimer(userId, timeZone, testStaleOverride, testMinOverride);

    // Auto-close past days with defaults if unclosed
    await autoCloseUnclosedPastDays(userId, activeEnr.id, timeZone);

    // 1. Fetch running timer if any
    const timerRes = await pool.query(
      `SELECT at.user_id, at.enrollment_id, at.node_id, at.mode, at.started_at,
              at.paused_total_seconds, at.paused_at, at.target_seconds, at.last_ping_at,
              COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as chapter_name,
              un.status as chapter_status,
              COALESCE(off.class_id, un.class_id) as class_id,
              COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
              COALESCE(sub.name, cs.display_label, cs.name, 'Subject') as subject_name
       FROM active_timers at
       JOIN user_nodes un ON at.node_id = un.id
       LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
       LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
       LEFT JOIN catalog_class cls ON off.class_id = cls.id
       LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
       LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
       LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
       WHERE at.user_id = $1
         AND un.deleted_at IS NULL
         AND un.status != 'archived'`,
      [userId]
    );

    let activeTimer = null;
    if (timerRes.rows.length > 0) {
      const row = timerRes.rows[0];
      const now = new Date();
      const effectiveEnd = row.paused_at ? new Date(row.paused_at) : now;
      const elapsed = Math.max(
        0,
        Math.floor((effectiveEnd.getTime() - new Date(row.started_at).getTime()) / 1000) - (row.paused_total_seconds || 0)
      );

      activeTimer = {
        node_id: row.node_id,
        mode: row.mode,
        started_at: row.started_at,
        target_seconds: row.target_seconds,
        elapsed_seconds: elapsed,
        is_paused: row.paused_at !== null,
        chapter: {
          id: row.node_id,
          name: row.chapter_name,
          subject: row.subject_name || '',
          class_id: row.class_id,
          class_name: row.class_name,
          status: row.chapter_status,
        },
      };
    }

    // 2. Fetch plan items for that day
    const planItemsRes = await pool.query(
      `SELECT pi.id, pi.plan_date, pi.node_id, pi.subtopic_id, pi.target_minutes, pi.sort_order,
              pi.is_revision, pi.carried_from_date, pi.created_at,
              COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as chapter_name,
              un.status as chapter_status,
              COALESCE(off.class_id, un.class_id) as class_id,
              COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
              COALESCE(sub.name, cs.display_label, cs.name, 'Subject') as subject_name
       FROM plan_items pi
       JOIN user_nodes un ON pi.node_id = un.id
       LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
       LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
       LEFT JOIN catalog_class cls ON off.class_id = cls.id
       LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
       LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
       LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
       WHERE pi.user_id = $1
         AND pi.enrollment_id = $2
         AND pi.plan_date = $3
         AND pi.deleted_at IS NULL
         AND un.deleted_at IS NULL
         AND un.status != 'archived'
       ORDER BY pi.sort_order ASC, pi.created_at ASC`,
      [userId, activeEnr.id, targetDate]
    );

    // 3. Fetch all focus sessions for student on targetDate (scoped to active enrollment)
    const sessionsRes = await pool.query(
      `SELECT fs.id, COALESCE(fs.node_id, fs.chapter_id) as node_id,
              COALESCE(fs.seconds_focused, fs.actual_seconds, fs.duration_seconds, 0) as seconds,
              fs.started_at, fs.ended_at, fs.mode,
              COALESCE(un.name, ch_cat.display_label, ch_cat.name, 'Chapter') as chapter_name,
              un.status as chapter_status,
              COALESCE(off.class_id, un.class_id) as class_id,
              COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) as class_name,
              COALESCE(sub.name, cs.display_label, cs.name, 'Subject') as subject_name
       FROM focus_sessions fs
       JOIN user_nodes un ON un.id = COALESCE(fs.node_id, fs.chapter_id)
       LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id
       LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
       LEFT JOIN catalog_class cls ON off.class_id = cls.id
       LEFT JOIN catalog_class custom_cls ON un.class_id = custom_cls.id
       LEFT JOIN user_nodes sec ON un.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes sub ON (sub.id = un.parent_id OR sub.id = sec.parent_id) AND sub.level = 'subject'
       LEFT JOIN catalog_subject cs ON sub.catalog_id = cs.id
       WHERE fs.user_id = $1
         AND fs.enrollment_id = $2
         AND (fs.started_at AT TIME ZONE $4)::date = $3::date
         AND un.deleted_at IS NULL
         AND un.status != 'archived'`,
      [userId, activeEnr.id, targetDate, timeZone]
    );

    // Aggregate sessions by chapter node_id
    const secondsByNode: Record<string, number> = {};
    const metaByNode: Record<string, any> = {};
    let totalFocusSeconds = 0;

    for (const session of sessionsRes.rows) {
      const sec = parseInt(session.seconds, 10) || 0;
      totalFocusSeconds += sec;
      const nId = session.node_id;
      secondsByNode[nId] = (secondsByNode[nId] || 0) + sec;
      if (!metaByNode[nId]) {
        metaByNode[nId] = {
          node_id: nId,
          chapter_name: session.chapter_name,
          subject_name: session.subject_name || '',
          class_id: session.class_id,
          class_name: session.class_name,
          chapter_status: session.chapter_status,
        };
      }
    }

    // 4. Attach minutes studied to plan items
    const plannedNodeIds = new Set<string>();
    const planItems = planItemsRes.rows.map((item) => {
      plannedNodeIds.add(item.node_id);
      const studiedSeconds = secondsByNode[item.node_id] || 0;
      return {
        ...item,
        seconds_studied: studiedSeconds,
        minutes_studied: Math.floor(studiedSeconds / 60),
      };
    });

    // 5. Build also_studied list (chapters studied on targetDate NOT in the plan)
    const alsoStudied = [];
    for (const [nodeId, sec] of Object.entries(secondsByNode)) {
      if (!plannedNodeIds.has(nodeId)) {
        const meta = metaByNode[nodeId];
        alsoStudied.push({
          node_id: nodeId,
          chapter_name: meta?.chapter_name || 'Chapter',
          subject_name: meta?.subject_name || '',
          class_id: meta?.class_id || null,
          class_name: meta?.class_name || null,
          chapter_status: meta?.chapter_status || 'in_progress',
          seconds_studied: sec,
          minutes_studied: Math.floor(sec / 60),
        });
      }
    }

    const closedRes = await pool.query(
      `SELECT * FROM closed_days WHERE user_id = $1 AND enrollment_id = $2 AND day = $3`,
      [userId, activeEnr.id, targetDate]
    );
    const streakInfo = await getStudentStreakAndXp(userId, activeEnr.id, timeZone);
    const xpTodayRes = await pool.query(
      `SELECT COALESCE(SUM(points), 0) as total
       FROM xp_events
       WHERE user_id = $1
         AND enrollment_id = $2
         AND (created_at AT TIME ZONE $3)::date = $4::date`,
      [userId, activeEnr.id, timeZone, targetDate]
    );

    res.status(200).json({
      date: targetDate,
      total_focus_seconds: totalFocusSeconds,
      total_focus_minutes: Math.floor(totalFocusSeconds / 60),
      plan_items: planItems,
      also_studied: alsoStudied,
      active_timer: activeTimer,
      is_closed: closedRes.rows.length > 0,
      closed_record: closedRes.rows[0] || null,
      streak: streakInfo.streak,
      total_xp: streakInfo.totalXp,
      xp_today: parseInt(xpTodayRes.rows[0]?.total || '0', 10),
    });
  } catch (err: any) {
    console.error('[Today GET error]', err);
    res.status(500).json({ error: 'Failed to retrieve today overview' });
  }
});

/**
 * GET /api/today/close-status?date=
 * Returns whether today (or specified date) has already been closed.
 */
todayRouter.get('/close-status', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);
    const targetDate = req.query.date ? String(req.query.date) : getLocalDateString(new Date(), timeZone);

    const activeEnr = await getActiveUserEnrollment(userId);
    const closedRes = activeEnr
      ? await pool.query(
          `SELECT * FROM closed_days WHERE user_id = $1 AND enrollment_id = $2 AND day = $3`,
          [userId, activeEnr.id, targetDate]
        )
      : { rows: [] };

    res.status(200).json({
      date: targetDate,
      is_closed: closedRes.rows.length > 0,
      closed_record: closedRes.rows[0] || null,
    });
  } catch (err: any) {
    console.error('[Today Close-Status error]', err);
    res.status(500).json({ error: 'Failed to check day close status' });
  }
});

/**
 * POST /api/today/close
 * Single-action "Finish today" endpoint.
 * Idempotent: pressing again returns existing closed summary without changes.
 * Handles unfinished chapters: defaults to 'move_to_tomorrow', or 'remove'.
 * Awards 20 XP plan bonus if every planned chapter reached its target and study occurred.
 */
todayRouter.post('/close', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);
    const targetDate = req.body?.date ? String(req.body.date) : getLocalDateString(new Date(), timeZone);
    const actions: Array<{ item_id: string; action: 'move_to_tomorrow' | 'remove' }> = req.body?.actions || [];

    const activeEnr = await getActiveUserEnrollment(userId);
    if (!activeEnr) {
      res.status(404).json({ error: 'No active enrollment found' });
      return;
    }

    // 1. Idempotency check: if day is already closed, return existing closure
    const existingClosed = await pool.query(
      `SELECT * FROM closed_days WHERE user_id = $1 AND enrollment_id = $2 AND day = $3`,
      [userId, activeEnr.id, targetDate]
    );

    const streakInfo = await getStudentStreakAndXp(userId, activeEnr.id, timeZone);

    if (existingClosed.rows.length > 0) {
      const rec = existingClosed.rows[0];
      res.status(200).json({
        success: true,
        already_closed: true,
        message: 'Day is already closed',
        summary: {
          day: rec.day,
          total_focus_minutes: rec.total_focus_minutes,
          planned_done: rec.planned_done,
          planned_total: rec.planned_total,
          unplanned_studied: rec.unplanned_studied,
          xp_earned: rec.xp_earned,
          streak_days: streakInfo.streak,
        },
      });
      return;
    }

    // 2. Fetch today's plan items and sessions to derive summary
    const planItemsRes = await pool.query(
      `SELECT pi.id, pi.node_id, pi.subtopic_id, pi.target_minutes, pi.sort_order
       FROM plan_items pi
       WHERE pi.user_id = $1
         AND pi.enrollment_id = $2
         AND pi.plan_date = $3
         AND pi.deleted_at IS NULL`,
      [userId, activeEnr.id, targetDate]
    );

    const sessionsRes = await pool.query(
      `SELECT COALESCE(fs.node_id, fs.chapter_id) as node_id,
              COALESCE(fs.seconds_focused, fs.actual_seconds, fs.duration_seconds, 0) as seconds
       FROM focus_sessions fs
       WHERE fs.user_id = $1
         AND fs.enrollment_id = $2
         AND (fs.started_at AT TIME ZONE $3)::date = $4::date`,
      [userId, activeEnr.id, timeZone, targetDate]
    );

    const secondsByNode: Record<string, number> = {};
    let totalFocusSeconds = 0;
    for (const s of sessionsRes.rows) {
      const sec = parseInt(s.seconds, 10) || 0;
      totalFocusSeconds += sec;
      const nId = s.node_id;
      secondsByNode[nId] = (secondsByNode[nId] || 0) + sec;
    }

    const plannedNodeIds = new Set<string>();
    let plannedDone = 0;
    const plannedTotal = planItemsRes.rows.length;
    const unfinishedItems: typeof planItemsRes.rows = [];

    for (const item of planItemsRes.rows) {
      plannedNodeIds.add(item.node_id);
      const studiedSec = secondsByNode[item.node_id] || 0;
      const studiedMin = Math.floor(studiedSec / 60);
      const targetMin = item.target_minutes || 1;
      if (studiedMin >= targetMin) {
        plannedDone++;
      } else {
        unfinishedItems.push(item);
      }
    }

    let unplannedStudiedCount = 0;
    for (const nodeId of Object.keys(secondsByNode)) {
      if (!plannedNodeIds.has(nodeId)) {
        unplannedStudiedCount++;
      }
    }

    // 3. Award Plan Bonus XP if eligible
    // "20 XP once per day when every planned chapter reached its target (or had a session)"
    // "Planning alone = 0 XP"
    let planBonusAwarded = false;
    if (plannedTotal > 0 && plannedDone === plannedTotal && totalFocusSeconds > 0) {
      const bonusKey = `plan_bonus_${userId}_${activeEnr.id}_${targetDate}`;
      const bonusRes = await pool.query(
        `INSERT INTO xp_events (user_id, enrollment_id, reason, points, xp_amount, event_key)
         VALUES ($1, $2, 'plan_bonus', $3, $3, $4)
         ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING
         RETURNING id`,
        [userId, activeEnr.id, PLAN_BONUS_XP, bonusKey]
      );
      if (bonusRes.rows.length > 0) {
        planBonusAwarded = true;
      }
    }

    // 4. Carry over unfinished items
    const tomorrowStr = getNextDateStr(targetDate);
    const actionMap = new Map(actions.map((a) => [a.item_id, a.action]));

    for (const item of unfinishedItems) {
      const action = actionMap.get(item.id) || 'move_to_tomorrow';
      if (action === 'move_to_tomorrow') {
        const existingTomorrow = await pool.query(
          `SELECT id FROM plan_items
           WHERE user_id = $1 AND enrollment_id = $2 AND node_id = $3 AND plan_date = $4 AND deleted_at IS NULL`,
          [userId, activeEnr.id, item.node_id, tomorrowStr]
        );
        if (existingTomorrow.rows.length === 0) {
          await pool.query(
            `INSERT INTO plan_items (user_id, enrollment_id, node_id, subtopic_id, plan_date, target_minutes, sort_order, carried_from_date)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              userId,
              activeEnr.id,
              item.node_id,
              item.subtopic_id,
              tomorrowStr,
              item.target_minutes,
              item.sort_order,
              targetDate,
            ]
          );
        }
      }
    }

    // 5. XP earned today
    const xpTodayRes = await pool.query(
      `SELECT COALESCE(SUM(points), 0) as total
       FROM xp_events
       WHERE user_id = $1
         AND enrollment_id = $2
         AND (created_at AT TIME ZONE $3)::date = $4::date`,
      [userId, activeEnr.id, timeZone, targetDate]
    );
    const xpEarnedToday = parseInt(xpTodayRes.rows[0]?.total || '0', 10);
    const totalFocusMinutes = Math.floor(totalFocusSeconds / 60);

    // 6. Record closure in closed_days
    await pool.query(
      `INSERT INTO closed_days (
         user_id, enrollment_id, day, total_focus_minutes,
         planned_done, planned_total, unplanned_studied,
         xp_earned, streak_days
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (user_id, enrollment_id, day) DO UPDATE
         SET total_focus_minutes = EXCLUDED.total_focus_minutes,
             planned_done = EXCLUDED.planned_done,
             planned_total = EXCLUDED.planned_total,
             unplanned_studied = EXCLUDED.unplanned_studied,
             xp_earned = EXCLUDED.xp_earned,
             streak_days = EXCLUDED.streak_days`,
      [
        userId,
        activeEnr.id,
        targetDate,
        totalFocusMinutes,
        plannedDone,
        plannedTotal,
        unplannedStudiedCount,
        xpEarnedToday,
        streakInfo.streak,
      ]
    );

    // Contextual message
    let message = 'Day finished';
    if (totalFocusMinutes === 0 && plannedTotal === 0) {
      message = 'No study today. Tomorrow is a fresh start.';
    } else if (totalFocusMinutes > 0 && plannedTotal === 0) {
      message = 'You studied without a plan, and it counts.';
    }

    res.status(200).json({
      success: true,
      already_closed: false,
      message,
      summary: {
        day: targetDate,
        total_focus_minutes: totalFocusMinutes,
        planned_done: plannedDone,
        planned_total: plannedTotal,
        unplanned_studied: unplannedStudiedCount,
        xp_earned: xpEarnedToday,
        plan_bonus_awarded: planBonusAwarded,
        streak_days: streakInfo.streak,
      },
    });
  } catch (err: any) {
    console.error('[Today Close error]', err);
    res.status(500).json({ error: 'Failed to close the day' });
  }
});

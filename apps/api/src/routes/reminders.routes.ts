import express, { Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getUserTimezone, getPreviousDateStr } from './planAndTimer.routes.js';
import { getActiveUserEnrollment } from '../lib/syllabusQueries.js';
import {
  getLocalDateString,
  MAX_REMINDERS_PER_DAY,
  QUIET_HOURS_START,
  QUIET_HOURS_END,
  DEFAULT_MORNING_REMINDER_TIME,
  DEFAULT_EVENING_REMINDER_TIME,
  DEFAULT_TIMER_ALARM_SOUND,
  DEFAULT_TIMER_ALARM_VOLUME,
} from '@smaran/shared';

export const remindersRouter = express.Router();

/**
 * Returns current local time in HH:MM format for a given timezone.
 */
function getLocalTimeString(date: Date, timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return formatter.format(date);
  } catch {
    return '12:00';
  }
}

/**
 * Calculates current active streak count ending yesterday or today.
 */
async function getCurrentStreakDays(userId: string, todayStr: string, enrollmentId?: string): Promise<number> {
  let targetEnrollmentId = enrollmentId;
  if (!targetEnrollmentId) {
    const activeEnr = await getActiveUserEnrollment(userId);
    targetEnrollmentId = activeEnr?.id;
  }
  if (!targetEnrollmentId) return 0;

  const res = await pool.query<{ day: string; active: boolean }>(
    `SELECT day::text, active
     FROM streak_days
     WHERE user_id = $1 AND enrollment_id = $2 AND active = true AND day <= $3::date
     ORDER BY day DESC
     LIMIT 35`,
    [userId, targetEnrollmentId, todayStr]
  );

  if (res.rows.length === 0) return 0;

  let streak = 0;
  const hasToday = res.rows.some((r) => r.day === todayStr);
  let checkDateStr = hasToday ? todayStr : getPreviousDateStr(todayStr);

  for (let i = 0; i < 35; i++) {
    const row = res.rows.find((r) => r.day === checkDateStr);
    if (row && row.active) {
      streak++;
      checkDateStr = getPreviousDateStr(checkDateStr);
    } else {
      break;
    }
  }

  return streak;
}

/**
 * Evaluates and generates in-app reminders for a user if conditions match.
 * Enforces:
 * - Max 3 reminders per day
 * - Never more than one of the same type per day
 * - Quiet hours (22:00 to 07:00)
 * - Pause all for today check
 */
export async function generateRemindersForUser(userId: string, force = false): Promise<void> {
  try {
    const timeZone = await getUserTimezone(userId);
    const activeEnr = await getActiveUserEnrollment(userId);
    const now = new Date();
    const todayStr = getLocalDateString(now, timeZone);
    const currentTimeStr = getLocalTimeString(now, timeZone);

    // Fetch user settings
    let settingsRes = await pool.query(
      `SELECT reminders_enabled, revision_reminders, morning_reminder_time::text as morning_reminder_time,
              study_reminders, close_day_reminders, evening_reminder_time::text as evening_reminder_time,
              streak_reminders, paused_reminders_date::text as paused_reminders_date
       FROM user_settings
       WHERE user_id = $1`,
      [userId]
    );

    if (settingsRes.rows.length === 0) {
      // Create default settings row if missing
      await pool.query(
        `INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
        [userId]
      );
      settingsRes = await pool.query(
        `SELECT reminders_enabled, revision_reminders, morning_reminder_time::text as morning_reminder_time,
                study_reminders, close_day_reminders, evening_reminder_time::text as evening_reminder_time,
                streak_reminders, paused_reminders_date::text as paused_reminders_date
         FROM user_settings
         WHERE user_id = $1`,
        [userId]
      );
    }

    const settings = settingsRes.rows[0];
    if (!settings || settings.reminders_enabled === false) return;
    if (settings.paused_reminders_date === todayStr) return;

    // Check daily limit (max 3 reminders per day)
    const countRes = await pool.query<{ count: string }>(
      `SELECT count(*)::text as count
       FROM notifications
       WHERE user_id = $1 AND (sent_at AT TIME ZONE $2)::date = $3::date`,
      [userId, timeZone, todayStr]
    );
    let todayCount = parseInt(countRes.rows[0]?.count || '0', 10);
    if (todayCount >= MAX_REMINDERS_PER_DAY && !force) return;

    // Query types already sent today
    const sentRes = await pool.query<{ kind: string }>(
      `SELECT DISTINCT kind
       FROM notifications
       WHERE user_id = $1 AND (sent_at AT TIME ZONE $2)::date = $3::date`,
      [userId, timeZone, todayStr]
    );
    const sentKinds = new Set(sentRes.rows.map((r) => r.kind));

    // Quiet hours: 22:00 to 07:00
    const inQuietHours = currentTimeStr >= QUIET_HOURS_START || currentTimeStr < QUIET_HOURS_END;

    // 1. REVISION DUE REMINDER
    // Trigger: morning time reached, revisions due today, not sent today
    const morningTime = settings.morning_reminder_time || DEFAULT_MORNING_REMINDER_TIME;
    if (
      settings.revision_reminders !== false &&
      (currentTimeStr >= morningTime || force) &&
      !sentKinds.has('revision_due') &&
      todayCount < MAX_REMINDERS_PER_DAY
    ) {
      // Quiet hours check
      if (!inQuietHours || force) {
        const revCountRes = await pool.query<{ count: string }>(
          `SELECT count(*)::text as count
           FROM chapter_revisions cr
           JOIN user_nodes un ON cr.node_id = un.id
           WHERE cr.user_id = $1
             AND cr.scheduled_date = $2::date
             AND cr.status = 'pending'
             AND un.deleted_at IS NULL
             AND un.status != 'archived'`,
          [userId, todayStr]
        );
        const dueCount = parseInt(revCountRes.rows[0]?.count || '0', 10);

        if (dueCount > 0) {
          const title = 'Revision due';
          const msg = `${dueCount} ${dueCount === 1 ? 'revision' : 'revisions'} due today`;
          await pool.query(
            `INSERT INTO notifications (user_id, kind, payload, channel, sent_at)
             VALUES ($1, 'revision_due', $2, 'in_app', now())`,
            [userId, JSON.stringify({ title, message: msg, link: '/study?tab=revise', count: dueCount })]
          );
          sentKinds.add('revision_due');
          todayCount++;
        }
      }
    }

    // 2. CLOSE THE DAY REMINDER
    // Trigger: evening time reached, today had plan or study, day not closed yet, not sent today
    const eveningTime = settings.evening_reminder_time || DEFAULT_EVENING_REMINDER_TIME;
    if (
      settings.close_day_reminders !== false &&
      (currentTimeStr >= eveningTime || force) &&
      !sentKinds.has('close_day') &&
      todayCount < MAX_REMINDERS_PER_DAY
    ) {
      if (!inQuietHours || force) {
        // Check if day is already closed
        const closedRes = await pool.query(
          `SELECT id FROM closed_days WHERE user_id = $1 AND enrollment_id = $2 AND day = $3::date`,
          [userId, activeEnr?.id || null, todayStr]
        );
        if (closedRes.rows.length === 0) {
          // Check if user had a plan or study today
          const actRes = await pool.query<{ has_act: boolean }>(
            `SELECT (
               EXISTS (SELECT 1 FROM plan_items WHERE user_id = $1 AND enrollment_id = $4 AND plan_date = $2::date AND deleted_at IS NULL)
               OR
               EXISTS (SELECT 1 FROM focus_sessions WHERE user_id = $1 AND enrollment_id = $4 AND (started_at AT TIME ZONE $3)::date = $2::date)
             ) as has_act`,
            [userId, todayStr, timeZone, activeEnr?.id || null]
          );

          if (actRes.rows[0]?.has_act) {
            const title = 'Close the day';
            const msg = 'Review your focus and wrap up your day';
            await pool.query(
              `INSERT INTO notifications (user_id, kind, payload, channel, sent_at)
               VALUES ($1, 'close_day', $2, 'in_app', now())`,
              [userId, JSON.stringify({ title, message: msg, link: '/today' })]
            );
            sentKinds.add('close_day');
            todayCount++;
          }
        }
      }
    }

    // 3. STREAK AT RISK REMINDER
    // Trigger: 2 hours before midnight (22:00), streak >= 3 days, 0 study/revision done today
    if (
      settings.streak_reminders !== false &&
      (currentTimeStr >= '22:00' || force) &&
      !sentKinds.has('streak_at_risk') &&
      todayCount < MAX_REMINDERS_PER_DAY
    ) {
      const streak = await getCurrentStreakDays(userId, todayStr, activeEnr?.id);
      if (streak >= 3) {
        // Check if anything studied/completed today
        const doneTodayRes = await pool.query<{ done: boolean }>(
          `SELECT (
             EXISTS (
               SELECT 1 FROM focus_sessions
               WHERE user_id = $1 AND enrollment_id = $4 AND (started_at AT TIME ZONE $2)::date = $3::date AND seconds_focused >= 60
             )
             OR
             EXISTS (
               SELECT 1 FROM chapter_revisions
               WHERE user_id = $1 AND enrollment_id = $4 AND status = 'completed' AND (completed_at AT TIME ZONE $2)::date = $3::date
             )
           ) as done`,
          [userId, timeZone, todayStr, activeEnr?.id || null]
        );

        if (!doneTodayRes.rows[0]?.done) {
          const title = 'Keep your momentum';
          const msg = 'A quick 15-minute session keeps your streak alive';
          await pool.query(
            `INSERT INTO notifications (user_id, kind, payload, channel, sent_at)
             VALUES ($1, 'streak_at_risk', $2, 'in_app', now())`,
            [userId, JSON.stringify({ title, message: msg, link: '/today' })]
          );
          sentKinds.add('streak_at_risk');
          todayCount++;
        }
      }
    }
  } catch (err) {
    console.error('[generateRemindersForUser error]', err);
  }
}

/**
 * GET /api/notifications
 * Returns list of notifications and unread count.
 */
remindersRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;

    // Trigger auto-evaluation
    await generateRemindersForUser(userId);

    const notesRes = await pool.query(
      `SELECT id, kind, payload, channel, sent_at::text, read_at::text
       FROM notifications
       WHERE user_id = $1
       ORDER BY sent_at DESC
       LIMIT 30`,
      [userId]
    );

    const unreadRes = await pool.query<{ count: string }>(
      `SELECT count(*)::text as count
       FROM notifications
       WHERE user_id = $1 AND read_at IS NULL`,
      [userId]
    );

    const unreadCount = parseInt(unreadRes.rows[0]?.count || '0', 10);

    res.status(200).json({
      notifications: notesRes.rows,
      unread_count: unreadCount,
    });
  } catch (err) {
    console.error('[Notifications GET error]', err);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

/**
 * PATCH /api/notifications/:id/read
 * Marks a single notification as read.
 */
remindersRouter.patch('/:id/read', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const noteId = req.params.id;

    const updateRes = await pool.query(
      `UPDATE notifications
       SET read_at = now()
       WHERE id = $1 AND user_id = $2
       RETURNING id, read_at::text`,
      [noteId, userId]
    );

    if (updateRes.rows.length === 0) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }

    res.status(200).json({ success: true, notification: updateRes.rows[0] });
  } catch (err) {
    console.error('[Notification read error]', err);
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

/**
 * POST /api/notifications/read-all
 * Marks all notifications as read.
 */
remindersRouter.post('/read-all', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;

    await pool.query(
      `UPDATE notifications
       SET read_at = now()
       WHERE user_id = $1 AND read_at IS NULL`,
      [userId]
    );

    res.status(200).json({ success: true });
  } catch (err) {
    console.error('[Notifications read-all error]', err);
    res.status(500).json({ error: 'Failed to mark all as read' });
  }
});

/**
 * GET /api/reminders/settings
 * Retrieves student reminder and timer alarm preferences.
 */
remindersRouter.get('/settings', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);
    const todayStr = getLocalDateString(new Date(), timeZone);

    const sRes = await pool.query(
      `SELECT reminders_enabled, revision_reminders, morning_reminder_time::text as morning_reminder_time,
              study_reminders, close_day_reminders, evening_reminder_time::text as evening_reminder_time,
              streak_reminders, paused_reminders_date::text as paused_reminders_date,
              timer_alarm_enabled, timer_alarm_sound, timer_alarm_volume, timer_alarm_vibrate
       FROM user_settings
       WHERE user_id = $1`,
      [userId]
    );

    const s = sRes.rows[0] || {};
    const isPausedToday = s.paused_reminders_date === todayStr;

    res.status(200).json({
      reminders_enabled: s.reminders_enabled !== false,
      revision_reminders: s.revision_reminders !== false,
      morning_reminder_time: (s.morning_reminder_time || DEFAULT_MORNING_REMINDER_TIME).slice(0, 5),
      study_reminders: s.study_reminders !== false,
      close_day_reminders: s.close_day_reminders !== false,
      evening_reminder_time: (s.evening_reminder_time || DEFAULT_EVENING_REMINDER_TIME).slice(0, 5),
      streak_reminders: s.streak_reminders !== false,
      is_paused_today: isPausedToday,
      timer_alarm_enabled: s.timer_alarm_enabled !== false,
      timer_alarm_sound: s.timer_alarm_sound || DEFAULT_TIMER_ALARM_SOUND,
      timer_alarm_volume: s.timer_alarm_volume ?? DEFAULT_TIMER_ALARM_VOLUME,
      timer_alarm_vibrate: s.timer_alarm_vibrate !== false,
    });
  } catch (err) {
    console.error('[Reminder settings GET error]', err);
    res.status(500).json({ error: 'Failed to get reminder settings' });
  }
});

/**
 * PATCH /api/reminders/settings
 * Updates reminder and timer alarm preferences.
 */
remindersRouter.patch('/settings', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const timeZone = await getUserTimezone(userId);
    const todayStr = getLocalDateString(new Date(), timeZone);

    const {
      reminders_enabled,
      revision_reminders,
      morning_reminder_time,
      study_reminders,
      close_day_reminders,
      evening_reminder_time,
      streak_reminders,
      pause_all_today,
      timer_alarm_enabled,
      timer_alarm_sound,
      timer_alarm_volume,
      timer_alarm_vibrate,
    } = req.body || {};

    const updates: string[] = [];
    const values: any[] = [userId];

    if (reminders_enabled !== undefined) {
      values.push(Boolean(reminders_enabled));
      updates.push(`reminders_enabled = $${values.length}`);
    }
    if (revision_reminders !== undefined) {
      values.push(Boolean(revision_reminders));
      updates.push(`revision_reminders = $${values.length}`);
    }
    if (morning_reminder_time !== undefined) {
      values.push(String(morning_reminder_time));
      updates.push(`morning_reminder_time = $${values.length}`);
    }
    if (study_reminders !== undefined) {
      values.push(Boolean(study_reminders));
      updates.push(`study_reminders = $${values.length}`);
    }
    if (close_day_reminders !== undefined) {
      values.push(Boolean(close_day_reminders));
      updates.push(`close_day_reminders = $${values.length}`);
    }
    if (evening_reminder_time !== undefined) {
      values.push(String(evening_reminder_time));
      updates.push(`evening_reminder_time = $${values.length}`);
    }
    if (streak_reminders !== undefined) {
      values.push(Boolean(streak_reminders));
      updates.push(`streak_reminders = $${values.length}`);
    }
    if (pause_all_today !== undefined) {
      const pausedDate = pause_all_today ? todayStr : null;
      values.push(pausedDate);
      updates.push(`paused_reminders_date = $${values.length}`);
    }
    if (timer_alarm_enabled !== undefined) {
      values.push(Boolean(timer_alarm_enabled));
      updates.push(`timer_alarm_enabled = $${values.length}`);
    }
    if (timer_alarm_sound !== undefined) {
      values.push(String(timer_alarm_sound));
      updates.push(`timer_alarm_sound = $${values.length}`);
    }
    if (timer_alarm_volume !== undefined) {
      values.push(Math.max(0, Math.min(100, Number(timer_alarm_volume))));
      updates.push(`timer_alarm_volume = $${values.length}`);
    }
    if (timer_alarm_vibrate !== undefined) {
      values.push(Boolean(timer_alarm_vibrate));
      updates.push(`timer_alarm_vibrate = $${values.length}`);
    }

    if (updates.length > 0) {
      await pool.query(
        `UPDATE user_settings
         SET ${updates.join(', ')}
         WHERE user_id = $1`,
        values
      );
    }

    res.status(200).json({ success: true });
  } catch (err) {
    console.error('[Reminder settings PATCH error]', err);
    res.status(500).json({ error: 'Failed to update reminder settings' });
  }
});

/**
 * POST /api/reminders/trigger-check
 * Triggers an immediate reminder evaluation (supports force = true for tests).
 */
remindersRouter.post('/trigger-check', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const force = Boolean(req.body?.force);
    await generateRemindersForUser(userId, force);
    res.status(200).json({ success: true });
  } catch (err) {
    console.error('[Reminder trigger check error]', err);
    res.status(500).json({ error: 'Failed to trigger reminder check' });
  }
});

// apps/api/src/routes/leaderboard.routes.ts
// TASK P7-A: Leaderboard (Screen 16)
// Privacy protected: Zero email/phone/legal name exposed.
// Deterministic tie-breaking: points DESC, active_days DESC, first_point_time ASC, user_id ASC.

import { Router, Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';

export const leaderboardRouter = Router();

export function getIstWeekBounds(refDate: Date = new Date()): { start: Date; end: Date; weekKey: string } {
  const istOffsetMs = 5.5 * 3600 * 1000;
  const istTime = new Date(refDate.getTime() + istOffsetMs);
  const day = istTime.getUTCDay(); // 0 is Sunday, 1 is Monday ... 6 is Saturday
  const diffToMonday = day === 0 ? -6 : 1 - day;

  const y = istTime.getUTCFullYear();
  const m = istTime.getUTCMonth();
  const dt = istTime.getUTCDate() + diffToMonday;

  // Monday 00:00:00 IST in UTC time
  const mondayUtcTime = Date.UTC(y, m, dt, 0, 0, 0, 0) - istOffsetMs;
  const start = new Date(mondayUtcTime);

  // Sunday 23:59:59.999 IST in UTC
  const end = new Date(mondayUtcTime + 7 * 86400 * 1000 - 1);

  // ISO week format
  const thursdayUtcTime = mondayUtcTime + 3 * 86400 * 1000;
  const thurDate = new Date(thursdayUtcTime + istOffsetMs);
  const yearStart = new Date(Date.UTC(thurDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((thurDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weekKey = `${thurDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  return { start, end, weekKey };
}

/**
 * GET /api/leaderboard
 * Query params: period ('weekly' | 'all_time'), exam ('all' | 'boards' | 'jee' | 'neet' | 'ssc' | 'banking')
 */
leaderboardRouter.get('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const currentUserId = req.user!.id;
    const period = (req.query.period as string)?.toLowerCase() === 'all_time' ? 'all_time' : 'weekly';
    const examFilter = ((req.query.exam as string) || 'all').toLowerCase();

    const { start: weekStart, end: weekEnd } = getIstWeekBounds();
    const todayStr = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

    // Build points query with date range if period === 'weekly'
    let dateCondition = '';
    const queryParams: any[] = [];
    if (period === 'weekly') {
      queryParams.push(weekStart.toISOString(), weekEnd.toISOString());
      dateCondition = `AND x.created_at >= $1 AND x.created_at <= $2`;
    }

    // Exam condition
    let examCondition = '';
    if (examFilter !== 'all') {
      if (examFilter === 'jee') {
        examCondition = `AND LOWER(COALESCE(p.exam_type, '')) LIKE '%jee%'`;
      } else if (examFilter === 'neet') {
        examCondition = `AND LOWER(COALESCE(p.exam_type, '')) LIKE '%neet%'`;
      } else if (examFilter === 'boards') {
        examCondition = `AND (LOWER(COALESCE(p.exam_type, '')) LIKE '%board%' OR LOWER(COALESCE(p.exam_type, '')) LIKE '%cbse%' OR LOWER(COALESCE(p.exam_type, '')) LIKE '%icse%' OR LOWER(COALESCE(p.exam_type, '')) LIKE '%class%')`;
      } else if (examFilter === 'ssc') {
        examCondition = `AND LOWER(COALESCE(p.exam_type, '')) LIKE '%ssc%'`;
      } else if (examFilter === 'banking') {
        examCondition = `AND LOWER(COALESCE(p.exam_type, '')) LIKE '%bank%'`;
      }
    }

    queryParams.push(currentUserId);
    const currentUserIdParam = `$${queryParams.length}`;

    // Query aggregated points and tie-breakers across all students
    const sql = `
      SELECT 
        u.id as user_id,
        COALESCE(SUM(COALESCE(x.xp_amount, x.points, 0)), 0)::int as points,
        COUNT(DISTINCT (x.created_at AT TIME ZONE 'Asia/Kolkata')::date)::int as active_days,
        MIN(x.created_at) as first_point_time,
        COALESCE(p.leaderboard_opt_in, false) as leaderboard_opt_in,
        p.leaderboard_name,
        COALESCE(p.avatar_choice, 'owl') as avatar_choice,
        p.avatar_type,
        p.avatar_value,
        p.avatar_bg,
        p.first_name,
        COALESCE(p.exam_type, 'General') as exam_type
      FROM users u
      LEFT JOIN user_profiles p ON p.user_id = u.id
      LEFT JOIN xp_events x ON x.user_id = u.id ${dateCondition}
      WHERE (u.email IS NULL OR lower(u.email) NOT LIKE '%cramjee%') ${examCondition}
      GROUP BY u.id, p.leaderboard_opt_in, p.leaderboard_name, p.avatar_choice, p.avatar_type, p.avatar_value, p.avatar_bg, p.first_name, p.exam_type
      HAVING COALESCE(SUM(COALESCE(x.xp_amount, x.points, 0)), 0) > 0 OR u.id = ${currentUserIdParam}
      ORDER BY 
        points DESC, 
        active_days DESC, 
        first_point_time ASC NULLS LAST, 
        u.id ASC
    `;

    const rankingRes = await pool.query(sql, queryParams);
    const allRows = rankingRes.rows;

    // Fetch streak days for participants in bulk
    const userIds = allRows.map((r) => r.user_id);
    const streakMap = new Map<string, number>();
    if (userIds.length > 0) {
      const streaksRes = await pool.query(
        `SELECT user_id, day::text FROM streak_days 
         WHERE user_id = ANY($1::uuid[]) AND active = true 
         ORDER BY user_id, day DESC`,
        [userIds]
      );
      // Group by user_id
      const daysByUser = new Map<string, string[]>();
      for (const row of streaksRes.rows) {
        const list = daysByUser.get(row.user_id) || [];
        list.push(row.day);
        daysByUser.set(row.user_id, list);
      }
      for (const [uid, days] of daysByUser.entries()) {
        // Calculate consecutive days ending today or yesterday
        let count = 0;
        let expected = new Date();
        const yesterday = new Date(Date.now() - 86400000);
        const daySet = new Set(days);
        const expStrToday = expected.toISOString().slice(0, 10);
        const expStrYest = yesterday.toISOString().slice(0, 10);

        let currDate = daySet.has(expStrToday) ? expected : daySet.has(expStrYest) ? yesterday : null;
        if (currDate) {
          while (true) {
            const dateStr = currDate.toISOString().slice(0, 10);
            if (daySet.has(dateStr)) {
              count++;
              currDate = new Date(currDate.getTime() - 86400000);
            } else {
              break;
            }
          }
        }
        streakMap.set(uid, count);
      }
    }

    // Rank all participants
    const totalParticipants = allRows.length;
    let currentUserRank = totalParticipants;
    let currentUserPoints = 0;
    let currentUserStreak = streakMap.get(currentUserId) || 0;
    let currentUserOptedIn = false;
    let currentUserDisplayName = 'You';

    // Fetch previous rank for current user from leaderboard_daily_ranks for trend
    const prevRankRes = await pool.query(
      `SELECT rank FROM leaderboard_daily_ranks 
       WHERE user_id = $1 AND period = $2 AND day < $3 
       ORDER BY day DESC LIMIT 1`,
      [currentUserId, period, todayStr]
    );
    const prevRank: number | null = prevRankRes.rows.length > 0 ? prevRankRes.rows[0].rank : null;

    // Filter public entries: must be opted-in with valid nickname
    const publicList: Array<{
      rank: number;
      display_name: string;
      avatar_choice: string;
      avatar_type?: string;
      avatar_bg?: string;
      points: number;
      streak_days: number;
      trend: 'up' | 'down' | 'same';
      is_current_user: boolean;
    }> = [];

    let currentRankCounter = 1;
    for (let i = 0; i < allRows.length; i++) {
      const row = allRows[i];
      const rank = i + 1;
      const isCurrentUser = row.user_id === currentUserId;
      const streak = streakMap.get(row.user_id) || 0;

      if (isCurrentUser) {
        currentUserRank = rank;
        currentUserPoints = row.points;
        currentUserStreak = streak;
        currentUserOptedIn = Boolean(row.leaderboard_opt_in);
        currentUserDisplayName = row.leaderboard_name || 'You';
      }

      // Only opted-in users appear in public list
      if (row.leaderboard_opt_in && row.leaderboard_name && row.leaderboard_name.trim().length >= 3) {
        // Trend comparison
        let trend: 'up' | 'down' | 'same' = 'same';
        if (isCurrentUser && prevRank !== null) {
          if (rank < prevRank) trend = 'up';
          else if (rank > prevRank) trend = 'down';
        }

        const publicRank = currentRankCounter++;
        if (isCurrentUser) {
          currentUserRank = publicRank;
        }

        let publicAvatarChoice = 'owl';
        let publicAvatarType: 'emoji' | 'preset' | 'initial' = 'preset';
        let publicAvatarBg = row.avatar_bg || '#6DB8FF';

        if (row.avatar_type === 'emoji' && row.avatar_value) {
          publicAvatarType = 'emoji';
          publicAvatarChoice = row.avatar_value;
        } else if (row.avatar_type === 'preset' && row.avatar_value) {
          publicAvatarType = 'preset';
          publicAvatarChoice = row.avatar_value;
        } else {
          // Photo, initial, or unset: PRIVACY - Never show photo bytes or URL in leaderboard.
          // Show initial letter on palette background.
          publicAvatarType = 'initial';
          const nameToUse = row.leaderboard_name || row.first_name || 'Student';
          publicAvatarChoice = nameToUse.charAt(0).toUpperCase();
        }

        publicList.push({
          rank: publicRank,
          display_name: row.leaderboard_name.trim(),
          avatar_choice: publicAvatarChoice,
          avatar_type: publicAvatarType,
          avatar_bg: publicAvatarBg,
          points: row.points,
          streak_days: streak,
          trend,
          is_current_user: isCurrentUser,
        });
      }
    }

    // Top 20 public entries
    const top20 = publicList.slice(0, 20);
    const isCurrentUserInTop20 = top20.some((entry) => entry.is_current_user);

    // Determine current user trend
    let currentUserTrend: 'up' | 'down' | 'same' = 'same';
    if (prevRank !== null) {
      if (currentUserRank < prevRank) currentUserTrend = 'up';
      else if (currentUserRank > prevRank) currentUserTrend = 'down';
    }

    const topPercent = Math.max(1, Math.round((currentUserRank / Math.max(1, totalParticipants)) * 100));

    // Save/update current user's daily rank snapshot (idempotent upsert)
    await pool.query(
      `INSERT INTO leaderboard_daily_ranks (user_id, day, period, rank, points, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id, day, period) 
       DO UPDATE SET rank = $4, points = $5, updated_at = now()`,
      [currentUserId, todayStr, period, currentUserRank, currentUserPoints]
    );

    // If student moved up in rank, trigger idempotent once-per-day notification
    if (prevRank !== null && currentUserRank < prevRank) {
      const notifCheck = await pool.query(
        `SELECT id FROM notifications 
         WHERE user_id = $1 AND kind = 'leaderboard_rank_up' AND (payload->>'day') = $2`,
        [currentUserId, todayStr]
      );
      if (notifCheck.rows.length === 0) {
        await pool.query(
          `INSERT INTO notifications (user_id, kind, payload, channel, sent_at)
           VALUES ($1, 'leaderboard_rank_up', $2, 'in_app', now())`,
          [
            currentUserId,
            JSON.stringify({
              day: todayStr,
              title: 'Leaderboard rank up!',
              message: `You moved up to #${currentUserRank} on the leaderboard!`,
              rank: currentUserRank,
              link: '/progress?tab=leaderboard',
            }),
          ]
        );
      }
    }

    res.json({
      period,
      exam: examFilter,
      total_participants: totalParticipants,
      entries: top20,
      current_user: {
        rank: currentUserRank,
        points: currentUserPoints,
        streak_days: currentUserStreak,
        trend: currentUserTrend,
        opted_in: currentUserOptedIn,
        display_name: currentUserDisplayName,
        is_in_top_20: isCurrentUserInTop20,
        top_percent: topPercent,
        percentile: Math.max(0, 100 - topPercent),
      },
    });
  } catch (err: any) {
    console.error('[Leaderboard GET error]', err);
    res.status(500).json({ error: 'Failed to retrieve leaderboard data' });
  }
});

/**
 * GET /api/leaderboard/settings
 * Returns current user's opt-in status and chosen display name
 */
leaderboardRouter.get('/settings', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await pool.query(
      `SELECT leaderboard_opt_in, leaderboard_name FROM user_profiles WHERE user_id = $1`,
      [userId]
    );
    const row = result.rows[0];
    res.json({
      opted_in: Boolean(row?.leaderboard_opt_in),
      display_name: row?.leaderboard_name || '',
    });
  } catch (err: any) {
    console.error('[Leaderboard Settings GET error]', err);
    res.status(500).json({ error: 'Failed to fetch leaderboard settings' });
  }
});

/**
 * PUT /api/leaderboard/settings
 * Body: { opted_in: boolean, display_name?: string }
 */
leaderboardRouter.put('/settings', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { opted_in, display_name } = req.body;

    const shouldOptIn = Boolean(opted_in);
    let trimmedName = (display_name || '').trim();

    if (shouldOptIn) {
      if (!trimmedName) {
        const shortId = userId.replace(/-/g, '').slice(0, 4);
        trimmedName = `Student_${shortId}`;
      }
      if (trimmedName.length < 3 || trimmedName.length > 20) {
        return res.status(400).json({
          error: 'Leaderboard nickname must be between 3 and 20 characters',
        });
      }
      // Simple character safety check (alphanumeric, spaces, underscores, hyphens)
      if (!/^[a-zA-Z0-9 _-]+$/.test(trimmedName)) {
        return res.status(400).json({
          error: 'Leaderboard nickname contains invalid characters',
        });
      }
    }

    await pool.query(
      `UPDATE user_profiles 
       SET leaderboard_opt_in = $1, leaderboard_name = $2 
       WHERE user_id = $3`,
      [shouldOptIn, shouldOptIn ? trimmedName : null, userId]
    );

    res.json({
      success: true,
      opted_in: shouldOptIn,
      display_name: shouldOptIn ? trimmedName : '',
    });
  } catch (err: any) {
    console.error('[Leaderboard Settings PUT error]', err);
    res.status(500).json({ error: 'Failed to update leaderboard settings' });
  }
});


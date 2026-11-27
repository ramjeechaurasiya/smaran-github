import express, { Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getActiveUserEnrollment } from '../lib/syllabusQueries.js';
import { verifyActiveEnrollmentNode } from './notes.routes.js';

export const plannerRouter = express.Router();

/**
 * Format hierarchy path string (e.g. "JEE › Class 12 › Physics" or "JEE › Class 12 › Chemistry · Physical")
 */
function buildHierarchyPath(examType: string, subject: string, section?: string): string {
  const examClean = examType ? examType.toUpperCase() : 'EXAM';
  if (section && section.trim()) {
    return `${examClean} › ${subject} · ${section}`;
  }
  return `${examClean} › ${subject}`;
}

/**
 * GET /api/planner/today
 * Returns today's planned topics, past unfinished backlog items, and focus time summary.
 */
plannerRouter.get('/today', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const activeEnr = await getActiveUserEnrollment(userId, pool);
    if (!activeEnr) {
      return res.status(404).json({ error: 'No active enrollment found' });
    }

    // 1. Ensure today's planner_days row exists
    const dayRes = await pool.query<{ id: string; plan_date: string }>(
      `INSERT INTO planner_days (user_id, plan_date)
       VALUES ($1, CURRENT_DATE)
       ON CONFLICT (user_id, plan_date) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING id, plan_date::text`,
      [userId]
    );
    const day = dayRes.rows[0];

    // 2. Fetch today's planner_items joined with nodes and focus sessions
    const itemsRes = await pool.query(
      `SELECT pi.id, pi.node_id, pi.planned, pi.completed, 
              COALESCE(pi.planned_minutes, 30) as planned_minutes,
              pi.rolled_over_from::text, pi.sort_order,
              COALESCE(ch.name, cc.display_label, cc.name, 'Chapter') as chapter_name,
              COALESCE(s.name, cs.display_label, cs.name, 'Subject') as subject_name,
              sec.name as section_name,
              ch.status as chapter_status,
              COALESCE((
                SELECT SUM(COALESCE(fs.duration_seconds, fs.actual_seconds, 0))
                FROM focus_sessions fs
                WHERE fs.user_id = $1 AND (fs.chapter_id = ch.id OR fs.node_id = ch.id)
                  AND (fs.started_at >= CURRENT_DATE OR fs.ended_at >= CURRENT_DATE)
              ), 0) as actual_seconds
       FROM planner_items pi
       JOIN planner_days pd ON pi.day_id = pd.id
       JOIN user_nodes ch ON pi.node_id = ch.id
       LEFT JOIN catalog_chapter cc ON ch.catalog_id = cc.id
       LEFT JOIN user_nodes sec ON ch.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes s ON (s.id = ch.parent_id OR s.id = sec.parent_id) AND s.level = 'subject'
       LEFT JOIN catalog_subject cs ON s.catalog_id = cs.id
       WHERE pd.id = $2
         AND ch.deleted_at IS NULL AND ch.status != 'archived'
       ORDER BY pi.sort_order ASC, pi.id ASC`,
      [userId, day.id]
    );

    const items = itemsRes.rows.map((r) => {
      const actualSeconds = parseInt(r.actual_seconds || '0', 10);
      const focusedMinutes = Math.round(actualSeconds / 60);
      return {
        id: r.id,
        node_id: r.node_id,
        chapter_name: r.chapter_name,
        subject_name: r.subject_name,
        section_name: r.section_name,
        hierarchy_path: buildHierarchyPath(activeEnr.exam_id || activeEnr.exam_family, r.subject_name, r.section_name),
        planned: r.planned,
        completed: r.completed,
        planned_minutes: r.planned_minutes,
        actual_seconds: actualSeconds,
        focused_minutes: focusedMinutes,
        rolled_over_from: r.rolled_over_from,
        sort_order: r.sort_order,
        chapter_status: r.chapter_status,
      };
    });

    // 3. Fetch backlog (uncompleted topics from previous days, not already in today)
    const backlogRes = await pool.query(
      `SELECT pi.id, pi.node_id, pd.plan_date::text as original_date,
              COALESCE(ch.name, cc.display_label, cc.name, 'Chapter') as chapter_name,
              COALESCE(s.name, cs.display_label, cs.name, 'Subject') as subject_name,
              sec.name as section_name
       FROM planner_items pi
       JOIN planner_days pd ON pi.day_id = pd.id
       JOIN user_nodes ch ON pi.node_id = ch.id
       LEFT JOIN catalog_chapter cc ON ch.catalog_id = cc.id
       LEFT JOIN user_nodes sec ON ch.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes s ON (s.id = ch.parent_id OR s.id = sec.parent_id) AND s.level = 'subject'
       LEFT JOIN catalog_subject cs ON s.catalog_id = cs.id
       WHERE pd.user_id = $1 
         AND pd.plan_date < CURRENT_DATE
         AND pi.completed = false
         AND ch.deleted_at IS NULL AND ch.status != 'archived'
         AND pi.node_id NOT IN (
           SELECT pcur.node_id FROM planner_items pcur
           JOIN planner_days pdcur ON pcur.day_id = pdcur.id
           WHERE pdcur.user_id = $1 AND pdcur.plan_date = CURRENT_DATE
         )
       ORDER BY pd.plan_date DESC, pi.sort_order ASC
       LIMIT 20`,
      [userId]
    );

    const backlog = backlogRes.rows.map((b) => ({
      id: b.id,
      node_id: b.node_id,
      original_date: b.original_date,
      chapter_name: b.chapter_name,
      subject_name: b.subject_name,
      section_name: b.section_name,
      hierarchy_path: buildHierarchyPath(activeEnr.exam_id || activeEnr.exam_family, b.subject_name, b.section_name),
    }));

    // 4. Day summary metrics
    const totalPlanned = items.length;
    const totalCompleted = items.filter((i) => i.completed).length;
    const totalFocusedSeconds = items.reduce((acc, curr) => acc + curr.actual_seconds, 0);
    const totalFocusedMinutes = Math.round(totalFocusedSeconds / 60);

    return res.json({
      day_id: day.id,
      plan_date: day.plan_date,
      exam_type: activeEnr.exam_id || activeEnr.exam_family,
      items,
      backlog,
      summary: {
        total_planned: totalPlanned,
        total_completed: totalCompleted,
        total_focused_minutes: totalFocusedMinutes,
        progress_text: `${totalCompleted} of ${totalPlanned} completed`,
      },
    });
  } catch (err: any) {
    console.error('Error fetching today planner:', err);
    return res.status(500).json({ error: 'Failed to fetch today planner' });
  }
});

/**
 * POST /api/planner/today/items
 * Adds a chapter to today's plan.
 */
plannerRouter.post('/today/items', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { node_id, planned_minutes = 30 } = req.body;

    if (!node_id) {
      return res.status(400).json({ error: 'node_id is required' });
    }

    const activeEnr = await getActiveUserEnrollment(userId, pool);
    if (!activeEnr) {
      return res.status(404).json({ error: 'No active enrollment found' });
    }

    // Verify node belongs to user and active enrollment
    const verified = await verifyActiveEnrollmentNode(userId, node_id, pool);
    if (!verified) {
      return res.status(404).json({ error: 'Node not found or not in active enrollment' });
    }

    const node = verified.node;

    // Ensure today's planner_days exists
    const dayRes = await pool.query<{ id: string }>(
      `INSERT INTO planner_days (user_id, plan_date)
       VALUES ($1, CURRENT_DATE)
       ON CONFLICT (user_id, plan_date) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING id`,
      [userId]
    );
    const dayId = dayRes.rows[0].id;

    // Check if node is already planned today
    const existing = await pool.query(
      `SELECT id, day_id, node_id, planned, completed, planned_minutes, sort_order
       FROM planner_items
       WHERE day_id = $1 AND node_id = $2`,
      [dayId, node_id]
    );

    if (existing.rows.length > 0) {
      return res.status(200).json({
        message: 'Topic already in today plan',
        item: existing.rows[0],
      });
    }

    // Insert new item
    const insertRes = await pool.query(
      `INSERT INTO planner_items (day_id, node_id, planned, completed, planned_minutes, sort_order)
       VALUES ($1, $2, true, false, $3, (
         SELECT COALESCE(MAX(sort_order), 0) + 1 FROM planner_items WHERE day_id = $1
       ))
       RETURNING id, day_id, node_id, planned, completed, planned_minutes, sort_order`,
      [dayId, node_id, Math.max(5, Math.min(240, Number(planned_minutes) || 30))]
    );

    // Real-activity rule: if chapter is untouched, move it to in_progress
    if (node.status === 'untouched') {
      await pool.query(
        `UPDATE user_nodes
         SET status = 'in_progress', status_changed_at = now()
         WHERE id = $1 AND status = 'untouched'`,
        [node_id]
      );
    }

    return res.status(201).json({
      message: 'Added to today plan',
      item: insertRes.rows[0],
    });
  } catch (err: any) {
    console.error('Error adding planner item:', err);
    return res.status(500).json({ error: 'Failed to add item to today plan' });
  }
});

/**
 * PATCH /api/planner/today/items/:id
 * Updates completion status, planned minutes, or sort order.
 */
plannerRouter.patch('/today/items/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { id } = req.params;
    const { completed, planned_minutes, sort_order } = req.body;

    // Verify ownership
    const checkRes = await pool.query(
      `SELECT pi.id, pi.node_id, pi.completed, pi.planned_minutes, pi.sort_order
       FROM planner_items pi
       JOIN planner_days pd ON pi.day_id = pd.id
       WHERE pi.id = $1 AND pd.user_id = $2`,
      [id, userId]
    );

    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Planner item not found' });
    }

    const current = checkRes.rows[0];
    const newCompleted = completed !== undefined ? Boolean(completed) : current.completed;
    const newMinutes = planned_minutes !== undefined ? Number(planned_minutes) : current.planned_minutes;
    const newOrder = sort_order !== undefined ? Number(sort_order) : current.sort_order;

    const updateRes = await pool.query(
      `UPDATE planner_items
       SET completed = $1, planned_minutes = $2, sort_order = $3
       WHERE id = $4
       RETURNING id, day_id, node_id, planned, completed, planned_minutes, sort_order`,
      [newCompleted, newMinutes, newOrder, id]
    );

    return res.json({ item: updateRes.rows[0] });
  } catch (err: any) {
    console.error('Error updating planner item:', err);
    return res.status(500).json({ error: 'Failed to update planner item' });
  }
});

/**
 * DELETE /api/planner/today/items/:id
 * Removes a topic from today's plan.
 */
plannerRouter.delete('/today/items/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { id } = req.params;

    const deleteRes = await pool.query(
      `DELETE FROM planner_items
       WHERE id = $1 AND day_id IN (SELECT id FROM planner_days WHERE user_id = $2)
       RETURNING id`,
      [id, userId]
    );

    if (deleteRes.rows.length === 0) {
      return res.status(404).json({ error: 'Planner item not found' });
    }

    return res.json({ success: true, id });
  } catch (err: any) {
    console.error('Error deleting planner item:', err);
    return res.status(500).json({ error: 'Failed to delete planner item' });
  }
});

/**
 * POST /api/planner/today/rollover
 * Rolls over unfinished backlog items into today's plan.
 */
plannerRouter.post('/today/rollover', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const activeEnr = await getActiveUserEnrollment(userId, pool);
    if (!activeEnr) {
      return res.status(404).json({ error: 'No active enrollment found' });
    }

    // Ensure today's day exists
    const dayRes = await pool.query<{ id: string }>(
      `INSERT INTO planner_days (user_id, plan_date)
       VALUES ($1, CURRENT_DATE)
       ON CONFLICT (user_id, plan_date) DO UPDATE SET user_id = EXCLUDED.user_id
       RETURNING id`,
      [userId]
    );
    const todayDayId = dayRes.rows[0].id;

    // Find backlog items
    const backlogRes = await pool.query<{ node_id: string; original_date: string; planned_minutes: number }>(
      `SELECT pi.node_id, pd.plan_date::text as original_date, COALESCE(pi.planned_minutes, 30) as planned_minutes
       FROM planner_items pi
       JOIN planner_days pd ON pi.day_id = pd.id
       JOIN user_nodes ch ON pi.node_id = ch.id
       WHERE pd.user_id = $1 
         AND pd.plan_date < CURRENT_DATE
         AND pi.completed = false
         AND ch.deleted_at IS NULL AND ch.status != 'archived'
         AND pi.node_id NOT IN (
           SELECT pcur.node_id FROM planner_items pcur
           WHERE pcur.day_id = $2
         )
       ORDER BY pd.plan_date DESC, pi.sort_order ASC`,
      [userId, todayDayId]
    );

    let rolledOverCount = 0;
    for (const item of backlogRes.rows) {
      await pool.query(
        `INSERT INTO planner_items (day_id, node_id, planned, completed, planned_minutes, rolled_over_from, sort_order)
         VALUES ($1, $2, true, false, $3, $4::date, (
           SELECT COALESCE(MAX(sort_order), 0) + 1 FROM planner_items WHERE day_id = $1
         ))`,
        [todayDayId, item.node_id, item.planned_minutes, item.original_date]
      );
      rolledOverCount++;
    }

    return res.json({
      message: `Rolled over ${rolledOverCount} item(s) to today's plan`,
      rolledOverCount,
    });
  } catch (err: any) {
    console.error('Error rolling over planner items:', err);
    return res.status(500).json({ error: 'Failed to rollover backlog items' });
  }
});

/**
 * GET /api/planner/search
 * Search over student's active enrollment tree for chapters to plan.
 */
plannerRouter.get('/search', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const activeEnr = await getActiveUserEnrollment(userId, pool);
    if (!activeEnr) {
      return res.status(404).json({ error: 'No active enrollment found' });
    }

    const nodesRes = await pool.query(
      `SELECT ch.id, ch.name as chapter_name, ch.status as chapter_status,
              COALESCE(s.name, cs.display_label, cs.name, 'Subject') as subject_name,
              sec.name as section_name,
              EXISTS(
                SELECT 1 FROM planner_items pi
                JOIN planner_days pd ON pi.day_id = pd.id
                WHERE pi.node_id = ch.id AND pd.user_id = $1 AND pd.plan_date = CURRENT_DATE
              ) as is_planned_today
       FROM user_nodes ch
       LEFT JOIN catalog_chapter cc ON ch.catalog_id = cc.id
       LEFT JOIN user_nodes sec ON ch.parent_id = sec.id AND sec.level = 'section'
       LEFT JOIN user_nodes s ON (s.id = ch.parent_id OR s.id = sec.parent_id) AND s.level = 'subject'
       LEFT JOIN catalog_subject cs ON s.catalog_id = cs.id
       WHERE ch.user_id = $1
         AND ch.level = 'chapter'
         AND ch.deleted_at IS NULL AND ch.status != 'archived'
         AND (s.status IS NULL OR s.status != 'archived')
         AND (cc.status IS NULL OR cc.status != 'retired')
         AND (
           (ch.catalog_id IS NOT NULL AND cc.offering_id IN (
             SELECT co.id FROM catalog_offering co 
             WHERE co.exam_id = $2
               AND ($3::text IS NULL OR co.stage_id = $3)
               AND ($4::text IS NULL OR co.stream_id = $4)
               AND ($5::text[] IS NULL OR co.class_id = ANY($5))
               AND co.status = 'active'
           ))
           OR (ch.catalog_id IS NULL AND ch.enrollment_id = $6)
         )
       ORDER BY s.sort_order ASC, sec.sort_order ASC NULLS FIRST, ch.sort_order ASC`,
      [
        userId,
        activeEnr.exam_id,
        activeEnr.stage_id || null,
        activeEnr.stream_id || null,
        activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
        activeEnr.id,
      ]
    );

    let chapters = nodesRes.rows.map((r) => ({
      id: r.id,
      name: r.chapter_name,
      subject_name: r.subject_name,
      section_name: r.section_name,
      hierarchy_path: buildHierarchyPath(activeEnr.exam_id || activeEnr.exam_family, r.subject_name, r.section_name),
      status: r.chapter_status,
      is_planned_today: r.is_planned_today,
    }));

    if (query) {
      chapters = chapters.filter((c) => {
        const text = `${c.name} ${c.subject_name} ${c.section_name || ''} ${c.hierarchy_path}`.toLowerCase();
        return text.includes(query);
      });
    }

    return res.json({ chapters });
  } catch (err: any) {
    console.error('Error searching planner chapters:', err);
    return res.status(500).json({ error: 'Failed to search chapters' });
  }
});

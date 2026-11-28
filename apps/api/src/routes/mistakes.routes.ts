import { Router, Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { recordStudyEvent } from '../services/studyEvent.service.js';
import { getActiveExamForUser, getExamScopeSql } from '../services/examScope.service.js';

export const mistakesRouter = Router();

/**
 * GET /api/mistakes
 * List mistakes with filters: status ('all'|'open'|'revising'|'mastered'), subject_id.
 * Scoped to active exam target.
 * Returns { mistakes, counts: { all, open, revising, mastered } }
 */
mistakesRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { status, subject_id } = req.query;

  try {
    const activeExam = await getActiveExamForUser(userId);

    // 1. Get counts per status for this user & active exam
    const countsRes = await pool.query(
      `SELECT
         COUNT(*)::int as total,
         COUNT(*) FILTER (WHERE status = 'open')::int as open_count,
         COUNT(*) FILTER (WHERE status = 'revising')::int as revising_count,
         COUNT(*) FILTER (WHERE status = 'mastered')::int as mastered_count
       FROM mistakes
       WHERE user_id = $1 AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );

    const counts = {
      all: countsRes.rows[0]?.total || 0,
      open: countsRes.rows[0]?.open_count || 0,
      revising: countsRes.rows[0]?.revising_count || 0,
      mastered: countsRes.rows[0]?.mastered_count || 0,
    };

    // 2. Build filtered query
    const conditions: string[] = ['m.user_id = $1', getExamScopeSql('m.exam_type', 2)];
    const params: any[] = [userId, activeExam];

    if (status && status !== 'all') {
      params.push(status);
      conditions.push(`m.status = $${params.length}`);
    }

    if (subject_id && typeof subject_id === 'string' && subject_id.trim() !== '') {
      params.push(subject_id);
      conditions.push(`m.subject_id = $${params.length}`);
    }

    const queryText = `
      SELECT
        m.id,
        m.user_id,
        m.source,
        m.source_key,
        m.subject_id,
        m.topic_id,
        m.note_id,
        m.question,
        m.options,
        m.correct_answer,
        m.user_answer,
        m.explanation,
        m.source_lines,
        m.status,
        m.times_wrong,
        m.last_wrong_at,
        m.resolved_at,
        m.created_at,
        m.exam_type,
        un.name as subject_name
      FROM mistakes m
      LEFT JOIN user_nodes un ON m.subject_id = un.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY m.last_wrong_at DESC, m.created_at DESC
    `;

    const { rows } = await pool.query(queryText, params);

    res.json({
      mistakes: rows,
      counts,
    });
  } catch (err: any) {
    console.error('[Mistakes] Error fetching mistakes:', err);
    res.status(500).json({ error: 'Failed to fetch mistakes', message: err.message });
  }
});

/**
 * GET /api/mistakes/count
 * Count of open + revising mistakes (for Home card: "Mistakes to fix: N")
 * Scoped to active exam target.
 */
mistakesRouter.get('/count', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  try {
    const activeExam = await getActiveExamForUser(userId);
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int as count
       FROM mistakes
       WHERE user_id = $1 AND status IN ('open', 'revising') AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );
    res.json({ count: rows[0]?.count || 0 });
  } catch (err: any) {
    console.error('[Mistakes] Error fetching mistake count:', err);
    res.status(500).json({ error: 'Failed to fetch mistake count' });
  }
});

/**
 * POST /api/mistakes
 * Manual add with form validation
 */
mistakesRouter.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { question, correct_answer, user_answer, explanation, subject_id, topic_id, exam_type: explicitExam } = req.body || {};

  // Form Validation
  if (!question || typeof question !== 'string' || !question.trim()) {
    res.status(400).json({ error: 'Question is required and cannot be empty', field: 'question' });
    return;
  }
  if (!correct_answer || typeof correct_answer !== 'string' || !correct_answer.trim()) {
    res.status(400).json({ error: 'Correct answer is required and cannot be empty', field: 'correct_answer' });
    return;
  }

  const trimmedQuestion = question.trim();
  const trimmedCorrect = correct_answer.trim();
  const trimmedUserAnswer = user_answer && typeof user_answer === 'string' ? user_answer.trim() : null;
  const trimmedExplanation = explanation && typeof explanation === 'string' ? explanation.trim() : null;

  try {
    const activeExam = explicitExam || (await getActiveExamForUser(userId));

    // Insert mistake
    const { rows } = await pool.query(
      `INSERT INTO mistakes (
         user_id, source, source_key, subject_id, topic_id,
         question, correct_answer, user_answer, explanation,
         status, times_wrong, last_wrong_at, created_at,
         right_answer, wrong_answer, exam_type
       )
       VALUES ($1, 'manual', gen_random_uuid()::text, $2, $3, $4, $5, $6, $7, 'open', 1, now(), now(), $5, $6, $8)
       RETURNING *`,
      [userId, subject_id || null, topic_id || null, trimmedQuestion, trimmedCorrect, trimmedUserAnswer, trimmedExplanation, activeExam]
    );

    const newMistake = rows[0];

    // Automatically create a Leitner Quick Recall item for this open mistake
    await pool.query(
      `INSERT INTO recall_state (user_id, item_type, item_key, box, due_at, last_result, streak_correct, updated_at, exam_type)
       VALUES ($1, 'mistake', $2, 1, now(), 'again', 0, now(), $3)
       ON CONFLICT (user_id, item_type, item_key)
       DO UPDATE SET box = 1, due_at = now(), last_result = 'again', streak_correct = 0, updated_at = now(), exam_type = EXCLUDED.exam_type`,
      [userId, newMistake.id, activeExam]
    );

    // Record study event
    await recordStudyEvent(
      userId,
      'mistake_added',
      {
        mistake_id: newMistake.id,
        question: trimmedQuestion,
        source: 'manual',
      },
      {
        subjectId: subject_id || null,
        topicId: topic_id || null,
        refKey: `mistake_${newMistake.id}`,
      }
    );

    res.status(201).json(newMistake);
  } catch (err: any) {
    console.error('[Mistakes] Error creating mistake:', err);
    res.status(500).json({ error: 'Failed to create mistake', message: err.message });
  }
});

/**
 * POST /api/mistakes/:id/master
 * Action: "Mark as mastered"
 */
mistakesRouter.post('/:id/master', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const mistakeId = req.params.id;

  try {
    const { rows, rowCount } = await pool.query(
      `UPDATE mistakes
       SET status = 'mastered', resolved_at = now()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [mistakeId, userId]
    );

    if (rowCount === 0) {
      res.status(404).json({ error: 'Mistake not found' });
      return;
    }

    const updated = rows[0];

    // Update recall_state if present
    await pool.query(
      `UPDATE recall_state
       SET streak_correct = GREATEST(2, streak_correct), updated_at = now()
       WHERE user_id = $1 AND item_type = 'mistake' AND item_key = $2`,
      [userId, mistakeId]
    );

    // Record study event
    await recordStudyEvent(
      userId,
      'mistake_resolved',
      { mistake_id: mistakeId, manual: true },
      { subjectId: updated.subject_id, topicId: updated.topic_id, refKey: `resolve_${mistakeId}_${Date.now()}` }
    );

    res.json({ success: true, mistake: updated });
  } catch (err: any) {
    console.error('[Mistakes] Error mastering mistake:', err);
    res.status(500).json({ error: 'Failed to mark mistake as mastered' });
  }
});

/**
 * DELETE /api/mistakes/:id
 * Action: "Delete" (confirm)
 */
mistakesRouter.delete('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const mistakeId = req.params.id;

  try {
    const { rowCount } = await pool.query(
      `DELETE FROM mistakes WHERE id = $1 AND user_id = $2`,
      [mistakeId, userId]
    );

    if (rowCount === 0) {
      res.status(404).json({ error: 'Mistake not found' });
      return;
    }

    // Delete associated recall item
    await pool.query(
      `DELETE FROM recall_state WHERE user_id = $1 AND item_type = 'mistake' AND item_key = $2`,
      [userId, mistakeId]
    );

    res.json({ success: true, deleted_id: mistakeId });
  } catch (err: any) {
    console.error('[Mistakes] Error deleting mistake:', err);
    res.status(500).json({ error: 'Failed to delete mistake' });
  }
});


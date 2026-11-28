import { Router, Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { recordStudyEvent } from '../services/studyEvent.service.js';
import { getLeitnerDueDate } from '@smaran/shared';
import { getActiveExamForUser, getExamScopeSql } from '../services/examScope.service.js';

export const recallRouter = Router();

/**
 * GET /api/recall/due
 * Fetch up to `limit` (default 10, or 5/10/20) due items for Quick Recall session.
 * Scoped to active exam target.
 * Sources: every flashcard marked "Again", every open or revising mistake.
 */
recallRouter.get('/due', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const rawLimit = parseInt(req.query.limit as string, 10);
  const limit = [5, 10, 20].includes(rawLimit) ? rawLimit : 10;

  try {
    const activeExam = await getActiveExamForUser(userId);

    // 1. Total due count for active exam
    const countRes = await pool.query(
      `SELECT COUNT(*)::int as due_count
       FROM recall_state
       WHERE user_id = $1 AND due_at <= now() AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );
    const totalDue = countRes.rows[0]?.due_count || 0;

    // 2. Next due date for items not due yet (for empty state)
    const nextDueRes = await pool.query(
      `SELECT MIN(due_at) as next_due_at
       FROM recall_state
       WHERE user_id = $1 AND due_at > now() AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );
    const nextDueAt = nextDueRes.rows[0]?.next_due_at || null;

    // 3. Fetch due items for active exam
    const dueItemsRes = await pool.query(
      `SELECT id, user_id, item_type, item_key, box, due_at, last_result, streak_correct, exam_type
       FROM recall_state
       WHERE user_id = $1 AND due_at <= now() AND ${getExamScopeSql('exam_type', 3)}
       ORDER BY due_at ASC, updated_at ASC
       LIMIT $2`,
      [userId, limit, activeExam]
    );

    // 4. Enrich items with content
    const enriched = await Promise.all(
      dueItemsRes.rows.map(async (row) => {
        if (row.item_type === 'mistake') {
          const mRes = await pool.query(
            `SELECT m.*, un.name as subject_name
             FROM mistakes m
             LEFT JOIN user_nodes un ON m.subject_id = un.id
             WHERE m.id = $1 AND m.user_id = $2`,
            [row.item_key, userId]
          );
          if (mRes.rowCount === 0) return null;
          const m = mRes.rows[0];
          return {
            id: row.id,
            recall_id: row.id,
            item_type: 'mistake',
            item_key: row.item_key,
            box: row.box,
            due_at: row.due_at,
            streak_correct: row.streak_correct,
            question: m.question,
            options: m.options || [],
            correct_answer: m.correct_answer || m.right_answer || '',
            user_answer: m.user_answer || m.wrong_answer || '',
            explanation: m.explanation || '',
            source: m.source || 'manual',
            source_lines: m.source_lines || [],
            times_wrong: m.times_wrong || 1,
            subject_name: m.subject_name || 'Subject',
            status: m.status,
          };
        } else if (row.item_type === 'flashcard') {
          // item_key is `${packId}_${cardIndex}`
          const parts = row.item_key.split('_');
          const cardIdx = parseInt(parts.pop() || '0', 10);
          const packId = parts.join('_');

          const pRes = await pool.query(
            `SELECT items, user_id FROM study_packs WHERE id = $1 AND user_id = $2`,
            [packId, userId]
          );
          if (pRes.rowCount === 0) return null;
          const rawItems = pRes.rows[0].items || {};
          const cards = Array.isArray(rawItems.cards) ? rawItems.cards : [];
          const remainders = Array.isArray(rawItems.remainder_cards) ? rawItems.remainder_cards : [];
          const allCards = [...cards, ...remainders];
          const card = allCards[cardIdx] || allCards[0] || {};

          return {
            id: row.id,
            recall_id: row.id,
            item_type: 'flashcard',
            item_key: row.item_key,
            box: row.box,
            due_at: row.due_at,
            streak_correct: row.streak_correct,
            question: card.front || card.question || 'Flashcard',
            front: card.front || '',
            back: card.back || '',
            correct_answer: card.back || '',
            explanation: card.explanation || '',
            source_lines: card.source_lines || (card.source_line ? [card.source_line] : []),
            is_remainder: !!card.is_remainder,
          };
        }
        return null;
      })
    );

    const validItems = enriched.filter(Boolean);

    res.json({
      items: validItems,
      total_due: totalDue,
      next_due_at: nextDueAt,
      limit,
    });
  } catch (err: any) {
    console.error('[Recall] Error fetching due items:', err);
    res.status(500).json({ error: 'Failed to fetch due recall items', message: err.message });
  }
});

/**
 * GET /api/recall/count
 * Count of due items (for Home card "Quick Recall: N due")
 * Scoped to active exam target.
 */
recallRouter.get('/count', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  try {
    const activeExam = await getActiveExamForUser(userId);
    const countRes = await pool.query(
      `SELECT COUNT(*)::int as due_count
       FROM recall_state
       WHERE user_id = $1 AND due_at <= now() AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );

    const nextDueRes = await pool.query(
      `SELECT MIN(due_at) as next_due_at
       FROM recall_state
       WHERE user_id = $1 AND due_at > now() AND ${getExamScopeSql('exam_type', 2)}`,
      [userId, activeExam]
    );

    res.json({
      due_count: countRes.rows[0]?.due_count || 0,
      next_due_at: nextDueRes.rows[0]?.next_due_at || null,
    });
  } catch (err: any) {
    console.error('[Recall] Error fetching recall count:', err);
    res.status(500).json({ error: 'Failed to fetch recall count' });
  }
});

/**
 * POST /api/recall/review
 * Handle review rating ('known' or 'again')
 */
recallRouter.post('/review', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { id, item_type, item_key, rating } = req.body || {};

  if (!rating || !['known', 'again'].includes(rating)) {
    res.status(400).json({ error: "Rating must be 'known' or 'again'", field: 'rating' });
    return;
  }

  try {
    // Find item by id or (item_type, item_key)
    let recallRow: any = null;
    if (id) {
      const resById = await pool.query(
        `SELECT * FROM recall_state WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );
      if (resById.rowCount && resById.rowCount > 0) recallRow = resById.rows[0];
    }

    if (!recallRow && item_type && item_key) {
      const resByKey = await pool.query(
        `SELECT * FROM recall_state WHERE user_id = $1 AND item_type = $2 AND item_key = $3`,
        [userId, item_type, item_key]
      );
      if (resByKey.rowCount && resByKey.rowCount > 0) recallRow = resByKey.rows[0];
    }

    if (!recallRow) {
      res.status(404).json({ error: 'Recall item not found' });
      return;
    }

    const currentBox = recallRow.box || 1;
    const currentStreak = recallRow.streak_correct || 0;

    if (rating === 'known') {
      const newBox = Math.min(5, currentBox + 1);
      const newStreak = currentStreak + 1;
      const dueDate = getLeitnerDueDate(newBox);
      let mastered = false;

      // Update recall_state
      await pool.query(
        `UPDATE recall_state
         SET box = $1, streak_correct = $2, due_at = $3, last_result = 'known', updated_at = now()
         WHERE id = $4`,
        [newBox, newStreak, dueDate, recallRow.id]
      );

      // If item is a mistake
      if (recallRow.item_type === 'mistake') {
        if (newStreak >= 2) {
          // 2 correct answers in a row in Quick Recall move it to mastered
          await pool.query(
            `UPDATE mistakes
             SET status = 'mastered', resolved_at = now()
             WHERE id = $1 AND user_id = $2`,
            [recallRow.item_key, userId]
          );
          mastered = true;
          await recordStudyEvent(
            userId,
            'mistake_resolved',
            { mistake_id: recallRow.item_key, source: 'recall', streak: newStreak },
            { refKey: `master_${recallRow.item_key}_${Date.now()}` }
          );
        } else {
          // If mistake was open, moves to revising
          await pool.query(
            `UPDATE mistakes
             SET status = 'revising'
             WHERE id = $1 AND user_id = $2 AND status = 'open'`,
            [recallRow.item_key, userId]
          );
        }
      }

      await recordStudyEvent(
        userId,
        'recall_reviewed',
        {
          item_type: recallRow.item_type,
          item_key: recallRow.item_key,
          rating: 'known',
          old_box: currentBox,
          new_box: newBox,
          streak: newStreak,
        },
        { refKey: `recall_${recallRow.id}_${Date.now()}` }
      );

      res.json({
        success: true,
        box: newBox,
        streak_correct: newStreak,
        due_at: dueDate,
        mastered,
        old_box: currentBox,
      });
    } else {
      // rating === 'again'
      const newBox = 1;
      const newStreak = 0;
      const dueDate = new Date(); // due today!

      await pool.query(
        `UPDATE recall_state
         SET box = 1, streak_correct = 0, due_at = $1, last_result = 'again', updated_at = now()
         WHERE id = $2`,
        [dueDate, recallRow.id]
      );

      // If item is a mistake, update times_wrong
      if (recallRow.item_type === 'mistake') {
        await pool.query(
          `UPDATE mistakes
           SET times_wrong = times_wrong + 1, last_wrong_at = now()
           WHERE id = $1 AND user_id = $2`,
          [recallRow.item_key, userId]
        );
      }

      await recordStudyEvent(
        userId,
        'recall_reviewed',
        {
          item_type: recallRow.item_type,
          item_key: recallRow.item_key,
          rating: 'again',
          old_box: currentBox,
          new_box: 1,
          streak: 0,
        },
        { refKey: `recall_${recallRow.id}_${Date.now()}` }
      );

      res.json({
        success: true,
        box: 1,
        streak_correct: 0,
        due_at: dueDate,
        old_box: currentBox,
      });
    }
  } catch (err: any) {
    console.error('[Recall] Error recording review:', err);
    res.status(500).json({ error: 'Failed to record recall review', message: err.message });
  }
});


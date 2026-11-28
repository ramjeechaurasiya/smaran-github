import { pool } from '../database/db.js';
import { getActiveExamForUser } from './examScope.service.js';

export type StudyEventType =
  | 'quiz_answered'
  | 'flashcard_reviewed'
  | 'recall_reviewed'
  | 'mistake_resolved'
  | 'focus_session'
  | 'note_added'
  | 'pack_generated';

export interface StudyEventOptions {
  subjectId?: string | null;
  topicId?: string | null;
  noteId?: string | null;
  refKey?: string | null;
  occurredAt?: Date;
  examType?: string | null;
}

/**
 * Record a study event in the additive study_events table.
 * Idempotent by (user_id, type, ref_key) when ref_key is provided.
 */
export async function recordStudyEvent(
  userId: string,
  type: StudyEventType | string,
  payload: Record<string, any> = {},
  options: StudyEventOptions = {}
): Promise<{ id?: string; recorded: boolean }> {
  const subjectId = options.subjectId ?? payload.subject_id ?? payload.subjectId ?? null;
  const topicId = options.topicId ?? payload.topic_id ?? payload.topicId ?? null;
  const noteId = options.noteId ?? payload.note_id ?? payload.noteId ?? null;
  const refKey = options.refKey ?? payload.ref_key ?? payload.refKey ?? null;
  const occurredAt = options.occurredAt ?? new Date();

  try {
    const examType = options.examType ?? payload.exam_type ?? payload.examType ?? (await getActiveExamForUser(userId));
    const res = await pool.query<{ id: string }>(
      `INSERT INTO study_events (user_id, type, subject_id, topic_id, note_id, ref_key, payload, occurred_at, exam_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (user_id, type, ref_key) WHERE ref_key IS NOT NULL
       DO NOTHING
       RETURNING id`,
      [userId, type, subjectId, topicId, noteId, refKey, JSON.stringify(payload), occurredAt, examType]
    );

    if (res.rowCount && res.rowCount > 0) {
      return { id: res.rows[0].id, recorded: true };
    }
    return { recorded: false };
  } catch (err) {
    console.error('[StudyEvent] Error recording study event:', err);
    return { recorded: false };
  }
}


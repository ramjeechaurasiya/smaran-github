import { pool } from '../database/db.js';

/**
 * Resolves the student's active exam target (e.g. 'JEE', 'NEET', 'BOARD', etc.).
 * Priority:
 * 1. user_enrollments where is_active = true (exam_family, exam_id)
 * 2. catalog_exam display_label or name
 * 3. user_profiles.exam_type
 * Default fallback: 'JEE'
 */
export async function getActiveExamForUser(userId: string, dbClient: any = pool): Promise<string> {
  try {
    const res = await dbClient.query(
      `SELECT ue.exam_family, ue.exam_id, ce.name as exam_name, ce.display_label, up.exam_type
       FROM users u
       LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
       LEFT JOIN catalog_exam ce ON ue.exam_id = ce.id
       LEFT JOIN user_profiles up ON u.id = up.user_id
       WHERE u.id = $1
       ORDER BY ue.enrolled_at DESC NULLS LAST
       LIMIT 1`,
      [userId]
    );

    if (!res.rows[0]) return 'JEE';
    const row = res.rows[0];
    const raw = (
      row.exam_id ||
      row.exam_family ||
      row.display_label ||
      row.exam_name ||
      row.exam_type ||
      ''
    ).toLowerCase();

    if (raw.includes('neet')) return 'NEET';
    if (raw.includes('jee')) return 'JEE';
    if (raw.includes('cbse') || raw.includes('board') || raw.includes('icse')) return 'BOARD';
    if (raw.includes('ssc')) return 'SSC';
    if (raw.includes('bank') || raw.includes('ibps')) return 'BANKING';
    return (row.exam_family || row.exam_type || 'JEE').toUpperCase();
  } catch (err) {
    console.error('[ExamScope] Error resolving active exam for user:', err);
    return 'JEE';
  }
}

/**
 * Helper to build SQL WHERE clause for exam scoping.
 * Scopes to the active exam and preserves legacy backfilled NULLs under JEE.
 */
export function getExamScopeSql(column: string, paramIndex: number): string {
  return `(LOWER(${column}) = LOWER($${paramIndex}) OR (${column} IS NULL AND LOWER($${paramIndex}) = 'jee'))`;
}

export interface ActiveExamDetails {
  examType: string;
  examLabel: string;
  enrollmentId: string | null;
}

export async function getActiveExamDetailsForUser(userId: string, dbClient: any = pool): Promise<ActiveExamDetails> {
  try {
    const res = await dbClient.query(
      `SELECT ue.id as enrollment_id, ue.exam_family, ue.exam_id, ce.name as exam_name, ce.display_label, up.exam_type
       FROM users u
       LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
       LEFT JOIN catalog_exam ce ON ue.exam_id = ce.id
       LEFT JOIN user_profiles up ON u.id = up.user_id
       WHERE u.id = $1
       ORDER BY ue.enrolled_at DESC NULLS LAST
       LIMIT 1`,
      [userId]
    );

    if (!res.rows[0]) {
      return { examType: 'JEE', examLabel: 'JEE Main', enrollmentId: null };
    }
    const row = res.rows[0];
    const raw = (
      row.exam_id ||
      row.exam_family ||
      row.display_label ||
      row.exam_name ||
      row.exam_type ||
      ''
    ).toLowerCase();

    let examType = (row.exam_family || row.exam_type || 'JEE').toUpperCase();
    if (raw.includes('neet')) examType = 'NEET';
    else if (raw.includes('jee')) examType = 'JEE';
    else if (raw.includes('cbse') || raw.includes('board') || raw.includes('icse')) examType = 'BOARD';
    else if (raw.includes('ssc')) examType = 'SSC';
    else if (raw.includes('bank') || raw.includes('ibps')) examType = 'BANKING';

    const examLabel = row.display_label || row.exam_name || row.exam_type || (examType === 'JEE' ? 'JEE Main' : examType);
    return {
      examType,
      examLabel,
      enrollmentId: row.enrollment_id || null,
    };
  } catch (err) {
    console.error('[ExamScope] Error resolving active exam details for user:', err);
    return { examType: 'JEE', examLabel: 'JEE Main', enrollmentId: null };
  }
}



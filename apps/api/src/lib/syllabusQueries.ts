import type { Pool, PoolClient } from 'pg';
import { pool } from '../database/db.js';
import { SECTIONS_ENABLED } from '@smaran/shared';

export interface UserSubjectSummary {
  id: string;
  name: string;
  totalChapters: number;
  completedChapters: number;
  progressPercent: number;
  color: string;
  catalogId: string | null;
  isCustom: boolean;
  status: string;
}

export interface UserChapterItem {
  id: string;
  name: string;
  chapterNo: number;
  sortOrder: number;
  status: string;
  subjectId: string;
  subjectName: string;
  sectionId?: string;
  sectionName?: string;
  classId?: string;
  className?: string;
  classSortOrder?: number;
  catalogId: string | null;
  isCustom: boolean;
  statusChangedAt?: string | null;
  subtopics?: Array<{
    id: string;
    chapterId: string;
    name: string;
    status: string;
    sortOrder: number;
    createdAt?: string;
    statusChangedAt?: string | null;
  }>;
}

export interface SyllabusTotals {
  totalChapters: number;
  completedChapters: number;
  syllabusCoveredPercent: number;
}

/**
 * Single source of truth for reading enrolled subjects for a student.
 * Reads names, display labels and sort order dynamically from the catalog.
 * Archived subjects (status = 'archived') are excluded.
/**
 * Returns the currently active enrollment for the student.
 */
export async function getActiveUserEnrollment(
  userId: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  const res = await db.query<{
    id: string;
    user_id: string;
    student_type: string;
    stream: string | null;
    exam_family: string;
    exam_id: string;
    stage_id: string | null;
    stream_id: string | null;
    class_ids: string[];
    is_active: boolean;
  }>(`
    SELECT id, user_id, student_type, stream, exam_family, exam_id, stage_id, stream_id, class_ids, is_active
    FROM user_enrollments
    WHERE user_id = $1 AND is_active = true
    LIMIT 1
  `, [userId]);
  return res.rows[0] || null;
}

/**
 * Single source of truth for reading enrolled subjects for a student.
 * Reads names, display labels and sort order dynamically from the catalog.
 * Archived subjects (status = 'archived') are excluded.
 * Scoped strictly to the student's active exam enrollment.
 * Retired catalog chapters are excluded from chapter counts.
 */
export async function getUserEnrolledSubjects(
  userId: string,
  client?: Pool | PoolClient
): Promise<UserSubjectSummary[]> {
  const db = client || pool;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) {
    return [];
  }

  const query = `
    SELECT 
      un.id,
      COALESCE(un.name, cs.display_label, cs.name, 'Subject') AS subject_name,
      COALESCE(un.color, '#7B3F57') AS color,
      COALESCE(cs.sort_order, un.sort_order, 0) AS sub_sort_order,
      un.catalog_id,
      un.is_custom,
      un.status,
      COUNT(DISTINCT ch_un.id) FILTER (
        WHERE (ch_cat.status IS NULL OR ch_cat.status != 'retired')
          AND ch_un.status != 'archived'
          AND ch_un.deleted_at IS NULL
          AND (
            (ch_un.catalog_id IS NOT NULL AND ch_cat.offering_id IN (
              SELECT co.id FROM catalog_offering co 
              WHERE co.exam_id = $2
                AND ($3::text IS NULL OR co.stage_id = $3)
                AND ($4::text IS NULL OR co.stream_id = $4)
                AND ($5::text[] IS NULL OR co.class_id = ANY($5))
                AND co.status = 'active'
            ))
            OR (ch_un.catalog_id IS NULL AND ch_un.enrollment_id = $6)
          )
      ) AS total_chapters,
      COUNT(DISTINCT ch_un.id) FILTER (
        WHERE (ch_cat.status IS NULL OR ch_cat.status != 'retired')
          AND ch_un.status = 'done'
          AND ch_un.deleted_at IS NULL
          AND (
            (ch_un.catalog_id IS NOT NULL AND ch_cat.offering_id IN (
              SELECT co.id FROM catalog_offering co 
              WHERE co.exam_id = $2
                AND ($3::text IS NULL OR co.stage_id = $3)
                AND ($4::text IS NULL OR co.stream_id = $4)
                AND ($5::text[] IS NULL OR co.class_id = ANY($5))
                AND co.status = 'active'
            ))
            OR (ch_un.catalog_id IS NULL AND ch_un.enrollment_id = $6)
          )
      ) AS completed_chapters
    FROM user_nodes un
    LEFT JOIN catalog_subject cs ON un.catalog_id = cs.id
    LEFT JOIN user_nodes sec_un ON sec_un.parent_id = un.id AND sec_un.level = 'section' AND sec_un.deleted_at IS NULL
    LEFT JOIN user_nodes ch_un ON (ch_un.parent_id = un.id OR ch_un.parent_id = sec_un.id) 
                              AND ch_un.level = 'chapter' 
                              AND ch_un.deleted_at IS NULL
    LEFT JOIN catalog_chapter ch_cat ON ch_un.catalog_id = ch_cat.id
    WHERE un.user_id = $1 
      AND un.level = 'subject' 
      AND un.status != 'archived'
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
    GROUP BY un.id, un.name, cs.display_label, cs.name, un.color, cs.sort_order, un.sort_order, un.catalog_id, un.is_custom, un.status
    ORDER BY 
      CASE WHEN un.catalog_id IS NOT NULL THEN 0 ELSE 1 END ASC,
      COALESCE(un.sort_order, cs.sort_order, 0) ASC,
      un.created_at ASC,
      un.id ASC;
  `;

  const res = await db.query(query, [
    userId,
    activeEnr.exam_id,
    activeEnr.stage_id || null,
    activeEnr.stream_id || null,
    activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
    activeEnr.id,
  ]);
  const seenSubjects = new Set<string>();
  const uniqueSubjects: UserSubjectSummary[] = [];

  for (const r of res.rows) {
    const sName = r.subject_name;
    const normKey = sName.toLowerCase().trim();
    if (seenSubjects.has(normKey)) {
      continue; // Strictly omit duplicate subject tiles on the dashboard
    }
    seenSubjects.add(normKey);

    const total = parseInt(r.total_chapters, 10) || 0;
    const completed = parseInt(r.completed_chapters, 10) || 0;
    const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
    uniqueSubjects.push({
      id: r.id,
      name: sName,
      totalChapters: total,
      completedChapters: completed,
      progressPercent,
      color: r.color,
      catalogId: r.catalog_id,
      isCustom: r.is_custom,
      status: r.status,
    });
  }
  return uniqueSubjects;
}

/**
 * Returns archived subjects for the active enrollment.
 */
export async function getUserArchivedSubjects(
  userId: string,
  client?: Pool | PoolClient
): Promise<Array<{ id: string; name: string }>> {
  const db = client || pool;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) return [];

  const query = `
    SELECT 
      un.id,
      COALESCE(un.name, cs.display_label, cs.name, 'Subject') AS subject_name
    FROM user_nodes un
    LEFT JOIN catalog_subject cs ON un.catalog_id = cs.id
    WHERE un.user_id = $1 
      AND un.level = 'subject' 
      AND un.status = 'archived'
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
    ORDER BY un.name, un.id;
  `;

  const res = await db.query(query, [
    userId,
    activeEnr.exam_id,
    activeEnr.stage_id || null,
    activeEnr.stream_id || null,
    activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
    activeEnr.id,
  ]);

  return res.rows.map((r) => ({ id: r.id, name: r.subject_name }));
}

/**
 * Returns archived chapters for the active enrollment.
 * Used by Screen 8 study workspace and Home Manage Subjects.
 * Excludes chapters archived solely due to an exam switch (which belong to a different exam/enrollment).
 */
export async function getUserArchivedChapters(
  userId: string,
  subjectId?: string,
  client?: Pool | PoolClient
): Promise<Array<{
  id: string;
  name: string;
  prevStatus: string;
  catalogId: string | null;
}>> {
  const db = client || pool;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) return [];

  const targetSubjectId = subjectId || null;

  const query = `
    SELECT 
      ch_un.id,
      COALESCE(ch_un.name, ch_cat.display_label, ch_cat.name, 'Chapter') AS name,
      ch_un.source_note,
      ch_un.catalog_id
    FROM user_nodes ch_un
    LEFT JOIN catalog_chapter ch_cat ON ch_un.catalog_id = ch_cat.id
    LEFT JOIN user_nodes sec_un ON ch_un.parent_id = sec_un.id AND sec_un.level = 'section'
    LEFT JOIN user_nodes sub_un ON (sub_un.id = ch_un.parent_id OR sub_un.id = sec_un.parent_id) AND sub_un.level = 'subject'
    WHERE ch_un.user_id = $1
      AND ch_un.level = 'chapter'
      AND ch_un.status = 'archived'
      AND ch_un.deleted_at IS NULL
      AND ($2::text IS NULL OR sub_un.id::text = $2)
      AND (
        (ch_un.catalog_id IS NOT NULL AND ch_cat.offering_id IN (
          SELECT co.id FROM catalog_offering co 
          WHERE co.exam_id = $3
            AND ($4::text IS NULL OR co.stage_id = $4)
            AND ($5::text IS NULL OR co.stream_id = $5)
            AND ($6::text[] IS NULL OR co.class_id = ANY($6))
            AND co.status = 'active'
        ))
        OR (ch_un.catalog_id IS NULL AND ch_un.enrollment_id = $7)
      )
    ORDER BY ch_un.sort_order ASC, ch_un.id ASC;
  `;

  const res = await db.query(query, [
    userId,
    targetSubjectId,
    activeEnr.exam_id,
    activeEnr.stage_id || null,
    activeEnr.stream_id || null,
    activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
    activeEnr.id,
  ]);

  return res.rows.map((r) => {
    let prevStatus = 'untouched';
    if (r.source_note?.includes('prev_status:done')) {
      prevStatus = 'done';
    } else if (r.source_note?.includes('prev_status:in_progress')) {
      prevStatus = 'in_progress';
    }
    return {
      id: r.id,
      name: r.name,
      prevStatus,
      catalogId: r.catalog_id,
    };
  });
}

/**
 * Single source of truth for reading enrolled chapters for a student.
 * Used by Focus Timer, Planner, Today's Plan, Revision banner and Progress views.
 * Excludes retired catalog chapters and archived nodes by default.
 * Strictly deduplicates any repeated chapters so that each chapter appears exactly once.
 */
export async function getUserEnrolledChapters(
  userId: string,
  options: { subjectId?: string; includeArchived?: boolean } = {},
  client?: Pool | PoolClient
): Promise<UserChapterItem[]> {
  const db = client || pool;
  const includeArchived = !!options.includeArchived;
  const subjectId = options.subjectId || null;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) {
    return [];
  }

  const query = `
    SELECT 
      ch_un.id,
      COALESCE(ch_un.name, ch_cat.display_label, ch_cat.name, 'Chapter') AS chapter_name,
      ch_un.status,
      ch_un.catalog_id,
      ch_un.is_custom,
      COALESCE(ch_cat.chapter_no, ch_un.sort_order, 0) AS chapter_no,
      COALESCE(ch_cat.sort_order, ch_un.sort_order, 0) AS ch_sort_order,
      sub_un.id AS subject_id,
      COALESCE(sub_un.name, cs.display_label, cs.name, 'Subject') AS subject_name,
      COALESCE(cs.sort_order, sub_un.sort_order, 0) AS sub_sort_order,
      sec_un.id AS section_id,
      sec_un.name AS section_name,
      ch_un.status_changed_at,
      COALESCE(off.class_id, ch_un.class_id) AS class_id,
      COALESCE(cls.display_label, custom_cls.display_label, cls.name, custom_cls.name) AS class_name,
      COALESCE(cls.sort_order, custom_cls.sort_order, 9999) AS class_sort_order
    FROM user_nodes ch_un
    LEFT JOIN catalog_chapter ch_cat ON ch_un.catalog_id = ch_cat.id
    LEFT JOIN catalog_offering off ON ch_cat.offering_id = off.id
    LEFT JOIN catalog_class cls ON off.class_id = cls.id
    LEFT JOIN catalog_class custom_cls ON ch_un.class_id = custom_cls.id
    LEFT JOIN user_nodes sec_un ON ch_un.parent_id = sec_un.id AND sec_un.level = 'section'
    LEFT JOIN user_nodes sub_un ON (sub_un.id = ch_un.parent_id OR sub_un.id = sec_un.parent_id) AND sub_un.level = 'subject'
    LEFT JOIN catalog_subject cs ON sub_un.catalog_id = cs.id
    WHERE ch_un.user_id = $1
      AND ch_un.level = 'chapter'
      AND ch_un.deleted_at IS NULL
      AND (ch_cat.status IS NULL OR ch_cat.status != 'retired')
      AND ($2::boolean = true OR (ch_un.status != 'archived' AND sub_un.status != 'archived'))
      AND ($3::uuid IS NULL OR sub_un.id = $3)
      AND (
        (ch_un.catalog_id IS NOT NULL AND ch_cat.offering_id IN (
          SELECT co.id FROM catalog_offering co 
          WHERE co.exam_id = $4
            AND ($5::text IS NULL OR co.stage_id = $5)
            AND ($6::text IS NULL OR co.stream_id = $6)
            AND ($7::text[] IS NULL OR co.class_id = ANY($7))
            AND co.status = 'active'
        ))
        OR (ch_un.catalog_id IS NULL AND ch_un.enrollment_id = $8)
      )
      AND (
        (sub_un.catalog_id IS NOT NULL AND sub_un.catalog_id IN (
          SELECT DISTINCT co.subject_id FROM catalog_offering co 
          WHERE co.exam_id = $4
            AND ($5::text IS NULL OR co.stage_id = $5)
            AND ($6::text IS NULL OR co.stream_id = $6)
            AND ($7::text[] IS NULL OR co.class_id = ANY($7))
            AND co.status = 'active'
        ))
        OR (sub_un.catalog_id IS NULL AND sub_un.enrollment_id = $8)
      )
    ORDER BY 
      COALESCE(cs.sort_order, sub_un.sort_order, 0) ASC,
      COALESCE(cls.sort_order, custom_cls.sort_order, 9999) ASC,
      CASE WHEN ch_un.catalog_id IS NOT NULL THEN 0 ELSE 1 END ASC,
      CASE WHEN ch_un.catalog_id IS NOT NULL THEN COALESCE(ch_cat.sort_order, ch_cat.chapter_no, 0) ELSE ch_un.sort_order END ASC,
      COALESCE(sec_un.created_at, ch_un.created_at) ASC,
      COALESCE(sec_un.sort_order, 0) ASC,
      ch_un.sort_order ASC,
      ch_un.created_at ASC,
      ch_un.id ASC;
  `;

  const res = await db.query(query, [
    userId,
    includeArchived,
    subjectId,
    activeEnr.exam_id,
    activeEnr.stage_id || null,
    activeEnr.stream_id || null,
    activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
    activeEnr.id,
  ]);
  const seenChapters = new Set<string>();
  const uniqueChapters: UserChapterItem[] = [];

  for (const r of res.rows) {
    const chKey = r.catalog_id ? `cat::${r.catalog_id}` : `custom::${r.subject_id}::${r.chapter_name}`.toLowerCase();
    if (seenChapters.has(chKey)) {
      continue; // Strictly omit duplicate chapter instances
    }
    seenChapters.add(chKey);

    uniqueChapters.push({
      id: r.id,
      name: r.chapter_name,
      chapterNo: r.chapter_no,
      sortOrder: r.ch_sort_order,
      status: r.status,
      subjectId: r.subject_id,
      subjectName: r.subject_name,
      sectionId: r.section_id || undefined,
      sectionName: r.section_name || undefined,
      classId: r.class_id || undefined,
      className: r.class_name || undefined,
      classSortOrder: r.class_sort_order !== 9999 ? Number(r.class_sort_order) : undefined,
      catalogId: r.catalog_id,
      isCustom: r.is_custom,
      statusChangedAt: r.status_changed_at ? new Date(r.status_changed_at).toISOString() : undefined,
      subtopics: [],
    });
  }

  if (uniqueChapters.length > 0) {
    const chapterIds = uniqueChapters.map((c) => c.id);
    const subRes = await db.query(
      `SELECT id, name, level, sort_order, status, parent_id, status_changed_at, created_at
       FROM user_nodes
       WHERE user_id = $1 AND level = 'subtopic' AND parent_id = ANY($2::uuid[]) AND deleted_at IS NULL
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
      [userId, chapterIds]
    );
    const subByChapter = new Map<string, any[]>();
    for (const sub of subRes.rows) {
      const list = subByChapter.get(sub.parent_id) || [];
      list.push({
        id: sub.id,
        chapterId: sub.parent_id,
        name: sub.name,
        status: sub.status,
        sortOrder: sub.sort_order,
        createdAt: sub.created_at,
        statusChangedAt: sub.status_changed_at ? new Date(sub.status_changed_at).toISOString() : null,
      });
      subByChapter.set(sub.parent_id, list);
    }
    for (const ch of uniqueChapters) {
      ch.subtopics = subByChapter.get(ch.id) || [];
    }
  }

  return uniqueChapters;
}

/**
 * Computed at read time directly from the database:
 * Count of active, non-archived, non-retired linked/custom chapters for that user.
 * Strictly uses DISTINCT chapter counts to eliminate any accidental duplication.
 */
export async function getUserSyllabusTotals(
  userId: string,
  client?: Pool | PoolClient
): Promise<SyllabusTotals> {
  const db = client || pool;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) {
    return {
      totalChapters: 0,
      completedChapters: 0,
      syllabusCoveredPercent: 0,
    };
  }

  const query = `
    SELECT
      COUNT(DISTINCT COALESCE(ch_un.catalog_id, ch_un.id::text)) AS total_chapters,
      COUNT(DISTINCT CASE WHEN ch_un.status = 'done' THEN COALESCE(ch_un.catalog_id, ch_un.id::text) END) AS completed_chapters
    FROM user_nodes ch_un
    LEFT JOIN catalog_chapter ch_cat ON ch_un.catalog_id = ch_cat.id
    LEFT JOIN user_nodes sec_un ON ch_un.parent_id = sec_un.id AND sec_un.level = 'section'
    LEFT JOIN user_nodes sub_un ON (sub_un.id = ch_un.parent_id OR sub_un.id = sec_un.parent_id) AND sub_un.level = 'subject'
    WHERE ch_un.user_id = $1
      AND ch_un.level = 'chapter'
      AND ch_un.deleted_at IS NULL
      AND ch_un.status != 'archived'
      AND (sub_un.status IS NULL OR sub_un.status != 'archived')
      AND (ch_cat.status IS NULL OR ch_cat.status != 'retired')
      AND (
        (ch_un.catalog_id IS NOT NULL AND ch_cat.offering_id IN (
          SELECT co.id FROM catalog_offering co 
          WHERE co.exam_id = $2
            AND ($3::text IS NULL OR co.stage_id = $3)
            AND ($4::text IS NULL OR co.stream_id = $4)
            AND ($5::text[] IS NULL OR co.class_id = ANY($5))
            AND co.status = 'active'
        ))
        OR (ch_un.catalog_id IS NULL AND ch_un.enrollment_id = $6)
      )
      AND (
        (sub_un.catalog_id IS NOT NULL AND sub_un.catalog_id IN (
          SELECT DISTINCT co.subject_id FROM catalog_offering co 
          WHERE co.exam_id = $2
            AND ($3::text IS NULL OR co.stage_id = $3)
            AND ($4::text IS NULL OR co.stream_id = $4)
            AND ($5::text[] IS NULL OR co.class_id = ANY($5))
            AND co.status = 'active'
        ))
        OR (sub_un.catalog_id IS NULL AND sub_un.enrollment_id = $6)
      );
  `;

  const res = await db.query(query, [
    userId,
    activeEnr.exam_id,
    activeEnr.stage_id || null,
    activeEnr.stream_id || null,
    activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
    activeEnr.id,
  ]);
  const total = parseInt(res.rows[0]?.total_chapters || '0', 10);
  const completed = parseInt(res.rows[0]?.completed_chapters || '0', 10);
  const syllabusCoveredPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    totalChapters: total,
    completedChapters: completed,
    syllabusCoveredPercent,
  };
}

/**
 * Dynamic catalog structure reader.
 * Returns families, exams, stages, streams, classes, and subjects from the catalog tables.
 */
export async function getCatalogStructure(client?: Pool | PoolClient) {
  const db = client || pool;

  const [familiesRes, examsRes, stagesRes, streamsRes, classesRes, subjectsRes, examStagesRes] = await Promise.all([
    db.query(`SELECT id, name, display_label, sort_order FROM catalog_exam_family WHERE status = 'active' ORDER BY sort_order`),
    db.query(`SELECT id, exam_family_id, name, display_label, sort_order FROM catalog_exam WHERE status = 'active' ORDER BY sort_order`),
    db.query(`SELECT id, name, display_label, sort_order FROM catalog_stage WHERE status = 'active' ORDER BY sort_order`),
    db.query(`SELECT id, name, display_label, sort_order FROM catalog_stream WHERE status = 'active' ORDER BY sort_order`),
    db.query(`SELECT id, name, display_label, sort_order FROM catalog_class WHERE status = 'active' ORDER BY sort_order`),
    db.query(`SELECT id, name, display_label, sort_order FROM catalog_subject WHERE status = 'active' ORDER BY sort_order`),
    db.query(`
      SELECT DISTINCT co.exam_id, st.id as stage_id, st.name as stage_name, st.display_label as stage_label, min(co.sort_order) as min_sort
      FROM catalog_offering co
      JOIN catalog_stage st ON co.stage_id = st.id
      WHERE co.status = 'active'
      GROUP BY co.exam_id, st.id, st.name, st.display_label
      ORDER BY co.exam_id, min_sort
    `),
  ]);

  return {
    families: familiesRes.rows,
    exams: examsRes.rows,
    stages: stagesRes.rows,
    streams: streamsRes.rows,
    classes: classesRes.rows,
    subjects: subjectsRes.rows,
    exam_stages: examStagesRes.rows,
  };
}

/**
 * Returns the offerings and chapters for a chosen exam path.
 * If no rows exist for that combination, returns empty array ("Syllabus coming soon").
 */
export async function getOfferingsForSelection(
  params: {
    examId?: string | null;
    stageId?: string | null;
    streamId?: string | null;
    classId?: string | null;
    classIds?: string[];
  },
  client?: Pool | PoolClient
) {
  const db = client || pool;
  const { examId, stageId, streamId, classId, classIds } = params;

  if (!examId) {
    return { offerings: [] };
  }

  const targetClassIds = Array.isArray(classIds) && classIds.length > 0
    ? classIds
    : (classId ? [classId] : null);

  // Find matching catalog_offering rows
  const query = `
    SELECT 
      co.id AS offering_id,
      co.exam_id,
      co.stage_id,
      co.stream_id,
      co.class_id,
      co.subject_id,
      co.sort_order,
      cs.name AS subject_name,
      cs.display_label AS subject_display_label,
      COALESCE(cs.sort_order, 0) AS subject_sort_order,
      COALESCE(cls.sort_order, 0) AS class_sort_order,
      COUNT(cc.id) FILTER (WHERE cc.status = 'active') AS chapter_count
    FROM catalog_offering co
    JOIN catalog_subject cs ON co.subject_id = cs.id
    LEFT JOIN catalog_class cls ON co.class_id = cls.id
    LEFT JOIN catalog_chapter cc ON cc.offering_id = co.id AND cc.status = 'active'
    WHERE co.exam_id = $1
      AND ($2::text IS NULL OR co.stage_id = $2)
      AND ($3::text IS NULL OR co.stream_id = $3)
      AND ($4::text[] IS NULL OR co.class_id = ANY($4))
      AND co.status = 'active'
    GROUP BY co.id, co.exam_id, co.stage_id, co.stream_id, co.class_id, co.subject_id, co.sort_order, cs.name, cs.display_label, cs.sort_order, cls.sort_order
    ORDER BY COALESCE(cls.sort_order, 0), co.sort_order, co.id;
  `;

  const res = await db.query(query, [examId, stageId || null, streamId || null, targetClassIds]);

  // Fetch chapters for these offerings
  const offeringIds = res.rows.map((r) => r.offering_id);
  const chaptersMap = new Map<string, Array<{ id: string; name: string; chapterNo: number }>>();

  if (offeringIds.length > 0) {
    const chRes = await db.query(
      `SELECT id, offering_id, name, display_label, chapter_no, sort_order
       FROM catalog_chapter
       WHERE offering_id = ANY($1::text[]) AND status = 'active'
       ORDER BY offering_id, sort_order, chapter_no`,
      [offeringIds]
    );

    for (const r of chRes.rows) {
      const list = chaptersMap.get(r.offering_id) || [];
      list.push({
        id: r.id,
        name: r.display_label || r.name,
        chapterNo: r.chapter_no,
      });
      chaptersMap.set(r.offering_id, list);
    }
  }

  const offerings = res.rows.map((r) => ({
    offeringId: r.offering_id,
    subjectId: r.subject_id,
    subjectName: r.subject_display_label || r.subject_name,
    classId: r.class_id,
    chapterCount: parseInt(r.chapter_count, 10) || 0,
    chapters: chaptersMap.get(r.offering_id) || [],
  }));

  return { offerings };
}

/**
 * Enrolls a student into a verified catalog path by creating user_nodes linked to catalog items.
 * Strictly adheres to Section 4:
 * - A Class 11 student never receives Class 12 chapters.
 * - A Commerce student never receives Science subjects.
 * - A student of IBPS PO Preliminary never receives Main subjects.
 */
export async function enrollUserInPath(
  params: {
    userId: string;
    examId: string;
    stageId?: string;
    streamId?: string;
    classId?: string;
    classIds?: string[];
    allowedSubjectNames?: string[];
  },
  client: Pool | PoolClient
) {
  const db = client;
  const { userId, examId, stageId, streamId, classId, classIds, allowedSubjectNames } = params;

  const targetClassIds = Array.isArray(classIds) && classIds.length > 0
    ? classIds
    : (classId !== undefined ? [classId] : [undefined]);

  // Ensure an active enrollment record exists for this user and path
  const activeEnrRes = await db.query(
    `SELECT id FROM user_enrollments WHERE user_id = $1 AND is_active = true AND exam_id = $2`,
    [userId, examId]
  );
  if (activeEnrRes.rows.length === 0) {
    await db.query(`
      UPDATE user_enrollments SET is_active = false, archived_at = now()
      WHERE user_id = $1 AND is_active = true
    `, [userId]);
    const validClassIds = targetClassIds.filter((c): c is string => typeof c === 'string');
    const resolvedStudentType =
      (classId === '11' || validClassIds.includes('11')) ? 'class_11'
      : (classId === '12' || validClassIds.includes('12')) ? 'class_12'
      : (classId === '10' || validClassIds.includes('10')) ? 'class_10'
      : (classId === '9' || validClassIds.includes('9')) ? 'class_9'
      : 'college_other';

    const resolvedFam =
      (examId.toLowerCase().includes('board') || examId.toLowerCase().includes('cbse') || examId.toLowerCase().includes('icse') || examId.toLowerCase().includes('up-board')) ? 'Board'
      : examId.toLowerCase().includes('jee') ? 'JEE'
      : examId.toLowerCase().includes('neet') ? 'NEET'
      : examId.toLowerCase().includes('bank') ? 'Banking'
      : 'SSC';

    await db.query(`
      INSERT INTO user_enrollments (user_id, student_type, stream, exam_family, exam_id, stage_id, stream_id, class_ids, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
    `, [userId, resolvedStudentType, streamId || null, resolvedFam, examId, stageId || null, streamId || null, validClassIds]);
  }

  for (const cid of targetClassIds) {
    // 1. Fetch matching offerings
    const { offerings } = await getOfferingsForSelection(
      { examId, stageId, streamId, classId: cid },
      db
    );

    const allowedSet =
      allowedSubjectNames && allowedSubjectNames.length > 0
        ? new Set(allowedSubjectNames.map((s) => s.toLowerCase().trim()))
        : null;

    const filteredOfferings = allowedSet
      ? offerings.filter((o) => allowedSet.has(o.subjectName.toLowerCase().trim()))
      : offerings;

    // Palette colors for subjects
    const subjectColors = ['#7B3F57', '#8E4A68', '#4A7C59', '#A15D74', '#5A738E', '#D97706'];

    for (const off of filteredOfferings) {
      // 1. Re-use existing subject node if already created for this user (e.g. multi-class JEE/NEET)
      let userSubId: string;
      const existingSub = await db.query(
        `SELECT id FROM user_nodes 
         WHERE user_id = $1 AND level = 'subject' AND catalog_id = $2 AND deleted_at IS NULL LIMIT 1`,
        [userId, off.subjectId]
      );

      if (existingSub.rows.length > 0) {
        userSubId = existingSub.rows[0].id;
      } else {
        const countRes = await db.query(
          `SELECT count(*) FROM user_nodes WHERE user_id = $1 AND level = 'subject' AND deleted_at IS NULL`,
          [userId]
        );
        const subOrder = parseInt(countRes.rows[0].count, 10) + 1;
        const color = subjectColors[(subOrder - 1) % subjectColors.length];
        const subRes = await db.query(
          `INSERT INTO user_nodes (user_id, parent_id, level, catalog_id, sort_order, color, status, is_custom)
           VALUES ($1, NULL, 'subject', $2, $3, $4, 'untouched', false)
           RETURNING id`,
          [userId, off.subjectId, subOrder, color]
        );
        userSubId = subRes.rows[0].id;
      }

      // 2. Fetch all active chapters for this offering
      const chRes = await db.query(
        `SELECT id, chapter_no, sort_order
         FROM catalog_chapter
         WHERE offering_id = $1 AND status = 'active'
         ORDER BY sort_order, chapter_no`,
        [off.offeringId]
      );

      for (const ch of chRes.rows) {
        // Prevent duplicate chapter insertion for this student
        const existingCh = await db.query(
          `SELECT id, status, source_note FROM user_nodes 
           WHERE user_id = $1 AND level = 'chapter' AND catalog_id = $2 AND deleted_at IS NULL LIMIT 1`,
          [userId, ch.id]
        );
        if (existingCh.rows.length === 0) {
          await db.query(
            `INSERT INTO user_nodes (user_id, parent_id, level, catalog_id, sort_order, status, is_custom)
             VALUES ($1, $2, 'chapter', $3, $4, 'untouched', false)`,
            [userId, userSubId, ch.id, ch.chapter_no]
          );
        } else if (existingCh.rows[0].status === 'archived') {
          const note = existingCh.rows[0].source_note || '';
          const restoredStatus = note.includes('prev_status:done')
            ? 'done'
            : note.includes('prev_status:in_progress')
            ? 'in_progress'
            : 'untouched';
          await db.query(
            `UPDATE user_nodes 
             SET status = $2, parent_id = $3,
                 source_note = CASE WHEN source_note LIKE 'prev_status:%' THEN NULL ELSE source_note END 
             WHERE id = $1`,
            [existingCh.rows[0].id, restoredStatus, userSubId]
          );
        }
      }
    }
  }
}

/**
 * Re-links student records when exam/stream/class is updated in Profile/Settings.
 * Previous items become archived (not deleted) to preserve all history, progress, notes, and sessions.
 * Matches Section 4 & 5.
 */
export async function changeUserEnrollment(
  params: {
    userId: string;
    examId: string;
    stageId?: string;
    streamId?: string;
    classId?: string;
    classIds?: string[];
    classes?: string[];
    allowedSubjectNames?: string[];
  },
  client: Pool | PoolClient
) {
  const db = client;
  const { userId, examId, stageId, streamId, classId, allowedSubjectNames } = params;

  // Resolve list of target classes
  let targetClassIds: (string | undefined)[] = [];
  if (Array.isArray(params.classIds) && params.classIds.length > 0) {
    targetClassIds = params.classIds.map(String);
  } else if (Array.isArray(params.classes) && params.classes.length > 0) {
    targetClassIds = params.classes.map(String);
  } else if (classId) {
    targetClassIds = [String(classId)];
  } else {
    targetClassIds = [undefined];
  }

  // 1. Gather all target offerings for selected classes
  const allOfferings: any[] = [];
  for (const cid of targetClassIds) {
    const { offerings } = await getOfferingsForSelection(
      { examId, stageId, streamId, classId: cid },
      db
    );
    allOfferings.push(...offerings);
  }

  const allowedSet =
    allowedSubjectNames && allowedSubjectNames.length > 0
      ? new Set(allowedSubjectNames.map((s) => s.toLowerCase().trim()))
      : null;

  const filteredOfferings = allowedSet
    ? allOfferings.filter((o) => allowedSet.has(o.subjectName.toLowerCase().trim()))
    : allOfferings;

  // Collect target chapter IDs
  const offeringIds = filteredOfferings.map((o) => o.offeringId);
  let targetChapterIds: string[] = [];
  if (offeringIds.length > 0) {
    const chRes = await db.query(
      `SELECT id FROM catalog_chapter WHERE offering_id = ANY($1) AND status = 'active'`,
      [offeringIds]
    );
    targetChapterIds = chRes.rows.map((r) => r.id);
  }

  // 2. Archive chapters that are NOT in targetChapterIds (preserving old progress in source_note)
  if (targetChapterIds.length > 0) {
    await db.query(
      `UPDATE user_nodes
       SET source_note = CASE 
             WHEN status != 'archived' THEN 'prev_status:' || status 
             ELSE source_note 
           END,
           status = 'archived'
       WHERE user_id = $1 
         AND level = 'chapter' 
         AND deleted_at IS NULL 
         AND status != 'archived'
         AND (
           (catalog_id IS NOT NULL AND NOT (catalog_id = ANY($2)))
           OR
           (catalog_id IS NULL)
         )`,
      [userId, targetChapterIds]
    );
  }

  // 3. Unarchive or insert chapters in target selection, restoring old progress if archived
  const subjectColors = ['#7B3F57', '#8E4A68', '#4A7C59', '#A15D74', '#5A738E', '#D97706'];
  let subOrder = 0;

  for (const off of filteredOfferings) {
    const existingSubRes = await db.query(
      `SELECT id FROM user_nodes
       WHERE user_id = $1 AND level = 'subject' AND catalog_id = $2 AND deleted_at IS NULL
       LIMIT 1`,
      [userId, off.subjectId]
    );

    let userSubId: string;
    if (existingSubRes.rows.length > 0) {
      userSubId = existingSubRes.rows[0].id;
      await db.query(
        `UPDATE user_nodes SET status = 'untouched' WHERE id = $1`,
        [userSubId]
      );
    } else {
      subOrder++;
      const color = subjectColors[(subOrder - 1) % subjectColors.length];
      const subRes = await db.query(
        `INSERT INTO user_nodes (user_id, parent_id, level, catalog_id, sort_order, color, status, is_custom)
         VALUES ($1, NULL, 'subject', $2, $3, $4, 'untouched', false)
         RETURNING id`,
        [userId, off.subjectId, subOrder, color]
      );
      userSubId = subRes.rows[0].id;
    }

    const chRes = await db.query(
      `SELECT id, chapter_no, sort_order
       FROM catalog_chapter
       WHERE offering_id = $1 AND status = 'active'
       ORDER BY sort_order, chapter_no`,
      [off.offeringId]
    );

    for (const ch of chRes.rows) {
      const existingChRes = await db.query(
        `SELECT id, status, source_note FROM user_nodes
         WHERE user_id = $1 AND level = 'chapter' AND catalog_id = $2 AND deleted_at IS NULL
         LIMIT 1`,
        [userId, ch.id]
      );

      if (existingChRes.rows.length > 0) {
        const prevStatus = existingChRes.rows[0].status;
        let newStatus = prevStatus;
        if (prevStatus === 'archived') {
          const note = existingChRes.rows[0].source_note || '';
          if (note.includes('prev_status:done')) {
            newStatus = 'done';
          } else if (note.includes('prev_status:in_progress')) {
            newStatus = 'in_progress';
          } else {
            newStatus = 'untouched';
          }
        }
        await db.query(
          `UPDATE user_nodes 
           SET status = $2, parent_id = $3, sort_order = $4,
               source_note = CASE WHEN source_note LIKE 'prev_status:%' THEN NULL ELSE source_note END 
           WHERE id = $1`,
          [existingChRes.rows[0].id, newStatus, userSubId, ch.chapter_no]
        );
      } else {
        await db.query(
          `INSERT INTO user_nodes (user_id, parent_id, level, catalog_id, sort_order, status, is_custom)
           VALUES ($1, $2, 'chapter', $3, $4, 'untouched', false)`,
          [userId, userSubId, ch.id, ch.chapter_no]
        );
      }
    }
  }

  // 4. Archive any subject nodes that have no active chapters left
  await db.query(
    `UPDATE user_nodes
     SET status = 'archived'
     WHERE user_id = $1 
       AND level = 'subject' 
       AND deleted_at IS NULL 
       AND status != 'archived'
       AND id NOT IN (
         SELECT DISTINCT parent_id FROM user_nodes
         WHERE user_id = $1 AND level = 'chapter' AND deleted_at IS NULL AND status != 'archived'
       )`,
    [userId]
  );
}

/**
 * Subject removal by the student = ARCHIVE (status 'archived'), not delete.
 * Restoring brings back all old progress and sessions.
 * Archived subjects are excluded from Home totals, Focus timer, Today's plan, Planner, revision banner, Progress totals.
 */
export async function archiveUserSubject(
  userId: string,
  subjectNodeId: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  await db.query(
    `UPDATE user_nodes
     SET source_note = CASE 
           WHEN status != 'archived' THEN 'prev_status:' || status 
           ELSE source_note 
         END,
         status = 'archived'
     WHERE user_id = $1 
       AND (id = $2 OR parent_id = $2 OR parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2))
       AND deleted_at IS NULL`,
    [userId, subjectNodeId]
  );
}

/**
 * Restoring an archived subject restores the subject and all its child chapters.
 */
export async function restoreUserSubject(
  userId: string,
  subjectNodeId: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  await db.query(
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
     WHERE user_id = $1 
       AND (id = $2 OR parent_id = $2 OR parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2))
       AND deleted_at IS NULL`,
    [userId, subjectNodeId]
  );
}

/**
 * Adds a custom subject ("Add subject" in UI).
 * Writes into user_nodes with is_custom = true and catalog_id = NULL.
 */
export async function addCustomSubject(
  userId: string,
  name: string,
  color: string = '#7B3F57',
  enrollmentIdOrClient?: string | null | Pool | PoolClient,
  client?: Pool | PoolClient
) {
  let enrId: string | null = null;
  let db: Pool | PoolClient = pool;

  if (enrollmentIdOrClient && typeof enrollmentIdOrClient === 'object' && 'query' in enrollmentIdOrClient) {
    db = enrollmentIdOrClient as Pool | PoolClient;
  } else {
    enrId = (enrollmentIdOrClient as string) || null;
    db = client || pool;
  }

  if (!enrId) {
    const activeEnr = await getActiveUserEnrollment(userId, db);
    enrId = activeEnr?.id || null;
  }
  const nextOrderRes = await db.query(
    `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order 
     FROM user_nodes WHERE user_id = $1 AND level = 'subject'`,
    [userId]
  );
  const sortOrder = nextOrderRes.rows[0]?.next_order || 1;

  const res = await db.query(
    `INSERT INTO user_nodes (user_id, parent_id, level, name, sort_order, color, status, is_custom, enrollment_id)
     VALUES ($1, NULL, 'subject', $2, $3, $4, 'untouched', true, $5)
     RETURNING id, name, sort_order, color, status, enrollment_id`,
    [userId, name, sortOrder, color, enrId]
  );
  return res.rows[0];
}

/**
 * Adds a custom section ("Add section" in UI).
 * Writes into user_nodes with level = 'section', is_custom = true, catalog_id = NULL.
 */
export async function addCustomSection(
  userId: string,
  subjectId: string,
  name: string,
  enrollmentId?: string | null,
  client?: Pool | PoolClient
) {
  const isExternalClient = !!client;
  const dbClient = client || (await pool.connect());
  try {
    if (!isExternalClient) await dbClient.query('BEGIN');
    let enrId = enrollmentId || null;
    if (!enrId) {
      const activeEnr = await getActiveUserEnrollment(userId, dbClient);
      enrId = activeEnr?.id || null;
    }

    // Row-level lock on the parent subject node to serialize concurrent section additions
    await dbClient.query(
      `SELECT id FROM user_nodes WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [subjectId, userId]
    );

    const nextOrderRes = await dbClient.query(
      `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order 
       FROM user_nodes 
       WHERE user_id = $1 AND parent_id = $2 AND level = 'section' AND deleted_at IS NULL`,
      [userId, subjectId]
    );
    const sortOrder = parseInt(nextOrderRes.rows[0]?.next_order || '1', 10);

    const res = await dbClient.query(
      `INSERT INTO user_nodes (user_id, parent_id, level, name, sort_order, status, is_custom, enrollment_id)
       VALUES ($1, $2, 'section', $3, $4, 'untouched', true, $5)
       RETURNING id, name, level, sort_order, status, enrollment_id, parent_id`,
      [userId, subjectId, name, sortOrder, enrId]
    );
    if (!isExternalClient) await dbClient.query('COMMIT');
    return res.rows[0];
  } catch (err) {
    if (!isExternalClient) {
      try { await dbClient.query('ROLLBACK'); } catch (_) {}
    }
    throw err;
  } finally {
    if (!isExternalClient && 'release' in dbClient) {
      (dbClient as any).release();
    }
  }
}

/**
 * Adds a custom subtopic ("+ Add subtopic" in UI).
 * Writes into user_nodes with level = 'subtopic', is_custom = true, catalog_id = NULL.
 * If the parent chapter is currently 'done', sets the chapter back to 'in_progress' in the SAME transaction.
 */
export async function addCustomSubtopic(
  userId: string,
  chapterId: string,
  name: string,
  enrollmentId?: string | null,
  client?: Pool | PoolClient
): Promise<{ subtopic: any; chapterDemotedToInProgress: boolean }> {
  const isExternalClient = !!client;
  const dbClient = client || (await pool.connect());
  try {
    if (!isExternalClient) await dbClient.query('BEGIN');
    let enrId = enrollmentId || null;
    if (!enrId) {
      const activeEnr = await getActiveUserEnrollment(userId, dbClient);
      enrId = activeEnr?.id || null;
    }

    // Row-level lock on the parent chapter node to serialize concurrent subtopic additions
    const chLockRes = await dbClient.query<{ id: string; status: string }>(
      `SELECT id, status FROM user_nodes WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [chapterId, userId]
    );
    const chapterStatus = chLockRes.rows[0]?.status || 'untouched';

    const nextOrderRes = await dbClient.query(
      `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order 
       FROM user_nodes 
       WHERE user_id = $1 AND parent_id = $2 AND level = 'subtopic' AND deleted_at IS NULL`,
      [userId, chapterId]
    );
    const sortOrder = parseInt(nextOrderRes.rows[0]?.next_order || '1', 10);

    const res = await dbClient.query(
      `INSERT INTO user_nodes (user_id, parent_id, level, name, sort_order, status, is_custom, enrollment_id)
       VALUES ($1, $2, 'subtopic', $3, $4, 'untouched', true, $5)
       RETURNING id, name, level, sort_order, status, enrollment_id, parent_id, created_at, status_changed_at`,
      [userId, chapterId, name, sortOrder, enrId]
    );
    const createdSubtopic = res.rows[0];

    let chapterDemoted = false;
    // Status rule 4: If chapter is Done and student adds a new subtopic, chapter goes back to In progress in SAME transaction
    if (chapterStatus === 'done') {
      await dbClient.query(
        `UPDATE user_nodes SET status = 'in_progress', status_changed_at = now() WHERE id = $1 AND user_id = $2`,
        [chapterId, userId]
      );
      chapterDemoted = true;
    }

    if (!isExternalClient) await dbClient.query('COMMIT');
    return { subtopic: createdSubtopic, chapterDemotedToInProgress: chapterDemoted };
  } catch (err) {
    if (!isExternalClient) {
      try { await dbClient.query('ROLLBACK'); } catch (_) {}
    }
    throw err;
  } finally {
    if (!isExternalClient && 'release' in dbClient) {
      (dbClient as any).release();
    }
  }
}

/**
 * Adds a custom chapter ("Add chapter" in UI).
 * Writes into user_nodes with is_custom = true and catalog_id = NULL.
 * Supports optional sectionId to place chapter inside a section.
 */
export async function addCustomChapter(
  userId: string,
  subjectNodeId: string,
  name: string,
  enrollmentIdOrClient?: string | null | Pool | PoolClient,
  client?: Pool | PoolClient,
  sectionId?: string | null,
  classId?: string | null
) {
  let enrId: string | null = null;
  let callerClient: Pool | PoolClient | undefined;

  if (enrollmentIdOrClient && typeof enrollmentIdOrClient === 'object' && 'query' in enrollmentIdOrClient) {
    callerClient = enrollmentIdOrClient as Pool | PoolClient;
  } else {
    enrId = (enrollmentIdOrClient as string) || null;
    callerClient = client;
  }

  const isExternalClient = !!callerClient;
  const dbClient = callerClient || (await pool.connect());

  try {
    if (!isExternalClient) {
      await dbClient.query('BEGIN');
    }

    if (!enrId) {
      const parentNode = await dbClient.query<{ enrollment_id: string | null }>(
        `SELECT enrollment_id FROM user_nodes WHERE id = $1 AND user_id = $2`,
        [subjectNodeId, userId]
      );
      enrId = parentNode.rows[0]?.enrollment_id || null;
      if (!enrId) {
        const activeEnr = await getActiveUserEnrollment(userId, dbClient);
        enrId = activeEnr?.id || null;
      }
    }

    const effectiveParentId = sectionId || subjectNodeId;

    // Row-level lock on the effective parent node to serialize concurrent chapter additions and prevent duplicate sort_order
    await dbClient.query(
      `SELECT id FROM user_nodes WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [effectiveParentId, userId]
    );

    const nextOrderRes = classId
      ? await dbClient.query(
          `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order 
           FROM user_nodes 
           WHERE user_id = $1 
             AND parent_id = $2
             AND level = 'chapter'
             AND deleted_at IS NULL
             AND class_id = $3`,
          [userId, effectiveParentId, classId]
        )
      : await dbClient.query(
          `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order 
           FROM user_nodes 
           WHERE user_id = $1 
             AND parent_id = $2
             AND level = 'chapter'
             AND deleted_at IS NULL
             AND class_id IS NULL`,
          [userId, effectiveParentId]
        );
    const sortOrder = parseInt(nextOrderRes.rows[0]?.next_order || '1', 10);

    // If a previously deleted custom chapter exists with the same name, re-activate it to preserve notes & history
    const existingDeleted = await dbClient.query<{ id: string }>(
      `SELECT id FROM user_nodes
       WHERE user_id = $1 AND parent_id = $2 AND level = 'chapter'
         AND lower(regexp_replace(trim(name), '\\s+', ' ', 'g')) = lower(regexp_replace(trim($3), '\\s+', ' ', 'g'))
         AND deleted_at IS NOT NULL
       LIMIT 1`,
      [userId, effectiveParentId, name]
    );

    if (existingDeleted.rows.length > 0) {
      const restoredId = existingDeleted.rows[0].id;
      const restoreRes = await dbClient.query(
        `UPDATE user_nodes
         SET deleted_at = NULL, status = 'untouched', status_changed_at = now(), sort_order = $2, class_id = $3
         WHERE id = $1
         RETURNING id, name, sort_order, status, enrollment_id, parent_id, class_id`,
        [restoredId, sortOrder, classId || null]
      );
      if (!isExternalClient) {
        await dbClient.query('COMMIT');
      }
      return restoreRes.rows[0];
    }

    const res = await dbClient.query(
      `INSERT INTO user_nodes (user_id, parent_id, level, name, sort_order, status, is_custom, enrollment_id, class_id)
       VALUES ($1, $2, 'chapter', $3, $4, 'untouched', true, $5, $6)
       RETURNING id, name, sort_order, status, enrollment_id, parent_id, class_id`,
      [userId, effectiveParentId, name, sortOrder, enrId, classId || null]
    );

    if (!isExternalClient) {
      await dbClient.query('COMMIT');
    }
    return res.rows[0];
  } catch (err) {
    if (!isExternalClient) {
      try {
        await dbClient.query('ROLLBACK');
      } catch (_) {}
    }
    throw err;
  } finally {
    if (!isExternalClient && 'release' in dbClient) {
      (dbClient as any).release();
    }
  }
}

/**
 * Sub-phase 3E/3F: Soft-delete for student-added (custom) items.
 * Catalog items are rejected with 409 CANNOT_DELETE_CATALOG_ITEM.
 * Cross-enrollment deletions are rejected with 403.
 * subtopic -> deletes itself
 * custom chapter -> deletes itself and its subtopics
 * section -> removes section only; its chapters stay ungrouped under the subject
 * custom subject -> deletes itself and all custom children under it
 * Double-click / concurrent deletes return 404 cleanly (never 500).
 */
export async function deleteUserCustomNode(
  userId: string,
  nodeId: string,
  client?: Pool | PoolClient
) {
  const isExternalClient = !!client;
  const dbClient = client || (await pool.connect());

  try {
    if (!isExternalClient) {
      await dbClient.query('BEGIN');
    }

    // 1. Fetch node with row lock to serialize concurrent delete requests
    const nodeRes = await dbClient.query(
      `SELECT id, user_id, parent_id, level, name, catalog_id, is_custom, enrollment_id, deleted_at, status
       FROM user_nodes
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [nodeId, userId]
    );

    if (nodeRes.rows.length === 0 || nodeRes.rows[0].deleted_at !== null) {
      if (!isExternalClient) await dbClient.query('ROLLBACK');
      return {
        status: 404,
        success: false,
        error: 'Item not found or already deleted',
        code: 'NOT_FOUND',
      };
    }

    const node = nodeRes.rows[0];

    // 2. Reject catalog items (cannot delete official syllabus)
    if (node.catalog_id !== null || !node.is_custom) {
      if (!isExternalClient) await dbClient.query('ROLLBACK');
      return {
        status: 409,
        success: false,
        error: 'Official syllabus items can be archived, not deleted',
        code: 'CANNOT_DELETE_CATALOG_ITEM',
      };
    }

    // 3. Derive active enrollment and enforce enrollment scope
    const activeEnr = await getActiveUserEnrollment(userId, dbClient);
    if (!node.enrollment_id || !activeEnr || node.enrollment_id !== activeEnr.id) {
      if (!isExternalClient) await dbClient.query('ROLLBACK');
      return {
        status: 403,
        success: false,
        error: 'Cannot delete item belonging to another enrollment',
        code: 'FORBIDDEN',
      };
    }

    let deletedChaptersCount = 0;

    if (node.level === 'subtopic') {
      // Subtopic: soft delete itself only
      await dbClient.query(
        `UPDATE user_nodes
         SET deleted_at = NOW(), status = 'archived'
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [nodeId, userId]
      );
    } else if (node.level === 'chapter') {
      // Custom chapter: soft delete itself and all its custom subtopics in single transaction
      deletedChaptersCount = 1;
      await dbClient.query(
        `UPDATE user_nodes
         SET deleted_at = NOW(), status = 'archived'
         WHERE user_id = $1 AND deleted_at IS NULL
           AND (id = $2 OR (parent_id = $2 AND level = 'subtopic'))`,
        [userId, nodeId]
      );
    } else if (node.level === 'section') {
      // Section: removes section only; chapters inside it stay in the list without a section (repointed to section.parent_id)
      const countRes = await dbClient.query(
        `SELECT COUNT(*) as cnt FROM user_nodes
         WHERE user_id = $1 AND deleted_at IS NULL AND level = 'chapter' AND parent_id = $2`,
        [userId, nodeId]
      );
      deletedChaptersCount = parseInt(countRes.rows[0]?.cnt || '0', 10);

      // Repoint chapters to subject
      if (node.parent_id) {
        await dbClient.query(
          `UPDATE user_nodes
           SET parent_id = $1
           WHERE user_id = $2 AND parent_id = $3 AND level = 'chapter' AND deleted_at IS NULL`,
          [node.parent_id, userId, nodeId]
        );
      }

      // Soft delete section itself
      await dbClient.query(
        `UPDATE user_nodes
         SET deleted_at = NOW(), status = 'archived'
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [nodeId, userId]
      );
    } else if (node.level === 'subject') {
      // Custom subject: soft delete subject and all custom children in a single transaction
      const countRes = await dbClient.query(
        `SELECT COUNT(*) as cnt FROM user_nodes
         WHERE user_id = $1 AND deleted_at IS NULL AND level = 'chapter'
           AND (parent_id = $2 OR parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2 AND user_id = $1))`,
        [userId, nodeId]
      );
      deletedChaptersCount = parseInt(countRes.rows[0]?.cnt || '0', 10);

      await dbClient.query(
        `UPDATE user_nodes
         SET deleted_at = NOW(), status = 'archived'
         WHERE user_id = $1 AND deleted_at IS NULL
           AND (
             id = $2
             OR parent_id = $2
             OR parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2 AND user_id = $1)
             OR parent_id IN (
               SELECT ch.id FROM user_nodes ch 
               WHERE (ch.parent_id = $2 OR ch.parent_id IN (SELECT id FROM user_nodes WHERE parent_id = $2 AND user_id = $1)) 
                 AND ch.user_id = $1
             )
           )
           AND is_custom = true`,
        [userId, nodeId]
      );
    }

    if (!isExternalClient) {
      await dbClient.query('COMMIT');
    }

    return {
      status: 200,
      success: true,
      message: `${node.name || 'Item'} deleted`,
      deletedId: node.id,
      name: node.name,
      level: node.level,
      deletedChaptersCount,
    };
  } catch (err) {
    if (!isExternalClient) {
      try {
        await dbClient.query('ROLLBACK');
      } catch (_) {}
    }
    throw err;
  } finally {
    if (!isExternalClient && 'release' in dbClient) {
      (dbClient as any).release();
    }
  }
}

/**
 * Updates status of a node (chapter or subtopic) with authentic timestamp tracking.
 * If subtopic is marked in_progress or done, parent chapter is automatically set to in_progress if untouched.
 * Reports allSubtopicsDone if all active subtopics of chapter are done.
 */
export async function updateUserNodeStatus(
  userId: string,
  nodeId: string,
  newStatus: string,
  client?: Pool | PoolClient
): Promise<{ node: any; allSubtopicsDone: boolean }> {
  const isExternalClient = !!client;
  const dbClient = client || (await pool.connect());
  try {
    if (!isExternalClient) await dbClient.query('BEGIN');

    // 1. Fetch node with row lock
    const nodeRes = await dbClient.query<{ id: string; level: string; parent_id: string | null; status: string; enrollment_id: string | null; catalog_id: string | null }>(
      `SELECT id, level, parent_id, status, enrollment_id, catalog_id 
       FROM user_nodes 
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL 
       FOR UPDATE`,
      [nodeId, userId]
    );
    if (nodeRes.rows.length === 0) {
      throw new Error('Node not found');
    }
    const node = nodeRes.rows[0];

    // Verify enrollment scope
    const activeEnr = await getActiveUserEnrollment(userId, dbClient);
    if (!activeEnr) {
      throw new Error('No active enrollment found');
    }
    if (node.catalog_id === null && node.enrollment_id !== activeEnr.id) {
      throw new Error('Access denied: node belongs to another enrollment');
    }

    // 2. Update status and status_changed_at
    const updateRes = await dbClient.query(
      `UPDATE user_nodes
       SET status = $1, status_changed_at = now()
       WHERE id = $2 AND user_id = $3
       RETURNING id, name, level, status, status_changed_at, parent_id`,
      [newStatus, nodeId, userId]
    );
    const updatedNode = updateRes.rows[0];

    let allSubtopicsDone = false;

    // 3. Status rule for subtopic
    if (node.level === 'subtopic' && node.parent_id) {
      const parentChapterId = node.parent_id;

      // Auto In progress when a subtopic is In progress or Done
      if (newStatus === 'in_progress' || newStatus === 'done') {
        const parentRes = await dbClient.query<{ status: string }>(
          `SELECT status FROM user_nodes WHERE id = $1 AND user_id = $2`,
          [parentChapterId, userId]
        );
        if (parentRes.rows[0]?.status === 'untouched') {
          await dbClient.query(
            `UPDATE user_nodes SET status = 'in_progress', status_changed_at = now() WHERE id = $1 AND user_id = $2`,
            [parentChapterId, userId]
          );
        }
      }

      // Check if all active subtopics are now done
      const subRes = await dbClient.query<{ total: string; done_count: string }>(
        `SELECT 
           COUNT(*) as total,
           COUNT(*) FILTER (WHERE status = 'done') as done_count
         FROM user_nodes
         WHERE user_id = $1 AND parent_id = $2 AND level = 'subtopic' AND deleted_at IS NULL`,
        [userId, parentChapterId]
      );
      const total = parseInt(subRes.rows[0]?.total || '0', 10);
      const doneCount = parseInt(subRes.rows[0]?.done_count || '0', 10);
      if (total > 0 && total === doneCount) {
        allSubtopicsDone = true;
      }
    }

    if (!isExternalClient) await dbClient.query('COMMIT');
    return { node: updatedNode, allSubtopicsDone };
  } catch (err) {
    if (!isExternalClient) {
      try { await dbClient.query('ROLLBACK'); } catch (_) {}
    }
    throw err;
  } finally {
    if (!isExternalClient && 'release' in dbClient) {
      (dbClient as any).release();
    }
  }
}


/**
 * Allows a student to override the name of a subject or chapter.
 * Stored as the student's override in user_nodes.name.
 */
export async function updateUserNodeName(
  userId: string,
  nodeId: string,
  customName: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  const res = await db.query(
    `UPDATE user_nodes
     SET name = $1
     WHERE id = $2 AND user_id = $3
     RETURNING id, name`,
    [customName, nodeId, userId]
  );
  return res.rows[0];
}

/**
 * Admin action: Verifies a catalog chapter.
 */
export async function verifyCatalogChapter(
  chapterId: string,
  verifiedOn?: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  const date = verifiedOn || new Date().toISOString().split('T')[0];
  const res = await db.query(
    `UPDATE catalog_chapter
     SET verified = true, verified_on = $1, admin_edited = true
     WHERE id = $2
     RETURNING id, name, display_label, verified, verified_on`,
    [date, chapterId]
  );
  return res.rows[0];
}

/**
 * Admin action: Updates the title of a catalog chapter.
 */
export async function updateCatalogChapterTitle(
  chapterId: string,
  newTitle: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  const res = await db.query(
    `UPDATE catalog_chapter
     SET display_label = $1, admin_edited = true
     WHERE id = $2
     RETURNING id, name, display_label`,
    [newTitle, chapterId]
  );
  return res.rows[0];
}

/**
 * Admin action: Returns import reports.
 */
export async function getCatalogImportReports(client?: Pool | PoolClient) {
  const db = client || pool;
  const res = await db.query(
    `SELECT id, filename, report_markdown, applied, stats, created_at
     FROM catalog_import_reports
     ORDER BY created_at DESC`
  );
  return res.rows;
}

/**
 * Returns structured data for Study > Subjects Screen (Screen 8).
 * Scoped to active enrollment, dynamic from database.
 */
export async function getStudyWorkspaceData(
  userId: string,
  selectedSubjectId?: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) {
    return {
      activeExam: null,
      subjects: [],
      selectedSubject: null,
      chapters: [],
      totals: { totalChapters: 0, completedChapters: 0, syllabusCoveredPercent: 0 },
    };
  }

  // Active exam details
  const examRes = await db.query(
    `SELECT id, name, display_label FROM catalog_exam WHERE id = $1`,
    [activeEnr.exam_id]
  );
  const examRow = examRes.rows[0];
  const examName = examRow?.name || activeEnr.exam_id;
  const examLabel = examRow?.display_label || examName;

  let classGrade: string | null = null;
  if (activeEnr.class_ids && activeEnr.class_ids.length > 1) {
    classGrade = `Class ${activeEnr.class_ids.join(' & ')}`;
  } else if (activeEnr.class_ids && activeEnr.class_ids.length === 1) {
    classGrade = `Class ${activeEnr.class_ids[0]}`;
  }

  const subjects = await getUserEnrolledSubjects(userId, db);

  let selectedSubject: UserSubjectSummary | null = null;
  if (selectedSubjectId) {
    selectedSubject =
      subjects.find(
        (s) =>
          s.id === selectedSubjectId ||
          s.name.toLowerCase() === selectedSubjectId.toLowerCase()
      ) || null;
  }
  if (!selectedSubject && subjects.length > 0) {
    selectedSubject = subjects[0];
  }

  const chapters = selectedSubject
    ? await getUserEnrolledChapters(userId, { subjectId: selectedSubject.id }, db)
    : [];

  let sections: Array<{ id: string; name: string; sortOrder: number; parentId: string; createdAt: string }> = [];
  if (selectedSubject) {
    const secRes = await db.query(
      `SELECT id, name, sort_order, parent_id, created_at
       FROM user_nodes
       WHERE user_id = $1 AND level = 'section' AND parent_id = $2 AND deleted_at IS NULL
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
      [userId, selectedSubject.id]
    );
    sections = secRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sort_order,
      parentId: r.parent_id,
      createdAt: r.created_at,
    }));
  }

  let archivedChapters: Array<{
    id: string;
    name: string;
    prevStatus: string;
    catalogId: string | null;
  }> = [];

  if (selectedSubject) {
    archivedChapters = await getUserArchivedChapters(userId, selectedSubject.id, db);
  }

  const archivedSubjects = await getUserArchivedSubjects(userId, db);

  const totals = await getUserSyllabusTotals(userId, db);

  let subjectClasses: Array<{ id: string; name: string; displayLabel?: string; sortOrder?: number }> = [];
  if (selectedSubject && selectedSubject.catalogId) {
    const clsRes = await db.query(
      `SELECT DISTINCT cls.id, cls.name, cls.display_label as "displayLabel", cls.sort_order as "sortOrder"
       FROM catalog_offering co
       JOIN catalog_class cls ON co.class_id = cls.id
       WHERE co.exam_id = $1
         AND ($2::text IS NULL OR co.stage_id = $2)
         AND ($3::text IS NULL OR co.stream_id = $3)
         AND ($4::text[] IS NULL OR co.class_id = ANY($4))
         AND co.status = 'active'
         AND co.subject_id = $5
       ORDER BY cls.sort_order, cls.id`,
      [
        activeEnr.exam_id,
        activeEnr.stage_id || null,
        activeEnr.stream_id || null,
        activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
        selectedSubject.catalogId,
      ]
    );
    subjectClasses = clsRes.rows;
  }

  return {
    activeExam: {
      id: activeEnr.exam_id,
      name: examName,
      label: examLabel,
      classGrade,
      stream: activeEnr.stream,
      studentType: activeEnr.student_type,
    },
    subjects,
    selectedSubject,
    chapters,
    sections: SECTIONS_ENABLED ? sections : [],
    subjectClasses,
    archivedChapters,
    archivedSubjects,
    totals,
  };
}

/**
 * Re-sync from syllabus:
 * For the student's active enrollment, creates user_nodes rows for any catalog chapters that do NOT yet exist.
 * Never touches custom items, renamed items, or archived items. Never un-archives anything.
 * Completely idempotent.
 */
export async function resyncFromSyllabus(
  userId: string,
  client?: Pool | PoolClient
): Promise<{ addedCount: number }> {
  const db = client || pool;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) {
    throw new Error('No active enrollment found');
  }

  const targetClassIds =
    activeEnr.class_ids && activeEnr.class_ids.length > 0
      ? activeEnr.class_ids
      : null;

  // 1. Fetch matching active offerings
  const offRes = await db.query<{ id: string; subject_id: string }>(`
    SELECT id, subject_id
    FROM catalog_offering
    WHERE exam_id = $1
      AND ($2::text IS NULL OR stage_id = $2)
      AND ($3::text IS NULL OR stream_id = $3)
      AND ($4::text[] IS NULL OR class_id = ANY($4))
      AND status = 'active'
  `, [
    activeEnr.exam_id,
    activeEnr.stage_id || null,
    activeEnr.stream_id || null,
    targetClassIds,
  ]);

  if (offRes.rows.length === 0) {
    return { addedCount: 0 };
  }

  const offeringIds = offRes.rows.map((r) => r.id);
  const subjectMap = new Map<string, string>();
  offRes.rows.forEach((r) => subjectMap.set(r.id, r.subject_id));

  // 2. Fetch active chapters for these offerings
  const catChaptersRes = await db.query<{
    id: string;
    offering_id: string;
    name: string;
    chapter_no: number;
    sort_order: number;
  }>(`
    SELECT id, offering_id, name, chapter_no, sort_order
    FROM catalog_chapter
    WHERE offering_id = ANY($1::text[])
      AND status = 'active'
    ORDER BY offering_id, sort_order, chapter_no
  `, [offeringIds]);

  let addedCount = 0;

  for (const ch of catChaptersRes.rows) {
    // Check if user already has a row for this catalog chapter (active or archived)
    const existing = await db.query(
      `SELECT id FROM user_nodes
       WHERE user_id = $1 AND level = 'chapter' AND catalog_id = $2 AND deleted_at IS NULL
       LIMIT 1`,
      [userId, ch.id]
    );

    if (existing.rows.length === 0) {
      const catSubId = subjectMap.get(ch.offering_id);
      let userSubId: string | null = null;
      if (catSubId) {
        const subRes = await db.query(
          `SELECT id FROM user_nodes
           WHERE user_id = $1 AND level = 'subject' AND catalog_id = $2 AND deleted_at IS NULL
           LIMIT 1`,
          [userId, catSubId]
        );
        if (subRes.rows.length > 0) {
          userSubId = subRes.rows[0].id;
        } else {
          const createdSub = await db.query(
            `INSERT INTO user_nodes (user_id, parent_id, level, catalog_id, sort_order, color, status, is_custom)
             VALUES ($1, NULL, 'subject', $2, 0, '#7B3F57', 'untouched', false)
             RETURNING id`,
            [userId, catSubId]
          );
          userSubId = createdSub.rows[0].id;
        }
      }

      await db.query(
        `INSERT INTO user_nodes (user_id, parent_id, level, catalog_id, sort_order, status, is_custom)
         VALUES ($1, $2, 'chapter', $3, $4, 'untouched', false)`,
        [userId, userSubId, ch.id, ch.chapter_no]
      );
      addedCount++;
    }
  }

  return { addedCount };
}

import { Router, Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  getCatalogStructure,
  getOfferingsForSelection,
  enrollUserInPath,
  addCustomSubject,
  addCustomChapter,
} from '../lib/syllabusQueries.js';
import { validateStudentEligibility } from '../lib/eligibility.js';
import { normalizeItemName, areNamesEqual, findDuplicateName } from '@smaran/shared';

export const onboardingRouter = Router();

function slugify(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Resolves user selection parameters to catalog IDs.
 * Fully dynamic: matches against catalog_exam, catalog_stage, catalog_stream, catalog_class.
 */
async function resolveCatalogParams(input: Record<string, any>) {
  const examGroup = (input.exam_group || input.examType || input.exam_type || '').toLowerCase();
  const board = (input.board || '').toLowerCase();
  const specificExam = input.specific_exam || input.specificExam || '';
  const classNum = input.class_num || input.class || input.class_grade || input.classGrade || '';
  const streamName = input.stream || '';
  const stageName = input.stage || '';
  const directExamId = input.exam_id || input.examId;

  let examId = directExamId || null;

  if (!examId) {
    if (specificExam) {
      const slug = slugify(specificExam);
      const res = await pool.query(
        `SELECT id FROM catalog_exam WHERE id = $1 OR lower(name) = lower($2) LIMIT 1`,
        [slug, specificExam]
      );
      if (res.rows.length > 0) examId = res.rows[0].id;
    } else if (board) {
      const bSlug = board.replace(/_/g, '-').replace('-isc', '');
      const res = await pool.query(
        `SELECT id FROM catalog_exam WHERE id LIKE $1 OR lower(name) LIKE $1 LIMIT 1`,
        [`${bSlug}%`]
      );
      if (res.rows.length > 0) examId = res.rows[0].id;
    } else if (examGroup.includes('jee')) {
      const res = await pool.query(`SELECT id FROM catalog_exam WHERE id LIKE 'jee%' LIMIT 1`);
      if (res.rows.length > 0) examId = res.rows[0].id;
    } else if (examGroup.includes('neet')) {
      const res = await pool.query(`SELECT id FROM catalog_exam WHERE id = 'neet' LIMIT 1`);
      if (res.rows.length > 0) examId = res.rows[0].id;
    } else if (examGroup.includes('bank')) {
      const res = await pool.query(`SELECT id FROM catalog_exam WHERE id = 'ibps-po' LIMIT 1`);
      if (res.rows.length > 0) examId = res.rows[0].id;
    } else if (examGroup.includes('ssc')) {
      const res = await pool.query(`SELECT id FROM catalog_exam WHERE id = 'ssc-cgl' LIMIT 1`);
      if (res.rows.length > 0) examId = res.rows[0].id;
    } else if (examGroup) {
      const eSlug = examGroup.replace(/_/g, '-');
      const res = await pool.query(
        `SELECT id FROM catalog_exam WHERE id LIKE $1 OR lower(name) LIKE $1 OR lower(id) = lower($2) LIMIT 1`,
        [`${eSlug}%`, examGroup]
      );
      if (res.rows.length > 0) examId = res.rows[0].id;
    }
  }

  // Resolve Class IDs (supports explicit list of classes, e.g. classes: ['11', '12'])
  let classIds: string[] = [];
  if (Array.isArray(input.classes) && input.classes.length > 0) {
    const rawList = input.classes.map((c: any) => String(c).trim());
    const res = await pool.query(
      `SELECT id FROM catalog_class WHERE id = ANY($1::text[]) ORDER BY sort_order ASC`,
      [rawList]
    );
    classIds = res.rows.map((r: any) => r.id);
  } else if (typeof input.classes === 'string' && input.classes.includes(',')) {
    const rawList = input.classes.split(',').map((c: string) => c.trim()).filter(Boolean);
    const res = await pool.query(
      `SELECT id FROM catalog_class WHERE id = ANY($1::text[]) ORDER BY sort_order ASC`,
      [rawList]
    );
    classIds = res.rows.map((r: any) => r.id);
  } else if (Array.isArray(input.classIds) && input.classIds.length > 0) {
    const rawList = input.classIds.map((c: any) => String(c).trim());
    const res = await pool.query(
      `SELECT id FROM catalog_class WHERE id = ANY($1::text[]) ORDER BY sort_order ASC`,
      [rawList]
    );
    classIds = res.rows.map((r: any) => r.id);
  } else {
    // Single / multi class fallback
    let singleClass = input.class_id || input.classId || null;
    if (!singleClass && classNum && examGroup !== 'other' && !input.other_family) {
      const classStr = String(classNum);
      if (classStr.includes('11') && classStr.includes('12')) {
        classIds = ['11', '12'];
      } else {
        const digits = classStr.match(/\d+/);
        if (digits) {
          const res = await pool.query(`SELECT id FROM catalog_class WHERE id = $1 LIMIT 1`, [digits[0]]);
          if (res.rows.length > 0) singleClass = res.rows[0].id;
        }
      }
    }
    if (singleClass && classIds.length === 0) {
      classIds = [singleClass];
    }
  }

  const classId = classIds[0] || undefined;

  // Resolve Stream ID: Only Board exams (cbse, icse, up-board) have streams in catalog_offering
  let streamId = input.stream_id || input.streamId || undefined;
  const isBoard = examId && ['cbse', 'icse', 'up-board'].includes(examId.toLowerCase());
  if (isBoard && !streamId && streamName) {
    const sSlug = slugify(streamName);
    const res = await pool.query(
      `SELECT id FROM catalog_stream WHERE id = $1 OR lower(name) = lower($2) LIMIT 1`,
      [sSlug, streamName]
    );
    if (res.rows.length > 0) streamId = res.rows[0].id;
  } else if (!isBoard) {
    streamId = undefined;
  }

  // Resolve Stage ID
  let stageId = input.stage_id || input.stageId || undefined;
  if (!stageId && stageName) {
    const stSlug = slugify(stageName);
    const res = await pool.query(
      `SELECT id FROM catalog_stage WHERE id = $1 OR lower(name) = lower($2) LIMIT 1`,
      [stSlug, stageName]
    );
    if (res.rows.length > 0) stageId = res.rows[0].id;
  }
  if (!stageId && (examGroup.includes('bank') || examId === 'ibps-po' || examId === 'ibps-clerk' || examId === 'sbi-po' || examId === 'sbi-clerk')) {
    stageId = 'preliminary';
  }

  return { examId: examId || undefined, classIds, classId, streamId, stageId };
}

// GET /api/onboarding/prefill
// Returns saved profile data to pre-populate onboarding steps
onboardingRouter.get('/prefill', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await pool.query(
      `SELECT u.id as user_id, u.email, u.onboarded_at, p.first_name, p.last_name, p.phone, p.class_grade, p.exam_type, p.target_exam_date, p.student_type, p.stream,
              ce.id as active_exam_id, ce.display_label as active_exam_label, ce.name as active_exam_name,
              ue.student_type as active_student_type, ue.stream as active_stream,
              ue.stage_id as active_stage_id, ue.stream_id as active_stream_id, ue.class_ids as active_class_ids
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
       LEFT JOIN catalog_exam ce ON ue.exam_id = ce.id
       WHERE u.id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const row = result.rows[0];
    res.status(200).json({
      userId: row.user_id,
      id: row.user_id,
      email: row.email,
      onboarded: !!row.onboarded_at,
      onboarded_at: row.onboarded_at,
      first_name: row.first_name || '',
      last_name: row.last_name || '',
      phone: row.phone || '',
      student_type: row.student_type || row.active_student_type || null,
      stream: row.stream || row.active_stream || null,
      class_grade: row.class_grade || null,
      exam_type: row.active_exam_label || row.active_exam_name || row.exam_type || null,
      active_exam_id: row.active_exam_id || null,
      active_stage_id: row.active_stage_id || null,
      active_stream_id: row.active_stream_id || null,
      active_class_ids: row.active_class_ids || null,
      target_exam_date: row.target_exam_date || null,
    });
  } catch (err: any) {
    console.error('Error fetching onboarding prefill:', err);
    res.status(500).json({ error: 'Failed to fetch prefill details' });
  }
});

// GET /api/onboarding/eligibility
// Returns all catalog eligibility rules
onboardingRouter.get('/eligibility', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(`
      SELECT id, exam_family, exam, student_type, stream 
      FROM catalog_eligibility
      ORDER BY student_type, exam_family, exam
    `);
    res.status(200).json({ rules: result.rows });
  } catch (err: any) {
    console.error('Error fetching eligibility rules:', err);
    res.status(500).json({ error: 'Failed to fetch eligibility rules' });
  }
});

// GET /api/onboarding/catalog
// Returns the dynamic exam catalog structure from the database
onboardingRouter.get('/catalog', async (_req: Request, res: Response) => {
  try {
    const structure = await getCatalogStructure();
    res.status(200).json(structure);
  } catch (err: any) {
    console.error('Error fetching catalog:', err);
    res.status(500).json({ error: 'Failed to fetch exam catalog' });
  }
});

// GET /api/onboarding/subjects-preview
// Given exam selection parameters, returns the real subjects and chapters from catalog
onboardingRouter.get('/subjects-preview', async (req: Request, res: Response) => {
  try {
    const params = req.query as Record<string, string>;
    const resolved = await resolveCatalogParams(params);

    if (!resolved.examId) {
      res.status(200).json({ subjects: [] });
      return;
    }

    const { offerings } = await getOfferingsForSelection(resolved);

    // Merge offerings by subject so each subject appears as ONE entry with total chapterCount and ordered chapters!
    const subjectMap = new Map<string, {
      name: string;
      sections: Array<{ name: string }>;
      chapterCount: number;
      chapters: Array<{ id: string; name: string; chapterNo: number }>;
    }>();

    for (const o of offerings) {
      const existing = subjectMap.get(o.subjectId);
      if (existing) {
        existing.chapterCount += o.chapterCount;
        existing.chapters.push(...o.chapters);
      } else {
        subjectMap.set(o.subjectId, {
          name: o.subjectName,
          sections: [{ name: o.subjectName }],
          chapterCount: o.chapterCount,
          chapters: [...o.chapters],
        });
      }
    }

    const subjects = Array.from(subjectMap.values());

    res.status(200).json({ subjects });
  } catch (err: any) {
    console.error('Error fetching subjects preview:', err);
    res.status(500).json({ error: 'Failed to fetch subjects preview' });
  }
});

// POST /api/onboarding/skip
// Marks onboarding as complete with ZERO exam, ZERO class, and ZERO subjects saved
onboardingRouter.post('/skip', requireAuth, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    await client.query('BEGIN');

    // 1. Archive prior nodes (never delete user rows)
    await client.query("UPDATE user_nodes SET status = 'archived' WHERE user_id = $1 AND status != 'archived'", [userId]);

    // 2. Set profile exam, class, student_type, and stream to NULL
    await client.query(
      `UPDATE user_profiles
       SET exam_type = NULL,
           class_grade = NULL,
           student_type = NULL,
           stream = NULL,
           target_exam_date = NULL
       WHERE user_id = $1`,
      [userId]
    );

    // 2b. Deactivate any active user enrollments
    await client.query(
      `UPDATE user_enrollments
       SET is_active = false, archived_at = now()
       WHERE user_id = $1 AND is_active = true`,
      [userId]
    );

    // 3. Mark user as onboarded
    const now = new Date().toISOString();
    await client.query(
      `UPDATE users SET onboarded_at = $1 WHERE id = $2`,
      [now, userId]
    );

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      message: 'Onboarding skipped successfully',
      onboarded_at: now,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Error skipping onboarding:', err);
    res.status(500).json({ error: 'Failed to skip onboarding' });
  } finally {
    client.release();
  }
});

// POST /api/onboarding/complete
// Commits onboarding selections, links student records directly to catalog items
onboardingRouter.post('/complete', requireAuth, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const userId = req.user!.id;
    const rawGroup = req.body.exam_group || req.body.examType || req.body.exam_type;
    const exam_group = rawGroup ? String(rawGroup).toLowerCase() : undefined;
    const exam_details = req.body.exam_details || req.body.examDetails || { class: req.body.classGrade || req.body.class_grade };
    const subjects = req.body.subjects;
    const target_exam_date = req.body.target_exam_date || req.body.targetExamDate;

    await client.query('BEGIN');

    // 0. In-payload duplicate checks for subjects, sections, and chapters
    if (Array.isArray(subjects)) {
      const seenSubjects: string[] = [];
      for (const sub of subjects) {
        if (!sub || !sub.name || !normalizeItemName(sub.name)) continue;
        const match = findDuplicateName(sub.name, seenSubjects);
        if (match) {
          await client.query('ROLLBACK');
          res.status(409).json({
            error: `${sub.name} is already added`,
            code: 'DUPLICATE_SUBJECT',
          });
          return;
        }
        seenSubjects.push(sub.name);

        const sectionsOrChapters = sub.sections || sub.chapters || [];
        if (Array.isArray(sectionsOrChapters)) {
          const seenChildren: string[] = [];
          for (const item of sectionsOrChapters) {
            const itemName = typeof item === 'string' ? item : item?.name;
            if (!itemName || !normalizeItemName(itemName)) continue;
            const childMatch = findDuplicateName(itemName, seenChildren);
            if (childMatch) {
              await client.query('ROLLBACK');
              const isSection = Array.isArray(sub.sections);
              res.status(409).json({
                error: `${itemName} is already added`,
                code: isSection ? 'DUPLICATE_SECTION' : 'DUPLICATE_CHAPTER',
              });
              return;
            }
            seenChildren.push(itemName);
          }
        }
      }
    }

    const student_type = req.body.student_type || req.body.studentType || req.body.studentProfile?.student_type;
    const stream = req.body.stream || exam_details?.stream || req.body.studentProfile?.stream || null;
    const stage = exam_details?.stage || req.body.stage || null;

    // Resolve catalog IDs
    const resolved = await resolveCatalogParams({
      exam_group,
      board: exam_details?.board,
      specific_exam: exam_details?.specificExam,
      class_num: exam_details?.class,
      classes: exam_details?.classes || (Array.isArray(exam_details?.class) ? exam_details.class : undefined),
      stream,
      stage,
    });

    let studentType = student_type;
    let studentStream = stream;
    if (!studentType) {
      const pRes = await client.query(`SELECT student_type, stream FROM user_profiles WHERE user_id = $1`, [userId]);
      if (pRes.rows.length > 0) {
        studentType = pRes.rows[0].student_type;
        if (!studentStream) studentStream = pRes.rows[0].stream;
      }
    }
    if (!studentType) {
      if (resolved.classIds.includes('11') && resolved.classIds.includes('12')) {
        studentType = 'dropper';
      } else if (resolved.classIds.includes('12')) {
        studentType = 'class_12';
      } else if (resolved.classIds.includes('11')) {
        studentType = 'class_11';
      } else if (resolved.classIds.includes('10')) {
        studentType = 'class_10';
      } else if (resolved.classIds.includes('9')) {
        studentType = 'class_9';
      } else if (exam_group === 'neet' || exam_group === 'jee' || exam_group === 'jee-main' || exam_group === 'jee-advanced') {
        studentType = 'dropper';
      } else {
        studentType = 'college_other';
      }
    }
    if (!studentStream && (studentType === 'class_11' || studentType === 'class_12')) {
      if (exam_group === 'neet' || exam_group === 'jee' || exam_group === 'jee-main') {
        studentStream = 'Science';
      } else if (exam_details?.stream) {
        studentStream = exam_details.stream;
      }
    }

    // Validate eligibility
    const validation = await validateStudentEligibility({
      student_type: studentType,
      stream: studentStream,
      exam_family: exam_group || exam_details?.board || exam_details?.family,
      specific_exam: exam_details?.specificExam,
      exam_id: resolved.examId,
      stage_id: resolved.stageId,
      stage: exam_details?.stage,
      classes: resolved.classIds,
      db: client,
    });

    if (!validation.valid) {
      await client.query('ROLLBACK');
      res.status(validation.status).json({
        error: validation.error,
        code: 'INELIGIBLE_EXAM_COMBINATION',
      });
      return;
    }

    // 1. Determine exam display label and class label from catalog
    let examLabel: string | null = null;
    if (resolved.examId) {
      const examRes = await client.query(`SELECT display_label, name FROM catalog_exam WHERE id = $1`, [resolved.examId]);
      if (examRes.rows.length > 0) {
        examLabel = examRes.rows[0].display_label || examRes.rows[0].name;
      }
    }
    if (!examLabel && exam_group) {
      examLabel = exam_details?.specificExam || exam_details?.family || 'Competitive Exam';
    }

    let classGrade: string | null = null;
    if (resolved.classIds && resolved.classIds.length > 1) {
      classGrade = `Class ${resolved.classIds.join(' & ')}`;
    } else if (resolved.classId) {
      const clsRes = await client.query(`SELECT display_label, name FROM catalog_class WHERE id = $1`, [resolved.classId]);
      if (clsRes.rows.length > 0) {
        classGrade = clsRes.rows[0].display_label || `Class ${clsRes.rows[0].name}`;
      }
    } else if (exam_details?.class) {
      classGrade = String(exam_details.class).startsWith('Class') ? String(exam_details.class) : `Class ${exam_details.class}`;
    }

    const isCollegeOther = studentType === 'college_other';
    const targetClassGrade = isCollegeOther ? null : (classGrade || null);

    // 2. Update user_profiles
    await client.query(
      `UPDATE user_profiles
       SET exam_type = $1,
           class_grade = $2,
           target_exam_date = $3,
           student_type = COALESCE($4, student_type),
           stream = COALESCE($5, stream)
       WHERE user_id = $6`,
      [examLabel, targetClassGrade, target_exam_date || null, studentType || null, studentStream || null, userId]
    );

    // 3. Record in user_exam_selections if an exam was chosen
    if (exam_group) {
      await client.query(
        `INSERT INTO user_exam_selections (user_id)
         VALUES ($1)`,
        [userId]
      );
    }

    // 4. Archive old active enrollment and activate new one
    await client.query(`
      UPDATE user_enrollments 
      SET is_active = false, archived_at = now() 
      WHERE user_id = $1 AND is_active = true
    `, [userId]);

    const resolvedFam = exam_group?.includes('board') || exam_details?.board || ['cbse', 'icse', 'up_board', 'up-board'].includes(exam_group || '') ? 'Board'
      : exam_group?.includes('jee') || exam_details?.specificExam?.toLowerCase().includes('jee') ? 'JEE'
      : exam_group?.includes('neet') || exam_details?.specificExam?.toLowerCase().includes('neet') ? 'NEET'
      : exam_group?.includes('banking') || exam_details?.family?.toLowerCase().includes('banking') ? 'Banking'
      : 'SSC';

    const finalExamId = resolved.examId || (
      resolvedFam === 'Board' ? 'cbse' :
      resolvedFam === 'JEE' ? 'jee-main' :
      resolvedFam === 'NEET' ? 'neet' :
      resolvedFam === 'Banking' ? 'ibps-po' :
      'ssc-cgl'
    );

    const enrRes = await client.query(`
      INSERT INTO user_enrollments (user_id, student_type, stream, exam_family, exam_id, stage_id, stream_id, class_ids, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
      RETURNING id
    `, [
      userId,
      studentType || null,
      studentStream || null,
      resolvedFam,
      finalExamId,
      resolved.stageId || null,
      resolved.streamId || null,
      resolved.classIds || []
    ]);
    const currentEnrollmentId = enrRes.rows[0]?.id;

    // 5. Archive prior chapters (Never delete user rows)
    await client.query(`
      UPDATE user_nodes 
      SET status = 'archived' 
      WHERE user_id = $1 AND level = 'chapter' AND status != 'archived'
    `, [userId]);

    // 5. Enroll user by linking directly to catalog items
    if (finalExamId) {
      const allowedSubs =
        Array.isArray(subjects) && subjects.length > 0 ? subjects.map((s: any) => s.name) : undefined;

      const classesToEnroll =
        resolved.classIds && resolved.classIds.length > 0
          ? resolved.classIds
          : [resolved.classId || undefined];

      for (const cid of classesToEnroll) {
        await enrollUserInPath(
          {
            userId,
            examId: finalExamId,
            stageId: resolved.stageId || undefined,
            streamId: resolved.streamId || undefined,
            classId: cid,
            allowedSubjectNames: allowedSubs,
          },
          client
        );
      }

      // Handle custom subjects created or chosen during onboarding
      if (Array.isArray(subjects)) {
        // Insert custom subjects
        for (const sub of subjects) {
          if (!sub || !sub.name || !normalizeItemName(sub.name)) continue;
          const cleanSubName = sub.name.trim().replace(/\s+/g, ' ');

          // Check against active enrolled subjects in database
          const existingDb = await client.query<{ id: string; name: string }>(
            `SELECT un.id, COALESCE(un.name, cs.display_label, cs.name) as name
             FROM user_nodes un
             LEFT JOIN catalog_subject cs ON un.catalog_id = cs.id
             WHERE un.user_id = $1 
               AND un.level = 'subject' 
               AND un.deleted_at IS NULL
               AND un.status != 'archived'`,
            [userId]
          );

          const dbMatch = existingDb.rows.find(r => areNamesEqual(r.name, cleanSubName));
          if (dbMatch) {
            if (sub.isCustom || sub.is_custom) {
              await client.query('ROLLBACK');
              res.status(409).json({
                error: `${dbMatch.name} is already added`,
                code: 'DUPLICATE_SUBJECT',
              });
              return;
            }
            continue;
          }

          if (sub.isCustom || sub.is_custom || !resolved.examId) {
            const userSub = await addCustomSubject(userId, cleanSubName, '#7B3F57', currentEnrollmentId, client);
            const items = sub.chapters || sub.sections || [];
            if (Array.isArray(items)) {
              for (const ch of items) {
                const chName = typeof ch === 'string' ? ch : ch.name;
                if (chName && normalizeItemName(chName)) {
                  await addCustomChapter(userId, userSub.id, chName.trim().replace(/\s+/g, ' '), currentEnrollmentId, client);
                }
              }
            }
          }
        }
      }
    }

    // 6. Mark user as onboarded
    const now = new Date().toISOString();
    await client.query(
      `UPDATE users SET onboarded_at = $1 WHERE id = $2`,
      [now, userId]
    );

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      message: 'Onboarding completed successfully',
      onboarded_at: now,
      exam_type: examLabel,
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Error completing onboarding:', err);
    res.status(500).json({ error: 'Failed to complete onboarding' });
  } finally {
    client.release();
  }
});

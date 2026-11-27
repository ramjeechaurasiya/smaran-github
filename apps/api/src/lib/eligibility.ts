import { Pool, PoolClient } from 'pg';

export interface EligibilityValidationResult {
  valid: boolean;
  error?: string;
  status: number;
}

/**
 * Validates student eligibility against catalog_eligibility data table and curriculum rules.
 * Data-driven: rules are loaded from catalog_eligibility (seeded via eligibility.csv).
 */
export async function validateStudentEligibility(params: {
  student_type: string;
  stream?: string | null;
  exam_family?: string | null;
  exam_id?: string | null;
  specific_exam?: string | null;
  stage_id?: string | null;
  stage?: string | null;
  classes?: string[];
  db: Pool | PoolClient;
}): Promise<EligibilityValidationResult> {
  const { student_type, stream, exam_family, exam_id, specific_exam, stage_id, stage, classes, db } = params;

  if (!student_type) {
    return { valid: false, error: 'student_type is required', status: 400 };
  }

  const validTypes = ['class_9', 'class_10', 'class_11', 'class_12', 'dropper', 'college_other'];
  if (!validTypes.includes(student_type)) {
    return { valid: false, error: `Invalid student_type: ${student_type}`, status: 400 };
  }

  // Class 11 and Class 12 require a stream
  if ((student_type === 'class_11' || student_type === 'class_12') && !stream) {
    return { valid: false, error: 'Stream is required for Class 11 and Class 12 students', status: 400 };
  }

  let fam = exam_family ? exam_family.trim() : '';
  let specificExam = specific_exam ? specific_exam.trim() : '';

  if (exam_id && (!fam || !specificExam)) {
    const examRes = await db.query(`
      SELECT e.name, ef.name as family_name 
      FROM catalog_exam e 
      JOIN catalog_exam_family ef ON e.exam_family_id = ef.id 
      WHERE e.id = $1 LIMIT 1
    `, [exam_id]);
    if (examRes.rows.length > 0) {
      if (!fam) fam = examRes.rows[0].family_name;
      if (!specificExam) specificExam = examRes.rows[0].name;
    }
  }

  // Normalize family aliases
  if (fam.toLowerCase() === 'boards' || fam.toLowerCase() === 'board exam') fam = 'Board';
  if (fam.toLowerCase() === 'competitive') {
    if (specificExam.toLowerCase().includes('jee')) fam = 'JEE';
    else if (specificExam.toLowerCase().includes('neet')) fam = 'NEET';
  }

  if (!fam) {
    return { valid: false, error: 'Could not resolve exam family for eligibility check', status: 400 };
  }

  // Query catalog_eligibility data table
  const ruleRes = await db.query(`
    SELECT * FROM catalog_eligibility
    WHERE student_type = $1
      AND (stream IS NULL OR lower(stream) = lower($2))
      AND (
        lower(exam_family) = lower($3)
        OR (exam IS NOT NULL AND (lower(exam) = lower($4) OR lower(exam) = lower($3)))
      )
  `, [student_type, stream || '', fam, specificExam]);

  if (ruleRes.rows.length === 0) {
    return {
      valid: false,
      error: `Student of type "${student_type}"${stream ? ` (${stream})` : ''} is not eligible for "${fam}" (${specificExam || 'any'})`,
      status: 403
    };
  }

  // Stage Validation:
  // If exam has stages in catalog_offering, ensure stage is valid for this exam
  let effectiveExamId = exam_id;
  if (!effectiveExamId && specificExam) {
    const exIdRes = await db.query(
      `SELECT id FROM catalog_exam WHERE lower(name) = lower($1) OR id = $2 LIMIT 1`,
      [specificExam, specificExam.toLowerCase().replace(/\\s+/g, '-')]
    );
    if (exIdRes.rows.length > 0) effectiveExamId = exIdRes.rows[0].id;
  }

  if (effectiveExamId) {
    const examStagesRes = await db.query(`
      SELECT DISTINCT st.id as stage_id, lower(st.name) as stage_name
      FROM catalog_offering co
      JOIN catalog_stage st ON co.stage_id = st.id
      WHERE co.exam_id = $1 AND co.status = 'active'
    `, [effectiveExamId]);

    if (examStagesRes.rows.length > 0) {
      const rawStage = (stage_id || stage || '').toLowerCase().trim();
      if (!rawStage) {
        return { valid: false, error: `Stage selection is required for exam "${specificExam || fam}"`, status: 400 };
      }
      const matchesStage = examStagesRes.rows.some((r: any) =>
        r.stage_id === rawStage || r.stage_name === rawStage || r.stage_id === rawStage.replace(/\\s+/g, '-')
      );
      if (!matchesStage) {
        return {
          valid: false,
          error: `Stage "${stage || stage_id}" is not valid for exam "${specificExam || fam}"`,
          status: 403,
        };
      }
    }
  }

  // JEE / NEET Class Rule:
  // - class_11 student -> class 11 chapters only
  // - class_12 student -> class 12 chapters only
  // - dropper -> chooses 11, 12, or Both
  const lowerFam = fam.toLowerCase();
  const lowerExam = specificExam.toLowerCase();
  const isCompetitiveScience = lowerFam === 'jee' || lowerFam === 'neet' || lowerExam.includes('jee') || lowerExam.includes('neet');

  if (isCompetitiveScience) {
    if (student_type === 'class_11') {
      if (classes && classes.some(c => String(c).includes('12'))) {
        return { valid: false, error: 'Class 11 students may only enroll in Class 11 chapters for competitive exams', status: 400 };
      }
    } else if (student_type === 'class_12') {
      if (classes && classes.some(c => String(c).includes('11'))) {
        return { valid: false, error: 'Class 12 students may only enroll in Class 12 chapters for competitive exams', status: 400 };
      }
    }
  }

  // Board Exam Class Rule: Board uses the student's own class and stream
  if (lowerFam === 'board' || lowerExam.includes('board') || lowerExam.includes('cbse') || lowerExam.includes('icse') || lowerExam.includes('up board')) {
    if (student_type === 'class_9' && classes && classes.some(c => !String(c).includes('9'))) {
      return { valid: false, error: 'Class 9 students must enroll in Class 9', status: 400 };
    }
    if (student_type === 'class_10' && classes && classes.some(c => !String(c).includes('10'))) {
      return { valid: false, error: 'Class 10 students must enroll in Class 10', status: 400 };
    }
    if (student_type === 'class_11' && classes && classes.some(c => !String(c).includes('11'))) {
      return { valid: false, error: 'Class 11 students must enroll in Class 11', status: 400 };
    }
    if (student_type === 'class_12' && classes && classes.some(c => !String(c).includes('12'))) {
      return { valid: false, error: 'Class 12 students must enroll in Class 12', status: 400 };
    }
  }

  return { valid: true, status: 200 };
}

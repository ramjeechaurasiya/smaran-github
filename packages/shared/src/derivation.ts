import { STUDENT_TYPE_LABELS } from './constants/index.js';

export interface EligibleExamOption {
  examId: string;
  examFamily: string;
  familyLabel: string;
  name: string;
  stageId?: string;
  stageName?: string;
  displayLabel: string;
  classId?: string;
  classIds?: string[];
  streamId?: string;
}

export interface CatalogDataForDerivation {
  exams: Array<{
    id: string;
    exam_family_id: string;
    name: string;
    display_label?: string;
    sort_order?: number;
  }>;
  exam_stages?: Array<{
    exam_id: string;
    stage_id: string;
    stage_name: string;
    stage_label?: string;
    min_sort?: number;
  }>;
}

export interface EligibilityRuleItem {
  id?: string;
  exam_family: string;
  exam: string | null;
  student_type: string;
  stream: string | null;
}

/**
 * Single source of truth for deriving eligible exam & stage options for any student profile.
 * Used by both Onboarding and Settings > Change exam.
 */
export function deriveEligibleOptions(params: {
  studentType: string;
  stream?: string | null;
  catalog: CatalogDataForDerivation;
  eligibilityRules?: EligibilityRuleItem[];
}): EligibleExamOption[] {
  const { studentType, stream, catalog, eligibilityRules } = params;
  if (!studentType) return [];

  // 1. Determine allowed exam families
  let allowedFamilies = new Set<string>();

  if (eligibilityRules && eligibilityRules.length > 0) {
    const matching = eligibilityRules.filter((r) => {
      if (r.student_type !== studentType) return false;
      if (studentType === 'class_11' || studentType === 'class_12') {
        return !r.stream || (stream && r.stream.toLowerCase() === stream.toLowerCase());
      }
      return true;
    });

    for (const r of matching) {
      const fam = r.exam_family.toLowerCase();
      if (fam.includes('board')) allowedFamilies.add('board');
      else if (fam.includes('jee')) allowedFamilies.add('jee');
      else if (fam.includes('neet')) allowedFamilies.add('neet');
      else if (fam.includes('ssc') || fam.includes('gov')) allowedFamilies.add('ssc');
      else if (fam.includes('bank')) allowedFamilies.add('banking');
    }
  } else {
    // Canonical fallback from curriculum requirements
    if (studentType === 'class_9' || studentType === 'class_10') {
      allowedFamilies.add('board');
    } else if (studentType === 'class_11' || studentType === 'class_12') {
      allowedFamilies.add('board');
      if (stream?.toLowerCase() === 'science') {
        allowedFamilies.add('jee');
        allowedFamilies.add('neet');
      }
    } else if (studentType === 'dropper') {
      allowedFamilies.add('jee');
      allowedFamilies.add('neet');
    } else if (studentType === 'college_other') {
      allowedFamilies.add('ssc');
      allowedFamilies.add('banking');
    }
  }

  const options: EligibleExamOption[] = [];

  // Helper to lookup stages for an exam from catalog
  const getStagesForExam = (examId: string, examName: string) => {
    if (!catalog.exam_stages) return [];
    return catalog.exam_stages.filter(
      (s) => s.exam_id === examId || s.exam_id === examName.toLowerCase().replace(/\s+/g, '-')
    );
  };

  // Helper to find exam by keywords/family
  const findExam = (pattern: string) => {
    return catalog.exams.find(
      (e) => e.id.toLowerCase() === pattern.toLowerCase() || e.name.toLowerCase().includes(pattern.toLowerCase())
    );
  };

  // --- 1. BOARDS ---
  if (allowedFamilies.has('board')) {
    const clsNum =
      studentType === 'class_9'
        ? '9'
        : studentType === 'class_10'
        ? '10'
        : studentType === 'class_11'
        ? '11'
        : '12';
    const streamSuffix = (studentType === 'class_11' || studentType === 'class_12') && stream ? ` (${stream})` : '';
    const strmSlug = stream ? stream.toLowerCase() : undefined;

    const boardExams = catalog.exams.filter((e) => e.exam_family_id === 'boards' || e.name.toLowerCase().includes('board') || ['cbse', 'icse', 'up-board'].includes(e.id));
    const boardsToUse = boardExams.length > 0 ? boardExams : [
      { id: 'cbse', exam_family_id: 'boards', name: 'CBSE', display_label: 'CBSE' },
      { id: 'icse', exam_family_id: 'boards', name: 'ICSE', display_label: 'ICSE' },
      { id: 'up-board', exam_family_id: 'boards', name: 'UP Board', display_label: 'UP Board' },
    ];

    for (const b of boardsToUse) {
      options.push({
        examId: b.id,
        examFamily: 'Board',
        familyLabel: 'Board Exams',
        name: b.name,
        displayLabel: `${b.display_label || b.name} Class ${clsNum}${streamSuffix}`,
        classId: clsNum,
        classIds: [clsNum],
        streamId: strmSlug,
      });
    }
  }

  // --- 2. JEE MAIN ---
  if (allowedFamilies.has('jee')) {
    const jeeExam = findExam('jee') || { id: 'jee-main', name: 'JEE Main' };
    if (studentType === 'class_11') {
      options.push({
        examId: jeeExam.id,
        examFamily: 'JEE',
        familyLabel: 'Engineering Entrance',
        name: jeeExam.name,
        displayLabel: `${jeeExam.name} (Class 11)`,
        classId: '11',
        classIds: ['11'],
      });
    } else if (studentType === 'class_12') {
      options.push({
        examId: jeeExam.id,
        examFamily: 'JEE',
        familyLabel: 'Engineering Entrance',
        name: jeeExam.name,
        displayLabel: `${jeeExam.name} (Class 12)`,
        classId: '12',
        classIds: ['12'],
      });
    } else if (studentType === 'dropper') {
      options.push({
        examId: jeeExam.id,
        examFamily: 'JEE',
        familyLabel: 'Engineering Entrance',
        name: jeeExam.name,
        displayLabel: `${jeeExam.name} (Class 11)`,
        classId: '11',
        classIds: ['11'],
      });
      options.push({
        examId: jeeExam.id,
        examFamily: 'JEE',
        familyLabel: 'Engineering Entrance',
        name: jeeExam.name,
        displayLabel: `${jeeExam.name} (Class 12)`,
        classId: '12',
        classIds: ['12'],
      });
      options.push({
        examId: jeeExam.id,
        examFamily: 'JEE',
        familyLabel: 'Engineering Entrance',
        name: jeeExam.name,
        displayLabel: `${jeeExam.name} (Class 11 & 12)`,
        classIds: ['11', '12'],
      });
    }
  }

  // --- 3. NEET ---
  if (allowedFamilies.has('neet')) {
    const neetExam = findExam('neet') || { id: 'neet', name: 'NEET' };
    if (studentType === 'class_11') {
      options.push({
        examId: neetExam.id,
        examFamily: 'NEET',
        familyLabel: 'Medical Entrance',
        name: neetExam.name,
        displayLabel: `${neetExam.name} (Class 11)`,
        classId: '11',
        classIds: ['11'],
      });
    } else if (studentType === 'class_12') {
      options.push({
        examId: neetExam.id,
        examFamily: 'NEET',
        familyLabel: 'Medical Entrance',
        name: neetExam.name,
        displayLabel: `${neetExam.name} (Class 12)`,
        classId: '12',
        classIds: ['12'],
      });
    } else if (studentType === 'dropper') {
      options.push({
        examId: neetExam.id,
        examFamily: 'NEET',
        familyLabel: 'Medical Entrance',
        name: neetExam.name,
        displayLabel: `${neetExam.name} (Class 11)`,
        classId: '11',
        classIds: ['11'],
      });
      options.push({
        examId: neetExam.id,
        examFamily: 'NEET',
        familyLabel: 'Medical Entrance',
        name: neetExam.name,
        displayLabel: `${neetExam.name} (Class 12)`,
        classId: '12',
        classIds: ['12'],
      });
      options.push({
        examId: neetExam.id,
        examFamily: 'NEET',
        familyLabel: 'Medical Entrance',
        name: neetExam.name,
        displayLabel: `${neetExam.name} (Class 11 & 12)`,
        classIds: ['11', '12'],
      });
    }
  }

  // --- 4. SSC (Government) ---
  if (allowedFamilies.has('ssc')) {
    const sscExams = catalog.exams.filter((e) => e.exam_family_id === 'government' || e.name.startsWith('SSC'));
    for (const ex of sscExams) {
      const stages = getStagesForExam(ex.id, ex.name);
      if (stages.length > 0) {
        for (const stg of stages) {
          options.push({
            examId: ex.id,
            examFamily: 'SSC',
            familyLabel: 'Government Exams (SSC)',
            name: ex.name,
            stageId: stg.stage_id,
            stageName: stg.stage_name,
            displayLabel: `${ex.name} (${stg.stage_label || stg.stage_name})`,
          });
        }
      } else {
        options.push({
          examId: ex.id,
          examFamily: 'SSC',
          familyLabel: 'Government Exams (SSC)',
          name: ex.name,
          displayLabel: ex.display_label || ex.name,
        });
      }
    }
  }

  // --- 5. BANKING ---
  if (allowedFamilies.has('banking')) {
    const bankingExams = catalog.exams.filter((e) => e.exam_family_id === 'banking');
    for (const ex of bankingExams) {
      const stages = getStagesForExam(ex.id, ex.name);
      if (stages.length > 0) {
        for (const stg of stages) {
          options.push({
            examId: ex.id,
            examFamily: 'Banking',
            familyLabel: 'Banking Exams',
            name: ex.name,
            stageId: stg.stage_id,
            stageName: stg.stage_name,
            displayLabel: `${ex.name} (${stg.stage_label || stg.stage_name})`,
          });
        }
      } else {
        options.push({
          examId: ex.id,
          examFamily: 'Banking',
          familyLabel: 'Banking Exams',
          name: ex.name,
          displayLabel: ex.display_label || ex.name,
        });
      }
    }
  }

  return options;
}

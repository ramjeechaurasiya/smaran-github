import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  School,
  Atom,
  HeartPulse,
  Landmark,
  ArrowLeft,
  Plus,
  X,
  BookOpen,
  Pencil,
  Info,
} from 'lucide-react';
import smaranLogoLight from '../../assets/smaran_logo_light.svg';
import smaranLogoDark from '../../assets/smaran_logo_dark.svg';
import { api } from '../../lib/api.js';
import { sanitizeRedirectPath } from '../../lib/safeRedirect.js';
import {
  getStudentTypeLabel,
  normalizeItemName,
  areNamesEqual,
  findDuplicateName,
  SECTIONS_ENABLED,
} from '@smaran/shared';

interface SubjectItem {
  id?: string;
  name: string;
  sections?: Array<{ id?: string; name: string }>;
  chapterCount?: number;
}

type StudentType = 'class_9' | 'class_10' | 'class_11' | 'class_12' | 'dropper' | 'college_other' | null;
type StreamType = 'Science' | 'Commerce' | 'Humanities' | null;
type ExamGroupType = 'board' | 'jee' | 'neet' | 'ssc' | 'banking' | null;

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Loading initial user profile & prefill
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Current wizard step: 1, 2, 3, 4, 5
  const initialStepParam = parseInt(searchParams.get('step') || '1', 10);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(
    (initialStepParam >= 1 && initialStepParam <= 5 ? initialStepParam : 1) as 1 | 2 | 3 | 4 | 5
  );

  // Eligibility rules loaded from DB table catalog_eligibility
  const [eligibilityRules, setEligibilityRules] = useState<
    Array<{
      id: string;
      exam_family: string;
      exam: string | null;
      student_type: string;
      stream: string | null;
    }>
  >([]);

  // User-keyed draft storage (Requirement A5)
  const [userId, setUserId] = useState<string | null>(null);

  const getStoredDraft = useCallback((uId?: string | null): Record<string, any> => {
    try {
      const key = uId ? `smaran_onboarding_draft_${uId}` : 'smaran_onboarding_draft';
      const raw = sessionStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch {}
    return {};
  }, []);

  const clearDraft = useCallback(() => {
    try {
      if (userId) {
        sessionStorage.removeItem(`smaran_onboarding_draft_${userId}`);
      }
      sessionStorage.removeItem('smaran_onboarding_draft');
    } catch {}
  }, [userId]);

  // Step 1: Who are you? (Unset state by default per Part A)
  const [studentType, setStudentType] = useState<StudentType>(null);
  const [stream, setStream] = useState<StreamType>(null);

  // Step 2: What are you preparing for? (Unset state by default)
  const [examGroup, setExamGroup] = useState<ExamGroupType>(null);

  // Catalog data for Step 3
  const [catalog, setCatalog] = useState<{
    families: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
    exams: Array<{ id: string; exam_family_id: string; name: string; display_label: string; sort_order: number }>;
    stages: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
    streams: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
    classes: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
    subjects: Array<{ id: string; name: string; display_label: string; sort_order: number }>;
    exam_stages?: Array<{ exam_id: string; stage_id: string; stage_name: string; stage_label: string; min_sort: number }>;
  } | null>(null);

  // Step 3 Details (Unset state by default)
  // Board:
  const [board, setBoard] = useState<string | null>(null);

  // JEE:
  const [jeeCoverage, setJeeCoverage] = useState<'Class 11' | 'Class 12' | 'Both' | null>(null);

  // NEET:
  const [neetCoverage, setNeetCoverage] = useState<'Class 11' | 'Class 12' | 'Both' | null>(null);

  // SSC:
  const [sscExam, setSscExam] = useState<string | null>(null);
  const [sscStage, setSscStage] = useState<string | null>(null);

  // Banking:
  const [bankingExam, setBankingExam] = useState<string | null>(null);
  const [bankingStage, setBankingStage] = useState<string | null>(null);

  const availableBoards = useMemo(() => {
    const list = (catalog?.exams.filter((e) => e.exam_family_id === 'boards') || []).map(
      (e) => e.display_label || e.name
    );
    return list.length > 0 ? list : ['CBSE', 'ICSE-ISC', 'UP Board'];
  }, [catalog]);

  const availableSscExams = useMemo(() => {
    const list = (catalog?.exams.filter((e) => e.exam_family_id === 'government') || []).map(
      (e) => e.display_label || e.name
    );
    return list.length > 0 ? list : ['SSC CGL', 'SSC CHSL', 'SSC MTS', 'SSC GD', 'SSC CPO', 'SSC Stenographer'];
  }, [catalog]);

  const availableBankingExams = useMemo(() => {
    const list = (catalog?.exams.filter((e) => e.exam_family_id === 'banking') || []).map(
      (e) => e.display_label || e.name
    );
    return list.length > 0
      ? list
      : ['SBI PO', 'IBPS PO', 'IBPS Clerk', 'SBI Clerk', 'RBI Grade B', 'RBI Assistant'];
  }, [catalog]);

  // Dynamic stages from catalog_offering & catalog_stage
  const getStagesForExam = useCallback(
    (examNameOrId?: string | null) => {
      if (!examNameOrId || !catalog || !catalog.exam_stages) return [];
      const ex = catalog.exams.find(
        (e) => e.display_label === examNameOrId || e.name === examNameOrId || e.id === examNameOrId
      );
      if (!ex) return [];
      return catalog.exam_stages
        .filter((es) => es.exam_id === ex.id)
        .map((es) => es.stage_label || es.stage_name);
    },
    [catalog]
  );

  const availableSscStages = useMemo(() => {
    const stages = getStagesForExam(sscExam);
    return stages.length > 0 ? stages : ['Tier 1'];
  }, [getStagesForExam, sscExam]);

  const availableBankingStages = useMemo(() => {
    const stages = getStagesForExam(bankingExam);
    return stages.length > 0 ? stages : ['Preliminary'];
  }, [getStagesForExam, bankingExam]);

  // Allowed exam families derived dynamically from catalog_eligibility
  const getAllowedFamiliesFor = useCallback(
    (type: StudentType, strm: StreamType) => {
      if (!type) return new Set<ExamGroupType>();
      if (!eligibilityRules || eligibilityRules.length === 0) {
        if (type === 'class_9' || type === 'class_10') return new Set<ExamGroupType>(['board']);
        if (type === 'class_11' || type === 'class_12') {
          if (strm === 'Science') return new Set<ExamGroupType>(['board', 'jee', 'neet']);
          return new Set<ExamGroupType>(['board']);
        }
        if (type === 'dropper') return new Set<ExamGroupType>(['jee', 'neet']);
        if (type === 'college_other') return new Set<ExamGroupType>(['ssc', 'banking']);
        return new Set<ExamGroupType>(['board']);
      }

      const filtered = eligibilityRules.filter((r) => {
        if (r.student_type !== type) return false;
        if (type === 'class_11' || type === 'class_12') {
          return !r.stream || (strm && r.stream.toLowerCase() === strm.toLowerCase());
        }
        return true;
      });

      const set = new Set<ExamGroupType>();
      for (const r of filtered) {
        const fam = r.exam_family.toLowerCase();
        if (fam.includes('board')) set.add('board');
        else if (fam.includes('jee')) set.add('jee');
        else if (fam.includes('neet')) set.add('neet');
        else if (fam.includes('ssc')) set.add('ssc');
        else if (fam.includes('banking')) set.add('banking');
      }
      return set;
    },
    [eligibilityRules]
  );

  const allowedExamFamilies = useMemo(() => {
    return getAllowedFamiliesFor(studentType, stream);
  }, [getAllowedFamiliesFor, studentType, stream]);

  // Handlers enforcing dependency updates without forcing fake pre-selections
  const handleSelectStudentType = (type: StudentType) => {
    if (type === studentType) return;
    setStudentType(type);
    setSubjects([]);
    if (type !== 'class_11' && type !== 'class_12') {
      setStream(null);
    }
    const allowed = getAllowedFamiliesFor(type, type === 'class_11' || type === 'class_12' ? stream : null);
    if (examGroup && !allowed.has(examGroup)) {
      setExamGroup(null);
    }
  };

  const handleSelectStream = (newStream: StreamType) => {
    if (newStream === stream) return;
    setStream(newStream);
    setSubjects([]);
    const allowed = getAllowedFamiliesFor(studentType, newStream);
    if (examGroup && !allowed.has(examGroup)) {
      setExamGroup(null);
    }
  };

  const handleSelectExamGroup = (grp: ExamGroupType) => {
    if (grp === examGroup) return;
    setExamGroup(grp);
    setSubjects([]);
    setBoard(null);
    if (studentType === 'class_11') {
      setJeeCoverage('Class 11');
      setNeetCoverage('Class 11');
    } else if (studentType === 'class_12') {
      setJeeCoverage('Class 12');
      setNeetCoverage('Class 12');
    } else {
      setJeeCoverage(null);
      setNeetCoverage(null);
    }
    if (grp === 'ssc') {
      setSscExam('SSC CGL');
      const stages = getStagesForExam('SSC CGL');
      setSscStage(stages[0] || 'Tier 1');
    } else {
      setSscExam(null);
      setSscStage(null);
    }
    if (grp === 'banking') {
      setBankingExam('SBI PO');
      const stages = getStagesForExam('SBI PO');
      setBankingStage(stages[0] || 'Preliminary');
    } else {
      setBankingExam(null);
      setBankingStage(null);
    }
  };

  const handleSelectSscExam = (ex: string) => {
    setSscExam(ex);
    const stages = getStagesForExam(ex);
    setSscStage(stages[0] || 'Tier 1');
    setSubjects([]);
  };

  const handleSelectSscStage = (stg: string) => {
    setSscStage(stg);
    setSubjects([]);
  };

  const handleSelectBankingExam = (ex: string) => {
    setBankingExam(ex);
    const stages = getStagesForExam(ex);
    setBankingStage(stages[0] || 'Preliminary');
    setSubjects([]);
  };

  const handleSelectBankingStage = (stg: string) => {
    setBankingStage(stg);
    setSubjects([]);
  };

  const handleSelectBoard = (b: string) => {
    setBoard(b);
    setSubjects([]);
  };

  const handleSelectJeeCoverage = (cov: 'Class 11' | 'Class 12' | 'Both') => {
    setJeeCoverage(cov);
    setSubjects([]);
  };

  const handleSelectNeetCoverage = (cov: 'Class 11' | 'Class 12' | 'Both') => {
    setNeetCoverage(cov);
    setSubjects([]);
  };

  // Align stage if invalid, but never force pre-selection
  useEffect(() => {
    if (sscStage && availableSscStages.length > 0 && !availableSscStages.includes(sscStage)) {
      setSscStage(null);
    }
  }, [availableSscStages, sscStage]);

  useEffect(() => {
    if (bankingStage && availableBankingStages.length > 0 && !availableBankingStages.includes(bankingStage)) {
      setBankingStage(null);
    }
  }, [availableBankingStages, bankingStage]);

  // Ensure selected examGroup is among allowed options; clear if disallowed
  useEffect(() => {
    if (examGroup && allowedExamFamilies.size > 0 && !allowedExamFamilies.has(examGroup)) {
      setExamGroup(null);
    }
  }, [allowedExamFamilies, examGroup]);

  // Validation rule: Continue on Step 3 is only enabled if full valid selection is made
  const isStep3Valid = useMemo(() => {
    if (examGroup === 'board') {
      return Boolean(board && availableBoards.includes(board));
    }
    if (examGroup === 'jee') {
      return studentType === 'dropper' ? Boolean(jeeCoverage) : true;
    }
    if (examGroup === 'neet') {
      return studentType === 'dropper' ? Boolean(neetCoverage) : true;
    }
    if (examGroup === 'ssc') {
      return Boolean(sscExam && sscStage && availableSscStages.includes(sscStage));
    }
    if (examGroup === 'banking') {
      return Boolean(bankingExam && bankingStage && availableBankingStages.includes(bankingStage));
    }
    return false;
  }, [
    examGroup,
    studentType,
    board,
    availableBoards,
    jeeCoverage,
    neetCoverage,
    sscExam,
    sscStage,
    availableSscStages,
    bankingExam,
    bankingStage,
    availableBankingStages,
  ]);

  // Navigation and browser history sync
  const changeStep = useCallback(
    (nextStep: 1 | 2 | 3 | 4 | 5, push: boolean = true) => {
      setErrorMsg(null);
      if (nextStep !== 4) setSubjects([]);
      setStep(nextStep);
      if (push) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('step', String(nextStep));
        setSearchParams(nextParams);
      }
    },
    [searchParams, setSearchParams]
  );

  // Sync step from URL parameter (e.g. browser back button)
  useEffect(() => {
    const urlStep = parseInt(searchParams.get('step') || '1', 10);
    if (urlStep >= 1 && urlStep <= 5 && urlStep !== step) {
      if (urlStep !== 4) setSubjects([]);
      setStep(urlStep as 1 | 2 | 3 | 4 | 5);
    }
  }, [searchParams, step]);

  // Step 4 Subjects
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [showAddSubjectModal, setShowAddSubjectModal] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [addSubjectError, setAddSubjectError] = useState<string | null>(null);
  const [showAddSectionModal, setShowAddSectionModal] = useState(false);
  const [selectedSubjectForSection, setSelectedSubjectForSection] = useState<number | null>(null);
  const [newSectionName, setNewSectionName] = useState('');
  const [addSectionError, setAddSectionError] = useState<string | null>(null);

  // Editing Subject/Section
  const [editingSubjectIdx, setEditingSubjectIdx] = useState<number | null>(null);
  const [editSubjectName, setEditSubjectName] = useState<string>('');
  const [editSubjectError, setEditSubjectError] = useState<string | null>(null);
  const [editingSectionInfo, setEditingSectionInfo] = useState<{ subIdx: number; secIdx: number } | null>(
    null
  );
  const [editSectionName, setEditSectionName] = useState<string>('');
  const [editSectionError, setEditSectionError] = useState<string | null>(null);

  const defaultTargetDate = () => {
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    return d.toISOString().split('T')[0];
  };
  const [targetExamDate, setTargetExamDate] = useState<string>(defaultTargetDate());

  // Save draft whenever user selections update (Requirement A5: keyed by userId)
  useEffect(() => {
    if (!userId) return;
    try {
      sessionStorage.setItem(
        `smaran_onboarding_draft_${userId}`,
        JSON.stringify({
          studentType,
          stream,
          examGroup,
          board,
          jeeCoverage,
          neetCoverage,
          sscExam,
          sscStage,
          bankingExam,
          bankingStage,
          targetExamDate,
        })
      );
    } catch {}
  }, [
    userId,
    studentType,
    stream,
    examGroup,
    board,
    jeeCoverage,
    neetCoverage,
    sscExam,
    sscStage,
    bankingExam,
    bankingStage,
    targetExamDate,
  ]);

  // 1. Initial Load
  useEffect(() => {
    Promise.all([
      api.onboarding.getCatalog().catch(() => null),
      api.onboarding.getEligibility().catch(() => ({ rules: [] })),
      api.onboarding.getPrefill(),
    ])
      .then(([catalogData, eligibilityData, prefillData]) => {
        if (catalogData) setCatalog(catalogData);
        if (eligibilityData?.rules) setEligibilityRules(eligibilityData.rules);

        const currentUid = prefillData.userId || prefillData.id || null;
        if (currentUid) setUserId(currentUid);
        const draft = getStoredDraft(currentUid);

        const returnTo = searchParams.get('returnTo');

        // Only redirect already onboarded user if they have an active exam and did NOT come with returnTo
        if (prefillData.onboarded && prefillData.exam_type && !returnTo) {
          navigate('/app', { replace: true });
          return;
        }

        // Prefill student_type (only from saved draft or prefillData)
        const initialSt = (draft.studentType || prefillData.student_type || null) as StudentType;
        if (initialSt) {
          setStudentType(initialSt);
        } else if (prefillData.class_grade) {
          const cg = prefillData.class_grade.toLowerCase();
          if (cg.includes('9')) setStudentType('class_9');
          else if (cg.includes('10')) setStudentType('class_10');
          else if (cg.includes('11')) setStudentType('class_11');
          else if (cg.includes('12')) setStudentType('class_12');
        }

        // Prefill stream
        const initialStream = (draft.stream || prefillData.stream || null) as StreamType;
        if (initialStream) {
          setStream(initialStream);
        }

        // Prefill exam_type
        if (draft.examGroup) {
          setExamGroup(draft.examGroup);
        } else if (prefillData.exam_type) {
          const lower = prefillData.exam_type.toLowerCase();
          if (lower.includes('jee')) setExamGroup('jee');
          else if (lower.includes('neet')) setExamGroup('neet');
          else if (lower.includes('board') || lower.includes('cbse') || lower.includes('icse') || lower.includes('up'))
            setExamGroup('board');
          else if (lower.includes('ssc')) setExamGroup('ssc');
          else if (lower.includes('bank') || lower.includes('sbi') || lower.includes('ibps'))
            setExamGroup('banking');
        }

        if (draft.board) setBoard(draft.board);
        if (draft.jeeCoverage) setJeeCoverage(draft.jeeCoverage);
        if (draft.neetCoverage) setNeetCoverage(draft.neetCoverage);
        if (draft.sscExam) setSscExam(draft.sscExam);
        if (draft.sscStage) setSscStage(draft.sscStage);
        if (draft.bankingExam) setBankingExam(draft.bankingExam);
        if (draft.bankingStage) setBankingStage(draft.bankingStage);

        if (draft.targetExamDate || prefillData.target_exam_date) {
          setTargetExamDate(draft.targetExamDate || prefillData.target_exam_date);
        }
      })
      .catch((err) => {
        console.warn('Authentication check failed:', err);
        navigate('/auth/login', { replace: true });
      })
      .finally(() => {
        setLoadingInitial(false);
      });
  }, [navigate, searchParams, getStoredDraft]);

  // Load preview subjects when entering step 4
  useEffect(() => {
    if (step === 4 && examGroup) {
      let active = true;
      setLoadingSubjects(true);
      setSubjects([]);

      let classes: string[] | undefined = undefined;
      let classNum: string | undefined = undefined;

      if (examGroup === 'board') {
        const cls =
          studentType === 'class_9'
            ? '9'
            : studentType === 'class_10'
            ? '10'
            : studentType === 'class_11'
            ? '11'
            : '12';
        classes = [cls];
        classNum = cls;
      } else if (examGroup === 'jee') {
        if (studentType === 'class_11') {
          classes = ['11'];
          classNum = '11';
        } else if (studentType === 'class_12') {
          classes = ['12'];
          classNum = '12';
        } else if (studentType === 'dropper') {
          if (jeeCoverage === 'Both') {
            classes = ['11', '12'];
          } else if (jeeCoverage) {
            const cls = jeeCoverage.replace('Class ', '');
            classes = [cls];
            classNum = cls;
          }
        }
      } else if (examGroup === 'neet') {
        if (studentType === 'class_11') {
          classes = ['11'];
          classNum = '11';
        } else if (studentType === 'class_12') {
          classes = ['12'];
          classNum = '12';
        } else if (studentType === 'dropper') {
          if (neetCoverage === 'Both') {
            classes = ['11', '12'];
          } else if (neetCoverage) {
            const cls = neetCoverage.replace('Class ', '');
            classes = [cls];
            classNum = cls;
          }
        }
      }

      api.onboarding
        .getSubjectsPreview({
          exam_group: examGroup === 'ssc' || examGroup === 'banking' ? 'other' : examGroup,
          board: examGroup === 'board' && board ? board.toLowerCase().replace(/[^a-z]/g, '_') : undefined,
          class_num: classNum,
          classes: classes,
          stream:
            examGroup === 'board' && (studentType === 'class_11' || studentType === 'class_12') && stream
              ? stream
              : undefined,
          other_family: examGroup === 'ssc' ? 'SSC' : examGroup === 'banking' ? 'Banking' : undefined,
          specific_exam: examGroup === 'ssc' && sscExam ? sscExam : examGroup === 'banking' && bankingExam ? bankingExam : undefined,
          stage: examGroup === 'ssc' && sscStage ? sscStage : examGroup === 'banking' && bankingStage ? bankingStage : undefined,
        })
        .then((data) => {
          if (!active) return;
          setSubjects(data.subjects || []);
        })
        .catch((err) => {
          if (!active) return;
          console.error('Error fetching preview subjects:', err);
          setSubjects([]);
        })
        .finally(() => {
          if (active) setLoadingSubjects(false);
        });

      return () => {
        active = false;
      };
    }
  }, [
    step,
    examGroup,
    studentType,
    stream,
    board,
    jeeCoverage,
    neetCoverage,
    sscExam,
    sscStage,
    bankingExam,
    bankingStage,
  ]);

  const getSubjectsSubtitle = () => {
    let examName = 'Board Exam';
    if (examGroup === 'board') {
      const cls =
        studentType === 'class_9'
          ? 'Class 9'
          : studentType === 'class_10'
          ? 'Class 10'
          : studentType === 'class_11'
          ? `Class 11 (${stream})`
          : `Class 12 (${stream})`;
      examName = `${board} ${cls}`;
    } else if (examGroup === 'jee') {
      const cov =
        studentType === 'class_11'
          ? 'Class 11'
          : studentType === 'class_12'
          ? 'Class 12'
          : jeeCoverage === 'Both'
          ? 'Class 11 & 12'
          : jeeCoverage;
      examName = `JEE Main ${cov}`;
    } else if (examGroup === 'neet') {
      const cov =
        studentType === 'class_11'
          ? 'Class 11'
          : studentType === 'class_12'
          ? 'Class 12'
          : neetCoverage === 'Both'
          ? 'Class 11 & 12'
          : neetCoverage;
      examName = `NEET ${cov}`;
    } else if (examGroup === 'ssc') {
      examName = `${sscExam} · ${sscStage}`;
    } else if (examGroup === 'banking') {
      examName = `${bankingExam} · ${bankingStage}`;
    }
    return `${examName} · Representative pre-filled template. Rename or remove any subject and section.`;
  };

  // Days remaining calculation
  const getDaysRemaining = () => {
    if (!targetExamDate) return 0;
    const target = new Date(targetExamDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);
    const diffMs = target.getTime() - today.getTime();
    return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  };

  const handleSkip = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.onboarding.skip();
      clearDraft();
      const returnTo = sanitizeRedirectPath(searchParams.get('returnTo'), '/app');
      navigate(returnTo, { replace: true });
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to skip onboarding. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishSetup = async () => {
    if (!examGroup) {
      await handleSkip();
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const examDetails: any = {};
      let backendExamGroup = examGroup as string;

      if (examGroup === 'board') {
        const clsNum =
          studentType === 'class_9'
            ? '9'
            : studentType === 'class_10'
            ? '10'
            : studentType === 'class_11'
            ? '11'
            : '12';
        examDetails.board = board;
        examDetails.class = clsNum;
        examDetails.classes = [clsNum];
        if (studentType === 'class_11' || studentType === 'class_12') {
          examDetails.stream = stream;
        }
      } else if (examGroup === 'jee') {
        examDetails.specificExam = 'JEE Main';
        examDetails.routes = ['JEE Main'];
        if (studentType === 'class_11') {
          examDetails.class = '11';
          examDetails.classes = ['11'];
        } else if (studentType === 'class_12') {
          examDetails.class = '12';
          examDetails.classes = ['12'];
        } else if (studentType === 'dropper') {
          examDetails.class = jeeCoverage === 'Both' ? '11 & 12' : jeeCoverage ? jeeCoverage.replace('Class ', '') : '';
          examDetails.classes =
            jeeCoverage === 'Both' ? ['11', '12'] : jeeCoverage ? [jeeCoverage.replace('Class ', '')] : [];
        }
      } else if (examGroup === 'neet') {
        examDetails.specificExam = 'NEET';
        if (studentType === 'class_11') {
          examDetails.class = '11';
          examDetails.classes = ['11'];
        } else if (studentType === 'class_12') {
          examDetails.class = '12';
          examDetails.classes = ['12'];
        } else if (studentType === 'dropper') {
          examDetails.class = neetCoverage === 'Both' ? '11 & 12' : neetCoverage ? neetCoverage.replace('Class ', '') : '';
          examDetails.classes =
            neetCoverage === 'Both' ? ['11', '12'] : neetCoverage ? [neetCoverage.replace('Class ', '')] : [];
        }
      } else if (examGroup === 'ssc') {
        backendExamGroup = 'other';
        examDetails.family = 'SSC';
        examDetails.specificExam = sscExam;
        examDetails.stage = sscStage;
      } else if (examGroup === 'banking') {
        backendExamGroup = 'other';
        examDetails.family = 'Banking';
        examDetails.specificExam = bankingExam;
        examDetails.stage = bankingStage;
      }

      await api.onboarding.complete({
        student_type: studentType ? studentType : undefined,
        stream: studentType === 'class_11' || studentType === 'class_12' ? stream : null,
        exam_group: backendExamGroup,
        exam_details: examDetails,
        subjects,
        target_exam_date: targetExamDate,
      });

      clearDraft();
      const returnTo = sanitizeRedirectPath(searchParams.get('returnTo'), '/app');
      navigate(returnTo, { replace: true });
    } catch (err: any) {
      console.error('Failed to complete onboarding:', err);
      setErrorMsg(err.message || 'Failed to complete setup. Please check your selections.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInitial) {
    return (
      <div className="min-h-screen bg-[var(--primitive-surface-light)] dark:bg-[var(--primitive-surface-dark)] flex items-center justify-center p-4">
        <div className="flex items-center gap-3 text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          <div className="w-5 h-5 border-2 border-[#7B3F57] dark:border-[#FFB7C5] border-t-transparent rounded-full animate-spin" />
          <span>Setting up your onboarding...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--primitive-surface-light)] dark:bg-[var(--primitive-surface-dark)] text-[var(--primitive-ink)] dark:text-[var(--primitive-off-white)] flex flex-col justify-between py-6 px-4 sm:px-12 lg:px-24 transition-colors">
      <div className="w-full max-w-5xl mx-auto flex flex-col gap-8 flex-1">
        {/* Brand & Step indicator */}
        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <img src={smaranLogoLight} alt="Smaran Logo" className="h-9 sm:h-11 object-contain dark:hidden" />
            <img src={smaranLogoDark} alt="Smaran Logo" className="h-9 sm:h-11 object-contain hidden dark:block" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5]">
            Onboarding · Step {step} of 5
          </span>
        </div>

        {/* Header Actions & 5-Segment Progress bar matching Figma */}
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between text-sm font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
            {step > 1 ? (
              <button
                id="onboarding-back-btn"
                type="button"
                onClick={() => changeStep((step - 1) as any)}
                className="inline-flex items-center gap-1.5 hover:underline focus:outline-none min-h-[44px] min-w-[44px]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                id="btn-onboarding-skip"
                data-testid="btn-onboarding-skip"
                onClick={handleSkip}
                className="hover:underline text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] focus:outline-none min-h-[44px] min-w-[44px] inline-flex items-center"
              >
                Skip for now
              </button>
            </div>
          </div>

          {/* 5-segment Progress Bar matching Figma */}
          <div className="grid grid-cols-5 gap-2 w-full h-[7px]">
            {[1, 2, 3, 4, 5].map((s) => (
              <div
                key={s}
                className={`h-full rounded-full transition-all duration-300 ${
                  s <= step ? 'bg-[#7B3F57] dark:bg-[#FFB7C5]' : 'bg-[#E8DDE0] dark:bg-[#4A383C]'
                }`}
              />
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-sm">
            {errorMsg}
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 1: Who are you? (Figma #206:25450)                   */}
        {/* ======================================================== */}
        {step === 1 && (
          <div className="flex flex-col gap-6 animate-fadeIn">
            <div className="flex flex-col gap-2">
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[var(--primitive-ink)] dark:text-white">
                Who are you?
              </h1>
              <p className="text-sm sm:text-base text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Choose one option below. You can adjust this later.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-2">
              {/* Class 9 */}
              <button
                type="button"
                id="card-student-type-class_9"
                onClick={() => handleSelectStudentType('class_9')}
                className={`flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                  studentType === 'class_9'
                    ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                    : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shrink-0">
                  <School className="w-5 h-5" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">Class 9</span>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                    Foundation preparation for early learners.
                  </span>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    studentType === 'class_9'
                      ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                      : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                  }`}
                >
                  {studentType === 'class_9' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                </div>
              </button>

              {/* Class 10 */}
              <button
                type="button"
                id="card-student-type-class_10"
                onClick={() => handleSelectStudentType('class_10')}
                className={`flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                  studentType === 'class_10'
                    ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                    : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shrink-0">
                  <School className="w-5 h-5" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">Class 10</span>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                    Board exam preparation and foundational review.
                  </span>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    studentType === 'class_10'
                      ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                      : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                  }`}
                >
                  {studentType === 'class_10' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                </div>
              </button>

              {/* Class 11 */}
              <button
                type="button"
                id="card-student-type-class_11"
                onClick={() => handleSelectStudentType('class_11')}
                className={`flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                  studentType === 'class_11'
                    ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                    : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shrink-0">
                  <School className="w-5 h-5" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">Class 11</span>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                    Stream-aligned preparation for Class 11 students.
                  </span>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    studentType === 'class_11'
                      ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                      : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                  }`}
                >
                  {studentType === 'class_11' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                </div>
              </button>

              {/* Class 12 */}
              <button
                type="button"
                id="card-student-type-class_12"
                onClick={() => handleSelectStudentType('class_12')}
                className={`flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                  studentType === 'class_12'
                    ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                    : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shrink-0">
                  <School className="w-5 h-5" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">Class 12</span>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                    Stream-aligned preparation for Class 12 students.
                  </span>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    studentType === 'class_12'
                      ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                      : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                  }`}
                >
                  {studentType === 'class_12' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                </div>
              </button>

              {/* Dropper / Repeater */}
              <button
                type="button"
                id="card-student-type-dropper"
                onClick={() => handleSelectStudentType('dropper')}
                className={`flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                  studentType === 'dropper'
                    ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                    : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shrink-0">
                  <Landmark className="w-5 h-5" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                    Dropper / Repeater
                  </span>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                    Focused revision for repeat attempts.
                  </span>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    studentType === 'dropper'
                      ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                      : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                  }`}
                >
                  {studentType === 'dropper' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                </div>
              </button>

              {/* College / Others */}
              <button
                type="button"
                id="card-student-type-college_other"
                onClick={() => handleSelectStudentType('college_other')}
                className={`flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                  studentType === 'college_other'
                    ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                    : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shrink-0">
                  <Landmark className="w-5 h-5" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                    College / Others
                  </span>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                    For college students or other learners.
                  </span>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    studentType === 'college_other'
                      ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                      : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                  }`}
                >
                  {studentType === 'college_other' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                </div>
              </button>
            </div>

            {/* Stream Selection (only shown for Class 11 and Class 12 matching Figma #207:22525) */}
            {(studentType === 'class_11' || studentType === 'class_12') && (
              <div
                id="stream-selection-container"
                className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3 animate-fadeIn"
              >
                <div>
                  <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                    Stream · Classes 11–12
                  </h3>
                  <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Choose your stream to view the eligible exams.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['Science', 'Commerce', 'Humanities'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      id={`chip-stream-${s.toLowerCase()}`}
                      onClick={() => handleSelectStream(s)}
                      className={`px-4 py-2 rounded-full text-xs font-semibold border transition-all ${
                        stream === s
                          ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                          : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Selection note matching Figma #206:38214 */}
            <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-[#F7F1F3] dark:bg-[#2D2224] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] text-xs sm:text-[13px]">
              <Info className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5] shrink-0" />
              <span>
                Select one option to continue. Stream selection appears automatically for Class 11 and Class 12.
              </span>
            </div>

            <div className="flex justify-end mt-4">
              <button
                type="button"
                id="btn-onboarding-continue-step1"
                disabled={!studentType || ((studentType === 'class_11' || studentType === 'class_12') && !stream)}
                onClick={() => {
                  changeStep(2);
                }}
                className={`w-full sm:w-44 py-3 px-6 rounded-xl font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] shadow-sm transition-all ${
                  !studentType || ((studentType === 'class_11' || studentType === 'class_12') && !stream)
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:opacity-95 cursor-pointer'
                }`}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 2: What are you preparing for? (Figma #207:22943)     */}
        {/* Hidden, not greyed: Disallowed options are not rendered! */}
        {/* Single-select only: Exactly one active exam path!        */}
        {/* ======================================================== */}
        {step === 2 && (
          <div className="flex flex-col gap-6 animate-fadeIn">
            <div className="flex flex-col gap-2">
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[var(--primitive-ink)] dark:text-white">
                What are you preparing for?
              </h1>
              <p className="text-sm sm:text-base text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Choose one exam. You can change it later in Settings.
              </p>
            </div>

            <div id="exam-choices-container" className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
              {/* Board Exam Option - Rendered ONLY if eligible */}
              {allowedExamFamilies.has('board') && (
                <button
                  type="button"
                  id="card-exam-board"
                  onClick={() => handleSelectExamGroup('board')}
                  className={`flex items-start gap-4 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                    examGroup === 'board'
                      ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                      : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      examGroup === 'board'
                        ? 'bg-[#F2C7C7] text-[#7B3F57]'
                        : 'bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57]'
                    }`}
                  >
                    <School className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col flex-1 gap-1">
                    <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                      Board Exam
                    </span>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                      Class 9–12 preparation aligned to your selected board.
                    </span>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                      examGroup === 'board'
                        ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                        : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                    }`}
                  >
                    {examGroup === 'board' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                  </div>
                </button>
              )}

              {/* JEE Option - Rendered ONLY if eligible */}
              {allowedExamFamilies.has('jee') && (
                <button
                  type="button"
                  id="card-exam-jee"
                  onClick={() => handleSelectExamGroup('jee')}
                  className={`flex items-start gap-4 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                    examGroup === 'jee'
                      ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                      : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      examGroup === 'jee'
                        ? 'bg-[#F2C7C7] text-[#7B3F57]'
                        : 'bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57]'
                    }`}
                  >
                    <Atom className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col flex-1 gap-1">
                    <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">JEE</span>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                      Engineering entrance preparation for JEE Main and JEE Advanced.
                    </span>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                      examGroup === 'jee'
                        ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                        : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                    }`}
                  >
                    {examGroup === 'jee' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                  </div>
                </button>
              )}

              {/* NEET Option - Rendered ONLY if eligible */}
              {allowedExamFamilies.has('neet') && (
                <button
                  type="button"
                  id="card-exam-neet"
                  onClick={() => handleSelectExamGroup('neet')}
                  className={`flex items-start gap-4 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                    examGroup === 'neet'
                      ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                      : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      examGroup === 'neet'
                        ? 'bg-[#F2C7C7] text-[#7B3F57]'
                        : 'bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57]'
                    }`}
                  >
                    <HeartPulse className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col flex-1 gap-1">
                    <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">NEET</span>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                      Medical entrance preparation across Physics, Chemistry, and Biology.
                    </span>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                      examGroup === 'neet'
                        ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                        : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                    }`}
                  >
                    {examGroup === 'neet' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                  </div>
                </button>
              )}

              {/* SSC Option - Rendered ONLY if eligible */}
              {allowedExamFamilies.has('ssc') && (
                <button
                  type="button"
                  id="card-exam-ssc"
                  onClick={() => handleSelectExamGroup('ssc')}
                  className={`flex items-start gap-4 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                    examGroup === 'ssc'
                      ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                      : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      examGroup === 'ssc'
                        ? 'bg-[#F2C7C7] text-[#7B3F57]'
                        : 'bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57]'
                    }`}
                  >
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col flex-1 gap-1">
                    <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">SSC</span>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                      SSC exam preparation.
                    </span>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                      examGroup === 'ssc'
                        ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                        : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                    }`}
                  >
                    {examGroup === 'ssc' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                  </div>
                </button>
              )}

              {/* Banking Option - Rendered ONLY if eligible */}
              {allowedExamFamilies.has('banking') && (
                <button
                  type="button"
                  id="card-exam-banking"
                  onClick={() => handleSelectExamGroup('banking')}
                  className={`flex items-start gap-4 p-4 sm:p-5 rounded-2xl border text-left transition-all ${
                    examGroup === 'banking'
                      ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                      : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9B7B9]'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      examGroup === 'banking'
                        ? 'bg-[#F2C7C7] text-[#7B3F57]'
                        : 'bg-[#F7F1F3] dark:bg-[#332629] text-[#7B3F57]'
                    }`}
                  >
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col flex-1 gap-1">
                    <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                      Banking
                    </span>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                      Banking exam preparation.
                    </span>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                      examGroup === 'banking'
                        ? 'border-[#7B3F57] dark:border-[#FFB7C5] bg-[#7B3F57] dark:bg-[#FFB7C5]'
                        : 'border-[#C9BEC0] bg-white dark:bg-[#241B1D]'
                    }`}
                  >
                    {examGroup === 'banking' && <div className="w-2 h-2 rounded-full bg-white dark:bg-[#171214]" />}
                  </div>
                </button>
              )}
            </div>

            {/* Selection note matching Figma #207:22993 */}
            <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-[#F7F1F3] dark:bg-[#2D2224] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] text-xs sm:text-[13px]">
              <Info className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5] shrink-0" />
              <span>Only exams that fit your class are shown.</span>
            </div>

            <div className="flex justify-end mt-4">
              <button
                type="button"
                id="btn-onboarding-continue-step2"
                disabled={!examGroup}
                onClick={() => {
                  changeStep(3);
                }}
                className={`w-full sm:w-44 py-3 px-6 rounded-xl font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] shadow-sm transition-all ${
                  !examGroup
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:opacity-95 cursor-pointer'
                }`}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 3: Add your exam details (Figma #207:23272, #207:24516) */}
        {/* ======================================================== */}
        {step === 3 && (
          <div className="flex flex-col gap-6 animate-fadeIn">
            <div className="flex flex-col gap-2">
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[var(--primitive-ink)] dark:text-white">
                Add your exam details
              </h1>
              <p className="text-sm sm:text-base text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Review your details and choose the options for your exam.
              </p>
            </div>

            {/* Sub-header context display */}
            <div className="flex items-center gap-2 text-sm font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
              <span>
                {examGroup === 'board'
                  ? 'Board Exam'
                  : examGroup === 'jee'
                  ? 'JEE'
                  : examGroup === 'neet'
                  ? 'NEET'
                  : examGroup === 'ssc'
                  ? 'SSC'
                  : 'Banking'}
              </span>
              <span>·</span>
              <span>
                {studentType ? getStudentTypeLabel(studentType) : ''}
                {studentType && (studentType === 'class_11' || studentType === 'class_12') && stream
                  ? ` (${stream})`
                  : ''}
              </span>
            </div>

            {/* Board Details */}
            {examGroup === 'board' && (
              <div className="flex flex-col gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">Board</h3>
                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Choose the verified board template.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableBoards.map((b) => (
                      <button
                        key={b}
                        type="button"
                        id={`btn-board-${b.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                        onClick={() => handleSelectBoard(b)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                          board === b
                            ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                            : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* JEE Details */}
            {examGroup === 'jee' && (
              <div className="flex flex-col gap-4">
                {/* Dropper Class Coverage Choice matching Figma #207:24516 */}
                {studentType === 'dropper' ? (
                  <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3">
                    <div>
                      <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                        Class coverage
                      </h3>
                      <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Choose the study coverage.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(['Class 11', 'Class 12', 'Both'] as const).map((cov) => (
                        <button
                          key={cov}
                          type="button"
                          id={`btn-jee-coverage-${cov.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                          onClick={() => handleSelectJeeCoverage(cov)}
                          className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                            jeeCoverage === cov
                              ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                              : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                          }`}
                        >
                          {cov}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-1">
                    <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                      Class coverage
                    </span>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Fixed to {studentType === 'class_11' ? 'Class 11' : 'Class 12'} based on your profile.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* NEET Details */}
            {examGroup === 'neet' && (
              <div className="flex flex-col gap-4">
                {studentType === 'dropper' ? (
                  <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3">
                    <div>
                      <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                        Class coverage
                      </h3>
                      <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Choose the study coverage.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(['Class 11', 'Class 12', 'Both'] as const).map((cov) => (
                        <button
                          key={cov}
                          type="button"
                          id={`btn-neet-coverage-${cov.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                          onClick={() => handleSelectNeetCoverage(cov)}
                          className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                            neetCoverage === cov
                              ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                              : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                          }`}
                        >
                          {cov}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-1">
                    <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                      Class coverage
                    </span>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Fixed to {studentType === 'class_11' ? 'Class 11' : 'Class 12'} based on your profile.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* SSC Details */}
            {examGroup === 'ssc' && (
              <div className="flex flex-col gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">SSC exam</h3>
                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Choose your specific SSC exam.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableSscExams.map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        id={`btn-ssc-exam-${ex.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                        onClick={() => handleSelectSscExam(ex)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                          sscExam === ex
                            ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                            : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                        }`}
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                      Stage selection
                    </h3>
                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Choose the exam stage.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableSscStages.map((stg) => (
                      <button
                        key={stg}
                        type="button"
                        id={`btn-ssc-stage-${stg.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                        onClick={() => handleSelectSscStage(stg)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                          sscStage === stg
                            ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                            : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                        }`}
                      >
                        {stg}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Banking Details */}
            {examGroup === 'banking' && (
              <div className="flex flex-col gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                      Banking exam
                    </h3>
                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Choose your specific banking exam.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableBankingExams.map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        id={`btn-banking-exam-${ex.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                        onClick={() => handleSelectBankingExam(ex)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                          bankingExam === ex
                            ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                            : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                        }`}
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                      Stage selection
                    </h3>
                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Choose the exam stage.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableBankingStages.map((stg) => (
                      <button
                        key={stg}
                        type="button"
                        id={`btn-banking-stage-${stg.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                        onClick={() => handleSelectBankingStage(stg)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                          bankingStage === stg
                            ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                            : 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#C9B7B9]'
                        }`}
                      >
                        {stg}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end mt-4">
              <button
                type="button"
                id="btn-onboarding-continue-step3"
                disabled={!isStep3Valid}
                onClick={() => {
                  changeStep(4);
                }}
                className={`w-full sm:w-44 py-3 px-6 rounded-xl font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] shadow-sm transition-all ${
                  !isStep3Valid
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:opacity-95 cursor-pointer'
                }`}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 4: Your subjects (Figma #80:5500)                    */}
        {/* ======================================================== */}
        {step === 4 && (
          <div className="flex flex-col gap-6 animate-fadeIn">
            <div className="flex flex-col gap-2">
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[var(--primitive-ink)] dark:text-white">
                Your subjects
              </h1>
              <p className="text-sm sm:text-base text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                {getSubjectsSubtitle()}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column: Subjects & Sections */}
              <div id="onboarding-subjects-list" className="lg:col-span-2 flex flex-col gap-4">
                {loadingSubjects ? (
                  <div className="p-8 text-center text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Loading official syllabus subjects...
                  </div>
                ) : (
                  subjects.map((sub, sIdx) => (
                    <div
                      key={sIdx}
                      className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3 shadow-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                            {sub.name}
                          </span>
                          {sub.chapterCount !== undefined && sub.chapterCount > 0 && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F7F1F3] dark:bg-[#332629] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                              {sub.chapterCount} chapters
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSubjectIdx(sIdx);
                              setEditSubjectName(sub.name);
                            }}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-[#7B3F57] dark:hover:text-[#FFB7C5] hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                            title="Edit subject name"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSubjects(subjects.filter((_, idx) => idx !== sIdx))}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                            title="Remove subject"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Sections if present */}
                      {SECTIONS_ENABLED && sub.sections && sub.sections.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1 border-t border-gray-100 dark:border-gray-800">
                          {sub.sections.map((sec: any, secIdx: number) => {
                            const secName = typeof sec === 'string' ? sec : sec.name;
                            return (
                              <span
                                key={secIdx}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white"
                              >
                                <span>{secName}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSectionInfo({ subIdx: sIdx, secIdx });
                                    setEditSectionName(secName);
                                  }}
                                  className="text-gray-400 hover:text-[#7B3F57] dark:hover:text-[#FFB7C5]"
                                  title="Edit section name"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = [...subjects];
                                    updated[sIdx].sections = (updated[sIdx].sections || []).filter(
                                      (_, idx) => idx !== secIdx
                                    );
                                    setSubjects(updated);
                                  }}
                                  className="text-gray-400 hover:text-red-500"
                                  title="Remove section"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Right Column: Guidance Box matching Figma #80:5568 */}
              <div className="p-6 rounded-[28px] bg-[#241B1D] text-[#F4E9EA] flex flex-col justify-between gap-6 shadow-md h-fit">
                <div className="flex flex-col gap-4">
                  <div className="w-10 h-10 rounded-xl bg-[#3D2930] flex items-center justify-center text-[#FFB7C5]">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <h3 className="font-display font-bold text-xl text-white leading-snug">
                    Your chapters are already filled in — you can edit them anytime in Subjects
                  </h3>
                  <p className="text-xs text-[#C9B7B9] leading-relaxed">
                    You can change all of this later.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 pt-2">
                  <button
                    id="btn-open-add-subject"
                    type="button"
                    onClick={() => {
                      setNewSubjectName('');
                      setShowAddSubjectModal(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold bg-[#2E2325] hover:bg-[#3D2930] border border-[#57464A] text-white transition-colors"
                  >
                    <Plus className="w-4 h-4 text-[#FFB7C5]" />
                    <span>+ Add subject</span>
                  </button>

                  {SECTIONS_ENABLED && subjects.length > 0 && (
                    <button
                      id="btn-open-add-section"
                      data-testid="btn-open-add-section"
                      type="button"
                      onClick={() => {
                        setNewSectionName('');
                        setSelectedSubjectForSection(null);
                        setAddSectionError(null);
                        setShowAddSectionModal(true);
                      }}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold bg-[#2E2325] hover:bg-[#3D2930] border border-[#57464A] text-white transition-colors"
                    >
                      <Plus className="w-4 h-4 text-[#FFB7C5]" />
                      <span>+ Add section</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <button
                type="button"
                id="btn-onboarding-continue-step4"
                disabled={subjects.length === 0}
                onClick={() => {
                  changeStep(5);
                }}
                className={`w-full sm:w-44 py-3 px-6 rounded-xl font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] shadow-sm transition-all ${
                  subjects.length === 0
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:opacity-95 cursor-pointer'
                }`}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 5: Target exam date (Figma #80:5782)                  */}
        {/* ======================================================== */}
        {step === 5 && (
          <div className="flex flex-col gap-6 animate-fadeIn">
            <div className="flex flex-col gap-2">
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[var(--primitive-ink)] dark:text-white">
                When is your target exam?
              </h1>
              <p className="text-sm sm:text-base text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                A target date helps pace the study plan. You can change it later.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-2">
              {/* Left Card: Date Picker */}
              <div className="p-6 sm:p-8 rounded-[28px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-3">
                  <label
                    htmlFor="target-date-input"
                    className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white"
                  >
                    Target date
                  </label>
                  <div className="relative">
                    <input
                      id="target-date-input"
                      type="date"
                      value={targetExamDate}
                      onChange={(e) => setTargetExamDate(e.target.value)}
                      className="w-full py-3 px-4 rounded-xl border-2 border-[#7B3F57] dark:border-[#FFB7C5] bg-white dark:bg-[#171214] text-[var(--primitive-ink)] dark:text-white font-medium text-sm focus:outline-none focus:ring-2 focus:ring-[#7B3F57]/20"
                    />
                  </div>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Choose the date printed on your exam schedule.
                  </span>
                </div>
              </div>

              {/* Right Card: Days Remaining Preview matching Figma #80:5828 */}
              <div className="p-6 sm:p-8 rounded-[28px] bg-[#D5F3D8] text-[#171214] flex flex-col justify-between gap-4">
                <div
                  id="target-days-remaining-count"
                  className="font-display font-bold text-5xl sm:text-6xl text-[#171214] tracking-tight"
                >
                  {getDaysRemaining()} days
                </div>
                <p className="text-xs sm:text-sm text-[#3E5C46] leading-relaxed">
                  remaining until the selected target date. This updates from the real date.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between mt-4">
              <button
                id="onboarding-step5-back-btn"
                type="button"
                onClick={() => changeStep(4)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline"
              >
                <span>← Back</span>
              </button>

              <button
                type="button"
                id="btn-onboarding-finish-setup"
                disabled={submitting}
                onClick={handleFinishSetup}
                className="w-full sm:w-44 py-3 px-6 rounded-xl font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-95 shadow-sm transition-all disabled:opacity-50"
              >
                {submitting ? 'Finishing...' : 'Finish setup'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Subject Modal */}
      {showAddSubjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#241B1D] p-6 shadow-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] flex flex-col gap-4">
            <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
              Add Custom Subject
            </h3>
            <div className="flex flex-col gap-1.5">
              <input
                id="input-new-subject"
                type="text"
                placeholder="e.g. Computer Science"
                value={newSubjectName}
                onChange={(e) => {
                  setNewSubjectName(e.target.value);
                  setAddSubjectError(null);
                }}
                className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] bg-white dark:bg-[#171214] text-sm focus:outline-none focus:border-[#7B3F57]"
                autoFocus
              />
              {addSubjectError && (
                <p id="error-add-subject" className="text-xs text-red-500 font-medium animate-fadeIn">
                  {addSubjectError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddSubjectModal(false);
                  setAddSubjectError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-add-subject"
                onClick={() => {
                  const clean = newSubjectName.trim().replace(/\s+/g, ' ');
                  if (!clean || !normalizeItemName(clean)) return;
                  const match = findDuplicateName(clean, subjects.map((s) => s.name));
                  if (match) {
                    setAddSubjectError(`${match} is already added`);
                    return;
                  }
                  setSubjects([
                    ...subjects,
                    { name: clean, sections: [], chapterCount: 0 },
                  ]);
                  setShowAddSubjectModal(false);
                  setNewSubjectName('');
                  setAddSubjectError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214]"
              >
                Add Subject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Section Modal */}
      {SECTIONS_ENABLED && showAddSectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#241B1D] p-6 shadow-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] flex flex-col gap-4">
            <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
              {selectedSubjectForSection !== null && subjects[selectedSubjectForSection]
                ? `Add Section to ${subjects[selectedSubjectForSection].name}`
                : 'Add Section'}
            </h3>

            {/* Parent subject selector */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="select-parent-subject" className="text-xs font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
                Parent subject
              </label>
              <select
                id="select-parent-subject"
                data-testid="select-parent-subject"
                value={selectedSubjectForSection ?? ''}
                onChange={(e) => {
                  setSelectedSubjectForSection(e.target.value === '' ? null : Number(e.target.value));
                  setAddSectionError(null);
                }}
                className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] bg-white dark:bg-[#171214] text-sm focus:outline-none focus:border-[#7B3F57]"
              >
                <option value="">Select subject...</option>
                {subjects.map((sub, idx) => (
                  <option key={idx} value={idx}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Section name input */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="input-new-section" className="text-xs font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
                Section name
              </label>
              <input
                id="input-new-section"
                data-testid="input-new-section"
                type="text"
                placeholder="e.g. Organic Chemistry"
                value={newSectionName}
                onChange={(e) => {
                  setNewSectionName(e.target.value);
                  setAddSectionError(null);
                }}
                className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] bg-white dark:bg-[#171214] text-sm focus:outline-none focus:border-[#7B3F57]"
              />
              {addSectionError && (
                <p id="error-add-section" className="text-xs text-red-500 font-medium animate-fadeIn">
                  {addSectionError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddSectionModal(false);
                  setAddSectionError(null);
                  setSelectedSubjectForSection(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-add-section"
                data-testid="btn-confirm-add-section"
                disabled={selectedSubjectForSection === null || !newSectionName.trim()}
                onClick={() => {
                  if (selectedSubjectForSection === null) return;
                  const clean = newSectionName.trim().replace(/\s+/g, ' ');
                  if (!clean || !normalizeItemName(clean)) return;
                  const curSub = subjects[selectedSubjectForSection];
                  if (!curSub) return;
                  const existingSecs = (curSub.sections || []).map((s: any) =>
                    typeof s === 'string' ? s : s.name
                  );
                  const match = findDuplicateName(clean, existingSecs);
                  if (match) {
                    setAddSectionError(`${match} is already added`);
                    return;
                  }
                  const updated = [...subjects];
                  const sub = updated[selectedSubjectForSection];
                  if (sub) {
                    sub.sections = [...(sub.sections || []), { name: clean }];
                    setSubjects(updated);
                  }
                  setShowAddSectionModal(false);
                  setNewSectionName('');
                  setAddSectionError(null);
                  setSelectedSubjectForSection(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] ${
                  selectedSubjectForSection === null || !newSectionName.trim()
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:opacity-90 cursor-pointer'
                }`}
              >
                Add Section
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Subject Modal */}
      {editingSubjectIdx !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#241B1D] p-6 shadow-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] flex flex-col gap-4">
            <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
              Rename Subject
            </h3>
            <div className="flex flex-col gap-1.5">
              <input
                id="input-edit-subject"
                type="text"
                value={editSubjectName}
                onChange={(e) => {
                  setEditSubjectName(e.target.value);
                  setEditSubjectError(null);
                }}
                className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] bg-white dark:bg-[#171214] text-sm focus:outline-none focus:border-[#7B3F57]"
                autoFocus
              />
              {editSubjectError && (
                <p id="error-edit-subject" className="text-xs text-red-500 font-medium animate-fadeIn">
                  {editSubjectError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingSubjectIdx(null);
                  setEditSubjectError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-save-edit-subject"
                onClick={() => {
                  if (editingSubjectIdx === null) return;
                  const clean = editSubjectName.trim().replace(/\s+/g, ' ');
                  if (!clean || !normalizeItemName(clean)) return;
                  const curName = subjects[editingSubjectIdx].name;
                  if (areNamesEqual(curName, clean)) {
                    const updated = [...subjects];
                    updated[editingSubjectIdx].name = clean;
                    setSubjects(updated);
                    setEditingSubjectIdx(null);
                    setEditSubjectError(null);
                    return;
                  }
                  const otherSubs = subjects.map((s, idx) =>
                    idx !== editingSubjectIdx ? s.name : null
                  );
                  const match = findDuplicateName(clean, otherSubs);
                  if (match) {
                    setEditSubjectError(`${match} is already added`);
                    return;
                  }
                  const updated = [...subjects];
                  updated[editingSubjectIdx].name = clean;
                  setSubjects(updated);
                  setEditingSubjectIdx(null);
                  setEditSubjectError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Section Modal */}
      {SECTIONS_ENABLED && editingSectionInfo !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#241B1D] p-6 shadow-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] flex flex-col gap-4">
            <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
              Rename Section
            </h3>
            <div className="flex flex-col gap-1.5">
              <input
                id="input-edit-section"
                type="text"
                value={editSectionName}
                onChange={(e) => {
                  setEditSectionName(e.target.value);
                  setEditSectionError(null);
                }}
                className="w-full py-2.5 px-3.5 rounded-xl border border-[var(--primitive-border-light)] dark:border-[var(--primitive-border-dark)] bg-white dark:bg-[#171214] text-sm focus:outline-none focus:border-[#7B3F57]"
                autoFocus
              />
              {editSectionError && (
                <p id="error-edit-section" className="text-xs text-red-500 font-medium animate-fadeIn">
                  {editSectionError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingSectionInfo(null);
                  setEditSectionError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-save-edit-section"
                onClick={() => {
                  if (!editingSectionInfo) return;
                  const clean = editSectionName.trim().replace(/\s+/g, ' ');
                  if (!clean || !normalizeItemName(clean)) return;
                  const sub = subjects[editingSectionInfo.subIdx];
                  const curSec = sub?.sections?.[editingSectionInfo.secIdx];
                  const curSecName =
                    typeof curSec === 'string' ? curSec : curSec?.name || '';
                  if (areNamesEqual(curSecName, clean)) {
                    const updated = [...subjects];
                    if (updated[editingSectionInfo.subIdx]?.sections) {
                      updated[editingSectionInfo.subIdx].sections![
                        editingSectionInfo.secIdx
                      ] = { name: clean };
                      setSubjects(updated);
                    }
                    setEditingSectionInfo(null);
                    setEditSectionError(null);
                    return;
                  }
                  const otherSecs = (sub?.sections || []).map((s: any, idx) => {
                    if (idx === editingSectionInfo.secIdx) return null;
                    return typeof s === 'string' ? s : s.name;
                  });
                  const match = findDuplicateName(clean, otherSecs);
                  if (match) {
                    setEditSectionError(`${match} is already added`);
                    return;
                  }
                  const updated = [...subjects];
                  if (updated[editingSectionInfo.subIdx]?.sections) {
                    updated[editingSectionInfo.subIdx].sections![
                      editingSectionInfo.secIdx
                    ] = { name: clean };
                    setSubjects(updated);
                  }
                  setEditingSectionInfo(null);
                  setEditSectionError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

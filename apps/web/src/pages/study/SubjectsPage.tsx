import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell.js';
import { api } from '../../lib/api.js';
import {
  normalizeItemName,
  findDuplicateName,
  areNamesEqual,
  groupChaptersByClass,
  getSubjectClasses,
  needsClassQuestion,
  SECTIONS_ENABLED,
} from '@smaran/shared';
import { AddChapterForm } from '../../components/syllabus/AddChapterForm.js';
import { useActiveExam } from '../../lib/examScopeStore.js';
import {
  Loader2,
  AlertCircle,
  Inbox,
  Info,
  FileText,
  Package,
  Bot,
  RefreshCw,
  Plus,
  Edit2,
  CheckCircle2,
  X,
  Trash2,
  Archive,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { DeleteConfirmationModal, DeleteItemInfo } from '../../components/syllabus/DeleteConfirmationModal.js';
import { DailyPlannerView } from '../../components/planner/DailyPlannerView.js';
import { ReviseView } from '../../components/revision/ReviseView.js';
import { StudyPackView } from '../../components/studyPack/StudyPackView.js';
import { ChatView } from '../../components/chat/ChatView.js';
import { UsageNote } from '../../components/studyPack/UsageNote.js';

interface StudyExam {
  id: string;
  name: string;
  label: string;
  classGrade: string | null;
  stream: string | null;
  studentType: string | null;
}

interface StudySubject {
  id: string;
  name: string;
  totalChapters: number;
  completedChapters: number;
  progressPercent: number;
  color: string;
  isCustom: boolean;
  status: string;
  catalogId?: string | null;
}

interface StudySubtopic {
  id: string;
  chapterId: string;
  name: string;
  status: string; // 'untouched' | 'in_progress' | 'done'
  sortOrder: number;
  createdAt?: string;
  statusChangedAt?: string | null;
}

interface StudySection {
  id: string;
  name: string;
  sortOrder: number;
  parentId: string;
  createdAt: string;
}

interface StudyChapter {
  id: string;
  name: string;
  chapterNo: number;
  sortOrder: number;
  status: string; // 'untouched' | 'in_progress' | 'done' | 'archived'
  subjectId: string;
  subjectName: string;
  sectionId?: string;
  sectionName?: string;
  className?: string;
  classId?: string | null;
  classSortOrder?: number;
  catalogId: string | null;
  isCustom: boolean;
  statusChangedAt?: string | null;
  subtopics?: StudySubtopic[];
}

interface StudyDataResponse {
  activeExam: StudyExam | null;
  subjects: StudySubject[];
  selectedSubject: StudySubject | null;
  sections: StudySection[];
  chapters: StudyChapter[];
  subjectClasses?: Array<{ id: string; name: string; sortOrder: number; displayLabel?: string }>;
  archivedChapters?: Array<{
    id: string;
    name: string;
    prevStatus: string;
    catalogId: string | null;
  }>;
  archivedSubjects?: Array<{
    id: string;
    name: string;
  }>;
  totals: {
    totalChapters: number;
    completedChapters: number;
    syllabusCoveredPercent: number;
  };
}

function formatStatusDate(isoString?: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const getStatusDisplay = (status: string) => {
  switch (status) {
    case 'done':
      return 'Done';
    case 'in_progress':
      return 'In progress';
    case 'untouched':
    default:
      return 'Not started';
  }
};

const getStatusChipStyle = (status: string) => {
  switch (status) {
    case 'done':
      return 'bg-[#D5F3D8] text-[#1B3820] dark:bg-[#1B3522] dark:text-[#D1F2D6]';
    case 'in_progress':
      return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#452B0E] dark:text-[#FDE68A]';
    case 'untouched':
    default:
      return 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#2F272B] dark:text-[#B09FA3]';
  }
};

export const SubjectsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [activeStudyTab, setActiveStudyTab] = useState<'subjects' | 'planner' | 'revise' | 'notes' | 'chat'>(
    tabParam === 'planner' || tabParam === 'today'
      ? 'planner'
      : tabParam === 'revise'
      ? 'revise'
      : tabParam === 'notes' || tabParam === 'studypack' || tabParam === 'study-pack'
      ? 'notes'
      : tabParam === 'chat' || tabParam === 'ai-chat'
      ? 'chat'
      : 'subjects'
  );

  useEffect(() => {
    if (tabParam === 'planner' || tabParam === 'today') {
      setActiveStudyTab('planner');
    } else if (tabParam === 'revise') {
      setActiveStudyTab('revise');
    } else if (tabParam === 'notes' || tabParam === 'studypack' || tabParam === 'study-pack') {
      setActiveStudyTab('notes');
    } else if (tabParam === 'chat' || tabParam === 'ai-chat') {
      setActiveStudyTab('chat');
    } else if (tabParam === 'subjects' || !tabParam) {
      setActiveStudyTab('subjects');
    }
  }, [tabParam]);

  const handleTabChange = (
    tab: 'subjects' | 'planner' | 'revise' | 'notes' | 'chat',
    extraParams?: Record<string, string>
  ) => {
    setActiveStudyTab(tab);
    const newParams = new URLSearchParams(searchParams);
    if (tab === 'planner') {
      newParams.set('tab', 'planner');
    } else if (tab === 'revise') {
      newParams.set('tab', 'revise');
    } else if (tab === 'notes') {
      newParams.set('tab', 'notes');
    } else if (tab === 'chat') {
      newParams.set('tab', 'chat');
    } else {
      newParams.delete('tab');
    }
    if (extraParams) {
      Object.entries(extraParams).forEach(([k, v]) => newParams.set(k, v));
    }
    setSearchParams(newParams);
  };

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [studyData, setStudyData] = useState<StudyDataResponse | null>(null);
  const { examVersion } = useActiveExam();

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  // S1-1: Subtopics accordion state (multiple subtopics can be expanded simultaneously)
  const [expandedSubtopicIds, setExpandedSubtopicIds] = useState<Set<string>>(() => new Set());

  // Re-sync state (3C)
  const [isResyncing, setIsResyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals state
  const [showAddSubjectModal, setShowAddSubjectModal] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [archivedSubSuggestion, setArchivedSubSuggestion] = useState<{ id: string; name: string } | null>(null);
  const [isSubmittingSubject, setIsSubmittingSubject] = useState(false);

  const [showAddSectionModal, setShowAddSectionModal] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [isSubmittingSection, setIsSubmittingSection] = useState(false);

  const [showAddChapterModal, setShowAddChapterModal] = useState(false);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const [archivedChapSuggestion, setArchivedChapSuggestion] = useState<{ id: string; name: string } | null>(null);
  const [isSubmittingChapter, setIsSubmittingChapter] = useState(false);

  // S1-5: Class change state for custom chapters
  const [isChangingClass, setIsChangingClass] = useState(false);
  const [changingClassId, setChangingClassId] = useState('');
  const [isSubmittingClassChange, setIsSubmittingClassChange] = useState(false);

  const [showAddSubtopicModal, setShowAddSubtopicModal] = useState(false);
  const [newSubtopicName, setNewSubtopicName] = useState('');
  const [subtopicError, setSubtopicError] = useState<string | null>(null);
  const [isSubmittingSubtopic, setIsSubmittingSubtopic] = useState(false);

  const [showRenameModal, setShowRenameModal] = useState(false);
  const [renamingItem, setRenamingItem] = useState<{ id: string; name: string; level: 'chapter' | 'subject' | 'section' | 'subtopic' } | null>(null);
  const [newRenameName, setNewRenameName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [archivedRenameSuggestion, setArchivedRenameSuggestion] = useState<{ id: string; name: string } | null>(null);
  const [isSubmittingRename, setIsSubmittingRename] = useState(false);

  const [showEditStatusModal, setShowEditStatusModal] = useState(false);
  const [statusNode, setStatusNode] = useState<{ id: string; name: string; level: 'chapter' | 'subtopic'; currentStatus: string } | null>(null);
  const [isSubmittingStatus, setIsSubmittingStatus] = useState(false);
  const [statusModalError, setStatusModalError] = useState<string | null>(null);

  // Session-only dismissal of Mark Done suggestion (reappears after reload)
  const [dismissedDoneSuggestion, setDismissedDoneSuggestion] = useState<Set<string>>(() => new Set());

  // Delete Confirmation Modal state (3E/3F)
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingItem, setDeletingItem] = useState<DeleteItemInfo | null>(null);
  const [isDeletingNode, setIsDeletingNode] = useState(false);

  // Collapsible Archived section state
  const [isArchivedExpanded, setIsArchivedExpanded] = useState(false);

  // Archive Confirmation Modal state (3D)
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [archivingItem, setArchivingItem] = useState<{ id: string; name: string; level: 'chapter' | 'subject' } | null>(null);
  const [isSubmittingArchive, setIsSubmittingArchive] = useState(false);

  // Restore Confirmation Modal state (3D)
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoringItem, setRestoringItem] = useState<{ id: string; name: string; level: 'chapter' | 'subject'; prevStatus?: string } | null>(null);
  const [isSubmittingRestore, setIsSubmittingRestore] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  // Focus trap refs
  const addSubjectInputRef = useRef<HTMLInputElement>(null);
  const addSectionInputRef = useRef<HTMLInputElement>(null);
  const addSubtopicInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Forced test states (?state=loading | ?state=error) - ONLY permitted in development/test builds
  const forcedState = import.meta.env.DEV ? searchParams.get('state') : null;

  // Load study workspace data from backend
  const loadStudyData = useCallback(
    async (targetSubId?: string) => {
      setStudyData(null);
      setLoading(true);
      setErrorMsg(null);
      try {
        const querySubId = targetSubId || searchParams.get('subject') || undefined;
        const res = await api.dashboard.getStudyData(querySubId);
        setStudyData(res);

        // Pick selected subject
        if (res.selectedSubject) {
          setSelectedSubjectId(res.selectedSubject.id);
        } else if (res.subjects && res.subjects.length > 0) {
          setSelectedSubjectId(res.subjects[0].id);
        } else {
          setSelectedSubjectId(null);
        }

        // Pick selected chapter (preserve previously selected chapter if still present)
        if (res.chapters && res.chapters.length > 0) {
          setSelectedChapterId((prev) => {
            if (prev && res.chapters.some((c: any) => c.id === prev)) {
              return prev;
            }
            return res.chapters[0].id;
          });
        } else {
          setSelectedChapterId(null);
        }
      } catch (err: any) {
        console.error('Failed to load study data:', err);
        setErrorMsg(err.message || 'Unable to load study syllabus.');
      } finally {
        setLoading(false);
      }
    },
    [searchParams]
  );

  useEffect(() => {
    loadStudyData();
    const handleExamChange = () => {
      loadStudyData();
    };
    window.addEventListener('smaran:exam-changed', handleExamChange);
    return () => window.removeEventListener('smaran:exam-changed', handleExamChange);
  }, [loadStudyData, examVersion]);

  // Derived current states
  const subjectsList = studyData?.subjects || [];
  const selectedSubject = studyData?.selectedSubject || null;
  const chapters = studyData?.chapters || [];
  const archivedChapters = studyData?.archivedChapters || [];
  const archivedSubjects = studyData?.archivedSubjects || [];

  const currentChapter = useMemo(() => {
    if (!chapters.length) return null;
    return chapters.find((c) => c.id === selectedChapterId) || chapters[0] || null;
  }, [chapters, selectedChapterId]);

  // S1-5 / S2-1: Shared chapter grouping by class and class question requirement check
  const chapterGroups = useMemo(() => {
    return groupChaptersByClass(chapters, studyData?.subjectClasses);
  }, [chapters, studyData?.subjectClasses]);

  const subjectClasses = useMemo(() => {
    return studyData?.subjectClasses && studyData.subjectClasses.length > 0
      ? studyData.subjectClasses
      : getSubjectClasses(chapters);
  }, [studyData?.subjectClasses, chapters]);

  const requiresClassQuestion = useMemo(() => {
    return needsClassQuestion(subjectClasses);
  }, [subjectClasses]);

  // S1-1: Toggle subtopic accordion row
  const toggleSubtopic = (subId: string) => {
    setExpandedSubtopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(subId)) {
        next.delete(subId);
      } else {
        next.add(subId);
      }
      return next;
    });
  };

  // Suggestion: All subtopics are done. Mark this chapter as Done?
  const showMarkDoneBanner = useMemo(() => {
    if (!currentChapter) return false;
    if (dismissedDoneSuggestion.has(currentChapter.id)) return false;
    if (currentChapter.status === 'done') return false;
    const subs = currentChapter.subtopics || [];
    if (subs.length === 0) return false;
    return subs.every((s) => s.status === 'done');
  }, [currentChapter, dismissedDoneSuggestion]);

  // Breadcrumb string
  const breadcrumbText = useMemo(() => {
    const examLabel = studyData?.activeExam?.label || studyData?.activeExam?.name || 'Exam';
    const classGrade = studyData?.activeExam?.classGrade || '';
    const subjectName = selectedSubject?.name || 'Subject';
    return [examLabel, classGrade, subjectName].filter(Boolean).join(' › ');
  }, [studyData, selectedSubject]);

  // Subtitle string
  const subtitleText = useMemo(() => {
    const totalChapters = selectedSubject?.totalChapters || chapters.length;
    const completedChapters = selectedSubject?.completedChapters || 0;
    return `${totalChapters} chapters total · ${completedChapters} marked done`;
  }, [selectedSubject, chapters]);

  // Handle switching subjects
  const handleSelectSubject = (subId: string) => {
    setSelectedSubjectId(subId);
    setSelectedChapterId(null);
    setExpandedSubtopicIds(new Set());
    setIsChangingClass(false);
    setSearchParams({ subject: subId });
    loadStudyData(subId);
  };

  // 1. Open Add Subject Modal
  const handleOpenAddSubject = () => {
    setNewSubjectName('');
    setSubjectError(null);
    setArchivedSubSuggestion(null);
    setShowAddSubjectModal(true);
    setTimeout(() => addSubjectInputRef.current?.focus(), 50);
  };

  // Submit Add Subject
  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubjectError(null);
    setArchivedSubSuggestion(null);

    const clean = newSubjectName.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) {
      setSubjectError('Enter a unique subject name.');
      return;
    }

    const activeMatch = findDuplicateName(clean, subjectsList.map((s) => s.name));
    if (activeMatch) {
      setSubjectError(`${activeMatch} is already added`);
      return;
    }

    setIsSubmittingSubject(true);
    try {
      const res = await api.dashboard.addCustomSubject(clean);
      setShowAddSubjectModal(false);
      setToastMessage(`Subject "${clean}" added.`);
      await loadStudyData(res.subject?.id);
      if (res.subject?.id) {
        setSelectedSubjectId(res.subject.id);
        setSearchParams({ subject: res.subject.id });
      }
    } catch (err: any) {
      if (err.data?.code === 'DUPLICATE_SUBJECT_ARCHIVED') {
        setSubjectError(`${err.data.storedName} is archived. Restore it?`);
        setArchivedSubSuggestion({ id: err.data.archivedId, name: err.data.storedName });
      } else if (err.data?.code === 'DUPLICATE_SUBJECT' || err.status === 409) {
        setSubjectError(err.data?.error || `${clean} is already added`);
      } else {
        setSubjectError(err.message || 'Failed to add subject');
      }
    } finally {
      setIsSubmittingSubject(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Restore archived subject suggestion
  const handleRestoreSubjectSuggestion = async (subId: string) => {
    try {
      await api.dashboard.restoreSubject(subId);
      setShowAddSubjectModal(false);
      setToastMessage('Subject restored.');
      await loadStudyData(subId);
      setSelectedSubjectId(subId);
      setSearchParams({ subject: subId });
    } catch (err: any) {
      setSubjectError(err.message || 'Failed to restore subject');
    }
  };

  // Open Add Section Modal
  const handleOpenAddSection = () => {
    setNewSectionName('');
    setSectionError(null);
    setShowAddSectionModal(true);
    setTimeout(() => addSectionInputRef.current?.focus(), 50);
  };

  // Submit Add Section
  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    const clean = newSectionName.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) {
      setSectionError('Enter a valid section name.');
      return;
    }
    const siblingSections = (studyData?.sections || []).filter((s) => s.parentId === selectedSubject.id);
    const activeMatch = findDuplicateName(clean, siblingSections.map((s) => s.name));
    if (activeMatch) {
      setSectionError(`${activeMatch} is already added`);
      return;
    }
    setIsSubmittingSection(true);
    try {
      await api.dashboard.addCustomSection(selectedSubject.id, clean);
      setShowAddSectionModal(false);
      setToastMessage(`Section "${clean}" added.`);
      await loadStudyData(selectedSubject.id);
    } catch (err: any) {
      if (err.data?.code === 'DUPLICATE_SECTION' || err.status === 409) {
        setSectionError(err.data?.error || `${clean} is already added`);
      } else {
        setSectionError(err.message || 'Failed to add section');
      }
    } finally {
      setIsSubmittingSection(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // 2. Open Add Chapter Modal
  const handleOpenAddChapter = () => {
    setChapterError(null);
    setArchivedChapSuggestion(null);
    setShowAddChapterModal(true);
  };

  // Submit Add Chapter via shared AddChapterForm
  const handleCreateChapter = async ({ name, classId }: { subjectId?: string; name: string; classId?: string }) => {
    if (!selectedSubject) return;

    setChapterError(null);
    setArchivedChapSuggestion(null);

    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) {
      setChapterError('Enter a unique chapter name.');
      return;
    }

    const siblingChapters = studyData?.chapters || [];
    const activeMatch = findDuplicateName(clean, siblingChapters.map((ch) => ch.name));
    if (activeMatch) {
      setChapterError(`${activeMatch} is already added`);
      return;
    }

    setIsSubmittingChapter(true);
    try {
      const res = await api.dashboard.addCustomChapter(
        selectedSubject.id,
        clean,
        undefined,
        classId
      );
      setShowAddChapterModal(false);
      setToastMessage(`Chapter "${clean}" added.`);
      await loadStudyData(selectedSubject.id);
      if (res.chapter?.id) {
        setSelectedChapterId(res.chapter.id);
        setExpandedSubtopicIds(new Set());
        setIsChangingClass(false);
        setTimeout(() => {
          const el = document.getElementById(`row-chapter-${res.chapter.id}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 100);
      }
    } catch (err: any) {
      if (err.data?.code === 'DUPLICATE_CHAPTER_ARCHIVED') {
        setChapterError(`${err.data.storedName} is archived. Restore it?`);
        setArchivedChapSuggestion({ id: err.data.archivedId, name: err.data.storedName });
      } else if (err.data?.code === 'CLASS_REQUIRED') {
        setChapterError('Choose a class');
      } else if (err.data?.code === 'DUPLICATE_CHAPTER' || err.status === 409) {
        setChapterError(err.data?.error || `${clean} is already added`);
      } else {
        setChapterError(err.message || 'Failed to add chapter');
      }
    } finally {
      setIsSubmittingChapter(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // S1-5: Save custom chapter class change
  const handleSaveClassChange = async () => {
    if (!currentChapter || !changingClassId) return;
    setIsSubmittingClassChange(true);
    try {
      await api.dashboard.changeNodeClass(currentChapter.id, changingClassId);
      setIsChangingClass(false);
      setToastMessage('Chapter class updated.');
      await loadStudyData(selectedSubjectId || undefined);
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to update class');
    } finally {
      setIsSubmittingClassChange(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Restore archived chapter suggestion
  const handleRestoreChapterSuggestion = async (chapId: string) => {
    try {
      await api.dashboard.restoreNode(chapId);
      setShowAddChapterModal(false);
      setToastMessage('Chapter restored.');
      const currentSubId = studyData?.selectedSubject?.id;
      await loadStudyData(currentSubId || undefined);
      setSelectedChapterId(chapId);
    } catch (err: any) {
      setChapterError(err.message || 'Failed to restore chapter');
    }
  };

  // Open Add Subtopic Modal
  const handleOpenAddSubtopic = () => {
    setNewSubtopicName('');
    setSubtopicError(null);
    setShowAddSubtopicModal(true);
    setTimeout(() => addSubtopicInputRef.current?.focus(), 50);
  };

  // Submit Add Subtopic
  const handleCreateSubtopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentChapter) return;

    const clean = newSubtopicName.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) {
      setSubtopicError('Enter a valid subtopic name.');
      return;
    }

    const siblingSubtopics = currentChapter.subtopics || [];
    const activeMatch = findDuplicateName(clean, siblingSubtopics.map((s) => s.name));
    if (activeMatch) {
      setSubtopicError(`${activeMatch} is already added`);
      return;
    }

    setIsSubmittingSubtopic(true);
    try {
      const res = await api.dashboard.addCustomSubtopic(currentChapter.id, clean);
      setShowAddSubtopicModal(false);
      if (res.chapterDemotedToInProgress) {
        setToastMessage('Chapter set to In progress because you added a new subtopic');
      } else {
        setToastMessage(`Subtopic "${clean}" added.`);
      }
      await loadStudyData(selectedSubjectId || undefined);
    } catch (err: any) {
      if (err.data?.code === 'DUPLICATE_SUBTOPIC' || err.status === 409) {
        setSubtopicError(err.data?.error || `${clean} is already added`);
      } else {
        setSubtopicError(err.message || 'Failed to add subtopic');
      }
    } finally {
      setIsSubmittingSubtopic(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // 3. Open Rename Modal
  const handleOpenRename = (item: { id: string; name: string; level: 'chapter' | 'subject' | 'section' | 'subtopic' }) => {
    setRenamingItem(item);
    setNewRenameName(item.name);
    setRenameError(null);
    setArchivedRenameSuggestion(null);
    setShowRenameModal(true);
    setTimeout(() => renameInputRef.current?.focus(), 50);
  };

  // Submit Rename
  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingItem) return;

    setRenameError(null);
    setArchivedRenameSuggestion(null);
    const clean = newRenameName.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) {
      setRenameError(`Enter a unique ${renamingItem.level} name.`);
      return;
    }

    if (clean === renamingItem.name) {
      setShowRenameModal(false);
      return;
    }

    // Shared duplicate-name check
    if (renamingItem.level === 'chapter') {
      const siblingChapters = (studyData?.chapters || []).filter((ch) => ch.id !== renamingItem.id);
      const isCaseOnlyRename = areNamesEqual(clean, renamingItem.name);
      if (!isCaseOnlyRename) {
        const activeMatch = findDuplicateName(clean, siblingChapters.map((ch) => ch.name));
        if (activeMatch) {
          setRenameError(`${activeMatch} is already added`);
          return;
        }
      }
    } else if (renamingItem.level === 'subject') {
      const otherSubjects = (studyData?.subjects || []).filter((s) => s.id !== renamingItem.id);
      const isCaseOnlyRename = areNamesEqual(clean, renamingItem.name);
      if (!isCaseOnlyRename) {
        const activeMatch = findDuplicateName(clean, otherSubjects.map((s) => s.name));
        if (activeMatch) {
          setRenameError(`${activeMatch} is already added`);
          return;
        }
      }
    } else if (renamingItem.level === 'section') {
      const siblingSections = (studyData?.sections || []).filter((s) => s.id !== renamingItem.id);
      const isCaseOnlyRename = areNamesEqual(clean, renamingItem.name);
      if (!isCaseOnlyRename) {
        const activeMatch = findDuplicateName(clean, siblingSections.map((s) => s.name));
        if (activeMatch) {
          setRenameError(`${activeMatch} is already added`);
          return;
        }
      }
    } else if (renamingItem.level === 'subtopic') {
      const siblingSubtopics = (currentChapter?.subtopics || []).filter((s) => s.id !== renamingItem.id);
      const isCaseOnlyRename = areNamesEqual(clean, renamingItem.name);
      if (!isCaseOnlyRename) {
        const activeMatch = findDuplicateName(clean, siblingSubtopics.map((s) => s.name));
        if (activeMatch) {
          setRenameError(`${activeMatch} is already added`);
          return;
        }
      }
    }

    setIsSubmittingRename(true);
    try {
      await api.dashboard.renameNode(renamingItem.id, clean);
      setShowRenameModal(false);
      setToastMessage(`Renamed to "${clean}".`);
      await loadStudyData(selectedSubjectId || undefined);
    } catch (err: any) {
      if (err.data?.code === 'DUPLICATE_CHAPTER_ARCHIVED' || err.data?.code === 'DUPLICATE_SUBJECT_ARCHIVED') {
        setRenameError(`${err.data.storedName} is archived. Restore it?`);
        setArchivedRenameSuggestion({ id: err.data.archivedId, name: err.data.storedName });
      } else if (err.data?.code?.includes('DUPLICATE') || err.status === 409) {
        setRenameError(err.data?.error || `${clean} is already added`);
      } else {
        setRenameError(err.message || 'Failed to rename');
      }
    } finally {
      setIsSubmittingRename(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Restore archived suggestion from rename modal
  const handleRestoreRenameSuggestion = async (nodeId: string) => {
    try {
      if (renamingItem?.level === 'chapter') {
        await api.dashboard.restoreNode(nodeId);
      } else {
        await api.dashboard.restoreSubject(nodeId);
      }
      setShowRenameModal(false);
      setToastMessage('Item restored.');
      await loadStudyData(selectedSubjectId || undefined);
    } catch (err: any) {
      setRenameError(err.message || 'Failed to restore item');
    }
  };

  // Open Edit Status Modal
  const handleOpenEditStatus = (node: { id: string; name: string; level: 'chapter' | 'subtopic'; currentStatus: string }) => {
    setStatusNode(node);
    setStatusModalError(null);
    setShowEditStatusModal(true);
  };

  // Save Status
  const handleSaveStatus = async (newStatus: string) => {
    if (!statusNode) return;
    setIsSubmittingStatus(true);
    setStatusModalError(null);
    try {
      await api.dashboard.updateNodeStatus(statusNode.id, newStatus);
      setShowEditStatusModal(false);
      setToastMessage('Status updated.');
      await loadStudyData(selectedSubjectId || undefined);
    } catch (err: any) {
      setStatusModalError(err.message || 'Failed to update status');
    } finally {
      setIsSubmittingStatus(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Confirm Mark Done suggestion
  const handleConfirmMarkChapterDone = async () => {
    if (!currentChapter) return;
    try {
      await api.dashboard.updateNodeStatus(currentChapter.id, 'done');
      setToastMessage('Chapter marked as Done');
      await loadStudyData(selectedSubjectId || undefined);
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to update status');
    } finally {
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Dismiss Mark Done suggestion for current session only
  const handleDismissMarkDoneSuggestion = () => {
    if (!currentChapter) return;
    setDismissedDoneSuggestion((prev) => {
      const next = new Set(prev);
      next.add(currentChapter.id);
      return next;
    });
  };

  // Handle Re-sync from syllabus (3C)
  const handleResync = async () => {
    if (isResyncing) return;
    setIsResyncing(true);
    try {
      const res = await api.dashboard.resyncSyllabus();
      setToastMessage(res.message || 'Syllabus re-synced');
      await loadStudyData(selectedSubjectId || undefined);
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to re-sync from syllabus');
    } finally {
      setIsResyncing(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Open Delete Modal for custom item (3E/3F)
  const handleOpenDeleteModal = async (info: { id: string; name: string; level: 'chapter' | 'subject' | 'section' | 'subtopic' }) => {
    let childCount: number | undefined = undefined;
    try {
      const prev = await api.dashboard.getDeletePreview(info.id);
      childCount = prev.childCount;
    } catch (_) {}
    setDeletingItem({ ...info, childCount });
    setShowDeleteModal(true);
  };

  // Confirm Delete Custom Item (3E/3F)
  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeletingNode(true);
    try {
      await api.dashboard.deleteNode(deletingItem.id);
      setShowDeleteModal(false);
      setToastMessage(`${deletingItem.name} deleted`);

      if (deletingItem.level === 'subject') {
        const remainingSubs = (studyData?.subjects || []).filter((s) => s.id !== deletingItem.id);
        if (remainingSubs.length > 0) {
          const currSubIdx = (studyData?.subjects || []).findIndex((s) => s.id === deletingItem.id);
          const nextSubIdx = currSubIdx >= remainingSubs.length ? remainingSubs.length - 1 : Math.max(0, currSubIdx);
          setSelectedSubjectId(remainingSubs[nextSubIdx].id);
          await loadStudyData(remainingSubs[nextSubIdx].id);
        } else {
          setSelectedSubjectId(null);
          await loadStudyData();
        }
      } else if (deletingItem.level === 'subtopic') {
        setExpandedSubtopicIds((prev) => {
          const next = new Set(prev);
          next.delete(deletingItem.id);
          return next;
        });
        await loadStudyData(selectedSubjectId || undefined);
      } else if (deletingItem.level === 'section') {
        await loadStudyData(selectedSubjectId || undefined);
      } else {
        const remainingChapters = (studyData?.chapters || []).filter((c) => c.id !== deletingItem.id);
        if (remainingChapters.length > 0) {
          const currIdx = (studyData?.chapters || []).findIndex((c) => c.id === deletingItem.id);
          const nextIdx = currIdx >= remainingChapters.length ? remainingChapters.length - 1 : Math.max(0, currIdx);
          setSelectedChapterId(remainingChapters[nextIdx].id);
        } else {
          setSelectedChapterId(null);
        }
        setExpandedSubtopicIds(new Set());
        setIsChangingClass(false);
        await loadStudyData(selectedSubjectId || undefined);
      }
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to delete item');
    } finally {
      setIsDeletingNode(false);
      setDeletingItem(null);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Open Archive Modal (3D)
  const handleOpenArchiveModal = (item: { id: string; name: string; level: 'chapter' | 'subject' }) => {
    setArchivingItem(item);
    setShowArchiveModal(true);
  };

  // Confirm Archive Official Item (3D)
  const handleConfirmArchive = async () => {
    if (!archivingItem) return;
    setIsSubmittingArchive(true);
    try {
      if (archivingItem.level === 'chapter') {
        await api.dashboard.archiveNode(archivingItem.id);
      } else {
        await api.dashboard.archiveSubject(archivingItem.id);
      }
      setShowArchiveModal(false);
      setToastMessage(`${archivingItem.name} archived`);

      if (archivingItem.level === 'subject') {
        const remainingSubs = (studyData?.subjects || []).filter((s) => s.id !== archivingItem.id);
        if (remainingSubs.length > 0) {
          const currSubIdx = (studyData?.subjects || []).findIndex((s) => s.id === archivingItem.id);
          const nextSubIdx = currSubIdx >= remainingSubs.length ? remainingSubs.length - 1 : Math.max(0, currSubIdx);
          setSelectedSubjectId(remainingSubs[nextSubIdx].id);
          await loadStudyData(remainingSubs[nextSubIdx].id);
        } else {
          setSelectedSubjectId(null);
          await loadStudyData();
        }
      } else {
        const remainingChapters = (studyData?.chapters || []).filter((c) => c.id !== archivingItem.id);
        if (remainingChapters.length > 0) {
          const currIdx = (studyData?.chapters || []).findIndex((c) => c.id === archivingItem.id);
          const nextIdx = currIdx >= remainingChapters.length ? remainingChapters.length - 1 : Math.max(0, currIdx);
          setSelectedChapterId(remainingChapters[nextIdx].id);
        } else {
          setSelectedChapterId(null);
        }
        setExpandedSubtopicIds(new Set());
        setIsChangingClass(false);
        await loadStudyData(selectedSubjectId || undefined);
      }
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to archive item');
    } finally {
      setIsSubmittingArchive(false);
      setArchivingItem(null);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Open Restore Modal (3D)
  const handleOpenRestoreModal = (item: { id: string; name: string; level: 'chapter' | 'subject'; prevStatus?: string }) => {
    setRestoringItem(item);
    setRestoreError(null);
    setShowRestoreModal(true);
  };

  // Confirm Restore Official Item (3D)
  const handleConfirmRestore = async () => {
    if (!restoringItem) return;
    setIsSubmittingRestore(true);
    setRestoreError(null);
    try {
      if (restoringItem.level === 'chapter') {
        await api.dashboard.restoreNode(restoringItem.id);
      } else {
        await api.dashboard.restoreSubject(restoringItem.id);
      }
      setShowRestoreModal(false);
      setToastMessage(`${restoringItem.name} restored`);
      await loadStudyData(restoringItem.level === 'subject' ? restoringItem.id : selectedSubjectId || undefined);
      if (restoringItem.level === 'chapter') {
        setSelectedChapterId(restoringItem.id);
        setExpandedSubtopicIds(new Set());
        setIsChangingClass(false);
      }
    } catch (err: any) {
      if (err.data?.code?.includes('COLLISION') || err.status === 409) {
        setRestoreError(err.data?.error || `Cannot restore: an active item named "${restoringItem.name}" already exists.`);
      } else {
        setRestoreError(err.message || 'Failed to restore item');
      }
    } finally {
      setIsSubmittingRestore(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // S1-5: Render Chapter list with class group headings and continuous serials
  const renderChapterList = () => {
    return chapterGroups.groups.map((group, gIdx) => {
      const headingSlug = group.heading ? group.heading.toLowerCase().replace(/[^a-z0-9]+/g, '-') : `group-${gIdx}`;
      return (
        <div key={`group-${gIdx}`} className="flex flex-col gap-2">
          {chapterGroups.hasHeadings && group.heading && (
            <div
              id={`class-heading-${headingSlug}`}
              data-testid={`class-heading-${headingSlug}`}
              className="pt-3 pb-1 px-1 flex items-center justify-between text-[11px] font-bold text-[#6B5A5C] dark:text-[#B09FA3] uppercase tracking-wider select-none"
            >
              <span>{group.heading} · {group.count} chapter{group.count === 1 ? '' : 's'}</span>
            </div>
          )}
          {group.chapters.map((ch) => {
            const isSelected = ch.id === currentChapter?.id;
            return (
              <div
                key={ch.id}
                id={`row-chapter-${ch.id}`}
                data-testid={`row-chapter-${ch.id}`}
                onClick={() => {
                  setSelectedChapterId(ch.id);
                  setExpandedSubtopicIds(new Set());
                  setIsChangingClass(false);
                }}
                className={`h-[56px] min-h-[56px] max-h-[56px] px-2.5 sm:px-3 py-0 rounded-[10px] border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  isSelected
                    ? 'bg-[#FFF0F4] dark:bg-[#321B24] border-[#7B3F57] dark:border-[#D48B9D]'
                    : 'bg-white dark:bg-[#25181D] border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#FAF4F6] dark:hover:bg-[#2E1F25]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className="font-sans text-[11px] font-normal text-[#6B5A5C] dark:text-[#B09FA3] w-5 sm:w-6 shrink-0 select-none"
                    data-testid={`chapter-serial-${ch.displaySerial}`}
                  >
                    {ch.displaySerial}.
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    {SECTIONS_ENABLED && ch.sectionName && (
                      <span className="text-[9px] font-bold text-[#7B3F57] dark:text-[#D48B9D] uppercase tracking-wider truncate">
                        {ch.sectionName}
                      </span>
                    )}
                    <span
                      className={`text-[12px] truncate ${
                        isSelected
                          ? 'font-bold text-[#241B1D] dark:text-white'
                          : 'font-semibold text-[#241B1D] dark:text-[#E8DDE0]'
                      }`}
                    >
                      {ch.name}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 text-right">
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${getStatusChipStyle(ch.status)}`}>
                    {getStatusDisplay(ch.status)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      );
    });
  };

  // ==========================================
  // RENDER: Daily Planner View (Screen 9)
  // ==========================================
  if (activeStudyTab === 'planner') {
    return (
      <AppShell pageTitle="Study">
        <div id="study-screen-9" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full flex flex-col gap-4 text-[#241B1D] dark:text-[#F3EDEE]">
          <DailyPlannerView
            onSelectTab={(tab) => {
              if (tab === 'subjects' || tab === 'revise') handleTabChange(tab as any);
            }}
          />
        </div>
      </AppShell>
    );
  }

  // ==========================================
  // RENDER: Revise View (Screen 10 / P4)
  // ==========================================
  if (activeStudyTab === 'revise') {
    return (
      <AppShell pageTitle="Study">
        <div id="study-screen-revise" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full flex flex-col gap-4 text-[#241B1D] dark:text-[#F3EDEE]">
          <div className="flex items-center justify-between py-2 border-b border-[#E8DDE0] dark:border-[#3E2730]">
            <div className="flex items-center gap-2 text-[13px] font-normal text-[#6B5A5C] dark:text-[#B09FA3]">
              <button
                type="button"
                id="tab-study-subjects-from-revise"
                onClick={() => handleTabChange('subjects')}
                className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
              >
                Subjects
              </button>
              <span>·</span>
              <button
                type="button"
                id="tab-study-planner-from-revise"
                onClick={() => handleTabChange('planner')}
                className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
              >
                Daily planner
              </button>
              <span>·</span>
              <span className="min-h-[44px] inline-flex items-center px-1.5 font-semibold text-[#241B1D] dark:text-white cursor-default">Revise</span>
              <span>·</span>
              <button
                type="button"
                id="tab-study-notes-from-revise"
                onClick={() => handleTabChange('notes')}
                className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
              >
                Notes
              </button>
              <span>·</span>
              <button
                type="button"
                id="tab-study-chat-from-revise"
                data-testid="tab-study-chat-from-revise"
                onClick={() => handleTabChange('chat')}
                className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
              >
                AI chat
              </button>
            </div>
          </div>
          <ReviseView
            initialFilter={(searchParams.get('filter') as any) || 'all'}
            initialChapterId={searchParams.get('chapter') || undefined}
            onSelectTab={(tab) => {
              if (tab === 'subjects' || tab === 'planner') handleTabChange(tab);
            }}
          />
        </div>
      </AppShell>
    );
  }

  // ==========================================
  // RENDER: Notes & Study Pack View (Screen 10)
  // ==========================================
  if (activeStudyTab === 'notes') {
    if (loading && !studyData) {
      return (
        <AppShell pageTitle="Study">
          <div id="study-loading-state" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full">
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="w-8 h-8 text-[#7B3F57] dark:text-[#D48B9D] animate-spin" />
              <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                Loading study pack...
              </p>
            </div>
          </div>
        </AppShell>
      );
    }

    const nodeIdFromQuery =
      searchParams.get('node') ||
      searchParams.get('subtopic') ||
      searchParams.get('chapter') ||
      searchParams.get('nodeId');

    let targetNode: any = null;
    let targetChapter: any = null;
    let targetSubtopic: any = null;

    for (const ch of chapters || []) {
      if (ch.id === nodeIdFromQuery) {
        targetNode = ch;
        targetChapter = ch;
        break;
      }
      if (ch.subtopics) {
        for (const sub of ch.subtopics) {
          if (sub.id === nodeIdFromQuery) {
            targetNode = sub;
            targetSubtopic = sub;
            targetChapter = ch;
            break;
          }
        }
      }
      if (targetNode) break;
    }

    if (!targetNode) {
      targetChapter = currentChapter || chapters[0] || null;
      targetNode = targetChapter;
    }

    const examLabel = studyData?.activeExam?.name || 'JEE Class 12';
    const subName = selectedSubject?.name || 'Physics';
    const isSubtopicScope = targetNode?.level === 'subtopic' || !!targetSubtopic;

    const breadcrumbPrefix = `${examLabel} › ${subName}`;
    const chapterName = targetChapter?.name || 'Chapter';
    const nodeName = targetNode?.name || chapterName;
    const hierarchyBreadcrumb = isSubtopicScope
      ? `${breadcrumbPrefix} › ${chapterName}`
      : breadcrumbPrefix;

    const effectiveNodeId = nodeIdFromQuery || targetNode?.id || '';

    return (
      <AppShell pageTitle="Study">
        <div id="study-screen-notes" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full flex flex-col gap-4 text-[#241B1D] dark:text-[#F3EDEE]">
          <StudyPackView
            nodeId={effectiveNodeId}
            nodeName={nodeName}
            hierarchyBreadcrumb={hierarchyBreadcrumb}
            initialKind={(searchParams.get('kind') as any) || 'mind_map'}
            onBackToSubjects={() => handleTabChange('subjects')}
            onNavigateToChat={() =>
              handleTabChange('chat', {
                node: effectiveNodeId,
                chapter: targetChapter?.id,
                subtopic: targetSubtopic?.id,
              })
            }
            onActivityHappened={() => {
              if (selectedSubjectId) {
                loadStudyData(selectedSubjectId);
              }
            }}
          />
        </div>
      </AppShell>
    );
  }

  // ==========================================
  // RENDER: AI Chat View (Screen S3-B)
  // ==========================================
  if (activeStudyTab === 'chat') {
    if (loading && !studyData) {
      return (
        <AppShell pageTitle="AI chat">
          <div id="study-loading-state" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full">
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="w-8 h-8 text-[#7B3F57] dark:text-[#D48B9D] animate-spin" />
              <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                Loading AI chat...
              </p>
            </div>
          </div>
        </AppShell>
      );
    }

    const nodeIdFromQuery =
      searchParams.get('node') ||
      searchParams.get('subtopic') ||
      searchParams.get('chapter') ||
      searchParams.get('nodeId');

    let targetNode: any = null;
    let targetChapter: any = null;
    let targetSubtopic: any = null;

    for (const ch of chapters || []) {
      if (ch.id === nodeIdFromQuery) {
        targetNode = ch;
        targetChapter = ch;
        break;
      }
      if (ch.subtopics) {
        for (const sub of ch.subtopics) {
          if (sub.id === nodeIdFromQuery) {
            targetNode = sub;
            targetSubtopic = sub;
            targetChapter = ch;
            break;
          }
        }
      }
      if (targetNode) break;
    }

    if (!targetNode) {
      targetChapter = currentChapter || chapters[0] || null;
      targetNode = targetChapter;
    }

    const examLabel = studyData?.activeExam?.name || 'JEE Class 12';
    const subName = selectedSubject?.name || 'Physics';
    const isSubtopicScope = targetNode?.level === 'subtopic' || !!targetSubtopic;

    const breadcrumbPrefix = `${examLabel} › ${subName}`;
    const chapterName = targetChapter?.name || 'Chapter';
    const nodeName = targetNode?.name || chapterName;
    const hierarchyBreadcrumb = isSubtopicScope
      ? `${breadcrumbPrefix} › ${chapterName}`
      : breadcrumbPrefix;

    const effectiveNodeId = nodeIdFromQuery || targetNode?.id || '';

    return (
      <AppShell pageTitle="AI chat">
        <div id="study-screen-chat" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full flex flex-col gap-4 text-[#241B1D] dark:text-[#F3EDEE]">
          <ChatView
            nodeId={effectiveNodeId}
            nodeName={nodeName}
            hierarchyBreadcrumb={hierarchyBreadcrumb}
            initialThreadId={searchParams.get('chat') || searchParams.get('thread') || undefined}
            onBackToSubjects={() => handleTabChange('subjects')}
            onNavigateToNotes={() =>
              handleTabChange('notes', {
                node: effectiveNodeId,
                chapter: targetChapter?.id,
                subtopic: targetSubtopic?.id,
              })
            }
          />
        </div>
      </AppShell>
    );
  }

  // ==========================================
  // RENDER: Loading State (#91:42006)
  // ==========================================
  if (loading || forcedState === 'loading') {
    return (
      <AppShell pageTitle="Study">
        <div id="study-loading-state" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full">
          <div className="flex items-center justify-between py-2 border-b border-[#E8DDE0] dark:border-[#3E2730] mb-6">
            <span className="text-[13px] font-normal text-[#6B5A5C] dark:text-[#B09FA3]">
              Subjects &nbsp;·&nbsp; Daily planner &nbsp;·&nbsp; Notes &nbsp;·&nbsp; AI chat
            </span>
            <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D]">
              Loading...
            </span>
          </div>
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Loader2 className="w-8 h-8 text-[#7B3F57] dark:text-[#D48B9D] animate-spin" />
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
              Loading syllabus from study workspace...
            </p>
          </div>
        </div>
      </AppShell>
    );
  }

  // ==========================================
  // RENDER: Error State (#91:42095)
  // ==========================================
  if (errorMsg || forcedState === 'error') {
    return (
      <AppShell pageTitle="Study">
        <div id="study-error-state" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full">
          <div className="flex items-center justify-between py-2 border-b border-[#E8DDE0] dark:border-[#3E2730] mb-6">
            <span className="text-[13px] font-normal text-[#6B5A5C] dark:text-[#B09FA3]">
              Subjects &nbsp;·&nbsp; Daily planner &nbsp;·&nbsp; Notes &nbsp;·&nbsp; AI chat
            </span>
            <span className="text-[11px] font-bold text-[#B3261E]">Error</span>
          </div>
          <div className="flex flex-col items-center justify-center py-20 gap-4 max-w-md mx-auto text-center">
            <AlertCircle className="w-10 h-10 text-[#B3261E]" />
            <h2 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">
              Could not load study workspace
            </h2>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
              {errorMsg || 'A network error occurred while loading your enrolled subjects and chapters.'}
            </p>
            <button
              type="button"
              id="btn-retry-study"
              onClick={() => {
                if (searchParams.has('state')) {
                  const newParams = new URLSearchParams(searchParams);
                  newParams.delete('state');
                  setSearchParams(newParams);
                }
                loadStudyData();
              }}
              className="px-5 py-2.5 rounded-[10px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  // ==========================================
  // RENDER: Empty State (#91:42184)
  // ==========================================
  if (subjectsList.length === 0) {
    return (
      <AppShell pageTitle="Study">
        <div id="study-empty-state" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full">
          <div className="flex items-center justify-between py-2 border-b border-[#E8DDE0] dark:border-[#3E2730] mb-6">
            <span className="text-[13px] font-normal text-[#6B5A5C] dark:text-[#B09FA3]">
              Subjects &nbsp;·&nbsp; Daily planner &nbsp;·&nbsp; Notes &nbsp;·&nbsp; AI chat
            </span>
            <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D]">
              No subjects enrolled
            </span>
          </div>
          <div className="flex flex-col items-center justify-center py-20 gap-4 max-w-md mx-auto text-center">
            <Inbox className="w-12 h-12 text-[#7B3F57] opacity-60" />
            <h2 className="font-display font-bold text-2xl text-[#241B1D] dark:text-white">
              No subjects found
            </h2>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
              Your active enrollment does not have any linked syllabus subjects yet. You can add your own custom subject or re-sync from the catalog.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                id="btn-add-first-subject"
                onClick={handleOpenAddSubject}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-[10px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] transition-colors cursor-pointer"
              >
                + Add custom subject
              </button>
              <button
                type="button"
                id="btn-resync-first-subject"
                onClick={handleResync}
                disabled={isResyncing}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#D48B9D] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors cursor-pointer"
              >
                Re-sync from catalog
              </button>
            </div>
          </div>
          {showAddSubjectModal && (
            <AddSubjectModal
              examLabel={studyData?.activeExam?.label || studyData?.activeExam?.name || 'Exam'}
              classGrade={studyData?.activeExam?.classGrade || 'Not set'}
              name={newSubjectName}
              setName={setNewSubjectName}
              error={subjectError}
              archivedSuggestion={archivedSubSuggestion}
              onRestore={handleRestoreSubjectSuggestion}
              onSubmit={handleCreateSubject}
              onClose={() => setShowAddSubjectModal(false)}
              inputRef={addSubjectInputRef}
              isSubmitting={isSubmittingSubject}
            />
          )}
        </div>
      </AppShell>
    );
  }

  // ==========================================
  // RENDER: Default Screen 8 (#91:41500)
  // ==========================================
  return (
    <AppShell pageTitle="Study">
      <div id="study-screen-8" className="p-4 sm:p-7 max-w-[1440px] mx-auto w-full flex flex-col gap-4 text-[#241B1D] dark:text-[#F3EDEE]">
        {/* Toast Notification per style guide */}
        {toastMessage && (
          <div
            id="study-toast"
            role="status"
            aria-live="polite"
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-[#D5F3D8] dark:bg-[#1B3522] border border-[#B6E6BC] dark:border-[#2C5237] text-[#1B3820] dark:text-[#D1F2D6] text-[12px] font-bold rounded-full shadow-lg flex items-center gap-2 animate-fadeIn"
          >
            <CheckCircle2 className="w-4 h-4 text-[#1B3820] dark:text-[#4ADE80]" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* 1. Study Tabs (#91:41509) */}
        <div className="flex items-center justify-between py-1 border-b border-[#E8DDE0] dark:border-[#3E2730]">
          <div className="flex items-center gap-2 text-[13px] font-normal text-[#6B5A5C] dark:text-[#B09FA3]">
            <span className="min-h-[44px] inline-flex items-center px-1.5 font-semibold text-[#241B1D] dark:text-white cursor-default">Subjects</span>
            <span>·</span>
            <button
              type="button"
              id="tab-study-daily-planner"
              data-testid="tab-study-daily-planner"
              onClick={() => handleTabChange('planner')}
              className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
            >
              Daily planner
            </button>
            <span>·</span>
            <button
              type="button"
              id="tab-study-revise"
              data-testid="tab-study-revise"
              onClick={() => handleTabChange('revise')}
              className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
            >
              Revise
            </button>
            <span>·</span>
            <button
              type="button"
              id="tab-study-notes"
              data-testid="tab-study-notes"
              onClick={() => handleTabChange('notes')}
              className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
            >
              Notes
            </button>
            <span>·</span>
            <button
              type="button"
              id="tab-study-chat"
              data-testid="tab-study-chat"
              onClick={() => handleTabChange('chat')}
              className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
            >
              AI chat
            </button>
          </div>
          <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D]">
            Subjects selected
          </span>
        </div>

        {/* 2. Subject Chips (#91:41512) */}
        <div className="flex flex-wrap items-center gap-2 pt-1 pb-1">
          {subjectsList.map((sub) => {
            const isSelected = sub.id === selectedSubject?.id;
            return (
              <button
                key={sub.id}
                id={`chip-subject-${sub.id}`}
                type="button"
                onClick={() => handleSelectSubject(sub.id)}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-[#F2C7C7] dark:bg-[#4A2332] border border-[#7B3F57] dark:border-[#D48B9D] text-[#241B1D] dark:text-white font-bold'
                    : 'bg-white dark:bg-[#2A1E22] border border-[#E8DDE0] dark:border-[#4A353D] text-[#241B1D] dark:text-[#F3EDEE] font-semibold hover:border-[#7B3F57]'
                }`}
              >
                <span>{sub.name}</span>
              </button>
            );
          })}

          {/* Dashed "+ Add subject" Chip (#91:41519) */}
          <button
            type="button"
            id="btn-add-subject-chip"
            onClick={handleOpenAddSubject}
            className="min-h-[44px] px-4 py-2 rounded-full text-xs border border-dashed border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#D48B9D] font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors cursor-pointer inline-flex items-center justify-center"
          >
            + Add subject
          </button>
        </div>

        {/* 3. Section Heading (#91:41521 / 235:2925) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-3">
              <h1
                id="heading-subject-title"
                className="font-display font-bold text-2xl sm:text-[26px] text-[#241B1D] dark:text-white"
              >
                {selectedSubject ? `${selectedSubject.name} chapters` : 'Chapters'}
              </h1>
              {selectedSubject?.isCustom ? (
                <button
                  type="button"
                  id="btn-delete-subject"
                  data-testid="btn-delete-subject"
                  onClick={() => handleOpenDeleteModal({ id: selectedSubject.id, name: selectedSubject.name, level: 'subject' })}
                  className="min-h-[44px] inline-flex items-center px-2 text-[#B3261E] dark:text-[#F87171] text-xs font-bold hover:underline cursor-pointer"
                >
                  Delete subject
                </button>
              ) : selectedSubject && selectedSubject.catalogId !== null ? (
                <button
                  type="button"
                  id="btn-archive-subject"
                  data-testid="btn-archive-subject"
                  onClick={() => handleOpenArchiveModal({ id: selectedSubject.id, name: selectedSubject.name, level: 'subject' })}
                  className="min-h-[44px] inline-flex items-center px-2 text-[#7B3F57] dark:text-[#D48B9D] text-xs font-bold hover:underline cursor-pointer"
                >
                  Archive subject
                </button>
              ) : null}
            </div>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#B09FA3] leading-relaxed">
              {subtitleText}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Ghost Add Section Button (235:2925) */}
            {SECTIONS_ENABLED && (
              <button
                type="button"
                id="btn-add-section"
                data-testid="btn-add-section"
                onClick={handleOpenAddSection}
                className="self-start sm:self-auto h-11 px-4 rounded-[10px] border border-[#7B3F57] dark:border-[#D48B9D] bg-transparent text-[#7B3F57] dark:text-[#D48B9D] font-bold text-sm hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add section</span>
              </button>
            )}
            <button
              type="button"
              id="btn-add-chapter"
              data-testid="btn-add-chapter"
              onClick={handleOpenAddChapter}
              className="self-start sm:self-auto h-11 px-4 rounded-[10px] bg-[#7B3F57] text-white font-bold text-sm hover:bg-[#683348] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add chapter</span>
            </button>
          </div>
        </div>

        {/* 4. Permanent Syllabus Note per 235:2925 / 231:3425 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-1">
          <div
            id="syllabus-permanent-note"
            className="flex items-center gap-2 text-xs text-[#6B5A5C] dark:text-[#B09FA3]"
          >
            <Info className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#D48B9D] shrink-0" />
            <span>
              Syllabus can change every year. Please check your official syllabus (board or exam notification) for the latest updates.
            </span>
          </div>
          <UsageNote variant="today" className="w-full sm:max-w-xs shrink-0 self-start sm:self-auto" />
        </div>

        {/* 5. Main Content: Two Columns (Left: Chapter List, Right: Chapter Detail / Subtopic Detail) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start mt-1">
          {/* LEFT COLUMN: Chapter List Card (lg:col-span-5) */}
          <section
            id="chapter-list-panel"
            className="lg:col-span-5 bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-4 shadow-[0px_10px_28px_0px_rgba(123,63,87,0.08)] flex flex-col gap-2"
          >
            <div className="flex items-center justify-between pb-1 px-1">
              <span className="text-xs font-bold text-[#6B5A5C] dark:text-[#B09FA3] uppercase tracking-wider">
                Chapters ({chapters.length})
              </span>
            </div>

            {chapters.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                No chapters found for this subject.
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-[700px] overflow-y-auto pr-0.5">
                {renderChapterList()}
              </div>
            )}

            {/* 6. Archived collapsible section (Figma 235:44859 / 235:45055 / 235:45251) */}
            <div className="pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-1.5">
              <button
                type="button"
                id="btn-toggle-archived"
                data-testid="btn-toggle-archived"
                onClick={() => setIsArchivedExpanded(!isArchivedExpanded)}
                className="flex items-center gap-2 py-2 px-1 w-full text-left font-bold text-xs text-[#241B1D] dark:text-[#E8DDE0] hover:text-[#7B3F57] dark:hover:text-[#D48B9D] transition-colors cursor-pointer select-none min-h-[44px]"
              >
                {isArchivedExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#6B5A5C] dark:text-[#B09FA3]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[#6B5A5C] dark:text-[#B09FA3]" />
                )}
                <span>Archived ({archivedChapters.length})</span>
              </button>

              {isArchivedExpanded && (
                <div id="archived-expanded-container" className="flex flex-col gap-2 pt-1 pl-1 pr-0.5">
                  {archivedChapters.length === 0 ? (
                    <div
                      id="archived-empty-message"
                      data-testid="archived-empty-message"
                      className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3] py-2 px-1"
                    >
                      Nothing archived.
                    </div>
                  ) : (
                    <div id="archived-chapters-list" className="flex flex-col gap-1.5 max-h-[300px] overflow-y-auto pr-0.5">
                      {archivedChapters.map((ch) => (
                        <div
                          key={ch.id}
                          id={`row-archived-chapter-${ch.id}`}
                          data-testid={`row-archived-chapter-${ch.id}`}
                          className="min-h-[44px] px-3 py-1.5 rounded-[8px] border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FAF4F6]/60 dark:bg-[#25181D]/60 flex items-center justify-between gap-2.5"
                        >
                          <span className="text-[12px] text-[#6B5A5C] dark:text-[#B09FA3] truncate flex-1 font-medium">
                            {ch.name}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${getStatusChipStyle(
                              ch.prevStatus
                            )}`}
                          >
                            {getStatusDisplay(ch.prevStatus)}
                          </span>
                          <button
                            type="button"
                            id={`btn-restore-chapter-${ch.id}`}
                            data-testid={`btn-restore-chapter-${ch.id}`}
                            onClick={() =>
                              handleOpenRestoreModal({
                                id: ch.id,
                                name: ch.name,
                                level: 'chapter',
                                prevStatus: ch.prevStatus,
                              })
                            }
                            className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer shrink-0 inline-flex items-center"
                          >
                            Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {archivedSubjects.length > 0 && (
                    <div id="archived-subjects-list" className="flex flex-col gap-1.5 pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                      <span className="text-[10px] font-bold text-[#6B5A5C] dark:text-[#B09FA3] uppercase tracking-wider px-1">
                        Archived Subjects ({archivedSubjects.length})
                      </span>
                      {archivedSubjects.map((sub) => (
                        <div
                          key={sub.id}
                          id={`row-archived-subject-${sub.id}`}
                          data-testid={`row-archived-subject-${sub.id}`}
                          className="min-h-[44px] px-3 py-1.5 rounded-[8px] border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FAF4F6]/40 dark:bg-[#25181D]/40 flex items-center justify-between gap-2.5"
                        >
                          <span className="text-[12px] text-[#6B5A5C] dark:text-[#B09FA3] truncate flex-1 font-medium">
                            {sub.name}
                          </span>
                          <button
                            type="button"
                            id={`btn-restore-subject-${sub.id}`}
                            data-testid={`btn-restore-subject-${sub.id}`}
                            onClick={() =>
                              handleOpenRestoreModal({
                                id: sub.id,
                                name: sub.name,
                                level: 'subject',
                              })
                            }
                            className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer shrink-0 inline-flex items-center"
                          >
                            Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* RIGHT COLUMN: Chapter Detail / Subtopic Detail Card (lg:col-span-7) */}
          <section
            id="chapter-detail-panel"
            className="lg:col-span-7 bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-6 shadow-[0px_10px_28px_0px_rgba(123,63,87,0.08)] flex flex-col gap-5"
          >
            {currentChapter ? (
              /* CHAPTER DETAIL VIEW (235:40370) */
              <>
                {/* 1. Breadcrumb */}
                <div className="flex items-center justify-between">
                  <span
                    id="breadcrumb-chapter-detail"
                    className="text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D]"
                  >
                    {breadcrumbText}
                  </span>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      id="btn-rename-current-chapter"
                      onClick={() => handleOpenRename({ id: currentChapter.id, name: currentChapter.name, level: 'chapter' })}
                      className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>Rename</span>
                    </button>

                    {currentChapter.isCustom && (
                      <button
                        type="button"
                        id="btn-delete-chapter"
                        data-testid="btn-delete-chapter"
                        onClick={() => handleOpenDeleteModal({ id: currentChapter.id, name: currentChapter.name, level: 'chapter' })}
                        className="min-h-[44px] px-2 text-[11px] font-bold text-[#B3261E] dark:text-[#F87171] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete chapter</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Chapter Title */}
                <h2
                  id="title-chapter-detail"
                  className="font-display font-bold text-2xl sm:text-[24px] text-[#241B1D] dark:text-white leading-tight"
                >
                  {currentChapter.name}
                </h2>

                {/* S1-5: Class info and Change control for student-added chapters when class headings are visible */}
                {currentChapter.isCustom && studyData?.subjectClasses && studyData.subjectClasses.length >= 2 && (
                  <div
                    id="chapter-class-control"
                    data-testid="chapter-class-control"
                    className="flex flex-wrap items-center gap-2 text-[12px] text-[#6B5A5C] dark:text-[#B09FA3]"
                  >
                    <span>
                      Class:{' '}
                      <strong className="text-[#241B1D] dark:text-[#F3EDEE]">
                        {currentChapter.className || 'None'}
                      </strong>
                    </span>
                    {!isChangingClass ? (
                      <button
                        type="button"
                        id="btn-change-chapter-class"
                        data-testid="btn-change-chapter-class"
                        onClick={() => {
                          setChangingClassId(currentChapter.classId || '');
                          setIsChangingClass(true);
                        }}
                        className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer inline-flex items-center"
                      >
                        Change
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <select
                          id="select-change-chapter-class"
                          data-testid="select-change-chapter-class"
                          value={changingClassId}
                          onChange={(e) => setChangingClassId(e.target.value)}
                          className="min-h-[44px] px-2.5 py-1 rounded-[8px] text-xs font-sans outline-none border border-[#E8DDE0] dark:border-[#4A353D] bg-white dark:bg-[#1E1719] text-[#241B1D] dark:text-white focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]"
                        >
                          <option value="">Choose class</option>
                          {studyData.subjectClasses.map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {cls.displayLabel || (cls.name?.toLowerCase().startsWith('class') ? cls.name : `Class ${cls.name}`)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          id="btn-save-chapter-class"
                          data-testid="btn-save-chapter-class"
                          onClick={handleSaveClassChange}
                          disabled={!changingClassId || isSubmittingClassChange}
                          className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#7B3F57] text-white text-[11px] font-bold hover:bg-[#683348] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          id="btn-cancel-chapter-class"
                          data-testid="btn-cancel-chapter-class"
                          onClick={() => {
                            setIsChangingClass(false);
                            setChangingClassId(currentChapter.classId || '');
                          }}
                          className="min-h-[44px] px-2 text-[11px] text-[#6B5A5C] dark:text-[#B09FA3] hover:underline cursor-pointer inline-flex items-center"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Chapter Status Card */}
                <div
                  id="status-card-chapter-detail"
                  data-testid="status-card-chapter-detail"
                  className="bg-[#F7F1F3] dark:bg-[#2A1E23] rounded-[10px] p-3.5 flex items-center justify-between"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-bold text-[#241B1D] dark:text-[#F3EDEE]">
                      Chapter status · {getStatusDisplay(currentChapter.status)}
                    </span>
                    {currentChapter.statusChangedAt ? (
                      <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                        {currentChapter.status === 'in_progress'
                          ? `In progress · last activity ${formatStatusDate(currentChapter.statusChangedAt)}`
                          : currentChapter.status === 'done'
                          ? `Done · marked on ${formatStatusDate(currentChapter.statusChangedAt)}`
                          : `Status: ${getStatusDisplay(currentChapter.status)}`}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      id="btn-edit-status-chapter"
                      data-testid="btn-edit-status-chapter"
                      onClick={() =>
                        handleOpenEditStatus({
                          id: currentChapter.id,
                          name: currentChapter.name,
                          level: 'chapter',
                          currentStatus: currentChapter.status,
                        })
                      }
                      className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer inline-flex items-center"
                    >
                      Edit status
                    </button>

                    <button
                      type="button"
                      id="btn-revise-on-chapter"
                      data-testid="btn-revise-on-chapter"
                      onClick={() => handleTabChange('revise', { chapter: currentChapter.id })}
                      className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer inline-flex items-center"
                    >
                      Revise on...
                    </button>

                    {!currentChapter.isCustom && currentChapter.catalogId !== null && (
                      <button
                        type="button"
                        id={`btn-archive-chapter-${currentChapter.id}`}
                        data-testid="btn-archive-chapter"
                        onClick={() => handleOpenArchiveModal({ id: currentChapter.id, name: currentChapter.name, level: 'chapter' })}
                        className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer inline-flex items-center"
                      >
                        Archive chapter
                      </button>
                    )}
                  </div>
                </div>

                {/* 4. Action Buttons per Rule 5 */}
                <div className="flex flex-col gap-1 pt-1">
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      id="btn-action-notes"
                      data-testid="btn-action-notes"
                      onClick={() => handleTabChange('notes', { chapter: currentChapter.id, node: currentChapter.id })}
                      title="Open chapter notes and study pack"
                      className="min-h-[44px] p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFE5EC] dark:hover:bg-[#432330] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Notes</span>
                    </button>

                    <button
                      type="button"
                      id="btn-action-study-pack"
                      data-testid="btn-action-study-pack"
                      onClick={() => handleTabChange('notes', { chapter: currentChapter.id })}
                      title="Open study pack"
                      className="min-h-[44px] p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFE5EC] dark:hover:bg-[#432330] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>Study pack</span>
                    </button>

                    <button
                      type="button"
                      id="btn-action-ask-ai"
                      data-testid="btn-action-ask-ai"
                      onClick={() => handleTabChange('chat', { chapter: currentChapter.id, node: currentChapter.id })}
                      title="Ask AI questions from your notes"
                      className="min-h-[44px] p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFE5EC] dark:hover:bg-[#432330] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>Ask AI</span>
                    </button>
                  </div>
                </div>

                {/* Mark Done Suggestion (235:2437) */}
                {showMarkDoneBanner && (
                  <div
                    id="card-mark-done-suggestion"
                    data-testid="card-mark-done-suggestion"
                    className="bg-[#D5F3D8] dark:bg-[#1B3522] border border-[#B6E6BC] dark:border-[#2C5237] rounded-[10px] p-3.5 flex items-center justify-between gap-3 animate-fadeIn"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <CheckCircle2 className="w-4 h-4 text-[#1B3820] dark:text-[#4ADE80] shrink-0" />
                      <span className="text-[12px] font-bold text-[#1B3820] dark:text-[#D1F2D6]">
                        All subtopics are done. Mark this chapter as Done?
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        id="btn-mark-done-confirm"
                        data-testid="btn-mark-done-confirm"
                        onClick={handleConfirmMarkChapterDone}
                        className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#7B3F57] text-white text-[11px] font-bold hover:bg-[#683348] transition-colors cursor-pointer inline-flex items-center justify-center"
                      >
                        Mark Done
                      </button>
                      <button
                        type="button"
                        id="btn-mark-done-later"
                        data-testid="btn-mark-done-later"
                        onClick={handleDismissMarkDoneSuggestion}
                        className="min-h-[44px] px-2 text-[11px] font-bold text-[#1B3820] dark:text-[#D1F2D6] hover:underline cursor-pointer inline-flex items-center"
                      >
                        Later
                      </button>
                    </div>
                  </div>
                )}

                {/* Subtopics Block */}
                <div className="flex flex-col gap-2.5 pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#241B1D] dark:text-white uppercase tracking-wider">
                        Subtopics
                      </span>
                      {currentChapter.subtopics && currentChapter.subtopics.length > 0 && (
                        <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                          {currentChapter.subtopics.filter((s) => s.status === 'done').length} of{' '}
                          {currentChapter.subtopics.length} subtopics done
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      id="btn-add-subtopic"
                      data-testid="btn-add-subtopic"
                      onClick={handleOpenAddSubtopic}
                      className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add subtopic</span>
                    </button>
                  </div>

                  {!currentChapter.subtopics || currentChapter.subtopics.length === 0 ? (
                    <div
                      id="empty-subtopics-state"
                      className="py-8 px-4 rounded-[10px] bg-[#F7F1F3] dark:bg-[#25181D] border border-dashed border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center gap-2.5 text-center"
                    >
                      <p className="text-[12px] text-[#6B5A5C] dark:text-[#B09FA3]">
                        No subtopics yet. Add your own to break this chapter down.
                      </p>
                      <button
                        type="button"
                        id="btn-add-first-subtopic"
                        onClick={handleOpenAddSubtopic}
                        className="min-h-[44px] px-4 py-2 rounded-[8px] border border-[#7B3F57] dark:border-[#D48B9D] text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors cursor-pointer inline-flex items-center justify-center"
                      >
                        Add subtopic
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {currentChapter.subtopics.map((sub) => {
                        const isExpanded = expandedSubtopicIds.has(sub.id);
                        return (
                          <div
                            key={sub.id}
                            id={`row-subtopic-${sub.id}`}
                            data-testid={`row-subtopic-${sub.id}`}
                            className="border border-[#E8DDE0] dark:border-[#3E2730] rounded-[10px] bg-white dark:bg-[#25181D] overflow-hidden transition-colors"
                          >
                            {/* Row Header */}
                            <div className="flex items-center justify-between gap-3 px-3 py-2 min-h-[44px]">
                              <button
                                type="button"
                                id={`btn-toggle-subtopic-${sub.id}`}
                                data-testid={`btn-toggle-subtopic-${sub.id}`}
                                aria-expanded={isExpanded}
                                aria-controls={`subtopic-content-${sub.id}`}
                                onClick={() => toggleSubtopic(sub.id)}
                                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#7B3F57] dark:focus:ring-[#D48B9D] rounded-[6px] py-1"
                              >
                                <span className="text-[#6B5A5C] dark:text-[#B09FA3] shrink-0">
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4" />
                                  )}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${getStatusChipStyle(sub.status)}`}
                                  data-testid={`subtopic-status-${sub.id}`}
                                >
                                  {getStatusDisplay(sub.status)}
                                </span>
                                <span className="text-[12px] font-medium text-[#241B1D] dark:text-[#E8DDE0] truncate">
                                  {sub.name}
                                </span>
                              </button>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  id={`btn-rename-subtopic-${sub.id}`}
                                  data-testid={`btn-rename-subtopic-${sub.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenRename({ id: sub.id, name: sub.name, level: 'subtopic' });
                                  }}
                                  className="min-h-[44px] min-w-[44px] px-2 flex items-center justify-center text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#7B3F57] rounded"
                                >
                                  Rename
                                </button>
                                <button
                                  type="button"
                                  id={`btn-delete-subtopic-${sub.id}`}
                                  data-testid={`btn-delete-subtopic-${sub.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenDeleteModal({ id: sub.id, name: sub.name, level: 'subtopic' });
                                  }}
                                  className="min-h-[44px] min-w-[44px] px-2 flex items-center justify-center text-[11px] font-bold text-[#B3261E] dark:text-[#F87171] hover:underline cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#B3261E] rounded"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>

                            {/* Expanded Content */}
                            {isExpanded && (
                              <div
                                id={`subtopic-content-${sub.id}`}
                                data-testid={`subtopic-content-${sub.id}`}
                                className="px-4 pb-4 pt-1 border-t border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-4 animate-fadeIn"
                              >
                                {/* 1. Status card "Subtopic status · <state>" with "Edit status" */}
                                <div
                                  id={`status-card-subtopic-${sub.id}`}
                                  data-testid="status-card-subtopic-detail"
                                  className="bg-[#F7F1F3] dark:bg-[#2A1E23] rounded-[10px] p-3.5 flex items-center justify-between"
                                >
                                  <div className="flex flex-col gap-0.5">
                                    <span className="text-[11px] font-bold text-[#241B1D] dark:text-[#F3EDEE]">
                                      Subtopic status · {getStatusDisplay(sub.status)}
                                    </span>
                                    {sub.statusChangedAt ? (
                                      <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                                        {sub.status === 'in_progress'
                                          ? `In progress · last activity ${formatStatusDate(sub.statusChangedAt)}`
                                          : sub.status === 'done'
                                          ? `Done · marked on ${formatStatusDate(sub.statusChangedAt)}`
                                          : `Status: ${getStatusDisplay(sub.status)}`}
                                      </span>
                                    ) : null}
                                  </div>

                                  <button
                                    type="button"
                                    id={`btn-edit-status-subtopic-${sub.id}`}
                                    data-testid="btn-edit-status-subtopic"
                                    onClick={() =>
                                      handleOpenEditStatus({
                                        id: sub.id,
                                        name: sub.name,
                                        level: 'subtopic',
                                        currentStatus: sub.status,
                                      })
                                    }
                                    className="min-h-[44px] px-2 text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer inline-flex items-center"
                                  >
                                    Edit status
                                  </button>
                                </div>

                                {/* 2. Action buttons: Notes / Study pack / Ask AI */}
                                <div className="flex flex-col gap-1 pt-1">
                                  <div className="grid grid-cols-3 gap-2.5">
                                    <button
                                      type="button"
                                      id={`btn-action-notes-${sub.id}`}
                                      data-testid={`btn-action-notes-${sub.id}`}
                                      onClick={() => handleTabChange('notes', { chapter: currentChapter.id, subtopic: sub.id, node: sub.id })}
                                      title="Open subtopic notes and study pack"
                                      className="min-h-[44px] p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFE5EC] dark:hover:bg-[#432330] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                    >
                                      <FileText className="w-3.5 h-3.5" />
                                      <span>Notes</span>
                                    </button>
                                    <button
                                      type="button"
                                      id={`btn-action-study-pack-${sub.id}`}
                                      data-testid={`btn-action-study-pack-${sub.id}`}
                                      onClick={() => handleTabChange('notes', { chapter: currentChapter.id, subtopic: sub.id, node: sub.id })}
                                      title="Open study pack"
                                      className="min-h-[44px] p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFE5EC] dark:hover:bg-[#432330] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                    >
                                      <Package className="w-3.5 h-3.5" />
                                      <span>Study pack</span>
                                    </button>
                                    <button
                                      type="button"
                                      id={`btn-action-ask-ai-${sub.id}`}
                                      data-testid={`btn-action-ask-ai-${sub.id}`}
                                      onClick={() => handleTabChange('chat', { chapter: currentChapter.id, subtopic: sub.id, node: sub.id })}
                                      title="Ask AI questions from your notes"
                                      className="min-h-[44px] p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFE5EC] dark:hover:bg-[#432330] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                    >
                                      <Bot className="w-3.5 h-3.5" />
                                      <span>Ask AI</span>
                                    </button>
                                  </div>
                                </div>

                                {/* Delete Subtopic Danger text button */}
                                <div className="pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                                  <button
                                    type="button"
                                    id={`btn-delete-subtopic-danger-${sub.id}`}
                                    data-testid="btn-delete-subtopic"
                                    onClick={() =>
                                      handleOpenDeleteModal({
                                        id: sub.id,
                                        name: sub.name,
                                        level: 'subtopic',
                                      })
                                    }
                                    className="min-h-[44px] px-2 text-[11px] font-bold text-[#B3261E] dark:text-[#F87171] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Delete subtopic</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>



                {/* Re-sync Card (#91:41500) */}
                <div
                  id="card-resync-syllabus"
                  className="mt-2 bg-[#D5F3D8] dark:bg-[#1B3522] border border-[#B6E6BC] dark:border-[#2C5237] rounded-[10px] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5"
                >
                  <p className="text-[11px] font-normal text-[#1B3820] dark:text-[#D1F2D6] leading-relaxed flex-1">
                    Re-sync restores missing template nodes without overwriting your edits.
                  </p>
                  <button
                    type="button"
                    id="btn-resync-syllabus"
                    onClick={handleResync}
                    disabled={isResyncing}
                    className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-[10px] bg-white dark:bg-[#25472E] border border-[#7B3F57] dark:border-[#4ADE80] text-[#7B3F57] dark:text-[#4ADE80] text-[12px] font-bold hover:bg-[#F9FAF9] dark:hover:bg-[#2F5838] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isResyncing ? 'animate-spin' : ''}`} />
                    <span>Re-sync from syllabus</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                Select a chapter from the list to view details.
              </div>
            )}
          </section>
        </div>

        {/* ======================================================== */}
        {/* MODALS                                                   */}
        {/* ======================================================== */}

        {/* 1. Add Subject Modal */}
        {showAddSubjectModal && (
          <AddSubjectModal
            examLabel={studyData?.activeExam?.label || studyData?.activeExam?.name || 'Exam'}
            classGrade={studyData?.activeExam?.classGrade || 'Not set'}
            name={newSubjectName}
            setName={setNewSubjectName}
            error={subjectError}
            archivedSuggestion={archivedSubSuggestion}
            onRestore={handleRestoreSubjectSuggestion}
            onSubmit={handleCreateSubject}
            onClose={() => setShowAddSubjectModal(false)}
            inputRef={addSubjectInputRef}
            isSubmitting={isSubmittingSubject}
          />
        )}

        {/* 2. Add Section Modal (229:2198) */}
        {showAddSectionModal && (
          <AddSectionModal
            parentSubjectName={selectedSubject?.name || 'Subject'}
            name={newSectionName}
            setName={setNewSectionName}
            error={sectionError}
            onSubmit={handleCreateSection}
            onClose={() => setShowAddSectionModal(false)}
            inputRef={addSectionInputRef}
            isSubmitting={isSubmittingSection}
          />
        )}

        {/* 3. Add Chapter Modal (235:41619) - Uses shared AddChapterForm and shared needsClassQuestion rule */}
        {showAddChapterModal && selectedSubject && (
          <div data-requires-class={requiresClassQuestion ? 'true' : 'false'}>
            <AddChapterForm
              mode="modal"
              parentSubjectName={selectedSubject.name}
              selectedSubjectId={selectedSubject.id}
              getClassesForSubject={(_id) => subjectClasses}
              isSubmitting={isSubmittingChapter}
              externalError={chapterError}
              archivedSuggestion={archivedChapSuggestion}
              onRestore={handleRestoreChapterSuggestion}
              onClose={() => setShowAddChapterModal(false)}
              onSubmit={handleCreateChapter}
            />
          </div>
        )}

        {/* 4. Add Subtopic Modal (235:40958) */}
        {showAddSubtopicModal && currentChapter && (
          <AddSubtopicModal
            parentChapterName={currentChapter.name}
            name={newSubtopicName}
            setName={setNewSubtopicName}
            error={subtopicError}
            onSubmit={handleCreateSubtopic}
            onClose={() => setShowAddSubtopicModal(false)}
            inputRef={addSubtopicInputRef}
            isSubmitting={isSubmittingSubtopic}
          />
        )}

        {/* 5. Edit Status Modal (235:2164) */}
        {showEditStatusModal && statusNode && (
          <EditStatusModal
            title={`Edit status for ${statusNode.name}`}
            currentStatus={statusNode.currentStatus}
            onSave={handleSaveStatus}
            onClose={() => {
              setShowEditStatusModal(false);
              setStatusNode(null);
            }}
            isSaving={isSubmittingStatus}
            error={statusModalError}
          />
        )}

        {/* 6. Rename Modal (#91:44213) */}
        {showRenameModal && renamingItem && (
          <RenameModal
            itemLevel={renamingItem.level}
            itemName={renamingItem.name}
            newName={newRenameName}
            setNewName={setNewRenameName}
            error={renameError}
            archivedSuggestion={archivedRenameSuggestion}
            onRestore={handleRestoreRenameSuggestion}
            onSubmit={handleRename}
            onClose={() => setShowRenameModal(false)}
            inputRef={renameInputRef}
            isSubmitting={isSubmittingRename}
          />
        )}

        {/* 7. Delete Confirmation Modal (#91:44265 / 235:1851 / 235:1924 / 235:1997) */}
        {showDeleteModal && deletingItem && (
          <DeleteConfirmationModal
            item={deletingItem}
            onClose={() => {
              setShowDeleteModal(false);
              setDeletingItem(null);
            }}
            onConfirm={handleConfirmDelete}
            isDeleting={isDeletingNode}
          />
        )}

        {/* 8. Archive Confirmation Modal (235:44713 / 235:44786) */}
        {showArchiveModal && archivingItem && (
          <ArchiveConfirmationModal
            item={archivingItem}
            onClose={() => {
              setShowArchiveModal(false);
              setArchivingItem(null);
            }}
            onConfirm={handleConfirmArchive}
            isSubmitting={isSubmittingArchive}
          />
        )}

        {/* 9. Restore Confirmation Modal (235:45447) */}
        {showRestoreModal && restoringItem && (
          <RestoreConfirmationModal
            item={restoringItem}
            onClose={() => {
              setShowRestoreModal(false);
              setRestoringItem(null);
              setRestoreError(null);
            }}
            onConfirm={handleConfirmRestore}
            isSubmitting={isSubmittingRestore}
            error={restoreError}
          />
        )}
      </div>
    </AppShell>
  );
};

// ==========================================
// MODAL COMPONENTS
// ==========================================

// 1. Add Subject Modal (#91:43929)
interface AddSubjectModalProps {
  examLabel: string;
  classGrade: string;
  name: string;
  setName: (v: string) => void;
  error: string | null;
  archivedSuggestion: { id: string; name: string } | null;
  onRestore: (id: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement>;
  isSubmitting: boolean;
}

const AddSubjectModal: React.FC<AddSubjectModalProps> = ({
  examLabel,
  classGrade,
  name,
  setName,
  error,
  archivedSuggestion,
  onRestore,
  onSubmit,
  onClose,
  inputRef,
  isSubmitting,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-add-subject-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        id="modal-add-subject"
        className="w-full max-w-[560px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A353D] rounded-[16px] p-6 shadow-[0px_12px_32px_0px_rgba(36,27,29,0.18)] flex flex-col gap-4 animate-scaleUp"
      >
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-1">
            <h2
              id="modal-add-subject-title"
              className="font-display font-bold text-2xl text-[#241B1D] dark:text-white"
            >
              Add subject
            </h2>
            <p className="font-sans text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
              Choose the parent and level, then enter a name.
            </p>
          </div>
          <button
            type="button"
            id="btn-close-add-subject"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#F7F1F3] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Exam
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none">
              {examLabel}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Class
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none">
              {classGrade}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="input-subject-name" className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Subject name
            </label>
            <input
              id="input-subject-name"
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter name"
              className={`w-full px-3.5 py-2.5 rounded-[10px] text-xs font-sans outline-none transition-colors dark:bg-[#1E1719] dark:text-white ${
                error
                  ? 'border border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                  : 'border border-[#E8DDE0] dark:border-[#4A353D] focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]'
              }`}
            />
            {error && (
              <div className="flex items-center justify-between text-[10px] font-bold text-[#B3261E] mt-0.5">
                <span>{error}</span>
                {archivedSuggestion && (
                  <button
                    type="button"
                    onClick={() => onRestore(archivedSuggestion.id)}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center underline hover:opacity-80 cursor-pointer ml-2 p-1"
                  >
                    Restore
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              id="btn-cancel-add-subject"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-add-subject"
              disabled={isSubmitting || !name.trim()}
              className="w-[180px] h-11 rounded-[10px] bg-[#7B3F57] text-white text-sm font-bold hover:bg-[#683348] transition-colors disabled:opacity-50 flex items-center justify-center cursor-pointer"
            >
              {isSubmitting ? (
                <div className="flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Adding subject...</span>
                </div>
              ) : (
                'Add subject'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 2. Add Section Modal (229:2198)
interface AddSectionModalProps {
  parentSubjectName: string;
  name: string;
  setName: (v: string) => void;
  error: string | null;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement>;
  isSubmitting: boolean;
}

const AddSectionModal: React.FC<AddSectionModalProps> = ({
  parentSubjectName,
  name,
  setName,
  error,
  onSubmit,
  onClose,
  inputRef,
  isSubmitting,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-add-section-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        id="modal-add-section"
        data-testid="modal-add-section"
        className="w-full max-w-[560px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A353D] rounded-[16px] p-6 shadow-[0px_12px_32px_0px_rgba(36,27,29,0.18)] flex flex-col gap-4 animate-scaleUp"
      >
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-1">
            <h2
              id="modal-add-section-title"
              className="font-display font-bold text-2xl text-[#241B1D] dark:text-white"
            >
              Add section
            </h2>
            <p className="font-sans text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
              Choose the parent and level, then enter a name.
            </p>
          </div>
          <button
            type="button"
            id="btn-close-add-section"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#F7F1F3] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Parent subject
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none truncate">
              {parentSubjectName}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Level
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none">
              Section
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="input-section-name" className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Section name
            </label>
            <input
              id="input-section-name"
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter section name"
              className={`w-full px-3.5 py-2.5 rounded-[10px] text-xs font-sans outline-none transition-colors dark:bg-[#1E1719] dark:text-white ${
                error
                  ? 'border border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                  : 'border border-[#E8DDE0] dark:border-[#4A353D] focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]'
              }`}
            />
            {error && (
              <span id="error-section-name" className="text-[10px] font-bold text-[#B3261E] mt-0.5">
                {error}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              id="btn-cancel-add-section"
              data-testid="btn-cancel-add-section"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-add-section"
              data-testid="btn-submit-add-section"
              disabled={isSubmitting || !name.trim()}
              className="w-[180px] h-11 rounded-[10px] bg-[#7B3F57] text-white text-sm font-bold hover:bg-[#683348] transition-colors disabled:opacity-50 flex items-center justify-center cursor-pointer"
            >
              {isSubmitting ? (
                <div className="flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Adding section...</span>
                </div>
              ) : (
                'Add section'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};



// 4. Add Subtopic Modal (235:40958)
interface AddSubtopicModalProps {
  parentChapterName: string;
  name: string;
  setName: (v: string) => void;
  error: string | null;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement>;
  isSubmitting: boolean;
}

const AddSubtopicModal: React.FC<AddSubtopicModalProps> = ({
  parentChapterName,
  name,
  setName,
  error,
  onSubmit,
  onClose,
  inputRef,
  isSubmitting,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-add-subtopic-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        id="modal-add-subtopic"
        data-testid="modal-add-subtopic"
        className="w-full max-w-[560px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A353D] rounded-[16px] p-6 shadow-[0px_12px_32px_0px_rgba(36,27,29,0.18)] flex flex-col gap-4 animate-scaleUp"
      >
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-1">
            <h2
              id="modal-add-subtopic-title"
              className="font-display font-bold text-2xl text-[#241B1D] dark:text-white"
            >
              Add subtopic
            </h2>
            <p className="font-sans text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
              Choose the parent and level, then enter a name.
            </p>
          </div>
          <button
            type="button"
            id="btn-close-add-subtopic"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#F7F1F3] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Parent chapter
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none truncate">
              {parentChapterName}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Level
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none">
              Subtopic
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="input-subtopic-name" className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Subtopic name
            </label>
            <input
              id="input-subtopic-name"
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter subtopic name"
              className={`w-full px-3.5 py-2.5 rounded-[10px] text-xs font-sans outline-none transition-colors dark:bg-[#1E1719] dark:text-white ${
                error
                  ? 'border border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                  : 'border border-[#E8DDE0] dark:border-[#4A353D] focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]'
              }`}
            />
            {error && (
              <span id="error-subtopic-name" className="text-[10px] font-bold text-[#B3261E] mt-0.5">
                {error}
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              id="btn-cancel-add-subtopic"
              data-testid="btn-cancel-add-subtopic"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-add-subtopic"
              data-testid="btn-submit-add-subtopic"
              disabled={isSubmitting || !name.trim()}
              className="w-[180px] h-11 rounded-[10px] bg-[#7B3F57] text-white text-sm font-bold hover:bg-[#683348] transition-colors disabled:opacity-50 flex items-center justify-center cursor-pointer"
            >
              {isSubmitting ? (
                <div className="flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Adding subtopic...</span>
                </div>
              ) : (
                'Add subtopic'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 5. Edit Status Modal (235:2164)
interface EditStatusModalProps {
  title: string;
  currentStatus: string;
  onSave: (status: string) => Promise<void>;
  onClose: () => void;
  isSaving: boolean;
  error: string | null;
}

const EditStatusModal: React.FC<EditStatusModalProps> = ({
  title,
  currentStatus,
  onSave,
  onClose,
  isSaving,
  error,
}) => {
  const [selectedStatus, setSelectedStatus] = useState<string>(() => {
    if (currentStatus === 'in_progress' || currentStatus === 'done') return currentStatus;
    return 'untouched';
  });

  const options = [
    {
      value: 'untouched',
      label: 'Not started',
      desc: "You haven't begun this yet.",
    },
    {
      value: 'in_progress',
      label: 'In progress',
      desc: "You're currently studying or practicing this.",
    },
    {
      value: 'done',
      label: 'Done',
      desc: "You've completed this.",
    },
  ];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSaving]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-edit-status-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div
        id="modal-edit-status"
        data-testid="modal-edit-status"
        className="w-full max-w-[560px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A353D] rounded-[16px] p-6 shadow-[0px_12px_32px_0px_rgba(36,27,29,0.18)] flex flex-col gap-4 animate-scaleUp"
      >
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-1">
            <h2
              id="modal-edit-status-title"
              className="font-display font-bold text-2xl text-[#241B1D] dark:text-white"
            >
              {title || 'Edit status'}
            </h2>
            <p className="font-sans text-[13px] text-[#6B5A5C] dark:text-[#C9B7B9]">
              Choose where you are.
            </p>
          </div>
          <button
            type="button"
            id="btn-close-edit-status"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#F7F1F3] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-[10px] bg-[#FDE8E6] border border-[#B3261E] text-[11px] font-bold text-[#B3261E] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          {options.map((opt) => {
            const isSelected = selectedStatus === opt.value;
            return (
              <label
                key={opt.value}
                id={`status-option-${opt.value}`}
                data-testid={`status-option-${opt.value}`}
                className={`p-3.5 rounded-[12px] border transition-colors cursor-pointer flex items-center gap-3 ${
                  isSelected
                    ? 'bg-[#FFF0F4] dark:bg-[#321B24] border-[#7B3F57] dark:border-[#D48B9D]'
                    : 'bg-white dark:bg-[#25181D] border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#FAF4F6] dark:hover:bg-[#2E1F25]'
                }`}
              >
                <input
                  type="radio"
                  name="node_status"
                  value={opt.value}
                  checked={isSelected}
                  onChange={() => setSelectedStatus(opt.value)}
                  className="w-4 h-4 text-[#7B3F57] accent-[#7B3F57] cursor-pointer"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="text-[13px] font-bold text-[#241B1D] dark:text-white">
                    {opt.label}
                  </span>
                  <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                    {opt.desc}
                  </span>
                </div>
              </label>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            id="btn-cancel-status"
            data-testid="btn-cancel-status"
            onClick={onClose}
            disabled={isSaving}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            id="btn-submit-save-status"
            data-testid="btn-submit-save-status"
            onClick={() => onSave(selectedStatus)}
            disabled={isSaving}
            className="w-[160px] h-11 rounded-[10px] bg-[#7B3F57] text-white text-sm font-bold hover:bg-[#683348] transition-colors disabled:opacity-50 flex items-center justify-center cursor-pointer"
          >
            {isSaving ? (
              <div className="flex items-center gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </div>
            ) : (
              'Save status'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

// 6. Rename Modal (#91:44213)
interface RenameModalProps {
  itemLevel: 'chapter' | 'subject' | 'section' | 'subtopic';
  itemName: string;
  newName: string;
  setNewName: (v: string) => void;
  error: string | null;
  archivedSuggestion?: { id: string; name: string } | null;
  onRestore?: (id: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement>;
  isSubmitting: boolean;
}

const RenameModal: React.FC<RenameModalProps> = ({
  itemLevel,
  itemName,
  newName,
  setNewName,
  error,
  archivedSuggestion,
  onRestore,
  onSubmit,
  onClose,
  inputRef,
  isSubmitting,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-rename-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        id="modal-rename"
        className="w-full max-w-[560px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A353D] rounded-[16px] p-6 shadow-[0px_12px_32px_0px_rgba(36,27,29,0.18)] flex flex-col gap-4 animate-scaleUp"
      >
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-1">
            <h2
              id="modal-rename-title"
              className="font-display font-bold text-2xl text-[#241B1D] dark:text-white"
            >
              Rename
            </h2>
            <p className="font-sans text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
              Update the name without changing its place in the hierarchy.
            </p>
          </div>
          <button
            type="button"
            id="btn-close-rename"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#F7F1F3] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Item to rename ({itemLevel})
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none truncate">
              {itemName}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="input-rename-name" className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              New name
            </label>
            <input
              id="input-rename-name"
              ref={inputRef}
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Enter name"
              className={`w-full px-3.5 py-2.5 rounded-[10px] text-xs font-sans outline-none transition-colors dark:bg-[#1E1719] dark:text-white ${
                error
                  ? 'border border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                  : 'border border-[#E8DDE0] dark:border-[#4A353D] focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]'
              }`}
            />
            {error && (
              <div className="flex items-center justify-between text-[10px] font-bold text-[#B3261E] mt-0.5">
                <span id="error-rename-name">{error}</span>
                {archivedSuggestion && onRestore && (
                  <button
                    type="button"
                    onClick={() => onRestore(archivedSuggestion.id)}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center underline hover:opacity-80 cursor-pointer ml-2 p-1"
                  >
                    Restore
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              id="btn-cancel-rename"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-rename"
              disabled={isSubmitting || !newName.trim()}
              className="w-[180px] h-11 rounded-[10px] bg-[#7B3F57] text-white text-sm font-bold hover:bg-[#683348] transition-colors disabled:opacity-50 flex items-center justify-center cursor-pointer"
            >
              {isSubmitting ? (
                <div className="flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Renaming...</span>
                </div>
              ) : (
                'Rename'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 8. Archive Confirmation Modal (235:44713 / 235:44786)
function ArchiveConfirmationModal({
  item,
  onClose,
  onConfirm,
  isSubmitting,
}: {
  item: { id: string; name: string; level: 'chapter' | 'subject' } | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  isSubmitting: boolean;
}) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cancelBtnRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!item) return null;

  const isChapter = item.level === 'chapter';

  return (
    <div
      id="modal-archive-confirmation"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-modal-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        ref={modalRef}
        className="w-full max-w-[560px] bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-6 shadow-[0px_9px_24px_0px_rgba(36,27,29,0.18)] relative flex flex-col gap-3.5 animate-scaleUp"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="absolute top-3 right-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 text-[#6B5A5C] dark:text-[#B09FA3] hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-7 h-7 flex items-center justify-center">
          <Archive className="w-5 h-5 text-[#7B3F57] dark:text-[#D48B9D]" />
        </div>

        <h2
          id="archive-modal-title"
          className="font-display font-bold text-xl sm:text-[22px] text-[#241B1D] dark:text-white leading-snug"
        >
          Archive “{item.name}”?
        </h2>

        <p className="font-sans text-[13px] text-[#6B5A5C] dark:text-[#B09FA3] leading-relaxed">
          {isChapter
            ? 'This hides the chapter from your list and from your totals. Your progress is kept and you can restore it any time.'
            : 'This hides the subject and all its chapters from your list and from your totals. Your progress is kept and you can restore it any time.'}
        </p>

        <div className="bg-[#F7F1F3] dark:bg-[#2A1E23] rounded-[8px] p-3 text-[11px] font-bold text-[#6B5A5C] dark:text-[#B09FA3]">
          Notes and saved study material are not deleted.
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            ref={cancelBtnRef}
            type="button"
            id="btn-cancel-archive"
            onClick={onClose}
            disabled={isSubmitting}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#D48B9D] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            id="btn-confirm-archive"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] bg-[#7B3F57] hover:bg-[#683348] text-white text-xs font-bold transition-colors gap-2 cursor-pointer disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Archiving...</span>
              </>
            ) : (
              <span>Archive {isChapter ? 'chapter' : 'subject'}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// 9. Restore Confirmation Modal (235:45447)
function RestoreConfirmationModal({
  item,
  onClose,
  onConfirm,
  isSubmitting,
  error,
}: {
  item: { id: string; name: string; level: 'chapter' | 'subject'; prevStatus?: string } | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  isSubmitting: boolean;
  error?: string | null;
}) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cancelBtnRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!item) return null;

  const isChapter = item.level === 'chapter';
  const prevDisplay = getStatusDisplay(item.prevStatus || 'untouched');

  return (
    <div
      id="modal-restore-confirmation"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-modal-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        ref={modalRef}
        className="w-full max-w-[560px] bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-6 shadow-[0px_9px_24px_0px_rgba(36,27,29,0.18)] relative flex flex-col gap-3.5 animate-scaleUp"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="absolute top-3 right-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 text-[#6B5A5C] dark:text-[#B09FA3] hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-7 h-7 flex items-center justify-center">
          <Archive className="w-5 h-5 text-[#7B3F57] dark:text-[#D48B9D]" />
        </div>

        <h2
          id="restore-modal-title"
          className="font-display font-bold text-xl sm:text-[22px] text-[#241B1D] dark:text-white leading-snug"
        >
          Restore “{item.name}”?
        </h2>

        {error && (
          <div
            id="restore-error-banner"
            className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[#FDE8E6] dark:bg-[#3D1414] border border-[#B3261E] dark:border-[#991B1B] text-[#B3261E] dark:text-[#FCA5A5] text-xs font-semibold"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <p className="font-sans text-[13px] text-[#6B5A5C] dark:text-[#B09FA3] leading-relaxed">
          {isChapter
            ? `This chapter returns to your list with its previous status (${prevDisplay}).`
            : 'This subject returns to your list with all its chapters and previous progress.'}
        </p>

        <div className="bg-[#F7F1F3] dark:bg-[#2A1E23] rounded-[8px] p-3 text-[11px] font-bold text-[#6B5A5C] dark:text-[#B09FA3]">
          Notes and saved study material are not deleted.
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            ref={cancelBtnRef}
            type="button"
            id="btn-cancel-restore"
            onClick={onClose}
            disabled={isSubmitting}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#D48B9D] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            id="btn-confirm-restore"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] bg-[#7B3F57] hover:bg-[#683348] text-white text-xs font-bold transition-colors gap-2 cursor-pointer disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Restoring...</span>
              </>
            ) : (
              <span>Restore {isChapter ? 'chapter' : 'subject'}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default SubjectsPage;

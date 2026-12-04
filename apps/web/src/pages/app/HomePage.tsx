import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Flame,
  BookOpen,
  PlusCircle,
  Moon,
  Sun,
  BellRing,
  RotateCcw,
  CheckCircle2,
  ArrowRightCircle,
  Circle,
  Brain,
  Atom,
  FlaskConical,
  Calculator,
  HeartPulse,
  Landmark,
  CalendarRange,
  Lock,
  CloudSun,
  Library,
  X,
  Plus,
  Archive,
  FolderPlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.js';
import { api } from '../../lib/api.js';
import { computeTodaysLoopStatuses, LoopStepResult } from '../../lib/todaysLoop.js';
import { normalizeItemName, areNamesEqual, findDuplicateName, groupChaptersByClass, getSubjectClasses, needsClassQuestion, formatClassLabel } from '@smaran/shared';
import { DeleteConfirmationModal, DeleteItemInfo } from '../../components/syllabus/DeleteConfirmationModal.js';
import { AddChapterForm } from '../../components/syllabus/AddChapterForm.js';
import { ProfileCompletionCard } from '../../components/profile/ProfileCompletionCard.js';
import { UserAvatar } from '../../components/profile/UserAvatar.js';
import { useActiveExam } from '../../lib/examScopeStore.js';

interface SubjectTile {
  id: string;
  name: string;
  totalChapters: number;
  completedChapters: number;
  progressPercent: number;
  color: string;
  isCustom?: boolean;
  catalogId?: string | null;
}

// 10-segment horizontal progress bar matching Figma Track #88:11029 / #88:11079
const TenSegmentBar: React.FC<{ percent: number; colorClass?: string }> = ({
  percent,
  colorClass = 'bg-[#7B3F57] dark:bg-[#FFB7C5]',
}) => {
  const filledCount = Math.min(10, Math.max(0, Math.round((percent / 100) * 10)));
  return (
    <div className="flex items-center gap-[3px] w-full h-[4px]">
      {Array.from({ length: 10 }).map((_, idx) => (
        <div
          key={idx}
          className={`h-full flex-1 rounded-full transition-all duration-300 ${
            idx < filledCount ? colorClass : 'bg-[#E8DDE0] dark:bg-[#4A383C]'
          }`}
        />
      ))}
    </div>
  );
};

// 70x70 Circular SVG progress ring matching Figma #88:11042
const ProgressRing: React.FC<{ percent: number }> = ({ percent }) => {
  const radius = 27;
  const circumference = 2 * Math.PI * radius;
  const clampedPercent = Math.min(100, Math.max(0, percent));
  const strokeDashoffset = circumference - (clampedPercent / 100) * circumference;

  return (
    <div id="syllabus-progress-ring" className="relative w-[70px] h-[70px] flex items-center justify-center shrink-0">
      <svg
        width="70"
        height="70"
        className="w-[70px] h-[70px] shrink-0"
        style={{ width: '70px', height: '70px', minWidth: '70px', minHeight: '70px' }}
        viewBox="0 0 70 70"
      >
        <circle
          cx="35"
          cy="35"
          r={radius}
          stroke="#E8DDE0"
          strokeWidth="8"
          fill="none"
          className="dark:stroke-[#4A383C]"
        />
        <circle
          cx="35"
          cy="35"
          r={radius}
          stroke="#7B3F57"
          strokeWidth="8"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          style={{ transformOrigin: '35px 35px', transform: 'rotate(-90deg)' }}
          className="dark:stroke-[#FFB7C5] transition-all duration-500"
        />
        <text
          x="35"
          y="36"
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-[#241B1D] dark:fill-white font-sans font-bold text-sm select-none"
        >
          {percent}%
        </text>
      </svg>
    </div>
  );
};

// ==========================================
// 1. New-Student Empty Home State (#88:11445)
// ==========================================
const NewStudentEmptyHome: React.FC<{ studentName: string; examType?: string | null }> = ({ studentName, examType }) => {
  const navigate = useNavigate();
  return (
    <div id="home-empty-state" className="max-w-6xl mx-auto px-4 sm:px-8 py-8 flex flex-col gap-7 animate-fadeIn">
      {/* 1. Welcome (#88:11495) */}
      <section className="flex flex-col gap-2 max-w-3xl">
        <h2 className="font-display font-bold text-3xl sm:text-4xl text-[#241B1D] dark:text-white leading-tight">
          Welcome to your study loop, {studentName}
        </h2>
        <p className="font-sans text-sm sm:text-base text-[#6B5A5C] dark:text-[#C9B7B9] leading-relaxed">
          {examType
            ? 'Add a subject to begin. Smaran will help you move through Plan → Study → Revise → Quiz, one calm step at a time.'
            : 'You have not set up your study track yet. Choose your class and exam to load your syllabus and start your study loop.'}
        </p>
      </section>

      {/* 2. Orientation (4 loop cards #88:11498) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1: Plan */}
        <div className="p-[18px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col justify-between gap-3 min-h-[168px]">
          <CalendarRange className="w-[22px] h-[22px] text-[#7B3F57] dark:text-[#FFB7C5]" />
          <div className="flex flex-col gap-1">
            <h3 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">Plan</h3>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#C9B7B9] leading-[1.45]">
              Choose what matters today
            </p>
          </div>
        </div>

        {/* Card 2: Study */}
        <div className="p-[18px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col justify-between gap-3 min-h-[168px]">
          <BookOpen className="w-[22px] h-[22px] text-[#7B3F57] dark:text-[#FFB7C5]" />
          <div className="flex flex-col gap-1">
            <h3 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">Study</h3>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#C9B7B9] leading-[1.45]">
              Work through your own material
            </p>
          </div>
        </div>

        {/* Card 3: Revise (highlighted card #88:11507) */}
        <div className="p-[18px] rounded-2xl bg-[#FFF0F4] dark:bg-[#3D2930] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col justify-between gap-3 min-h-[168px]">
          <RotateCcw className="w-[22px] h-[22px] text-[#7B3F57] dark:text-[#FFB7C5]" />
          <div className="flex flex-col gap-1">
            <h3 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">Revise</h3>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#C9B7B9] leading-[1.45]">
              Return before memory fades
            </p>
          </div>
        </div>

        {/* Card 4: Quiz */}
        <div className="p-[18px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col justify-between gap-3 min-h-[168px]">
          <CheckCircle2 className="w-[22px] h-[22px] text-[#7B3F57] dark:text-[#FFB7C5]" />
          <div className="flex flex-col gap-1">
            <h3 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">Quiz</h3>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#C9B7B9] leading-[1.45]">
              Check what you can recall
            </p>
          </div>
        </div>
      </section>

      {/* 3. Getting Started Banner (#88:11515) */}
      <section className="p-7 rounded-[24px] bg-[#F2C7C7] dark:bg-[#4D313A] flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-sm">
        <div className="flex flex-col gap-1.5 max-w-xl">
          <h3 className="font-display font-bold text-2xl text-[#241B1D] dark:text-white">
            {examType ? 'Start with the subject on your desk today' : 'Choose your exam to set up your syllabus'}
          </h3>
          <p className="font-sans text-[13px] text-[#6B5A5C] dark:text-[#E8DDE0]">
            {examType
              ? 'No progress or statistics appear until there is real study activity.'
              : 'Select your class and exam path to access your verified syllabus and begin.'}
          </p>
        </div>
        {examType ? (
          <button
            type="button"
            disabled
            id="btn-add-first-subject"
            title="Subject management"
            className="h-11 px-5 rounded-[10px] font-sans font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] opacity-80 cursor-not-allowed shrink-0 flex items-center justify-center shadow-sm"
          >
            Add your first subject
          </button>
        ) : (
          <button
            type="button"
            id="btn-choose-exam-home"
            data-testid="btn-choose-exam-home"
            onClick={() => navigate('/onboarding')}
            className="h-11 px-5 rounded-[10px] font-sans font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 shrink-0 flex items-center justify-center shadow-sm cursor-pointer"
          >
            Choose exam
          </button>
        )}
      </section>

      {/* 4. What comes next (#88:11521) */}
      <section className="flex flex-col gap-3">
        <h3 className="font-display font-bold text-[21px] text-[#241B1D] dark:text-white">
          What comes next
        </h3>
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="flex items-center gap-4">
            {/* Medal 1 */}
            <div className="flex flex-col items-center gap-2">
              <div className="w-[76px] h-[76px] rounded-full bg-[#EEE8EA] dark:bg-[#3D2930] flex items-center justify-center text-[#6B5A5C] dark:text-[#C9B7B9]">
                <Lock className="w-8 h-8" />
              </div>
              <span className="font-sans font-bold text-xs text-[#241B1D] dark:text-white">Locked</span>
            </div>
            {/* Medal 2 */}
            <div className="flex flex-col items-center gap-2">
              <div className="w-[76px] h-[76px] rounded-full bg-[#EEE8EA] dark:bg-[#3D2930] flex items-center justify-center text-[#6B5A5C] dark:text-[#C9B7B9]">
                <Lock className="w-8 h-8" />
              </div>
              <span className="font-sans font-bold text-xs text-[#241B1D] dark:text-white">Locked</span>
            </div>
          </div>
          <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#C9B7B9] max-w-sm leading-relaxed sm:ml-4">
            Medals unlock after real study sessions. They are encouragement, not the goal.
          </p>
        </div>
      </section>
    </div>
  );
};

// ==========================================
// 2. Loading Skeleton State (#88:11536)
// ==========================================
const HomeLoadingSkeleton: React.FC = () => {
  return (
    <div id="home-loading-skeleton" className="max-w-6xl mx-auto px-4 sm:px-8 py-8 flex flex-col gap-6 animate-pulse">
      {/* 1. Loading heading (#88:11586) */}
      <div className="flex flex-col gap-2.5">
        <div className="w-[340px] max-w-full h-[34px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
        <div className="w-[470px] max-w-full h-[15px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
      </div>

      {/* 2. Banner skeleton (#88:11589) */}
      <div className="h-[78px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] p-[18px] flex items-center gap-3.5">
        <div className="w-[42px] h-[42px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930] shrink-0" />
        <div className="flex flex-col gap-2 flex-1">
          <div className="w-[430px] max-w-full h-[14px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
          <div className="w-[620px] max-w-full h-[11px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
        </div>
      </div>

      {/* 3. Card row skeleton (4 cards #88:11594) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-[160px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] p-[18px] flex flex-col justify-between"
          >
            <div className="w-[120px] h-[12px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
            <div className="w-[90px] h-[28px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
            <div className="w-full h-[34px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
          </div>
        ))}
      </div>

      {/* 4. Section title skeleton (#88:11611) */}
      <div className="w-[180px] h-[24px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />

      {/* 5. Subject skeletons (4 cards #88:11612) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-[170px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] p-[18px] flex flex-col justify-between"
          >
            <div className="w-[150px] h-[22px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
            <div className="w-full h-[9px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
            <div className="w-[110px] h-[12px] rounded-lg bg-[#E8E1E3] dark:bg-[#3D2930]" />
          </div>
        ))}
      </div>

      {/* 6. Lower skeletons (2 cards #88:11629) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="h-[190px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C]" />
        <div className="h-[190px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C]" />
      </div>

      {/* 7. Bottom text (#88:11632) */}
      <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
        Loading your dashboard…
      </p>
    </div>
  );
};

// ==========================================
// 3. Error State with Retry (#88:11634)
// ==========================================
const HomeErrorState: React.FC<{
  studentName?: string;
  examType?: string;
  daysRemaining?: number;
  onRetry: () => void;
}> = ({ studentName = '', examType: _examType = '', daysRemaining = 0, onRetry }) => {
  return (
    <div id="home-error-state" className="max-w-6xl mx-auto px-4 sm:px-8 py-8 flex flex-col gap-6 animate-fadeIn">
      {/* 1. Greeting (#88:11684) */}
      <div className="flex flex-col gap-2">
        <h2 className="font-display font-bold text-3xl sm:text-4xl text-[#241B1D] dark:text-white leading-tight">
          Good evening, {studentName}
        </h2>
        <p className="font-sans text-sm text-[#6B5A5C] dark:text-[#C9B7B9]">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
          {daysRemaining > 0 ? ` · ${daysRemaining} days to your exam (date you set)` : ''}
        </p>
      </div>

      {/* 2. Kind dashboard error (#88:11687) */}
      <section className="p-[22px] rounded-2xl bg-[#FBE9E7] dark:bg-[#3D1E1E] border border-[#E4A39E] dark:border-[#7A2E2E] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-[10px] bg-white dark:bg-[#241B1D] flex items-center justify-center text-[#B3261E] dark:text-[#FFB4AB] shrink-0 shadow-xs">
            <CloudSun className="w-5 h-5" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-sans font-bold text-[15px] text-[#241B1D] dark:text-white">
              Your dashboard needs another moment
            </h3>
            <p className="font-sans text-xs text-[#6B5A5C] dark:text-[#E8DDE0] leading-[1.45]">
              We could not bring in your study overview just now. Your subjects and progress are safe.
            </p>
          </div>
        </div>
        <button
          type="button"
          id="btn-error-retry"
          data-testid="btn-error-retry"
          onClick={onRetry}
          className="w-[110px] h-11 rounded-[10px] bg-[#B3261E] dark:bg-[#FFB4AB] text-white dark:text-[#690005] font-sans font-bold text-sm shrink-0 flex items-center justify-center shadow-xs hover:opacity-95 transition-all"
        >
          Retry
        </button>
      </section>

      {/* 3. Preserved dashboard structure (#88:11696) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Today's loop placeholder (#88:11697) */}
        <div className="h-[240px] p-[18px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
          <div className="flex flex-col gap-2">
            <RotateCcw className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            <h3 className="font-display font-bold text-[22px] text-[#241B1D] dark:text-white">
              Today’s loop
            </h3>
          </div>
          <p className="font-sans text-sm text-[#6B5A5C] dark:text-[#C9B7B9]">
            Your next step will appear here after the dashboard reconnects.
          </p>
        </div>

        {/* Subjects placeholder (#88:11701) */}
        <div className="h-[240px] p-[18px] rounded-2xl bg-[#F7F1F3] dark:bg-[#2D2224] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
          <div className="flex flex-col gap-2">
            <Library className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            <h3 className="font-display font-bold text-[22px] text-[#241B1D] dark:text-white">
              My Subjects
            </h3>
          </div>
          <p className="font-sans text-sm text-[#6B5A5C] dark:text-[#C9B7B9]">
            Physics, Chemistry, and Mathematics will return here.
          </p>
        </div>
      </section>
    </div>
  );
};

// ==========================================
// 4. Main HomePage Component
// ==========================================
export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { activeExamId, examVersion, setActiveExam } = useActiveExam();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [dashboardData, setDashboardData] = useState<{
    mistakes_to_fix?: number;
    recall_due?: number;
    leaderboard_rank?: number | null;
    weekly_points?: number;
    greeting: {
      studentName: string;
      firstName?: string;
      lastName?: string;
      fullName?: string;
      examType: string;
      targetExamDate: string | null;
      daysRemaining: number;
    };
    user?: {
      id: string;
      email: string;
      firstName?: string;
      lastName?: string;
      fullName?: string;
    };
    signals: {
      streakDays: number;
      totalXp: number;
      level: number;
      totalChapters: number;
      completedChapters: number;
      syllabusCoveredPercent: number;
    };
    revisionReminder: {
      dueCount: number;
      topics: Array<{
        id: string;
        name: string;
        subject: string;
        class_name?: string;
        last_studied_date?: string;
      }>;
      dueToday?: any[];
      totalOverdueCount?: number;
      hasMoreOverdue?: boolean;
    };
    subjects: SubjectTile[];
    chapters?: Array<{ id: string; name: string; subject: string }>;
    focusSessions?: Array<{ subject: string; chapter: string; minutes: number; formattedDuration: string }>;
    focusSummary?: {
      period: string;
      rows: Array<{ subject: string; chapter: string; minutes: number; formattedDuration: string }>;
      totalRows: number;
      moreCount: number;
    };
    plannedTopics?: Array<{ id: string; name: string; subject: string; completed: boolean }>;
    newStudent: boolean;
    todaysLoop?: {
      currentStep: string;
      steps: LoopStepResult[];
    };
  } | null>(null);

  const [selectedMood, setSelectedMood] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<'timer' | 'plan' | 'streak' | null>(null);
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());

  // Subject Management States
  const [showManageModal, setShowManageModal] = useState(false);
  const [newCustomSubName, setNewCustomSubName] = useState('');
  const [customSubError, setCustomSubError] = useState<string | null>(null);
  const [archivedSubSuggestion, setArchivedSubSuggestion] = useState<{ id: string; name: string } | null>(null);
  const [newCustomChapSubId, setNewCustomChapSubId] = useState('');
  const [customChapError, setCustomChapError] = useState<string | null>(null);
  const [isAddingChapter, setIsAddingChapter] = useState(false);
  const [archivedChapSuggestion, setArchivedChapSuggestion] = useState<{ id: string; name: string } | null>(null);
  const [manageFeedback, setManageFeedback] = useState<string | null>(null);
  const [archivedList, setArchivedList] = useState<Array<{ id: string; name: string }>>([]);

  // Renaming state for subjects
  const [renamingSubId, setRenamingSubId] = useState<string | null>(null);
  const [renameSubName, setRenameSubName] = useState<string>('');
  const [renameSubError, setRenameSubError] = useState<string | null>(null);

  // Renaming state for chapters
  const [renamingChapId, setRenamingChapId] = useState<string | null>(null);
  const [renameChapName, setRenameChapName] = useState<string>('');
  const [renameChapError, setRenameChapError] = useState<string | null>(null);

  // Delete modal state (3E)
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingItem, setDeletingItem] = useState<DeleteItemInfo | null>(null);
  const [isDeletingNode, setIsDeletingNode] = useState(false);

  const handleOpenDeleteModal = async (info: { id: string; name: string; level: 'chapter' | 'subject' }) => {
    let childCount: number | undefined = undefined;
    if (info.level === 'subject') {
      try {
        const prev = await api.dashboard.getDeletePreview(info.id);
        childCount = prev.childCount;
      } catch (_) {}
    }
    setDeletingItem({ ...info, childCount });
    setShowDeleteModal(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeletingNode(true);
    try {
      await api.dashboard.deleteNode(deletingItem.id);
      setShowDeleteModal(false);
      setManageFeedback(`${deletingItem.name} deleted`);
      loadDashboard();
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      setManageFeedback(err.message || 'Failed to delete item');
    } finally {
      setIsDeletingNode(false);
      setDeletingItem(null);
    }
  };

  useEffect(() => {
    const updateTime = () => setCurrentTime(new Date());
    const interval = setInterval(updateTime, 60000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updateTime();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', updateTime);
    window.addEventListener('smaran:update-time', updateTime);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', updateTime);
      window.removeEventListener('smaran:update-time', updateTime);
    };
  }, []);

  const { greetingText, isEvening } = useMemo(() => {
    const hr = currentTime.getHours();
    if (hr >= 5 && hr < 12) {
      return { greetingText: 'Good morning', isEvening: false };
    }
    if (hr >= 12 && hr < 17) {
      return { greetingText: 'Good afternoon', isEvening: false };
    }
    return { greetingText: 'Good evening', isEvening: true };
  }, [currentTime]);

  const todayDateFormatted = useMemo(() => {
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
    return currentTime.toLocaleDateString('en-IN', options);
  }, [currentTime]);

  const dynamicDaysRemaining = useMemo(() => {
    const targetDate = dashboardData?.greeting.targetExamDate;
    if (!targetDate) return 0;
    const target = new Date(targetDate);
    const today = new Date(currentTime);
    today.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);
    const diffMs = target.getTime() - today.getTime();
    return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  }, [dashboardData?.greeting.targetExamDate, currentTime]);

  const loadDashboard = useCallback(() => {
    setDashboardData(null);
    setLoading(true);
    setErrorMsg(null);
    api.dashboard
      .getSummary()
      .then((data: any) => {
        setDashboardData(data);
        if (data?.greeting?.examType) {
          const incoming = String(data.greeting.examType);
          const norm = incoming.toLowerCase().includes('neet') ? 'NEET' : incoming.toLowerCase().includes('jee') ? 'JEE' : incoming.toUpperCase();
          if (norm !== activeExamId) {
            setActiveExam(norm);
          }
        }
        if (Array.isArray(data.archivedSubjects)) {
          setArchivedList(data.archivedSubjects);
        }
      })
      .catch((err) => {
        console.warn('Dashboard fetch failed:', err);
        setErrorMsg('Failed to load dashboard');
      })
      .finally(() => setLoading(false));
  }, [activeExamId, setActiveExam]);

  useEffect(() => {
    loadDashboard();
    const handleExamChange = () => {
      loadDashboard();
    };
    window.addEventListener('smaran:exam-changed', handleExamChange);
    return () => window.removeEventListener('smaran:exam-changed', handleExamChange);
  }, [loadDashboard, examVersion]);

  // Support test trigger via URL query param: ?state=loading | ?state=error | ?state=empty (DEV ONLY)
  const urlParams = new URLSearchParams(window.location.search);
  const forcedState = import.meta.env.DEV ? urlParams.get('state') : null;

  const handleRetry = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('state');
    window.history.replaceState({}, '', url.toString());
    loadDashboard();
  };

  const handleArchiveSubject = async (subId: string) => {
    try {
      const subToArchive = subjects.find((s) => s.id === subId);
      await api.dashboard.archiveSubject(subId);
      if (subToArchive) {
        setArchivedList((prev) => [...prev.filter((x) => x.id !== subId), { id: subToArchive.id, name: subToArchive.name }]);
      }
      loadDashboard();
      setManageFeedback('Subject archived');
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      setManageFeedback(err.message || 'Failed to archive subject');
    }
  };

  const handleRestoreSubject = async (subId: string) => {
    try {
      await api.dashboard.restoreSubject(subId);
      setArchivedList((prev) => prev.filter((x) => x.id !== subId));
      loadDashboard();
      setManageFeedback('Subject restored');
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      setManageFeedback(err.message || 'Failed to restore subject');
    }
  };

  const handleAddCustomSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomSubError(null);
    setArchivedSubSuggestion(null);
    const clean = newCustomSubName.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) return;

    // Check against active enrolled subjects
    const activeMatch = findDuplicateName(clean, subjects.map((s) => s.name));
    if (activeMatch) {
      setCustomSubError(`${activeMatch} is already added`);
      return;
    }

    // Check against archived subjects
    const archivedMatch = archivedList.find((s) => areNamesEqual(s.name, clean));
    if (archivedMatch) {
      const storedName = archivedMatch.name;
      const sentenceName = storedName.charAt(0).toUpperCase() + storedName.slice(1);
      setCustomSubError(`${sentenceName} is archived. Restore it?`);
      setArchivedSubSuggestion({ id: archivedMatch.id, name: storedName });
      return;
    }

    try {
      await api.dashboard.addCustomSubject(clean);
      setNewCustomSubName('');
      setCustomSubError(null);
      setArchivedSubSuggestion(null);
      loadDashboard();
      setManageFeedback('Custom subject added');
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      const archId = err.archivedId || err.data?.archivedId;
      const code = err.code || err.data?.code;
      if (code === 'DUPLICATE_SUBJECT_ARCHIVED' && archId) {
        const storedName = err.storedName || err.data?.storedName || clean;
        const sentenceName = storedName.charAt(0).toUpperCase() + storedName.slice(1);
        setCustomSubError(err.message || `${sentenceName} is archived. Restore it?`);
        setArchivedSubSuggestion({ id: archId, name: storedName });
      } else {
        setCustomSubError(err.message || 'Failed to add custom subject');
      }
    }
  };

  const handleRestoreChapter = async (chapId: string) => {
    try {
      await api.dashboard.restoreNode(chapId);
      setCustomChapError(null);
      setArchivedChapSuggestion(null);
      loadDashboard();
      setManageFeedback('Chapter restored');
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      setCustomChapError(err.message || 'Failed to restore chapter');
    }
  };

  const handleAddCustomChapter = async ({
    subjectId,
    name,
    classId,
  }: {
    subjectId: string;
    name: string;
    classId?: string;
  }) => {
    setCustomChapError(null);
    if (!subjectId) return;
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) return;

    // Check against existing chapters in selected subject
    const selectedSub = subjects.find((s) => s.id === subjectId);
    if (selectedSub) {
      const existingInSub = uniqueChapters
        .filter((ch) => ch.subject?.toLowerCase() === selectedSub.name.toLowerCase())
        .map((ch) => ch.name);
      const match = findDuplicateName(clean, existingInSub);
      if (match) {
        setCustomChapError(`${match} is already added`);
        return;
      }
    }

    try {
      setIsAddingChapter(true);
      await api.dashboard.addCustomChapter(subjectId, clean, undefined, classId);
      setCustomChapError(null);
      setArchivedChapSuggestion(null);
      await loadDashboard();
      setManageFeedback('Custom chapter added');
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      const code = err.code || err.data?.code;
      const archId = err.archivedId || err.data?.archivedId;
      if (code === 'DUPLICATE_CHAPTER_ARCHIVED' && archId) {
        const storedName = err.storedName || err.data?.storedName || clean;
        const sentenceName = storedName.charAt(0).toUpperCase() + storedName.slice(1);
        setCustomChapError(err.message || `${sentenceName} is archived. Restore it?`);
        setArchivedChapSuggestion({ id: archId, name: storedName });
      } else {
        setCustomChapError(err.message || 'Failed to add custom chapter');
      }
    } finally {
      setIsAddingChapter(false);
    }
  };

  const handleRenameSubject = async (subId: string) => {
    setRenameSubError(null);
    const clean = renameSubName.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) return;

    const curSub = subjects.find((s) => s.id === subId);
    if (!curSub) return;

    if (areNamesEqual(curSub.name, clean)) {
      // Self or letter case change: allowed!
      try {
        await api.dashboard.renameNode(subId, clean);
        setRenamingSubId(null);
        setRenameSubName('');
        setRenameSubError(null);
        loadDashboard();
        setManageFeedback('Subject renamed');
        setTimeout(() => setManageFeedback(null), 3000);
      } catch (err: any) {
        setRenameSubError(err.message || 'Failed to rename subject');
      }
      return;
    }

    const otherSubs = subjects.filter((s) => s.id !== subId).map((s) => s.name);
    const match = findDuplicateName(clean, otherSubs);
    if (match) {
      setRenameSubError(`${match} is already added`);
      return;
    }

    const archMatch = archivedList.find((s) => areNamesEqual(s.name, clean));
    if (archMatch) {
      setRenameSubError(`${archMatch.name} exists in archived subjects`);
      return;
    }

    try {
      await api.dashboard.renameNode(subId, clean);
      setRenamingSubId(null);
      setRenameSubName('');
      setRenameSubError(null);
      loadDashboard();
      setManageFeedback('Subject renamed');
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      setRenameSubError(err.message || 'Failed to rename subject');
    }
  };

  const handleRenameChapter = async (chapId: string, parentSubName: string) => {
    setRenameChapError(null);
    const clean = renameChapName.trim().replace(/\s+/g, ' ');
    if (!clean || !normalizeItemName(clean)) return;

    const allChapters = dashboardData?.chapters || [];
    const curChap = allChapters.find((c) => c.id === chapId);
    if (!curChap) return;

    if (areNamesEqual(curChap.name, clean)) {
      try {
        await api.dashboard.renameNode(chapId, clean);
        setRenamingChapId(null);
        setRenameChapName('');
        setRenameChapError(null);
        loadDashboard();
        setManageFeedback('Chapter renamed');
        setTimeout(() => setManageFeedback(null), 3000);
      } catch (err: any) {
        setRenameChapError(err.message || 'Failed to rename chapter');
      }
      return;
    }

    const siblingChapters = allChapters
      .filter((c) => c.subject === parentSubName && c.id !== chapId)
      .map((c) => c.name);
    const match = findDuplicateName(clean, siblingChapters);
    if (match) {
      setRenameChapError(`${match} is already added`);
      return;
    }

    try {
      await api.dashboard.renameNode(chapId, clean);
      setRenamingChapId(null);
      setRenameChapName('');
      setRenameChapError(null);
      loadDashboard();
      setManageFeedback('Chapter renamed');
      setTimeout(() => setManageFeedback(null), 3000);
    } catch (err: any) {
      setRenameChapError(err.message || 'Failed to rename chapter');
    }
  };

  const currentStudentName =
    dashboardData?.greeting.firstName ||
    dashboardData?.greeting.studentName ||
    dashboardData?.user?.firstName ||
    '';

  const userProp = dashboardData
    ? {
        firstName: dashboardData.greeting.firstName || dashboardData.greeting.studentName,
        lastName: dashboardData.greeting.lastName || dashboardData.user?.lastName,
        fullName: dashboardData.greeting.fullName || dashboardData.user?.fullName,
        email: dashboardData.user?.email,
      }
    : null;

  // Strict deduplication: No duplicate subjects by name can EVER appear on the dashboard
  const subjects = useMemo(() => {
    const raw = dashboardData?.subjects || [];
    const seen = new Set<string>();
    const unique: SubjectTile[] = [];
    for (const sub of raw) {
      const key = sub.name.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(sub);
      }
    }
    return unique;
  }, [dashboardData?.subjects]);

  const getClassesForSubject = useCallback(
    (subjectId: string) => {
      const targetSub = subjects.find((s) => s.id === subjectId);
      if (!targetSub) return [];
      const subChapters = (dashboardData?.chapters || []).filter(
        (c) => c.subject?.toLowerCase() === targetSub.name.toLowerCase()
      );
      return getSubjectClasses(subChapters);
    },
    [subjects, dashboardData?.chapters]
  );

  const selectedCustomSubjectClasses = useMemo(() => {
    return newCustomChapSubId ? getClassesForSubject(newCustomChapSubId) : [];
  }, [newCustomChapSubId, getClassesForSubject]);

  const selectedCustomSubjectNeedsClass = useMemo(() => {
    return needsClassQuestion(selectedCustomSubjectClasses);
  }, [selectedCustomSubjectClasses]);

  // Strict deduplication: No duplicate revision topics can EVER appear on the dashboard
  const uniqueRevisionTopics = useMemo(() => {
    const raw = dashboardData?.revisionReminder?.topics || [];
    const seen = new Set<string>();
    const unique: Array<{
      id: string;
      name: string;
      subject: string;
      class_name?: string;
      last_studied_date?: string;
    }> = [];
    for (const t of raw) {
      const key = `${t.subject}::${t.name}`.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(t);
      }
    }
    return unique;
  }, [dashboardData?.revisionReminder?.topics]);

  // Strict deduplication: Chapters for Focus Timer and Panels
  const uniqueChapters = useMemo(() => {
    const raw = dashboardData?.chapters || [];
    const seen = new Set<string>();
    const unique: Array<{ id: string; name: string; subject: string }> = [];
    for (const ch of raw) {
      const key = ch.id || `${ch.subject}::${ch.name}`.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(ch);
      }
    }
    return unique;
  }, [dashboardData?.chapters]);

  // Strict deduplication: Planned topics
  const uniquePlannedTopics = useMemo(() => {
    const raw = dashboardData?.plannedTopics || [];
    const seen = new Set<string>();
    const unique: Array<{ id: string; name: string; subject: string; completed: boolean }> = [];
    for (const p of raw) {
      const key = `${p.subject}::${p.name}`.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(p);
      }
    }
    return unique;
  }, [dashboardData?.plannedTopics]);

  // 1. Loading state (either forced or network pending)
  if (forcedState === 'loading' || (loading && forcedState !== 'error' && forcedState !== 'empty')) {
    return (
      <AppShell
        pageTitle="Home"
        streakDays={0}
        xp={0}
        user={userProp}
        chapters={[]}
        focusSessions={[]}
        plannedTopics={[]}
      >
        <HomeLoadingSkeleton />
      </AppShell>
    );
  }

  // 2. Error state (either forced or network error)
  if (forcedState === 'error' || (errorMsg && forcedState !== 'empty')) {
    return (
      <AppShell
        pageTitle="Home"
        streakDays={dashboardData?.signals.streakDays ?? 0}
        xp={dashboardData?.signals.totalXp ?? 0}
        user={userProp}
        chapters={uniqueChapters}
        focusSessions={dashboardData?.focusSessions || []}
        plannedTopics={uniquePlannedTopics}
      >
        <HomeErrorState
          studentName={currentStudentName}
          examType={dashboardData?.greeting.examType || ''}
          daysRemaining={dashboardData?.greeting.daysRemaining ?? 0}
          onRetry={handleRetry}
        />
      </AppShell>
    );
  }

  // 3. New-Student Empty State (either forced or student has no enrolled subjects or no active exam)
  if (forcedState === 'empty' || (dashboardData && (subjects.length === 0 || !dashboardData.greeting.examType))) {
    return (
      <AppShell
        pageTitle="Home"
        streakDays={0}
        xp={0}
        user={userProp}
        chapters={uniqueChapters}
        focusSessions={dashboardData?.focusSessions || []}
        plannedTopics={uniquePlannedTopics}
      >
        <NewStudentEmptyHome
          studentName={currentStudentName}
          examType={dashboardData?.greeting.examType}
        />
      </AppShell>
    );
  }

  // If still no dashboardData, render loading skeleton
  if (!dashboardData) {
    return (
      <AppShell pageTitle="Home">
        <HomeLoadingSkeleton />
      </AppShell>
    );
  }

  const { greeting, signals, revisionReminder } = dashboardData;

  const getSubjectIcon = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.includes('physic')) return Atom;
    if (lower.includes('chem')) return FlaskConical;
    if (lower.includes('math') || lower.includes('quant') || lower.includes('calcul')) return Calculator;
    if (lower.includes('bio') || lower.includes('botan') || lower.includes('zool')) return HeartPulse;
    if (lower.includes('eng') || lower.includes('hindi') || lower.includes('language') || lower.includes('lit')) return BookOpen;
    if (lower.includes('reason') || lower.includes('aware') || lower.includes('bank') || lower.includes('econ') || lower.includes('general') || lower.includes('financial')) return Landmark;
    return BookOpen;
  };

  const getLevelName = (lvl: number) => {
    if (lvl <= 1) return 'Beginner';
    if (lvl === 2) return 'Apprentice';
    if (lvl === 3) return 'Novice';
    if (lvl === 4) return 'Explorer';
    return 'Scholar';
  };

  const xpPercent = signals.totalXp > 0 ? signals.totalXp % 100 : 0;
  const xpRemaining = 100 - xpPercent;

  return (
    <AppShell
      pageTitle="Home"
      streakDays={signals.streakDays}
      bestStreakDays={(signals as any).bestStreakDays}
      xp={signals.totalXp}
      user={userProp}
      chapters={uniqueChapters}
      focusSessions={dashboardData.focusSessions || []}
      plannedTopics={uniquePlannedTopics}
      activePanel={activePanel}
      onActivePanelChange={setActivePanel}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6 animate-fadeIn">
        {/* 1. Greeting (#88:10978) */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E8DDE0] dark:border-[#3D2930] pb-4">
          <div className="flex items-center gap-3.5">
            <UserAvatar
              id="home-greeting-avatar"
              data-testid="home-greeting-avatar"
              avatarType={(greeting as any)?.avatarType || (dashboardData as any)?.userProfile?.avatar_type}
              avatarValue={(greeting as any)?.avatarValue || (dashboardData as any)?.userProfile?.avatar_value}
              avatarBg={(greeting as any)?.avatarBg || (dashboardData as any)?.userProfile?.avatar_bg}
              initials={(greeting.firstName || greeting.studentName || 'S').charAt(0)}
              size="lg"
            />
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <h2 className="font-display font-bold text-2xl sm:text-[32px] leading-tight text-[var(--primitive-ink)] dark:text-white">
                  {greetingText}, {greeting.firstName || greeting.studentName}
                </h2>
                {isEvening ? (
                  <Moon className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5] shrink-0" />
                ) : (
                  <Sun className="w-5 h-5 text-amber-500 shrink-0" />
                )}
              </div>
              <p className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                A short revision now will make tomorrow’s study feel lighter.
              </p>
            </div>
          </div>

          <div className="text-xs sm:text-[13px] font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] sm:text-right">
            {todayDateFormatted}
            {greeting.targetExamDate ? (
              <>
                {' '}·{' '}
                <span
                  id="banner-target-exam-countdown"
                  data-testid="home-exam-date-banner"
                  className="font-semibold text-[var(--primitive-ink)] dark:text-white"
                >
                  {dynamicDaysRemaining} days to your exam (date you set)
                </span>
              </>
            ) : null}
          </div>
        </section>

        {/* P6: Profile Completion Nudge Card (Disappears when 100%) */}
        <ProfileCompletionCard compact />

        {/* 2. Revision Reminder Banner (#88:10987) - Rendered strictly when topics are due */}
        {revisionReminder.dueCount > 0 ? (
          <section
            id="revision-reminder-banner"
            className="p-[14px_18px] rounded-2xl bg-[#F2C7C7] dark:bg-[#3B2A30] text-[#241B1D] dark:text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-xs"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-[42px] h-[42px] rounded-[10px] bg-white dark:bg-[#2E2325] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5] shrink-0">
                <BellRing className="w-5 h-5 text-[#241B1D] dark:text-white" />
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-bold text-[15px] leading-tight text-[#241B1D] dark:text-white">
                  {revisionReminder.dueCount} topic{revisionReminder.dueCount === 1 ? '' : 's'}{' '}
                  {revisionReminder.dueCount === 1 ? 'is' : 'are'} due for spaced revision today
                </span>
                <span className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                  {uniqueRevisionTopics.map((t) => t.name).join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              id="btn-banner-revise-now"
              onClick={() => navigate('/study?tab=revise&filter=due_today')}
              className="self-start sm:self-center min-h-[44px] min-w-[44px] px-2.5 rounded-lg font-bold text-[13px] text-[#7B3F57] dark:text-[#FFB7C5] hover:underline hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171214] dark:focus-visible:ring-[#FFB7C5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F2C7C7] dark:focus-visible:ring-offset-[#3B2A30] inline-flex items-center justify-center"
            >
              Revise now →
            </button>
          </section>
        ) : null}

        {/* P6 & P7: Connected Learning Loop Cards (Mistakes, Quick Recall & Leaderboard) */}
        {(Number(dashboardData.mistakes_to_fix) > 0 || Number(dashboardData.recall_due) > 0 || (dashboardData.leaderboard_rank && Number(dashboardData.leaderboard_rank) > 0)) && (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 items-stretch">
            {Number(dashboardData.mistakes_to_fix) > 0 && (
              <div
                id="card-mistakes-to-fix"
                data-testid="card-mistakes-to-fix"
                onClick={() => navigate('/revise?tab=mistakes')}
                className="p-[16px_20px] rounded-2xl bg-[#FFE4E6] dark:bg-[#3D1E28] border border-[#FECDD3] dark:border-[#5C2B3C] cursor-pointer hover:shadow-md transition-shadow flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#F43F5E] text-white flex items-center justify-center font-bold text-base shrink-0">
                    {dashboardData.mistakes_to_fix}
                  </div>
                  <div className="flex flex-col">
                    <span className="font-bold text-sm text-[#881337] dark:text-[#FECDD3]">
                      Mistakes to fix: {dashboardData.mistakes_to_fix}
                    </span>
                    <span className="text-xs text-[#9F1239] dark:text-[#FDA4AF]">
                      Review wrong answers in your Mistake Notebook
                    </span>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#881337] dark:text-[#FECDD3] shrink-0">
                  Fix now →
                </span>
              </div>
            )}

            {Number(dashboardData.recall_due) > 0 && (
              <div
                id="card-quick-recall-due"
                data-testid="card-quick-recall-due"
                onClick={() => navigate('/revise?tab=recall')}
                className="p-[16px_20px] rounded-2xl bg-[#E0E7FF] dark:bg-[#1E1B4B] border border-[#C7D2FE] dark:border-[#3730A3] cursor-pointer hover:shadow-md transition-shadow flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#6366F1] text-white flex items-center justify-center font-bold text-base shrink-0">
                    {dashboardData.recall_due}
                  </div>
                  <div className="flex flex-col">
                    <span className="font-bold text-sm text-[#312E81] dark:text-[#C7D2FE]">
                      Quick Recall: {dashboardData.recall_due} due
                    </span>
                    <span className="text-xs text-[#4338CA] dark:text-[#A5B4FC]">
                      Spaced Leitner repetition cards waiting
                    </span>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#312E81] dark:text-[#C7D2FE] shrink-0">
                  Start →
                </span>
              </div>
            )}

            {dashboardData.leaderboard_rank && Number(dashboardData.leaderboard_rank) > 0 && (
              <div
                id="card-home-leaderboard"
                data-testid="card-home-leaderboard"
                onClick={() => navigate('/progress?tab=leaderboard')}
                className="p-[16px_20px] rounded-2xl bg-[#FEF3C7] dark:bg-[#3D2E14] border border-[#FDE68A] dark:border-[#5C451F] cursor-pointer hover:shadow-md transition-shadow flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#F59E0B] text-white flex items-center justify-center font-bold text-base shrink-0">
                    #{dashboardData.leaderboard_rank}
                  </div>
                  <div className="flex flex-col">
                    <span className="font-bold text-sm text-[#78350F] dark:text-[#FDE68A]">
                      This week: you are #{dashboardData.leaderboard_rank}
                    </span>
                    <span className="text-xs text-[#92400E] dark:text-[#FCD34D]">
                      {dashboardData.weekly_points} XP earned this week
                    </span>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#78350F] dark:text-[#FDE68A] shrink-0">
                  View →
                </span>
              </div>
            )}
          </section>
        )}

        {/* 3. Study Signals (4 Cards row #88:10994) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 items-stretch">
          {/* Card 1: Study Streak (#88:10995) */}
          <div className="p-[18px] rounded-[24px_12px_12px_12px] bg-[#FFF1CB] dark:bg-[#2E2512] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-2.5 h-[160px] min-h-[160px] max-h-[160px] overflow-hidden">
            <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-amber-300">
              <span>Study streak</span>
              <Flame className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            </div>
            <div className="font-display font-bold text-2xl sm:text-[26px] text-[#241B1D] dark:text-white">
              {signals.streakDays} day{signals.streakDays === 1 ? '' : 's'}
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, idx) => {
                const isActive = signals.streakDays > 0 && idx < Math.min(signals.streakDays, 7);
                return (
                  <div key={idx} className="flex flex-col items-center gap-1 flex-1">
                    <div
                      className={`w-2.5 h-2.5 rounded-full border transition-all ${
                        isActive
                          ? 'bg-[#7B3F57] dark:bg-[#FFB7C5] border-[#7B3F57] dark:border-[#FFB7C5]'
                          : 'bg-[#E8DDE0] dark:border-[#4A383C] border-[#E8DDE0] dark:border-[#4A383C]'
                      }`}
                    />
                    <span className="text-[9px] font-sans text-[#6B5A5C] dark:text-[#C9B7B9]">{day}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 2: Level and XP (#88:11022) */}
          <div className="p-[18px] rounded-2xl bg-[#FFF0F4] dark:bg-[#2E1E23] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-2.5 h-[160px] min-h-[160px] max-h-[160px] overflow-hidden">
            <span className="text-xs font-bold text-[#241B1D] dark:text-[#FFB7C5]">
              Level {signals.level} · {getLevelName(signals.level)}
            </span>
            <div className="font-display font-bold text-2xl sm:text-[26px] text-[#241B1D] dark:text-white">
              {signals.totalXp.toLocaleString()} XP
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                <span>{xpRemaining} XP to Level {signals.level + 1}</span>
                <span className="font-bold text-[#241B1D] dark:text-white">{xpPercent}%</span>
              </div>
              <TenSegmentBar percent={xpPercent} />
            </div>
          </div>

          {/* Card 3: Syllabus Covered (#88:11040) */}
          <div className="p-[18px] rounded-[12px_24px_12px_12px] bg-[#D5F3D8] dark:bg-[#1A2E20] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex items-center gap-[14px] h-[160px] min-h-[160px] max-h-[160px] overflow-hidden">
            <ProgressRing percent={signals.syllabusCoveredPercent} />
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-xs font-bold text-[#241B1D] dark:text-white">
                Syllabus covered
              </span>
              <div className="font-display font-bold text-xl sm:text-[22px] text-[#241B1D] dark:text-white truncate">
                {signals.completedChapters} of {signals.totalChapters}
              </div>
              <span className="text-[11px] text-[#6B5A5C] dark:text-[#A8989A]">
                chapters covered
              </span>
            </div>
          </div>

          {/* Card 4: Mood Check-in (#88:11050) */}
          <div
            id="card-mood-checkin"
            data-testid="card-mood-checkin"
            className="p-[18px] rounded-2xl bg-[#FFF9EB] dark:bg-[#2A2215] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between h-[160px] min-h-[160px] max-h-[160px] transition-all"
          >
            <span className="text-xs font-bold text-[#241B1D] dark:text-white">
              How are you feeling today?
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { emoji: '😌', label: 'Calm', key: 'calm', msg: 'Steady and calm. A perfect mindset for deep revision.' },
                { emoji: '🙂', label: 'Good', key: 'good', msg: "Great energy! Channel this focus into today's planned topics." },
                { emoji: '😐', label: 'Okay', key: 'okay', msg: 'Showing up is what counts. Take it one question at a time.' },
                { emoji: '😓', label: 'Tired', key: 'tired', msg: 'Low energy? Do a light 15-minute review and rest well tonight.' },
              ].map(({ emoji, label, key, msg }) => (
                <button
                  key={key}
                  id={`mood-btn-${key}`}
                  data-testid={`mood-btn-${key}`}
                  type="button"
                  onClick={() => setSelectedMood(key)}
                  className={`min-h-[44px] min-w-[44px] flex flex-col items-center justify-center p-1 rounded-[10px] border transition-all ${
                    selectedMood === key
                      ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] scale-105 shadow-xs'
                      : 'bg-white dark:bg-[#1E1719] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#7B3F57]'
                  }`}
                  title={`${label}: ${msg}`}
                >
                  <span className="text-base sm:text-lg leading-none">{emoji}</span>
                  <span className="text-[9px] font-sans text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5">{label}</span>
                </button>
              ))}
            </div>

            <div className="h-[44px] min-h-[44px] flex flex-col justify-between">
              {selectedMood ? (
                <>
                  <p
                    id="mood-feedback-message"
                    data-testid="mood-feedback-message"
                    className="text-[10px] leading-[14px] font-medium text-[#7B3F57] dark:text-[#FFD3DC]"
                  >
                    {selectedMood === 'calm' && 'Steady and calm. A perfect mindset for deep revision.'}
                    {selectedMood === 'good' && "Great energy! Channel this focus into today's planned topics."}
                    {selectedMood === 'okay' && 'Showing up is what counts. Take it one question at a time.'}
                    {selectedMood === 'tired' && 'Low energy? Do a light 15-minute review and rest well tonight.'}
                  </p>
                  <div className="flex items-center justify-between text-[9px] text-[#6B5A5C] dark:text-[#C9B7B9] leading-tight">
                    <span>A private check-in, not a score.</span>
                    <span className="font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">Logged for today!</span>
                  </div>
                </>
              ) : (
                <div className="flex items-end justify-between text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9] h-full pb-0.5">
                  <span>A private check-in, not a score.</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* P6: Study Activity Heatmap Preview on Home (hidden when empty) */}
        {(signals.streakDays > 0 || (dashboardData.focusSessions && dashboardData.focusSessions.length > 0) || signals.completedChapters > 0 || Number(dashboardData.mistakes_to_fix) > 0 || Number(dashboardData.recall_due) > 0 || signals.totalXp > 0) ? (
          <section
            id="card-mini-heatmap"
            data-testid="card-mini-heatmap"
            onClick={() => navigate('/progress?tab=heatmap')}
            className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:shadow-md transition-shadow"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5] shrink-0">
                <CalendarRange className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                  Study Activity & Consistency
                </span>
                <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Track your 365-day revision heatmap, streaks and weekly reports
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 self-end sm:self-center">
              <div className="hidden sm:flex items-center gap-1">
                {[0, 1, 0, 2, 3, 2, 4, 3, 2, 4, 3, 4].map((lvl, i) => (
                  <div
                    key={i}
                    className="w-2.5 h-2.5 rounded-xs"
                    style={{
                      backgroundColor:
                        lvl === 0
                          ? '#E8DDE0'
                          : lvl === 1
                          ? '#C2E2FF'
                          : lvl === 2
                          ? '#6DB8FF'
                          : lvl === 3
                          ? '#5FD6C8'
                          : '#A8E08A',
                    }}
                  />
                ))}
              </div>
              <span className="text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline flex items-center gap-1">
                <span>View full heatmap</span>
                <span>&rarr;</span>
              </span>
            </div>
          </section>
        ) : null}

        {/* 4. My Subjects Section (#88:11066) */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3
              id="heading-my-subjects"
              className="font-display font-bold text-lg sm:text-[23px] text-[var(--primitive-ink)] dark:text-white"
            >
              My Subjects
            </h3>
            <button
              id="btn-manage-subjects"
              type="button"
              onClick={() => setShowManageModal(true)}
              className="min-h-[44px] text-xs sm:text-sm font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:opacity-80 transition-opacity cursor-pointer inline-flex items-center"
            >
              Manage Subjects
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {subjects.map((sub) => {
              const IconComp = getSubjectIcon(sub.name);
              return (
                <div
                  key={sub.id}
                  className="p-[16px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-4 min-h-[154px]"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-[34px] h-[34px] rounded-[10px] bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5] shrink-0">
                      <IconComp className="w-[18px] h-[18px]" />
                    </div>
                    <h4 className="font-bold text-sm sm:text-base text-[var(--primitive-ink)] dark:text-white truncate">
                      {sub.name}
                    </h4>
                  </div>

                  {sub.totalChapters === 0 ? (
                    <div className="flex items-center text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] h-[34px]">
                      <span>No chapters yet</span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                        <span>{sub.completedChapters} of {sub.totalChapters} chapters covered</span>
                        <span className="font-bold text-[var(--primitive-ink)] dark:text-white">{sub.progressPercent}%</span>
                      </div>
                      <TenSegmentBar percent={sub.progressPercent} />
                    </div>
                  )}

                  <button
                    type="button"
                    id={`btn-view-chapters-${sub.id}`}
                    onClick={() => navigate(`/study?subject=${encodeURIComponent(sub.id)}`)}
                    className="min-h-[44px] text-[11px] text-[#7B3F57] dark:text-[#FFB7C5] hover:underline flex items-center gap-1 font-semibold cursor-pointer text-left focus:outline-none"
                  >
                    View chapters &rarr;
                  </button>
                </div>
              );
            })}

            {/* Dashed "+ Add a Subject" Tile per Figma #88:11133 */}
            <button
              id="btn-add-subject-tile"
              type="button"
              onClick={() => setShowManageModal(true)}
              className="p-[16px] rounded-2xl border-2 border-dashed border-[#7B3F57]/50 dark:border-[#FFB7C5]/50 bg-transparent flex flex-col items-center justify-center gap-1.5 min-h-[154px] text-center select-none cursor-pointer hover:bg-[#FFF0F4]/30 dark:hover:bg-[#3D2930]/30 transition-colors"
              title="Add a custom subject or manage subjects"
            >
              <PlusCircle className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />
              <span className="text-xs sm:text-sm font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                + Add a Subject
              </span>
              <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                Custom & syllabus subjects
              </span>
            </button>
          </div>
        </section>

        {/* 5. Revision Priority (Today's loop + Topics at risk per Figma #88:11137) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card A: Today's Loop (#88:11138) */}
          <div
            id="card-todays-loop"
            className="p-[18px] rounded-[24px_12px_12px_12px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-3 min-h-[182px]"
          >
            <span className="text-xs sm:text-sm font-bold text-[var(--primitive-ink)] dark:text-white">
              Today's loop
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(() => {
                const loopStatus = dashboardData.todaysLoop?.steps
                  ? dashboardData.todaysLoop
                  : computeTodaysLoopStatuses({
                      hasPlannedTopicToday: (dashboardData.plannedTopics || []).length > 0,
                      hasCompletedStudyToday: (dashboardData.focusSessions || []).some(
                        (s: any) => s.completed || s.minutes > 0
                      ),
                      hasCompletedRevisionToday: (dashboardData.revisionReminder?.dueCount || 0) === 0,
                      hasCompletedQuizToday: false,
                    });

                // Quiz is hidden until Quiz feature exists; auto-skip revise if none due
                const steps = loopStatus.steps.filter((s) => s.key !== 'quiz');

                return steps.map((step, idx) => {
                  const stepNumber = step.stepNumber || `0${idx + 1}`;
                  const isDone = step.status === 'Done';
                  const isNext = step.status === 'Next';

                  let statusText: 'Done' | 'Next' | 'Later' = step.status;
                  let icon = <Circle className="w-3.5 h-3.5 text-gray-400 dark:text-gray-500" />;
                  let cardBg = 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C]';
                  let statusColor = 'text-[#6B5A5C] dark:text-[#C9B7B9]';

                  if (isDone) {
                    statusText = 'Done';
                    icon = <CheckCircle2 className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />;
                  } else if (isNext) {
                    statusText = 'Next';
                    icon = <ArrowRightCircle className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />;
                    cardBg = 'bg-[#F2C7C7] dark:bg-[#4D313A] border-[#7B3F57] dark:border-[#FFB7C5] shadow-xs';
                    statusColor = 'font-semibold text-[#7B3F57] dark:text-[#FFB7C5]';
                  } else {
                    statusText = 'Later';
                  }

                  const handleClick = () => {
                    if (step.key === 'plan') {
                      navigate('/study?tab=today&openPicker=true');
                    } else if (step.key === 'study') {
                      const firstPlanned = dashboardData.plannedTopics?.[0];
                      if (firstPlanned?.id) {
                        window.dispatchEvent(
                          new CustomEvent('smaran:open-focus-timer', {
                            detail: { chapterId: firstPlanned.id },
                          })
                        );
                      }
                      setActivePanel('timer');
                    } else if (step.key === 'revise') {
                      navigate('/study?tab=revise');
                    }
                  };

                  return (
                    <button
                      key={step.key}
                      id={`loop-step-${step.key}`}
                      data-testid={`loop-step-${step.key}`}
                      type="button"
                      onClick={handleClick}
                      className={`p-2 rounded-[10px] border ${cardBg} flex flex-col gap-1 items-start transition-all cursor-pointer hover:opacity-95 text-left w-full min-h-[44px]`}
                      title={`Open ${step.label}`}
                    >
                      <div className="flex items-center justify-between w-full text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                        <span className="font-bold">{stepNumber}</span>
                        {icon}
                      </div>
                      <span className="font-bold text-xs text-[var(--primitive-ink)] dark:text-white">
                        {step.label}
                      </span>
                      <span className={`text-[10px] ${statusColor}`}>
                        {statusText}
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
          </div>

          {/* Card B: Topics at Risk (#88:11165) */}
          <div
            id="card-topics-at-risk"
            className="p-[18px] rounded-[12px_24px_12px_12px] bg-[#FFF9EB] dark:bg-[#261F12] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-3 min-h-[182px]"
          >
            <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-[var(--primitive-ink)] dark:text-white">
              <div className="flex items-center gap-2">
                <span>Topics at risk of being forgotten</span>
                {uniqueRevisionTopics.length > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">
                    {dashboardData?.revisionReminder?.totalOverdueCount || uniqueRevisionTopics.length} overdue
                  </span>
                )}
              </div>
              <Brain className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
            </div>

            {uniqueRevisionTopics.length > 0 ? (
              <div className="flex flex-col gap-2">
                {uniqueRevisionTopics.slice(0, 5).map((t, idx) => {
                  const Icon = getSubjectIcon(t.subject);
                  return (
                    <div
                      key={t.id || idx}
                      onClick={() => navigate('/study?tab=revise&filter=overdue')}
                      className="p-2 rounded-[10px] bg-white dark:bg-[#1E1719] border border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between gap-2 cursor-pointer hover:border-[#7B3F57] transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className="w-4 h-4 text-[#7B3F57] shrink-0" />
                        <div className="flex flex-col min-w-0">
                          <span className="font-bold text-xs text-[var(--primitive-ink)] dark:text-white truncate">
                            {t.name}
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                            <span>{t.subject}</span>
                            {formatClassLabel(t.class_name) && (
                              <>
                                <span>·</span>
                                <span>{formatClassLabel(t.class_name)}</span>
                              </>
                            )}
                            {t.last_studied_date && (
                              <>
                                <span>·</span>
                                <span>Last studied {t.last_studied_date}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-[#B91C1C] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#3D1E1E] px-2 py-0.5 rounded-full shrink-0">
                        Overdue
                      </span>
                    </div>
                  );
                })}

                {(dashboardData?.revisionReminder?.hasMoreOverdue || uniqueRevisionTopics.length > 5) && (
                  <button
                    type="button"
                    id="btn-show-all-topics-at-risk"
                    onClick={() => navigate('/study?tab=revise&filter=overdue')}
                    className="min-h-[44px] text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline flex items-center pt-1 cursor-pointer"
                  >
                    Show all overdue revisions &rarr;
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-1">
                <span className="font-bold text-xs text-[var(--primitive-ink)] dark:text-white">
                  No topics at risk yet
                </span>
                <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] max-w-sm">
                  As you study and complete revisions, topics needing attention will appear here.
                </span>
              </div>
            )}
          </div>
        </section>

        {/* 6. Bottom Row (#88:11181) */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between p-[18px] rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] gap-3">
          <span className="text-xs sm:text-[13px] text-[#6B5A5C] dark:text-[#C9B7B9]">
            Revision comes first; streaks and XP stay secondary.
          </span>
          <button
            type="button"
            id="btn-bottom-revise-now"
            aria-label="Revise now"
            onClick={() => navigate('/study?tab=revise')}
            className="self-start sm:self-center min-h-[44px] min-w-[44px] py-2.5 px-6 rounded-xl font-bold text-xs sm:text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171214] dark:focus-visible:ring-[#F4E9EA] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#241B1D] shadow-xs inline-flex items-center justify-center"
          >
            Revise now
          </button>
        </section>
      </div>

      {/* Manage Subjects Modal */}
      {showManageModal && (
        <div
          id="modal-manage-subjects"
          data-testid="modal-manage-subjects"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5]">
                  <BookOpen className="w-4 h-4" />
                </div>
                <h3 className="font-display font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
                  Manage Subjects & Chapters
                </h3>
              </div>
              <button
                id="btn-close-manage-subjects"
                type="button"
                onClick={() => setShowManageModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto flex flex-col gap-6">
              {manageFeedback && (
                <div className="p-3 rounded-xl bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-semibold">
                  {manageFeedback}
                </div>
              )}

              {/* Active Subjects List */}
              <div className="flex flex-col gap-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9]">
                  Active Enrolled Subjects ({subjects.length})
                </h4>
                <div className="flex flex-col gap-2">
                  {subjects.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-3 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-[#FFF8FA] dark:bg-[#1E1719] flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex flex-col min-w-0">
                          <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white truncate">
                            {sub.name}
                          </span>
                          <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                            {sub.completedChapters} of {sub.totalChapters} chapters covered ({sub.progressPercent}%)
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setShowManageModal(false);
                              navigate(`/study?subject=${encodeURIComponent(sub.id)}`);
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] hover:bg-[#F2C7C7] dark:hover:bg-[#4D313A] transition-colors"
                            title="View chapters in Study"
                          >
                            <span>Chapters</span>
                          </button>
                          <button
                            id={`btn-rename-subject-${sub.id}`}
                            data-testid={`btn-rename-subject-${sub.id}`}
                            type="button"
                            onClick={() => {
                              if (renamingSubId === sub.id) {
                                setRenamingSubId(null);
                                setRenameSubError(null);
                              } else {
                                setRenamingSubId(sub.id);
                                setRenameSubName(sub.name);
                                setRenameSubError(null);
                              }
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-300 dark:border-gray-700 transition-colors"
                            title="Rename subject"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Rename</span>
                          </button>
                          <button
                            id={`btn-archive-subject-${sub.id}`}
                            data-testid={`btn-archive-subject-${sub.id}`}
                            type="button"
                            onClick={() => handleArchiveSubject(sub.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-900/40 border border-red-200 dark:border-red-900/50 transition-colors"
                            title="Archive subject: hides from totals while preserving progress"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archive</span>
                          </button>
                          {sub.isCustom && (
                            <button
                              id={`btn-delete-subject-${sub.id}`}
                              data-testid={`btn-delete-subject-${sub.id}`}
                              type="button"
                              onClick={() => handleOpenDeleteModal({ id: sub.id, name: sub.name, level: 'subject' })}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-900/40 border border-red-200 dark:border-red-900/50 transition-colors"
                              title="Delete custom subject"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {renamingSubId === sub.id && (
                        <div className="flex flex-col gap-1.5 pt-2 border-t border-gray-200 dark:border-gray-800">
                          <div className="flex items-center gap-2">
                            <input
                              id={`input-rename-subject-${sub.id}`}
                              data-testid={`input-rename-subject-${sub.id}`}
                              type="text"
                              value={renameSubName}
                              onChange={(e) => {
                                setRenameSubName(e.target.value);
                                setRenameSubError(null);
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:border-[#7B3F57]"
                              autoFocus
                            />
                            <button
                              id={`btn-save-rename-subject-${sub.id}`}
                              data-testid={`btn-save-rename-subject-${sub.id}`}
                              type="button"
                              onClick={() => handleRenameSubject(sub.id)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214]"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingSubId(null);
                                setRenameSubError(null);
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                            >
                              Cancel
                            </button>
                          </div>
                          {renameSubError && (
                            <p id={`error-rename-subject-${sub.id}`} className="text-xs text-red-500 font-medium">
                              {renameSubError}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Subject's chapters list */}
                      {(() => {
                        const subjectChapters = (dashboardData?.chapters || []).filter(
                          (c) => c.subject?.toLowerCase() === sub.name?.toLowerCase()
                        );
                        if (subjectChapters.length === 0) return null;
                        const grouped = groupChaptersByClass(subjectChapters);
                        return (
                          <div className="flex flex-col gap-1.5 pt-2 border-t border-gray-200 dark:border-gray-800">
                            <span className="text-[11px] font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
                              Chapters ({grouped.totalCount}):
                            </span>
                            <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-1">
                              {grouped.groups.map((group) => (
                                <div key={group.id} className="flex flex-col gap-1">
                                  {grouped.hasHeadings && group.heading && (
                                    <div
                                      id={`heading-group-${sub.id}-${group.id}`}
                                      data-testid={`heading-group-${group.id}`}
                                      className="sticky top-0 bg-[#F7F1F3]/95 dark:bg-[#2A2022]/95 backdrop-blur-xs z-10 py-1.5 font-bold text-[11px] text-[#7B3F57] dark:text-[#FFB7C5] uppercase tracking-wider border-b border-gray-200 dark:border-gray-800 flex items-center justify-between"
                                    >
                                      <span>{group.heading}</span>
                                      <span className="text-[#6B5A5C] dark:text-[#C9B7B9] font-normal lowercase"> · {group.countLabel}</span>
                                    </div>
                                  )}
                                  {group.chapters.map((chap) => (
                                    <div
                                      key={chap.id}
                                      className="flex flex-col gap-1 p-1.5 rounded-lg bg-white/70 dark:bg-black/20 text-xs border border-gray-100 dark:border-gray-800"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0 flex-1">
                                          <span className="font-sans text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] w-5 shrink-0 select-none" data-testid={`chapter-serial-${chap.displaySerial}`}>
                                            {chap.displaySerial}.
                                          </span>
                                          <span className="truncate text-gray-800 dark:text-gray-200 text-xs">
                                            {chap.name}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            id={`btn-rename-chapter-${chap.id}`}
                                            data-testid={`btn-rename-chapter-${chap.id}`}
                                            type="button"
                                            onClick={() => {
                                              if (renamingChapId === chap.id) {
                                                setRenamingChapId(null);
                                                setRenameChapError(null);
                                              } else {
                                                setRenamingChapId(chap.id);
                                                setRenameChapName(chap.name);
                                                setRenameChapError(null);
                                              }
                                            }}
                                            className="p-1 rounded text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                                            title="Rename chapter"
                                          >
                                            <Pencil className="w-3 h-3" />
                                          </button>
                                          {(chap as any).isCustom && (
                                            <button
                                              id={`btn-delete-chapter-${chap.id}`}
                                              data-testid={`btn-delete-chapter-${chap.id}`}
                                              type="button"
                                              onClick={() => handleOpenDeleteModal({ id: chap.id, name: chap.name, level: 'chapter' })}
                                              className="p-1 rounded text-red-500 hover:text-red-700 dark:hover:text-red-400"
                                              title="Delete chapter"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      {renamingChapId === chap.id && (
                                        <div className="flex flex-col gap-1 pt-1 border-t border-gray-100 dark:border-gray-800">
                                          <div className="flex items-center gap-1.5">
                                            <input
                                              id={`input-rename-chapter-${chap.id}`}
                                              data-testid={`input-rename-chapter-${chap.id}`}
                                              type="text"
                                              value={renameChapName}
                                              onChange={(e) => {
                                                setRenameChapName(e.target.value);
                                                setRenameChapError(null);
                                              }}
                                              className="flex-1 px-2 py-1 rounded text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white focus:outline-none"
                                              autoFocus
                                            />
                                            <button
                                              id={`btn-save-rename-chapter-${chap.id}`}
                                              data-testid={`btn-save-rename-chapter-${chap.id}`}
                                              type="button"
                                              onClick={() => handleRenameChapter(chap.id, sub.name)}
                                              className="px-2.5 py-1 rounded text-xs font-bold bg-[#7B3F57] text-white"
                                            >
                                              Save
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setRenamingChapId(null);
                                                setRenameChapError(null);
                                              }}
                                              className="px-1.5 py-1 text-xs text-gray-500"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                          {renameChapError && (
                                            <p id={`error-rename-chapter-${chap.id}`} className="text-[11px] text-red-500 font-medium">
                                              {renameChapError}
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              </div>

              {/* Archived Subjects List */}
              {archivedList.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9]">
                    Archived Subjects ({archivedList.length})
                  </h4>
                  <div className="flex flex-col gap-2">
                    {archivedList.map((sub) => (
                      <div
                        key={sub.id}
                        className="p-3 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-gray-50 dark:bg-[#1E1719] flex items-center justify-between gap-3"
                      >
                        <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white truncate">
                          {sub.name}
                        </span>
                        <button
                          id={`btn-restore-subject-${sub.id}`}
                          data-testid={`btn-restore-subject-${sub.id}`}
                          type="button"
                          onClick={() => handleRestoreSubject(sub.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 border border-emerald-200 dark:border-emerald-900/50 transition-colors shrink-0"
                          title="Restore subject: brings back subject and all its chapters with existing progress"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Custom Subject */}
              <div className="p-4 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-[#F7F1F3] dark:bg-[#2A2022] flex flex-col gap-3">
                <h4 className="text-xs font-bold text-[var(--primitive-ink)] dark:text-white flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
                  <span>Add Custom Subject</span>
                </h4>
                <form onSubmit={handleAddCustomSubject} className="flex flex-col gap-1.5">
                  <div className="flex gap-2">
                    <input
                      id="input-custom-subject"
                      data-testid="input-custom-subject"
                      type="text"
                      value={newCustomSubName}
                      onChange={(e) => {
                        setNewCustomSubName(e.target.value);
                        setCustomSubError(null);
                        setArchivedSubSuggestion(null);
                      }}
                      placeholder="Subject name (e.g. Psychology)"
                      className="flex-1 px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#1E1719] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:border-[#7B3F57]"
                    />
                    <button
                      id="btn-submit-custom-subject"
                      data-testid="btn-submit-custom-subject"
                      type="submit"
                      className="px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                    >
                      Add
                    </button>
                  </div>
                  {customSubError && (
                    <div className="flex flex-col gap-1 mt-1">
                      <p id="error-custom-subject" className="text-xs text-red-500 font-medium animate-fadeIn">
                        {customSubError}
                      </p>
                      {archivedSubSuggestion && (
                        <button
                          type="button"
                          id="btn-restore-suggested-subject"
                          data-testid="btn-restore-suggested-subject"
                          onClick={() => {
                            handleRestoreSubject(archivedSubSuggestion.id);
                            setNewCustomSubName('');
                            setCustomSubError(null);
                            setArchivedSubSuggestion(null);
                          }}
                          className="self-start inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 border border-emerald-200 dark:border-emerald-900/50 transition-colors min-h-[44px] min-w-[44px]"
                          title="Restore subject: brings back subject with existing progress"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  )}
                </form>
              </div>

              {/* Add Custom Chapter */}
              <div
                data-needs-class={selectedCustomSubjectNeedsClass ? 'true' : 'false'}
                className="p-4 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-[#F7F1F3] dark:bg-[#2A2022] flex flex-col gap-3"
              >
                <h4 className="text-xs font-bold text-[var(--primitive-ink)] dark:text-white flex items-center gap-1.5">
                  <FolderPlus className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
                  <span>Add Custom Chapter</span>
                </h4>
                <AddChapterForm
                  mode="inline"
                  subjects={subjects}
                  selectedSubjectId={newCustomChapSubId}
                  onSubjectChange={(id) => {
                    setNewCustomChapSubId(id);
                    setCustomChapError(null);
                    setArchivedChapSuggestion(null);
                  }}
                  getClassesForSubject={getClassesForSubject}
                  onSubmit={handleAddCustomChapter}
                  isSubmitting={isAddingChapter}
                  externalError={customChapError}
                  archivedSuggestion={archivedChapSuggestion}
                  onRestore={handleRestoreChapter}
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-[#E8DDE0] dark:border-[#4A383C] flex justify-end">
              <button
                type="button"
                onClick={() => setShowManageModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#F7F1F3] dark:bg-[#332629] text-[var(--primitive-ink)] dark:text-white hover:bg-[#EADEDE] dark:hover:bg-[#4A383C] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (3E) */}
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
    </AppShell>
  );
};

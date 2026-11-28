import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Clock,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Play,
  Pause,
  Plus,
  X,
  FileText,
  Loader2,
  Award,
  Package,
  Bot,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import {
  formatClassLabel,
  REVISION_SESSION_DEFAULT_MINUTES,
  REVISION_SESSION_MIN_SET,
  REVISION_SESSION_MAX_SET,
  REVISION_MIN_SESSION_MINUTES,
} from '@smaran/shared';
import { NotesBlock } from '../notes/NotesBlock.js';
import { ringTimerAlarm, stopTimerAlarm } from '../../lib/audioAlarm.js';

export interface ReviseViewProps {
  onSelectTab?: (tab: 'subjects' | 'planner' | 'revise') => void;
  initialFilter?: 'all' | 'overdue' | 'due_today' | 'upcoming';
  initialChapterId?: string;
}

interface RevisionItem {
  id: string;
  node_id: string;
  is_manual: boolean;
  scheduled_date: string;
  repeat_pattern?: 'none' | 'every_3_days' | 'weekly' | null;
  step_index: number;
  last_gap_days: number;
  status: string;
  chapter_name: string;
  subject_name: string;
  class_name: string;
  chapter_status: string;
  last_studied_date?: string | null;
}

const STORAGE_DURATION_KEY = 'smaran_revision_duration';

function getStoredDuration(): { mode: 'preset' | 'custom' | 'stopwatch'; minutes: number } {
  try {
    const raw = localStorage.getItem(STORAGE_DURATION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.mode === 'stopwatch') {
        return { mode: 'stopwatch', minutes: 0 };
      }
      if (
        parsed.mode === 'custom' &&
        typeof parsed.minutes === 'number' &&
        parsed.minutes >= REVISION_SESSION_MIN_SET &&
        parsed.minutes <= REVISION_SESSION_MAX_SET
      ) {
        return { mode: 'custom', minutes: parsed.minutes };
      }
      if (
        parsed.mode === 'preset' &&
        typeof parsed.minutes === 'number' &&
        [10, 15, 25, 45].includes(parsed.minutes)
      ) {
        return { mode: 'preset', minutes: parsed.minutes };
      }
    }
  } catch {
    // ignore localStorage errors
  }
  return { mode: 'preset', minutes: REVISION_SESSION_DEFAULT_MINUTES };
}

function saveStoredDuration(mode: 'preset' | 'custom' | 'stopwatch', minutes: number) {
  try {
    localStorage.setItem(STORAGE_DURATION_KEY, JSON.stringify({ mode, minutes }));
  } catch {
    // ignore localStorage errors
  }
}

export const ReviseView: React.FC<ReviseViewProps> = ({
  onSelectTab: _onSelectTab,
  initialFilter = 'all',
  initialChapterId,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dueToday, setDueToday] = useState<RevisionItem[]>([]);
  const [overdue, setOverdue] = useState<RevisionItem[]>([]);
  const [upcoming, setUpcoming] = useState<RevisionItem[]>([]);
  const [totalOverdueCount, setTotalOverdueCount] = useState(0);
  const [showAllOverdue, setShowAllOverdue] = useState(initialFilter === 'overdue');

  // Active Revision Session modal/view
  const [activeRevision, setActiveRevision] = useState<RevisionItem | null>(null);
  const [sessionStage, setSessionStage] = useState<'setup' | 'running' | 'paused' | 'completed'>('setup');
  const [durationMode, setDurationMode] = useState<'preset' | 'custom' | 'stopwatch'>(() => getStoredDuration().mode);
  const [durationMinutes, setDurationMinutes] = useState<number>(() => getStoredDuration().minutes);
  const [customInput, setCustomInput] = useState<string>(() =>
    getStoredDuration().mode === 'custom' ? String(getStoredDuration().minutes) : '30'
  );
  const [durationError, setDurationError] = useState<string | null>(null);

  // Chapter content (breadcrumb, subtopics)
  const [chapterContent, setChapterContent] = useState<{
    breadcrumb: string[];
    subtopics: Array<{ id: string; name: string; status: string; sort_order: number }>;
  } | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [expandedSubtopicId, setExpandedSubtopicId] = useState<string | null>(null);

  // Timer tracking
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [targetSeconds, setTargetSeconds] = useState<number | null>(null);
  const [alarmTriggered, setAlarmTriggered] = useState(false);
  const [isEarlyStopModalOpen, setIsEarlyStopModalOpen] = useState(false);
  const [timerActionError, setTimerActionError] = useState<string | null>(null);

  // Completion state
  const [completingFeedback, setCompletingFeedback] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [completionResult, setCompletionResult] = useState<{
    xp_awarded: number;
    streak_active: boolean;
  } | null>(null);

  // Schedule Revision Modal
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [availableChapters, setAvailableChapters] = useState<any[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(initialChapterId || '');
  const [scheduleDate, setScheduleDate] = useState<string>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [repeatPattern, setRepeatPattern] = useState<'none' | 'every_3_days' | 'weekly'>('none');
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const timerIntervalRef = useRef<any>(null);
  const pingIntervalRef = useRef<any>(null);

  const loadRevisions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.revisions.get({ show_all_overdue: showAllOverdue });
      setDueToday(res.due_today || []);
      setOverdue(res.overdue || []);
      setUpcoming(res.upcoming || []);
      setTotalOverdueCount(res.total_overdue_count || 0);
    } catch (err: any) {
      console.error('Failed to load revisions:', err);
      setError(err.message || 'Unable to load revisions');
    } finally {
      setLoading(false);
    }
  }, [showAllOverdue]);

  useEffect(() => {
    loadRevisions();
  }, [loadRevisions]);

  // Load available chapters for schedule modal
  useEffect(() => {
    if (isScheduleModalOpen) {
      api.plan
        .getAvailableChapters()
        .then((res) => {
          setAvailableChapters(res.chapters || []);
          if (!selectedNodeId && res.chapters?.length > 0) {
            setSelectedNodeId(res.chapters[0].id);
          }
        })
        .catch((err) => console.warn('Could not load chapters for schedule:', err));
    }
  }, [isScheduleModalOpen, selectedNodeId]);

  // Timer runner
  useEffect(() => {
    if (sessionStage === 'running') {
      timerIntervalRef.current = setInterval(() => {
        setSessionSeconds((prev) => {
          const next = prev + 1;
          // Check countdown completion
          if (targetSeconds && next >= targetSeconds && !alarmTriggered) {
            setAlarmTriggered(true);
            ringTimerAlarm();
          }
          return next;
        });
      }, 1000);

      // Ping timer every 30s
      pingIntervalRef.current = setInterval(() => {
        api.timer.ping().catch(() => {});
      }, 30000);
    } else {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
    };
  }, [sessionStage, targetSeconds, alarmTriggered]);

  // Open revision session
  const handleOpenRevisionSession = async (item: RevisionItem) => {
    setActiveRevision(item);
    setSessionStage('setup');
    setSessionSeconds(0);
    setAlarmTriggered(false);
    setIsEarlyStopModalOpen(false);
    setCompletingFeedback(null);
    setCompletionResult(null);
    setTimerActionError(null);
    setExpandedSubtopicId(null);

    // Restore saved duration or defaults
    const saved = getStoredDuration();
    setDurationMode(saved.mode);
    setDurationMinutes(saved.minutes);
    setDurationError(null);

    // Load full chapter content live
    setContentLoading(true);
    try {
      const contentRes = await api.revisions.getChapterContent(item.node_id);
      setChapterContent({
        breadcrumb: contentRes.breadcrumb || [item.chapter_name],
        subtopics: contentRes.subtopics || [],
      });
    } catch (err: any) {
      console.warn('Could not load chapter content:', err);
      const classLabel = formatClassLabel(item.class_name);
      setChapterContent({
        breadcrumb: [
          item.subject_name || 'Subject',
          ...(classLabel ? [classLabel] : []),
          item.chapter_name,
        ],
        subtopics: [],
      });
    } finally {
      setContentLoading(false);
    }
  };

  // Start session with chosen duration
  const handleStartSession = async () => {
    if (!activeRevision) return;
    setDurationError(null);
    setTimerActionError(null);

    let finalMinutes = durationMinutes;
    if (durationMode === 'custom') {
      const parsed = parseInt(customInput, 10);
      if (isNaN(parsed) || parsed < REVISION_SESSION_MIN_SET || parsed > REVISION_SESSION_MAX_SET) {
        setDurationError(
          `Custom duration must be between ${REVISION_SESSION_MIN_SET} and ${REVISION_SESSION_MAX_SET} minutes.`
        );
        return;
      }
      finalMinutes = parsed;
    }

    const isStopwatch = durationMode === 'stopwatch';
    const effectiveTargetSeconds = isStopwatch ? null : finalMinutes * 60;
    setTargetSeconds(effectiveTargetSeconds);
    saveStoredDuration(durationMode, finalMinutes);

    try {
      await api.timer.start({
        node_id: activeRevision.node_id,
        mode: isStopwatch ? 'stopwatch' : 'countdown',
        target_seconds: effectiveTargetSeconds || undefined,
      });
      setSessionStage('running');
    } catch (err: any) {
      if (err.data?.error === 'INVALID_DURATION') {
        setDurationError(err.message || `Duration must be between 5 and 120 minutes.`);
        return;
      }
      if (err.data?.error === 'TIMER_ALREADY_RUNNING') {
        // If timer is already running for this user, adopt running session
        setSessionStage('running');
      } else {
        setTimerActionError(err.message || 'Failed to start session timer');
      }
    }
  };

  // Pause session
  const handlePauseSession = async () => {
    try {
      await api.timer.pause();
      setSessionStage('paused');
    } catch (err: any) {
      console.warn('Failed to pause timer:', err);
      setSessionStage('paused');
    }
  };

  // Resume session
  const handleResumeSession = async () => {
    try {
      await api.timer.resume();
      setSessionStage('running');
    } catch (err: any) {
      console.warn('Failed to resume timer:', err);
      setSessionStage('running');
    }
  };

  // Handle student clicking Stop or Close
  const handleRequestStop = () => {
    if (sessionStage === 'setup' || sessionStage === 'completed') {
      handleCloseSession();
      return;
    }

    const minRequiredSec = REVISION_MIN_SESSION_MINUTES * 60; // 300s
    if (sessionSeconds < minRequiredSec) {
      setIsEarlyStopModalOpen(true);
    } else {
      // 5 min met, pause timer so student can choose Easy/Okay/Hard
      if (sessionStage === 'running') {
        handlePauseSession();
      }
    }
  };

  // Finish without credit (early exit under 5 minutes)
  const handleFinishWithoutCredit = async () => {
    stopTimerAlarm();
    try {
      await api.timer.stop();
    } catch {}
    setIsEarlyStopModalOpen(false);
    handleCloseSession();
    showToast('Session finished without credit. Revision remains due.');
  };

  // Complete revision (rated Easy/Okay/Hard after >= 5 min)
  const handleCompleteRevision = async (feedback: 'easy' | 'okay' | 'hard') => {
    if (!activeRevision) return;
    const minRequiredSec = REVISION_MIN_SESSION_MINUTES * 60; // 300s
    if (sessionSeconds < minRequiredSec) {
      setCompletingFeedback(
        `Revise at least 5 minutes for it to count (${Math.ceil((minRequiredSec - sessionSeconds) / 60)} min remaining).`
      );
      return;
    }

    try {
      setIsCompleting(true);
      setCompletingFeedback(null);
      stopTimerAlarm();

      const res = await api.revisions.complete(activeRevision.id, {
        feedback,
        seconds_studied: sessionSeconds,
      });

      // Stop server timer
      await api.timer.stop().catch(() => {});

      setCompletionResult({
        xp_awarded: res.xp_awarded,
        streak_active: res.streak_active,
      });
      setSessionStage('completed');
    } catch (err: any) {
      console.error('Failed to complete revision:', err);
      setCompletingFeedback(err.message || 'Failed to record revision');
    } finally {
      setIsCompleting(false);
    }
  };

  // Close session modal completely
  const handleCloseSession = () => {
    stopTimerAlarm();
    setActiveRevision(null);
    setSessionStage('setup');
    setSessionSeconds(0);
    setTargetSeconds(null);
    setAlarmTriggered(false);
    setIsEarlyStopModalOpen(false);
    setCompletionResult(null);
    loadRevisions();
  };

  // Delete manual revision
  const handleDeleteManualRevision = async (id: string, chapterName: string) => {
    try {
      await api.revisions.delete(id);
      showToast(`Removed scheduled revision for ${chapterName}`);
      loadRevisions();
    } catch (err: any) {
      showToast(err.message || 'Cannot delete revision');
    }
  };

  // Schedule revision submit
  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setScheduleError(null);
    if (!selectedNodeId || !scheduleDate) {
      setScheduleError('Please pick a chapter and a date');
      return;
    }

    try {
      setIsScheduling(true);
      await api.revisions.schedule({
        node_id: selectedNodeId,
        date: scheduleDate,
        repeat_pattern: repeatPattern,
      });
      setIsScheduleModalOpen(false);
      showToast('Revision scheduled');
      loadRevisions();
    } catch (err: any) {
      if (err.data?.error === 'PAST_DATE_REFUSED') {
        setScheduleError('Past dates are not allowed. Today or later only.');
      } else {
        setScheduleError(err.message || 'Failed to schedule revision');
      }
    } finally {
      setIsScheduling(false);
    }
  };

  // Render Revision Row
  const renderRevisionRow = (item: RevisionItem, isOverdue = false) => {
    return (
      <div
        key={item.id}
        id={`rev-item-${item.id}`}
        className={`p-4 sm:p-5 rounded-2xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
          isOverdue
            ? 'bg-[#FFFBF8] dark:bg-[#251A18] border-[#E8DDE0] dark:border-[#4A383C]'
            : 'bg-white dark:bg-[#1E1719] border-[#E8DDE0] dark:border-[#3E2730]'
        }`}
      >
        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-sm sm:text-base text-[#241B1D] dark:text-white truncate">
              {item.chapter_name}
            </h3>
            {item.is_manual ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBF3FF] text-[#1D4ED8] dark:bg-[#1E293B] dark:text-[#93C5FD]">
                Scheduled by you
              </span>
            ) : (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0F4] text-[#7B3F57] dark:bg-[#3D2930] dark:text-[#FFB7C5]">
                Suggested
              </span>
            )}
            {item.repeat_pattern && item.repeat_pattern !== 'none' && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#4B5563] dark:bg-[#2F272B] dark:text-[#B09FA3]">
                {item.repeat_pattern === 'every_3_days' ? 'Every 3 days' : 'Weekly'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
            <span className="font-medium text-[#241B1D] dark:text-[#E8DDE0]">
              {item.subject_name}
            </span>
            {formatClassLabel(item.class_name) && (
              <>
                <span>·</span>
                <span className="px-2 py-0.5 rounded-md bg-[#FAF4F6] dark:bg-[#2A1B22] font-semibold text-[11px]">
                  {formatClassLabel(item.class_name)}
                </span>
              </>
            )}
            <span>·</span>
            <span className="text-[11px]">
              Scheduled: {item.scheduled_date}
            </span>
            {item.last_studied_date && (
              <>
                <span>·</span>
                <span className="text-[11px]">
                  Last studied: {item.last_studied_date}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {item.is_manual && (
            <button
              type="button"
              id={`btn-delete-manual-rev-${item.id}`}
              onClick={() => handleDeleteManualRevision(item.id, item.chapter_name)}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-[#8B7C7E] dark:text-[#A8989B] hover:text-[#B91C1C] hover:bg-[#FDF2F2] dark:hover:bg-[#381B1F] transition-colors cursor-pointer"
              title="Delete this revision"
              aria-label={`Delete ${item.chapter_name}`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            id={`btn-start-revision-${item.id}`}
            onClick={() => handleOpenRevisionSession(item)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Start revision
          </button>
        </div>
      </div>
    );
  };

  // Format seconds to mm:ss
  const formatTime = (totalSec: number) => {
    const mins = Math.floor(Math.max(0, totalSec) / 60);
    const secs = Math.max(0, totalSec) % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div id="revise-screen" className="flex flex-col gap-6 max-w-4xl mx-auto w-full animate-fadeIn pb-16">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-[#241B1D] text-white px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg animate-fadeIn flex items-center gap-2">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#241B1D] dark:text-white">
            Revise
          </h1>
          <p className="text-xs sm:text-sm text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5">
            Spaced repetition and your scheduled reviews. Revisions come first.
          </p>
        </div>

        <button
          type="button"
          id="btn-open-schedule-modal"
          onClick={() => setIsScheduleModalOpen(true)}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1.5 cursor-pointer shadow-xs self-start sm:self-auto transition-all"
        >
          <Plus className="w-4 h-4" />
          Schedule a revision
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-8 h-8 text-[#7B3F57] dark:text-[#D48B9D] animate-spin" />
          <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">Loading revisions...</p>
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs">
          {error}
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {/* 1. Due Today Section */}
          <section id="section-due-today" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base sm:text-lg text-[#241B1D] dark:text-white flex items-center gap-2">
                <span>Due today</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#FFF0F4] text-[#7B3F57] dark:bg-[#3D2930] dark:text-[#FFB7C5] font-semibold">
                  {dueToday.length}
                </span>
              </h2>
            </div>

            {dueToday.length === 0 ? (
              <div className="p-6 rounded-2xl border border-dashed border-[#E8DDE0] dark:border-[#3E2730] text-center text-xs text-[#6B5A5C] dark:text-[#C9B7B9] bg-white dark:bg-[#1E1719]">
                All revisions for today are complete! Keep up the good work.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {dueToday.map((item) => renderRevisionRow(item, false))}
              </div>
            )}
          </section>

          {/* 2. Overdue Section */}
          {overdue.length > 0 && (
            <section id="section-overdue" className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="font-display font-bold text-base sm:text-lg text-[#B91C1C] dark:text-[#FCA5A5] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    <span>Overdue</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 font-semibold">
                  {totalOverdueCount}
                </span>
                  </h2>
                </div>

                {totalOverdueCount > 5 && (
                  <button
                    type="button"
                    id="btn-toggle-show-all-overdue"
                    onClick={() => setShowAllOverdue((v) => !v)}
                    className="text-xs font-semibold text-[#7B3F57] dark:text-[#D48B9D] hover:underline cursor-pointer"
                  >
                    {showAllOverdue ? 'Show top 5' : `Show all (${totalOverdueCount})`}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3">
                {overdue.map((item) => renderRevisionRow(item, true))}
              </div>
            </section>
          )}

          {/* 3. Upcoming (7 days) Section */}
          <section id="section-upcoming" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base sm:text-lg text-[#241B1D] dark:text-white flex items-center gap-2">
                <span>Upcoming (Next 7 days)</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#4B5563] dark:bg-[#2F272B] dark:text-[#B09FA3] font-semibold">
                  {upcoming.length}
                </span>
              </h2>
            </div>

            {upcoming.length === 0 ? (
              <div className="p-6 rounded-2xl border border-dashed border-[#E8DDE0] dark:border-[#3E2730] text-center text-xs text-[#6B5A5C] dark:text-[#C9B7B9] bg-white dark:bg-[#1E1719]">
                No upcoming revisions scheduled in the next 7 days.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {upcoming.map((item) => renderRevisionRow(item, false))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Active Revision Session Modal (Layout: Timer Card on top sticky on 390px, chapter content below) */}
      {activeRevision && (
        <div
          id="modal-revision-session"
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
        >
          <div className="bg-white dark:bg-[#1E1719] rounded-2xl border border-[#E8DDE0] dark:border-[#3E2730] max-w-3xl w-full p-4 sm:p-6 flex flex-col gap-5 shadow-2xl max-h-[92vh] overflow-y-auto relative">
            {/* Header with Title & Close button */}
            <div className="flex items-start justify-between gap-4 border-b border-[#E8DDE0] dark:border-[#3E2730] pb-3">
              <div>
                <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] uppercase tracking-wider">
                  Revision session
                </span>
                <h2 className="font-display font-bold text-lg sm:text-xl text-[#241B1D] dark:text-white">
                  {activeRevision.chapter_name}
                </h2>
                {/* Live Breadcrumb: Exam > [Class >] Subject > Chapter */}
                <div className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5 flex flex-wrap items-center gap-1">
                  {chapterContent?.breadcrumb ? (
                    chapterContent.breadcrumb.map((crumb, idx) => (
                      <React.Fragment key={idx}>
                        {idx > 0 && <span className="opacity-60">&gt;</span>}
                        <span className={idx === chapterContent.breadcrumb.length - 1 ? 'font-semibold text-[#241B1D] dark:text-white' : ''}>
                          {crumb}
                        </span>
                      </React.Fragment>
                    ))
                  ) : (
                    <span>
                      {activeRevision.subject_name}
                      {formatClassLabel(activeRevision.class_name) ? ` · ${formatClassLabel(activeRevision.class_name)}` : ''}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                id="btn-close-revision-session"
                onClick={handleRequestStop}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[#8B7C7E] hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
                title="Close session"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Completion Screen celebration */}
            {sessionStage === 'completed' && completionResult ? (
              <div className="flex flex-col items-center justify-center py-8 gap-4 text-center animate-fadeIn">
                <div className="w-14 h-14 rounded-full bg-green-100 dark:bg-green-950 flex items-center justify-center text-green-600 dark:text-green-400">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">
                    Revision complete!
                  </h3>
                  <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-1">
                    Your memory retention has been refreshed and next revision scheduled.
                  </p>
                </div>
                {completionResult.xp_awarded > 0 && (
                  <div className="px-4 py-2 rounded-xl bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold flex items-center gap-2">
                    <Award className="w-4 h-4" />
                    +{completionResult.xp_awarded} XP awarded
                  </div>
                )}
                <button
                  type="button"
                  id="btn-revision-done"
                  onClick={handleCloseSession}
                  className="mt-2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-6 py-2.5 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 shadow-xs cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                {/* 1. TOP STICKY TIMER CARD (sticky on 390px) */}
                <div
                  id="revision-timer-card"
                  className="sticky top-0 z-20 bg-[#FAF4F6] dark:bg-[#2A1B22] border border-[#E8DDE0] dark:border-[#3E2730] rounded-xl p-4 flex flex-col gap-3 shadow-xs"
                >
                  {sessionStage === 'setup' ? (
                    /* Duration Selector before starting */
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#241B1D] dark:text-white flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-[#7B3F57] dark:text-[#D48B9D]" />
                          Choose revision duration:
                        </span>
                        <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                          Default: 15 min · Minimum 5 min to count
                        </span>
                      </div>

                      {/* Chips: 10, 15, 25, 45, custom, open-ended */}
                      <div className="flex flex-wrap items-center gap-2">
                        {[10, 15, 25, 45].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            id={`btn-duration-chip-${mins}`}
                            onClick={() => {
                              setDurationMode('preset');
                              setDurationMinutes(mins);
                              setDurationError(null);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              durationMode === 'preset' && durationMinutes === mins
                                ? 'bg-[#7B3F57] text-white border-[#7B3F57] shadow-xs'
                                : 'bg-white dark:bg-[#1E1719] text-[#241B1D] dark:text-white border-[#E8DDE0] dark:border-[#3E2730] hover:border-[#7B3F57]'
                            }`}
                          >
                            {mins} min
                          </button>
                        ))}

                        <button
                          type="button"
                          id="btn-duration-custom"
                          onClick={() => {
                            setDurationMode('custom');
                            setDurationError(null);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            durationMode === 'custom'
                              ? 'bg-[#7B3F57] text-white border-[#7B3F57] shadow-xs'
                              : 'bg-white dark:bg-[#1E1719] text-[#241B1D] dark:text-white border-[#E8DDE0] dark:border-[#3E2730] hover:border-[#7B3F57]'
                          }`}
                        >
                          Custom
                        </button>

                        <button
                          type="button"
                          id="btn-duration-open-ended"
                          onClick={() => {
                            setDurationMode('stopwatch');
                            setDurationMinutes(0);
                            setDurationError(null);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            durationMode === 'stopwatch'
                              ? 'bg-[#7B3F57] text-white border-[#7B3F57] shadow-xs'
                              : 'bg-white dark:bg-[#1E1719] text-[#241B1D] dark:text-white border-[#E8DDE0] dark:border-[#3E2730] hover:border-[#7B3F57]'
                          }`}
                        >
                          Open-ended (Stopwatch)
                        </button>
                      </div>

                      {/* Custom input box */}
                      {durationMode === 'custom' && (
                        <div className="flex items-center gap-2 mt-1">
                          <label className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                            Minutes (5 to 120):
                          </label>
                          <input
                            type="number"
                            id="input-custom-duration"
                            min={REVISION_SESSION_MIN_SET}
                            max={REVISION_SESSION_MAX_SET}
                            value={customInput}
                            onChange={(e) => {
                              setCustomInput(e.target.value);
                              setDurationError(null);
                            }}
                            className="w-20 px-2.5 py-1 rounded-lg border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719] text-xs font-bold text-[#241B1D] dark:text-white focus:outline-none focus:border-[#7B3F57]"
                          />
                        </div>
                      )}

                      {/* Error or validation message */}
                      {durationError && (
                        <div id="duration-error-msg" className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{durationError}</span>
                        </div>
                      )}

                      {timerActionError && (
                        <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs">
                          {timerActionError}
                        </div>
                      )}

                      <div className="flex items-center justify-end pt-1">
                        <button
                          type="button"
                          id="btn-start-session-timer"
                          onClick={handleStartSession}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-5 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 gap-1.5 cursor-pointer shadow-xs transition-all"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Start session
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Active Session Running / Paused Display */
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <Clock className="w-5 h-5 text-[#7B3F57] dark:text-[#D48B9D]" />
                          <div>
                            <div className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] font-medium">
                              {targetSeconds ? 'Time remaining' : 'Focused elapsed time'}
                              {sessionStage === 'paused' && ' (Paused)'}
                            </div>
                            <div className="font-mono text-2xl font-bold text-[#241B1D] dark:text-white">
                              {targetSeconds
                                ? formatTime(targetSeconds - sessionSeconds)
                                : formatTime(sessionSeconds)}
                            </div>
                          </div>
                        </div>

                        {/* 5-minute requirement indicator */}
                        <div className="text-right">
                          <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                            Minimum 5 minutes required
                          </span>
                          <div className="text-xs font-semibold text-[#7B3F57] dark:text-[#D48B9D]">
                            {sessionSeconds >= 300
                              ? 'Goal met ✓'
                              : `${Math.ceil((300 - sessionSeconds) / 60)} min left`}
                          </div>
                        </div>
                      </div>

                      {/* Controls: Pause / Resume / Stop */}
                      <div className="flex items-center justify-between pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                        <div className="flex items-center gap-2">
                          {sessionStage === 'running' ? (
                            <button
                              type="button"
                              id="btn-pause-session"
                              onClick={handlePauseSession}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719] text-xs font-bold text-[#241B1D] dark:text-white hover:bg-[#FAF4F6] gap-1 cursor-pointer"
                            >
                              <Pause className="w-3.5 h-3.5" />
                              Pause
                            </button>
                          ) : (
                            <button
                              type="button"
                              id="btn-resume-session"
                              onClick={handleResumeSession}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719] text-xs font-bold text-[#241B1D] dark:text-white hover:bg-[#FAF4F6] gap-1 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              Resume
                            </button>
                          )}

                          <button
                            type="button"
                            id="btn-stop-session"
                            onClick={handleRequestStop}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs font-bold text-red-700 dark:text-red-300 hover:bg-red-100 gap-1 cursor-pointer"
                          >
                            Stop
                          </button>
                        </div>

                        {/* Alarm notice */}
                        {alarmTriggered && (
                          <span className="text-xs font-bold text-[#7B3F57] dark:text-[#D48B9D] animate-pulse">
                            Countdown finished!
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Early Stop Confirmation Modal / Notice */}
                {isEarlyStopModalOpen && (
                  <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex flex-col gap-3 animate-fadeIn">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="font-bold text-sm">
                        Revise at least 5 minutes for it to count
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed">
                      You have focused for {Math.floor(sessionSeconds / 60)}m {sessionSeconds % 60}s. If you finish now, no XP or streak credit will be awarded and this chapter will stay due for revision.
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        id="btn-early-continue"
                        onClick={() => setIsEarlyStopModalOpen(false)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719] text-xs font-bold text-[#241B1D] dark:text-white hover:bg-[#FAF4F6] cursor-pointer"
                      >
                        Continue
                      </button>
                      <button
                        type="button"
                        id="btn-finish-without-credit"
                        onClick={handleFinishWithoutCredit}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer shadow-xs"
                      >
                        Finish without credit
                      </button>
                    </div>
                  </div>
                )}

                {/* 2. CHAPTER CONTENT BELOW TIMER */}
                <div className="flex flex-col gap-5 pt-2">
                  {/* Study Pack & Ask AI (Coming Soon Controls - REUSED from Study) */}
                  <div className="flex flex-col gap-1 p-2 rounded-xl bg-[#FAF4F6] dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730]">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        id="btn-revision-study-pack"
                        onClick={() => {
                          window.location.href = `/study?tab=notes&chapter=${activeRevision?.node_id || ''}`;
                        }}
                        title="Open study pack"
                        className="p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFE5EC] dark:hover:bg-[#432330] flex items-center justify-center gap-1.5 cursor-pointer transition-colors min-h-[44px] min-w-[44px]"
                      >
                        <Package className="w-3.5 h-3.5" />
                        <span>Study pack</span>
                      </button>
                      <button
                        type="button"
                        disabled
                        id="btn-revision-ask-ai"
                        title="Coming soon"
                        className="p-2.5 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] font-bold text-[#7B3F57] dark:text-[#D48B9D] opacity-60 cursor-not-allowed flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px]"
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>Ask AI</span>
                      </button>
                    </div>
                    <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3] text-center">
                      Ask AI: Coming soon
                    </span>
                  </div>

                  {/* Subtopics List */}
                  {contentLoading ? (
                    <div className="py-4 flex items-center justify-center text-xs text-[#6B5A5C]">
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      Loading chapter subtopics...
                    </div>
                  ) : chapterContent && chapterContent.subtopics.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <h3 className="font-bold text-xs uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9]">
                        Subtopics ({chapterContent.subtopics.length})
                      </h3>
                      <div className="flex flex-col gap-1.5">
                        {chapterContent.subtopics.map((sub) => {
                          const isExpanded = expandedSubtopicId === sub.id;
                          return (
                            <div
                              key={sub.id}
                              id={`row-subtopic-${sub.id}`}
                              className="rounded-xl border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FAF4F6] dark:bg-[#25181D] overflow-hidden"
                            >
                              <div
                                onClick={() => setExpandedSubtopicId(isExpanded ? null : sub.id)}
                                className="p-3 flex items-center justify-between cursor-pointer hover:opacity-90 select-none"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs font-semibold text-[#241B1D] dark:text-white truncate">
                                    {sub.name}
                                  </span>
                                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-[#1E1719] text-[#6B5A5C] dark:text-[#C9B7B9] font-medium">
                                    {sub.status || 'untouched'}
                                  </span>
                                </div>
                                <div className="text-xs text-[#7B3F57] dark:text-[#D48B9D] flex items-center gap-1">
                                  <span className="text-[11px]">{isExpanded ? 'Hide notes' : 'View notes'}</span>
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="p-3 border-t border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719]">
                                  <NotesBlock
                                    nodeId={sub.id}
                                    nodeName={sub.name}
                                    level="subtopic"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Chapter Notes Area (Uses EXISTING NotesBlock) */}
                  <div className="flex flex-col gap-2">
                    <h3 className="font-bold text-xs uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9] flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      Chapter Notes
                    </h3>
                    <NotesBlock
                      nodeId={activeRevision.node_id}
                      nodeName={activeRevision.chapter_name}
                      level="chapter"
                    />
                  </div>
                </div>

                {/* Feedback error message */}
                {completingFeedback && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{completingFeedback}</span>
                  </div>
                )}

                {/* Rate Revision: Easy / Okay / Hard buttons (Available once session has 5+ min focused) */}
                <div className="flex flex-col gap-2 pt-3 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
                      How well did you recall this chapter?
                    </span>
                    <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                      {sessionSeconds >= 300
                        ? 'Rating completes revision & records spaced gap'
                        : 'Requires at least 5 minutes to complete'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <button
                      type="button"
                      id="btn-rev-feedback-easy"
                      disabled={sessionSeconds < 300 || isCompleting}
                      onClick={() => handleCompleteRevision('easy')}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-1 transition-all shadow-xs ${
                        sessionSeconds >= 300
                          ? 'border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] hover:bg-green-50 dark:hover:bg-green-950/30 hover:border-green-400 cursor-pointer'
                          : 'opacity-50 cursor-not-allowed border-[#E8DDE0] dark:border-[#3E2730] bg-gray-50 dark:bg-gray-900'
                      }`}
                    >
                      <span className="text-base">😌</span>
                      <span className="text-xs font-bold text-green-700 dark:text-green-300">Easy</span>
                      <span className="text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">Longer gap</span>
                    </button>

                    <button
                      type="button"
                      id="btn-rev-feedback-okay"
                      disabled={sessionSeconds < 300 || isCompleting}
                      onClick={() => handleCompleteRevision('okay')}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-1 transition-all shadow-xs ${
                        sessionSeconds >= 300
                          ? 'border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:border-blue-400 cursor-pointer'
                          : 'opacity-50 cursor-not-allowed border-[#E8DDE0] dark:border-[#3E2730] bg-gray-50 dark:bg-gray-900'
                      }`}
                    >
                      <span className="text-base">🙂</span>
                      <span className="text-xs font-bold text-blue-700 dark:text-blue-300">Okay</span>
                      <span className="text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">Normal gap</span>
                    </button>

                    <button
                      type="button"
                      id="btn-rev-feedback-hard"
                      disabled={sessionSeconds < 300 || isCompleting}
                      onClick={() => handleCompleteRevision('hard')}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-1 transition-all shadow-xs ${
                        sessionSeconds >= 300
                          ? 'border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:border-amber-400 cursor-pointer'
                          : 'opacity-50 cursor-not-allowed border-[#E8DDE0] dark:border-[#3E2730] bg-gray-50 dark:bg-gray-900'
                      }`}
                    >
                      <span className="text-base">😓</span>
                      <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Hard</span>
                      <span className="text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">Review soon</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Schedule a Revision Modal */}
      {isScheduleModalOpen && (
        <div
          id="modal-schedule-revision"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
        >
          <div className="bg-white dark:bg-[#1E1719] rounded-2xl border border-[#E8DDE0] dark:border-[#3E2730] max-w-md w-full p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8DDE0] dark:border-[#3E2730] pb-3">
              <h3 className="font-display font-bold text-base sm:text-lg text-[#241B1D] dark:text-white">
                Schedule a revision
              </h3>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8B7C7E] hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleScheduleSubmit} className="flex flex-col gap-4">
              {scheduleError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs">
                  {scheduleError}
                </div>
              )}

              {/* Chapter Selection */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-[#241B1D] dark:text-white">
                  Chapter
                </label>
                <select
                  id="select-schedule-chapter"
                  value={selectedNodeId}
                  onChange={(e) => setSelectedNodeId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FAF4F6] dark:bg-[#25181D] text-xs font-semibold text-[#241B1D] dark:text-white focus:outline-none focus:border-[#7B3F57]"
                >
                  {availableChapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.subjectName ? `${ch.subjectName} · ` : ''}{ch.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Date Selection */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-[#241B1D] dark:text-white">
                  Date
                </label>
                <input
                  type="date"
                  id="input-schedule-date"
                  value={scheduleDate}
                  min={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FAF4F6] dark:bg-[#25181D] text-xs font-semibold text-[#241B1D] dark:text-white focus:outline-none focus:border-[#7B3F57]"
                  required
                />
                <span className="text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                  Today or later only. Past dates are refused.
                </span>
              </div>

              {/* Repeat Pattern */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-[#241B1D] dark:text-white">
                  Repeat
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setRepeatPattern('none')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      repeatPattern === 'none'
                        ? 'bg-[#7B3F57] text-white border-[#7B3F57]'
                        : 'bg-white dark:bg-[#25181D] text-[#6B5A5C] dark:text-[#C9B7B9] border-[#E8DDE0] dark:border-[#3E2730]'
                    }`}
                  >
                    Once
                  </button>
                  <button
                    type="button"
                    onClick={() => setRepeatPattern('every_3_days')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      repeatPattern === 'every_3_days'
                        ? 'bg-[#7B3F57] text-white border-[#7B3F57]'
                        : 'bg-white dark:bg-[#25181D] text-[#6B5A5C] dark:text-[#C9B7B9] border-[#E8DDE0] dark:border-[#3E2730]'
                    }`}
                  >
                    Every 3 days
                  </button>
                  <button
                    type="button"
                    onClick={() => setRepeatPattern('weekly')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      repeatPattern === 'weekly'
                        ? 'bg-[#7B3F57] text-white border-[#7B3F57]'
                        : 'bg-white dark:bg-[#25181D] text-[#6B5A5C] dark:text-[#C9B7B9] border-[#E8DDE0] dark:border-[#3E2730]'
                    }`}
                  >
                    Weekly
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                <button
                  type="button"
                  onClick={() => setIsScheduleModalOpen(false)}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#FAF4F6] dark:hover:bg-[#25181D] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-submit-schedule-revision"
                  disabled={isScheduling}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-5 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isScheduling ? 'Scheduling...' : 'Save revision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

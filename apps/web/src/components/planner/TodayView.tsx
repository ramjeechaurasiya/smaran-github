import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  X,
  Plus,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  BookOpen,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { PlanTodayPicker } from './PlanTodayPicker.js';
import { CloseTheDayCard } from './CloseTheDayCard.js';
import { formatClassLabel } from '@smaran/shared';

export interface TodayViewProps {
  onSelectTab?: (tab: 'subjects' | 'planner' | 'today' | 'revise') => void;
  onOpenTimer?: (chapterId?: string) => void;
}

interface PlanItem {
  id: string;
  plan_date: string;
  node_id: string;
  subtopic_id?: string | null;
  target_minutes?: number | null;
  sort_order: number;
  is_revision?: boolean;
  chapter_name: string;
  subject_name: string;
  class_name: string;
  class_id?: string | null;
  chapter_status: string;
  seconds_studied: number;
  minutes_studied: number;
}

interface AlsoStudiedItem {
  node_id: string;
  chapter_name: string;
  subject_name: string;
  class_name: string;
  class_id?: string | null;
  chapter_status: string;
  seconds_studied: number;
  minutes_studied: number;
}

export const TodayView: React.FC<TodayViewProps> = ({ onSelectTab: _onSelectTab, onOpenTimer }) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [date, setDate] = useState<string>('');
  const [planItems, setPlanItems] = useState<PlanItem[]>([]);
  const [alsoStudied, setAlsoStudied] = useState<AlsoStudiedItem[]>([]);
  const [dueRevisions, setDueRevisions] = useState<any[]>([]);
  const [totalFocusMinutes, setTotalFocusMinutes] = useState<number>(0);
  const [isClosed, setIsClosed] = useState<boolean>(false);
  const [closedRecord, setClosedRecord] = useState<any>(null);
  const [todayXp, setTodayXp] = useState<number>(0);
  const [streakDays, setStreakDays] = useState<number>(0);

  // Exam info for countdown
  const [examName, setExamName] = useState<string>('');
  const [daysRemaining, setDaysRemaining] = useState<number | null>(null);

  // Picker modal state
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('openPicker') === 'true';
    }
    return false;
  });

  useEffect(() => {
    const handler = () => setIsPickerOpen(true);
    window.addEventListener('smaran:open-plan-picker', handler);
    return () => window.removeEventListener('smaran:open-plan-picker', handler);
  }, []);

  // Toast / feedback message
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadTodayData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch Today summary from P1 API
      const todayRes = await api.today.get();
      setDate(todayRes.date);
      setPlanItems(todayRes.plan_items || []);
      setAlsoStudied(todayRes.also_studied || []);
      setTotalFocusMinutes(todayRes.total_focus_minutes || 0);
      setIsClosed(!!todayRes.is_closed);
      setClosedRecord(todayRes.closed_record || null);
      setTodayXp(todayRes.xp_today || 0);
      setStreakDays(todayRes.streak || 0);

      // Fetch exam countdown from dashboard summary
      try {
        const summaryRes = await api.dashboard.getSummary();
        if (summaryRes.greeting) {
          setExamName(summaryRes.greeting.examType || '');
          setDaysRemaining(
            typeof summaryRes.greeting.daysRemaining === 'number'
              ? summaryRes.greeting.daysRemaining
              : null
          );
        }
      } catch (sumErr) {
        console.warn('Could not fetch exam countdown:', sumErr);
      }

      // Fetch revisions due today
      try {
        const revRes = await api.revisions.get();
        setDueRevisions(revRes.due_today || []);
      } catch (revErr) {
        console.warn('Could not fetch revisions due today:', revErr);
      }
    } catch (err: any) {
      console.error('Failed to load Today view data:', err);
      setError(err.message || 'Unable to load today’s plan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTodayData();
  }, [loadTodayData]);

  // Formatted date string (e.g. "Tuesday, 16 October")
  const formattedDate = useMemo(() => {
    if (!date) {
      return new Date().toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
    }
    const [y, m, d] = date.split('-').map(Number);
    const dObj = new Date(y, m - 1, d);
    return dObj.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }, [date]);

  // Start focus session on chapter
  const handleStartFocus = (chapterId: string) => {
    // 1. Dispatch custom event for AppShell / FocusTimerPanel
    window.dispatchEvent(
      new CustomEvent('smaran:open-focus-timer', {
        detail: { chapterId },
      })
    );
    // 2. Call prop if provided
    if (onOpenTimer) {
      onOpenTimer(chapterId);
    }
  };

  // Remove plan item
  const handleRemovePlan = async (itemId: string, chapterName: string) => {
    try {
      await api.plan.delete(itemId);
      setPlanItems((prev) => prev.filter((p) => p.id !== itemId));
      showToast(`Removed ${chapterName} from today’s plan`);
    } catch (err: any) {
      console.error('Failed to delete plan item:', err);
      showToast(err.message || 'Failed to remove plan item');
    }
  };

  const handleAddRevisionToToday = async (nodeId: string, chapterName: string) => {
    try {
      await api.revisions.planToday({ node_id: nodeId });
      showToast(`Added ${chapterName} to today’s plan`);
      await loadTodayData();
    } catch (err: any) {
      console.error('Failed to add revision to today:', err);
      showToast(err.message || 'Failed to add revision to today’s plan');
    }
  };

  // Set of planned node IDs for picker
  const plannedNodeIds = useMemo(() => {
    return new Set(planItems.map((p) => p.node_id));
  }, [planItems]);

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

  return (
    <div id="today-screen-container" className="flex flex-col gap-6 max-w-4xl mx-auto w-full pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#241B1D] text-white dark:bg-white dark:text-[#241B1D] px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg flex items-center gap-2 animate-in fade-in duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. Header (Today + date + exam countdown) */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 pb-1 border-b border-[#E8DDE0] dark:border-[#3E2730]">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#241B1D] dark:text-white flex items-center gap-2.5">
            <span>Today</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5">
            <span>{formattedDate}</span>
            {daysRemaining !== null && (
              <>
                <span className="mx-2">·</span>
                <span className="font-medium text-[#7B3F57] dark:text-[#D48B9D]">
                  {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'} {examName ? `until ${examName}` : 'remaining'}
                </span>
              </>
            )}
          </p>
        </div>

        {/* Top actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            id="btn-plan-today-header"
            onClick={() => setIsPickerOpen(true)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Plan today
          </button>
          <button
            type="button"
            id="btn-start-focus-header"
            onClick={() => handleStartFocus('')}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#25181D] text-[#7B3F57] dark:text-[#D48B9D] border border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#FAF4F6] dark:hover:bg-[#321B24] flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Start focus
          </button>
        </div>
      </header>

      {/* Loading state */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#6B5A5C] dark:text-[#C9B7B9]">
          <RefreshCw className="w-7 h-7 animate-spin text-[#7B3F57] dark:text-[#D48B9D]" />
          <p className="text-xs">Loading today’s plan...</p>
        </div>
      ) : error ? (
        <div className="py-14 flex flex-col items-center justify-center text-center gap-3 bg-white dark:bg-[#1E1719] rounded-2xl border border-[#E8DDE0] dark:border-[#3E2730] p-6">
          <AlertCircle className="w-8 h-8 text-[#B91C1C] dark:text-[#FCA5A5]" />
          <p className="text-sm font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">{error}</p>
          <button
            type="button"
            onClick={loadTodayData}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 cursor-pointer shadow-sm"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* 2. Aaj ka plan section */}
          <section id="section-today-plan" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base sm:text-lg text-[#241B1D] dark:text-white">
                Today's plan
              </h2>
              {planItems.length > 0 && (
                <span className="text-xs font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
                  {planItems.length} {planItems.length === 1 ? 'chapter' : 'chapters'}
                </span>
              )}
            </div>

            {/* Empty state when planItems is empty */}
            {planItems.length === 0 ? (
              <div
                id="today-empty-plan-card"
                className="p-6 sm:p-8 rounded-2xl border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719] text-center flex flex-col items-center justify-center gap-4 shadow-xs"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#FAF4F6] dark:bg-[#2A1B22] flex items-center justify-center text-[#7B3F57] dark:text-[#D48B9D]">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div className="max-w-md">
                  <p className="text-sm sm:text-base font-semibold text-[#241B1D] dark:text-white">
                    Nothing planned yet. Pick a chapter, or just start a focus session.
                  </p>
                  <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-1">
                    Studying comes first. You get full credit even without planning.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
                  <button
                    type="button"
                    id="btn-empty-plan-today"
                    onClick={() => setIsPickerOpen(true)}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    Plan today
                  </button>
                  <button
                    type="button"
                    id="btn-empty-start-focus"
                    onClick={() => handleStartFocus('')}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-white dark:bg-[#25181D] text-[#7B3F57] dark:text-[#D48B9D] border border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#FAF4F6] dark:hover:bg-[#321B24] flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Start focus
                  </button>
                </div>
              </div>
            ) : (
              /* Plan Cards List */
              <div className="grid grid-cols-1 gap-3">
                {planItems.map((item) => {
                  const targetMin = item.target_minutes;
                  const studiedMin = item.minutes_studied || 0;
                  const progressPercent = targetMin
                    ? Math.min(100, Math.round((studiedMin / targetMin) * 100))
                    : studiedMin > 0
                    ? 100
                    : 0;

                  return (
                    <div
                      key={item.id}
                      id={`plan-card-${item.id}`}
                      className="p-4 sm:p-5 rounded-2xl border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719] flex flex-col gap-3 shadow-xs hover:border-[#7B3F57] transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-col gap-1 min-w-0 flex-1">
                          <h3 className="font-bold text-sm sm:text-base text-[#241B1D] dark:text-white truncate">
                            {item.chapter_name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                            <span className="font-medium text-[#241B1D] dark:text-[#E8DDE0]">
                              {item.subject_name}
                            </span>
                            {formatClassLabel(item.class_name || item.class_id) && (
                              <>
                                <span>·</span>
                                <span className="px-2 py-0.5 rounded-md bg-[#FAF4F6] dark:bg-[#2A1B22] font-semibold text-[11px]">
                                  {formatClassLabel(item.class_name || item.class_id)}
                                </span>
                              </>
                            )}
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusChipStyle(item.chapter_status)}`}>
                              {getStatusDisplay(item.chapter_status)}
                            </span>
                            {item.is_revision && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFF0F4] text-[#7B3F57] dark:bg-[#3D2930] dark:text-[#FFB7C5]">
                                Revision
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Remove button (x) */}
                        <button
                          type="button"
                          onClick={() => handleRemovePlan(item.id, item.chapter_name)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8B7C7E] dark:text-[#A8989B] hover:text-[#B91C1C] hover:bg-[#FDF2F2] dark:hover:bg-[#381B1F] transition-colors cursor-pointer shrink-0"
                          title="Remove from today's plan"
                          aria-label={`Remove ${item.chapter_name}`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Progress Bar & Minutes display */}
                      <div className="flex flex-col gap-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
                          <span>
                            {targetMin ? `${studiedMin} of ${targetMin} min` : `${studiedMin} min`}
                          </span>
                          {targetMin && (
                            <span>{progressPercent}%</span>
                          )}
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#F3EDEE] dark:bg-[#321B24] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#7B3F57] dark:bg-[#D48B9D] transition-all duration-300"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      </div>

                      {/* Card Action: Start Focus */}
                      <div className="flex items-center justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => handleStartFocus(item.node_id)}
                          className="px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Start
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2B. Revise Due Section (Only rendered if revisions are due today) */}
          {dueRevisions.length > 0 && (
            <section id="section-revise-due" className="flex flex-col gap-3 pt-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display font-bold text-base sm:text-lg text-[#241B1D] dark:text-white">
                    Revise due today
                  </h2>
                  <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                    Spaced revisions due today. Add to your plan to stay on track.
                  </p>
                </div>
                <span className="text-xs font-medium text-[#7B3F57] dark:text-[#D48B9D]">
                  {dueRevisions.length} due
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {dueRevisions.map((rev) => {
                  const isAlreadyPlanned = plannedNodeIds.has(rev.node_id);
                  return (
                    <div
                      key={rev.id}
                      id={`revise-due-card-${rev.id}`}
                      className="p-4 sm:p-5 rounded-2xl border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FFFBF8] dark:bg-[#1E1719] flex items-center justify-between gap-3 shadow-xs"
                    >
                      <div className="flex flex-col gap-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-sm sm:text-base text-[#241B1D] dark:text-white truncate">
                            {rev.chapter_name}
                          </h3>
                          {rev.is_manual ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBF3FF] text-[#1D4ED8] dark:bg-[#1E293B] dark:text-[#93C5FD]">
                              Scheduled by you
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF0F4] text-[#7B3F57] dark:bg-[#3D2930] dark:text-[#FFB7C5]">
                              Suggested
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                          <span className="font-medium text-[#241B1D] dark:text-[#E8DDE0]">
                            {rev.subject_name}
                          </span>
                          {formatClassLabel(rev.class_name || rev.class_id) && (
                            <>
                              <span>·</span>
                              <span className="px-2 py-0.5 rounded-md bg-[#FAF4F6] dark:bg-[#2A1B22] font-semibold text-[11px]">
                                {formatClassLabel(rev.class_name || rev.class_id)}
                              </span>
                            </>
                          )}
                          {rev.last_studied_date && (
                            <>
                              <span>·</span>
                              <span className="text-[11px]">
                                Last studied: {rev.last_studied_date}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isAlreadyPlanned ? (
                          <span className="text-xs font-semibold text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40 px-3 py-1.5 rounded-xl flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Planned
                          </span>
                        ) : (
                          <button
                            type="button"
                            id={`btn-add-revision-to-today-${rev.id}`}
                            onClick={() => handleAddRevisionToToday(rev.node_id, rev.chapter_name)}
                            className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1 cursor-pointer shadow-xs transition-all"
                            title="Add to today's plan"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add to today
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. Also Studied Section (Unplanned study counts fully, normal style, NO warning colour) */}
          {alsoStudied.length > 0 && (
            <section id="section-also-studied" className="flex flex-col gap-3 pt-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display font-bold text-base sm:text-lg text-[#241B1D] dark:text-white">
                    Also studied
                  </h2>
                  <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                    You studied without a plan, and it counts.
                  </p>
                </div>
                <span className="text-xs font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
                  {alsoStudied.length} {alsoStudied.length === 1 ? 'chapter' : 'chapters'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {alsoStudied.map((item) => (
                  <div
                    key={item.node_id}
                    className="p-4 sm:p-5 rounded-2xl border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1719] flex items-center justify-between gap-3 shadow-xs"
                  >
                    <div className="flex flex-col gap-1 min-w-0 flex-1">
                      <h3 className="font-bold text-sm sm:text-base text-[#241B1D] dark:text-white truncate">
                        {item.chapter_name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                        <span className="font-medium text-[#241B1D] dark:text-[#E8DDE0]">
                          {item.subject_name}
                        </span>
                        {formatClassLabel(item.class_name || item.class_id) && (
                          <>
                            <span>·</span>
                            <span className="px-2 py-0.5 rounded-md bg-[#FAF4F6] dark:bg-[#2A1B22] font-semibold text-[11px]">
                              {formatClassLabel(item.class_name || item.class_id)}
                            </span>
                          </>
                        )}
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusChipStyle(item.chapter_status)}`}>
                          {getStatusDisplay(item.chapter_status)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <span className="text-xs sm:text-sm font-bold text-[#7B3F57] dark:text-[#D48B9D]">
                          {item.minutes_studied} min
                        </span>
                        <span className="block text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                          focused
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleStartFocus(item.node_id)}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#FAF4F6] dark:bg-[#2A1B22] text-[#7B3F57] dark:text-[#D48B9D] border border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#7B3F57] hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        Study more
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 4. Close the day card (visible at bottom of Today, replaces separate Close the day gently screen) */}
          <CloseTheDayCard
            date={date}
            totalFocusMinutes={totalFocusMinutes}
            planItems={planItems}
            alsoStudiedCount={alsoStudied.length}
            isClosed={isClosed}
            closedRecord={closedRecord}
            todayXp={todayXp}
            streakDays={streakDays}
            onClosedSuccess={async () => {
              await loadTodayData();
            }}
          />
        </>
      )}

      {/* Plan Today Picker Modal */}
      <PlanTodayPicker
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        plannedNodeIds={plannedNodeIds}
        plannedCount={planItems.length}
        onPlanAdded={async () => {
          await loadTodayData();
        }}
      />
    </div>
  );
};

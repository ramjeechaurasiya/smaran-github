import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, Calendar, Trophy, ArrowLeft, RefreshCw, AlertCircle, Sparkles } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.js';
import { api } from '../../lib/api.js';
import { useActiveExam } from '../../lib/examScopeStore.js';

interface HeatmapDay {
  date: string;
  focus_minutes: number;
  study_events_count: number;
  points: number;
  level: number;
  details: {
    focus_minutes: number;
    quiz_questions: number;
    flashcards_reviewed: number;
    mistakes_resolved: number;
    points: number;
  };
}

interface HeatmapData {
  days: HeatmapDay[];
  stats: {
    current_streak: number;
    longest_streak: number;
    total_active_days: number;
    total_points: number;
  };
  active_exam?: string;
  active_exam_label?: string;
  thresholds: number[];
}

// 5 intensity levels colors
// Level 0: empty
// Levels 1-4: accessible palette
const LEVEL_COLORS = {
  light: [
    '#F3EBEF', // 0: empty neutral
    '#C2E2FF', // 1: light blue
    '#6DB8FF', // 2: primary blue
    '#5FD6C8', // 3: teal
    '#A8E08A', // 4: vibrant green
  ],
  dark: [
    '#2E2325', // 0: empty dark neutral
    '#1E3A5F', // 1: dark blue
    '#2563EB', // 2: strong blue
    '#0D9488', // 3: dark teal
    '#16A34A', // 4: dark green
  ],
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface ProgressHeatmapProps {
  hideAppShell?: boolean;
}

export const ProgressHeatmapPage: React.FC<ProgressHeatmapProps> = ({ hideAppShell = false }) => {
  const navigate = useNavigate();
  const { examVersion } = useActiveExam();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<HeatmapData | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(0);

  const loadHeatmap = useCallback(async () => {
    try {
      setData(null);
      setLoading(true);
      setErrorMsg(null);
      const res = await api.progress.getHeatmap();
      setData(res);
      // Default selected date to today or latest day
      if (res.days.length > 0) {
        setSelectedDate(res.days[res.days.length - 1].date);
        setFocusedIndex(res.days.length - 1);
      }
    } catch (err: any) {
      console.error('Failed to load heatmap:', err);
      setErrorMsg(err.message || 'Failed to load progress activity.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHeatmap();
  }, [loadHeatmap, examVersion]);

  useEffect(() => {
    const handleExamChanged = () => {
      loadHeatmap();
    };
    window.addEventListener('smaran:exam-changed', handleExamChanged);
    return () => window.removeEventListener('smaran:exam-changed', handleExamChanged);
  }, [loadHeatmap]);

  // Organize days into weeks for 7-row calendar grid
  // Rows: 0=Mon, 1=Tue, ..., 6=Sun
  const { weeks, monthHeaders } = useMemo(() => {
    if (!data || !data.days || data.days.length === 0) {
      return { weeks: [], monthHeaders: [] };
    }

    const dayMap = new Map<string, HeatmapDay>();
    for (const d of data.days) {
      dayMap.set(d.date, d);
    }

    const firstDate = new Date(data.days[0].date);
    const lastDate = new Date(data.days[data.days.length - 1].date);

    // Find the Monday on or before firstDate
    const startMon = new Date(firstDate);
    const firstDay = startMon.getDay(); // 0=Sun, 1=Mon, ...
    const diff = firstDay === 0 ? -6 : 1 - firstDay;
    startMon.setDate(startMon.getDate() + diff);

    const weeksList: Array<Array<{ date: string; dayData: HeatmapDay | null }>> = [];
    const months: Array<{ name: string; colIndex: number }> = [];

    const cur = new Date(startMon);
    let currentWeek: Array<{ date: string; dayData: HeatmapDay | null }> = [];
    let lastMonth = -1;
    let col = 0;

    while (cur <= lastDate || currentWeek.length > 0) {
      const dateStr = cur.toISOString().slice(0, 10);
      const dayData = dayMap.get(dateStr) || null;

      // Track month transitions (at row 0)
      if (currentWeek.length === 0 && cur.getMonth() !== lastMonth) {
        lastMonth = cur.getMonth();
        months.push({ name: MONTH_NAMES[lastMonth], colIndex: col });
      }

      currentWeek.push({ date: dateStr, dayData });

      if (currentWeek.length === 7) {
        weeksList.push(currentWeek);
        currentWeek = [];
        col++;
      }

      cur.setDate(cur.getDate() + 1);
      if (cur > lastDate && currentWeek.length === 0) {
        break;
      }
    }

    return { weeks: weeksList, monthHeaders: months };
  }, [data]);

  const selectedDayObj = useMemo(() => {
    if (!data || !selectedDate) return null;
    return data.days.find((d) => d.date === selectedDate) || null;
  }, [data, selectedDate]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!data || data.days.length === 0) return;
    let newIndex = focusedIndex;

    if (e.key === 'ArrowRight') {
      newIndex = Math.min(data.days.length - 1, focusedIndex + 1);
      e.preventDefault();
    } else if (e.key === 'ArrowLeft') {
      newIndex = Math.max(0, focusedIndex - 1);
      e.preventDefault();
    } else if (e.key === 'ArrowDown') {
      newIndex = Math.min(data.days.length - 1, focusedIndex + 7);
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      newIndex = Math.max(0, focusedIndex - 7);
      e.preventDefault();
    } else if (e.key === 'Enter' || e.key === ' ') {
      setSelectedDate(data.days[focusedIndex].date);
      e.preventDefault();
      return;
    }

    if (newIndex !== focusedIndex) {
      setFocusedIndex(newIndex);
      setSelectedDate(data.days[newIndex].date);
    }
  };

  const activeExamName = data?.active_exam_label || data?.active_exam || 'Active exam';

  const pageContent = (
    <div
      id="heatmap-page"
      data-testid="heatmap-page"
      className="max-w-6xl mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6 animate-fadeIn overflow-x-hidden min-w-0"
    >
        {/* Navigation & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8DDE0] dark:border-[#3D2930] pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              id="btn-back-home"
              data-testid="btn-back-home"
              onClick={() => navigate('/')}
              className="min-w-[44px] min-h-[44px] p-2 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center justify-center cursor-pointer"
              aria-label="Back to Home"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
                Study Activity
              </h1>
              <div id="progress-active-exam-scope" className="flex items-center gap-2 mt-1">
                <span className="text-xs sm:text-sm font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
                  Showing progress for: {activeExamName}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-0.5">
                Every study minute, quiz question, flashcard review and mistake resolved builds your mastery.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              id="btn-view-weekly-report"
              data-testid="btn-view-weekly-report"
              onClick={() => navigate('/reports/weekly')}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] border border-[#E8DDE0] dark:border-[#4A383C] hover:opacity-90 transition-opacity flex items-center cursor-pointer"
            >
              Weekly Report →
            </button>
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading && (
          <div
            id="heatmap-loading-skeleton"
            data-testid="heatmap-loading-skeleton"
            className="flex flex-col gap-6 animate-pulse"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 rounded-2xl bg-gray-200 dark:bg-gray-800" />
              ))}
            </div>
            <div className="h-64 rounded-2xl bg-gray-200 dark:bg-gray-800" />
          </div>
        )}

        {/* Error State with Retry */}
        {!loading && errorMsg && (
          <div
            id="heatmap-error-state"
            data-testid="heatmap-error-state"
            className="p-8 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-center flex flex-col items-center justify-center gap-3"
          >
            <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
            <h3 className="font-bold text-lg text-red-800 dark:text-red-200">Unable to load activity heatmap</h3>
            <p className="text-sm text-red-700 dark:text-red-300 max-w-md">{errorMsg}</p>
            <button
              type="button"
              id="btn-retry-heatmap"
              data-testid="btn-retry-heatmap"
              onClick={loadHeatmap}
              className="mt-2 min-h-[44px] flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Loaded Content */}
        {!loading && !errorMsg && data && (
          <>
            {/* Streak & Activity Stat Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              <div
                id="stat-current-streak-card"
                className="p-4 rounded-2xl bg-[#FFF1CB] dark:bg-[#2E2512] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-amber-300">
                  <span>Current streak</span>
                  <Flame className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                </div>
                <div
                  id="stat-current-streak"
                  data-testid="stat-current-streak"
                  className="font-display font-bold text-2xl sm:text-3xl text-[#241B1D] dark:text-white"
                >
                  {data.stats.current_streak} days
                </div>
                <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">All exams · Consecutive study</span>
              </div>

              <div
                id="stat-longest-streak-card"
                className="p-4 rounded-2xl bg-[#FFF0F4] dark:bg-[#2E1E23] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-[#FFB7C5]">
                  <span>Longest streak</span>
                  <Trophy className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                </div>
                <div
                  id="stat-longest-streak"
                  data-testid="stat-longest-streak"
                  className="font-display font-bold text-2xl sm:text-3xl text-[#241B1D] dark:text-white"
                >
                  {data.stats.longest_streak} days
                </div>
                <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">All exams · Personal record</span>
              </div>

              <div
                id="stat-active-days-card"
                className="p-4 rounded-2xl bg-[#D5F3D8] dark:bg-[#1A2E20] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-emerald-300">
                  <span>Total active days</span>
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div
                  id="stat-active-days"
                  data-testid="stat-active-days"
                  className="font-display font-bold text-2xl sm:text-3xl text-[#241B1D] dark:text-white"
                >
                  {data.stats.total_active_days}
                </div>
                <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">{activeExamName} · Past 365 days</span>
              </div>

              <div
                id="stat-total-points-card"
                className="p-4 rounded-2xl bg-[#E0E7FF] dark:bg-[#1E1B4B] border border-[#C7D2FE] dark:border-[#3730A3] flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#312E81] dark:text-[#C7D2FE]">
                  <span>Total points</span>
                  <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div
                  id="stat-total-points"
                  data-testid="stat-total-points"
                  className="font-display font-bold text-2xl sm:text-3xl text-[#241B1D] dark:text-white"
                >
                  {data.stats.total_points.toLocaleString()}
                </div>
                <span className="text-[11px] text-[#4338CA] dark:text-[#A5B4FC]">All exams · Total XP earned</span>
              </div>
            </div>

            {/* Empty State when student has 0 active days */}
            {data.stats.total_active_days === 0 && (
              <div
                id="heatmap-empty-state"
                data-testid="heatmap-empty-state"
                className="p-8 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] text-center flex flex-col items-center justify-center gap-3"
              >
                <div className="w-16 h-16 rounded-2xl bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5]">
                  <Calendar className="w-8 h-8" />
                </div>
                <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
                  No study activity for {activeExamName} yet
                </h3>
                <p className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-md">
                  Complete a study session or focus block to light up the map for {activeExamName}.
                </p>
                <button
                  type="button"
                  id="btn-empty-start-study"
                  data-testid="btn-empty-start-study"
                  onClick={() => navigate('/study')}
                  className="mt-2 min-h-[44px] flex items-center px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Start studying now →
                </button>
              </div>
            )}

            {/* 12-Month Calendar Grid Container */}
            <div
              id="heatmap-grid-card"
              data-testid="heatmap-grid-card"
              className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-4 overflow-x-hidden min-w-0"
              tabIndex={0}
              onKeyDown={handleKeyDown}
              role="region"
              aria-label="Study activity heatmap grid. Use arrow keys to navigate days, Space or Enter to select."
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm sm:text-base text-[var(--primitive-ink)] dark:text-white">
                  12-Month Activity Map
                </span>
                <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Use arrow keys to navigate days
                </span>
              </div>

              {/* Scrollable grid wrapper with horizontal containment */}
              <div className="overflow-x-auto max-w-full pb-2">
                <div className="inline-flex flex-col gap-1 min-w-fit">
                  {/* Month headers row */}
                  <div className="flex pl-8 text-[11px] font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] h-5 relative">
                    {monthHeaders.map((m, idx) => (
                      <span
                        key={idx}
                        style={{ position: 'absolute', left: `${m.colIndex * 15 + 32}px` }}
                        className="truncate"
                      >
                        {m.name}
                      </span>
                    ))}
                  </div>

                  {/* 7 rows of days */}
                  <div className="flex gap-1.5 items-start">
                    {/* Day of week labels */}
                    <div className="flex flex-col gap-1 pt-0.5 text-[10px] font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] w-6 shrink-0 select-none">
                      {DAY_LABELS.map((d, i) => (
                        <div key={d} className="h-3.5 flex items-center">
                          {i % 2 === 0 ? d : ''}
                        </div>
                      ))}
                    </div>

                    {/* Week columns */}
                    <div className="flex gap-1">
                      {weeks.map((week, wIdx) => (
                        <div key={wIdx} className="flex flex-col gap-1">
                          {week.map((cell, dIdx) => {
                            if (!cell.dayData) {
                              return <div key={dIdx} className="w-3.5 h-3.5 rounded-xs opacity-0" />;
                            }
                            const isSelected = selectedDate === cell.date;
                            const lvl = cell.dayData.level;
                            const pts = cell.dayData.points;
                            return (
                              <div
                                key={cell.date}
                                role="gridcell"
                                tabIndex={0}
                                id={`heatmap-cell-${cell.date}`}
                                data-testid={`heatmap-cell-${cell.date}`}
                                data-date={cell.date}
                                data-level={lvl}
                                data-points={pts}
                                aria-label={`${cell.date}: ${pts} points, Level ${lvl}`}
                                onClick={() => setSelectedDate(cell.date)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedDate(cell.date);
                                  }
                                }}
                                className={`w-3.5 h-3.5 rounded-xs transition-all cursor-pointer focus:outline-none ${
                                  isSelected
                                    ? 'ring-2 ring-[#7B3F57] dark:ring-[#FFB7C5] scale-125 z-10'
                                    : 'hover:opacity-80'
                                }`}
                                style={{
                                  backgroundColor:
                                    document.documentElement.classList.contains('dark')
                                      ? LEVEL_COLORS.dark[lvl]
                                      : LEVEL_COLORS.light[lvl],
                                }}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Legend: Less -> More */}
              <div className="flex items-center justify-between pt-2 border-t border-[#E8DDE0] dark:border-[#3D2930] text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                <div className="flex items-center gap-1.5">
                  <span>Less</span>
                  {[0, 1, 2, 3, 4].map((lvl) => (
                    <div
                      key={lvl}
                      className="w-3.5 h-3.5 rounded-xs border border-black/10 dark:border-white/10"
                      style={{
                        backgroundColor:
                          document.documentElement.classList.contains('dark')
                            ? LEVEL_COLORS.dark[lvl]
                            : LEVEL_COLORS.light[lvl],
                      }}
                      title={`Level ${lvl}`}
                    />
                  ))}
                  <span>More</span>
                </div>
                <span>Thresholds: {data.thresholds.join(' · ')} pts</span>
              </div>

              {/* CRITICAL: INLINE Day breakdown line (NO POPUP) */}
              <div
                id="heatmap-day-details"
                data-testid="heatmap-day-details"
                className="p-4 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                {selectedDayObj ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                        {new Date(selectedDayObj.date).toLocaleDateString(undefined, {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}:
                      </span>
                      <span className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        {selectedDayObj.points > 0 ? (
                          <>
                            <strong className="text-[var(--primitive-ink)] dark:text-white">
                              {selectedDayObj.details.focus_minutes}
                            </strong>{' '}
                            focus min,{' '}
                            <strong className="text-[var(--primitive-ink)] dark:text-white">
                              {selectedDayObj.details.quiz_questions}
                            </strong>{' '}
                            quiz questions,{' '}
                            <strong className="text-[var(--primitive-ink)] dark:text-white">
                              {selectedDayObj.details.flashcards_reviewed}
                            </strong>{' '}
                            flashcards,{' '}
                            <strong className="text-[var(--primitive-ink)] dark:text-white">
                              {selectedDayObj.details.mistakes_resolved}
                            </strong>{' '}
                            mistakes resolved
                          </>
                        ) : (
                          'No study activity recorded on this day'
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5]">
                        {selectedDayObj.points} points · Level {selectedDayObj.level}
                      </span>
                    </div>
                  </>
                ) : (
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Click any day cell above to inspect activity
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>
  );

  return hideAppShell ? pageContent : <AppShell pageTitle="Study Activity Heatmap">{pageContent}</AppShell>;
};


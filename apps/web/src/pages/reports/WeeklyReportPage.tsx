import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Calendar,
  CheckCircle2,
  Layers,
  AlertTriangle,
  Award,
  Download,
  RefreshCw,
  Lightbulb,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.js';
import { api } from '../../lib/api.js';
import { useActiveExam } from '../../lib/examScopeStore.js';

interface WeeklyReportData {
  week_key: string;
  start_date: string;
  end_date: string;
  study_minutes: number;
  active_days: number;
  quiz_questions: number;
  quiz_accuracy_pct: number;
  flashcards_reviewed: number;
  mistakes_added: number;
  mistakes_fixed: number;
  best_day: string;
  best_day_minutes: number;
  subjects: Array<{
    subject_id: string;
    name: string;
    minutes: number;
    color: string;
    pct: number;
  }>;
  diff: {
    study_minutes_diff: number;
    active_days_diff: number;
    quiz_accuracy_diff: number;
    mistakes_fixed_diff: number;
  };
  tips: string[];
  active_exam?: string;
  active_exam_label?: string;
}

export interface WeeklyReportProps {
  hideAppShell?: boolean;
}

export const WeeklyReportPage: React.FC<WeeklyReportProps> = ({ hideAppShell = false }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const weekParam = searchParams.get('week') || undefined;
  const { examVersion } = useActiveExam();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<WeeklyReportData | null>(null);
  const [savingImage, setSavingImage] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const loadReport = useCallback(async (weekKey?: string) => {
    try {
      setReport(null);
      setLoading(true);
      setErrorMsg(null);
      const res = await api.reports.getWeekly(weekKey);
      setReport(res);
    } catch (err: any) {
      console.error('Failed to load weekly report:', err);
      setErrorMsg(err.message || 'Failed to load weekly report.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(weekParam);
  }, [loadReport, weekParam, examVersion]);

  useEffect(() => {
    const handleExamChanged = () => {
      loadReport(weekParam);
    };
    window.addEventListener('smaran:exam-changed', handleExamChanged);
    return () => window.removeEventListener('smaran:exam-changed', handleExamChanged);
  }, [loadReport, weekParam]);

  // Navigate to previous or next ISO week
  const handleShiftWeek = (deltaWeeks: number) => {
    if (!report) return;
    const [yearPart, weekPart] = report.week_key.toUpperCase().split('-W');
    let y = parseInt(yearPart, 10);
    let w = parseInt(weekPart, 10) + deltaWeeks;
    if (w < 1) {
      y -= 1;
      w = 52;
    } else if (w > 52) {
      y += 1;
      w = 1;
    }
    const nextKey = `${y}-W${String(w).padStart(2, '0')}`;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('week', nextKey);
    setSearchParams(nextParams);
  };

  // Canvas-based "Save as image" (zero AI calls, client-side only)
  const handleSaveAsImage = async () => {
    if (!report) return;
    try {
      setSavingImage(true);
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 800, 600);

      // Header Banner
      ctx.fillStyle = '#7B3F57';
      ctx.fillRect(0, 0, 800, 100);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`Weekly Study Report · ${report.week_key}`, 40, 50);
      ctx.font = '16px sans-serif';
      ctx.fillText(`${report.start_date} to ${report.end_date}`, 40, 80);

      // Stat grid
      const stats = [
        { label: 'Study Time', val: `${report.study_minutes} min` },
        { label: 'Active Days', val: `${report.active_days} / 7` },
        { label: 'Quiz Accuracy', val: `${report.quiz_accuracy_pct}% (${report.quiz_questions} Qs)` },
        { label: 'Flashcards', val: `${report.flashcards_reviewed} reviewed` },
        { label: 'Mistakes Fixed', val: `${report.mistakes_fixed} resolved` },
        { label: 'Best Study Day', val: report.best_day },
      ];

      stats.forEach((s, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = 40 + col * 370;
        const y = 140 + row * 90;

        ctx.fillStyle = '#F7F1F3';
        ctx.fillRect(x, y, 350, 75);

        ctx.fillStyle = '#6B5A5C';
        ctx.font = '13px sans-serif';
        ctx.fillText(s.label, x + 20, y + 30);

        ctx.fillStyle = '#241B1D';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(s.val, x + 20, y + 60);
      });

      // Tips footer
      ctx.fillStyle = '#FFF0F4';
      ctx.fillRect(40, 440, 720, 120);

      ctx.fillStyle = '#7B3F57';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('Key Insights & Recommendations', 60, 470);

      ctx.fillStyle = '#241B1D';
      ctx.font = '14px sans-serif';
      report.tips.slice(0, 2).forEach((tip, idx) => {
        ctx.fillText(`• ${tip}`, 60, 500 + idx * 25);
      });

      // Trigger download
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `weekly-report-${report.week_key}.png`;
      link.href = dataUrl;
      link.click();

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 4000);
    } catch (err) {
      console.error('Failed to export image:', err);
    } finally {
      setSavingImage(false);
    }
  };

  const renderDiffBadge = (diffVal: number, suffix: string = '') => {
    if (diffVal > 0) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
          <TrendingUp className="w-3.5 h-3.5" />
          +{diffVal}{suffix} vs last week
        </span>
      );
    } else if (diffVal < 0) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 dark:text-rose-400">
          <TrendingDown className="w-3.5 h-3.5" />
          {diffVal}{suffix} vs last week
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 dark:text-gray-400">
        <Minus className="w-3.5 h-3.5" />
        Same as last week
      </span>
    );
  };

  const pageContent = (
    <div
      id="weekly-report-page"
      data-testid="weekly-report-page"
      className="max-w-6xl mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6 animate-fadeIn overflow-x-hidden min-w-0"
    >
        {/* Header & Week Selector */}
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
                Weekly Study Report
              </h1>
              <div id="weekly-report-active-exam-scope" className="flex items-center gap-2 mt-1">
                <span className="text-xs sm:text-sm font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
                  Showing report for: {report?.active_exam_label || report?.active_exam || 'JEE Main'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-0.5">
                Review your study time, quiz accuracy, retention progress and weekly habits.
              </p>
            </div>
          </div>

          {/* Week Selector Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              id="btn-prev-week"
              data-testid="btn-prev-week"
              onClick={() => handleShiftWeek(-1)}
              className="min-w-[44px] min-h-[44px] p-2 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center justify-center cursor-pointer"
              aria-label="Previous week"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <span
              id="week-selector-label"
              data-testid="week-selector-label"
              className="px-3 py-2 rounded-xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] font-bold text-xs sm:text-sm text-[var(--primitive-ink)] dark:text-white min-w-[120px] text-center"
            >
              {report?.week_key || 'Current Week'}
            </span>

            <button
              type="button"
              id="btn-next-week"
              data-testid="btn-next-week"
              onClick={() => handleShiftWeek(1)}
              className="min-w-[44px] min-h-[44px] p-2 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center justify-center cursor-pointer"
              aria-label="Next week"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            {/* Save as Image Button */}
            <button
              type="button"
              id="btn-save-as-image"
              data-testid="btn-save-as-image"
              onClick={handleSaveAsImage}
              disabled={loading || !report || savingImage}
              className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{savingImage ? 'Generating...' : 'Save as image'}</span>
            </button>
          </div>
        </div>

        {savedSuccess && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>Weekly report downloaded successfully as PNG!</span>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div
            id="weekly-loading-skeleton"
            data-testid="weekly-loading-skeleton"
            className="flex flex-col gap-6 animate-pulse"
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-gray-200 dark:bg-gray-800" />
              ))}
            </div>
            <div className="h-48 rounded-2xl bg-gray-200 dark:bg-gray-800" />
          </div>
        )}

        {/* Error State with Retry */}
        {!loading && errorMsg && (
          <div
            id="weekly-error-state"
            data-testid="weekly-error-state"
            className="p-8 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-center flex flex-col items-center justify-center gap-3"
          >
            <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
            <h3 className="font-bold text-lg text-red-800 dark:text-red-200">Unable to load weekly report</h3>
            <p className="text-sm text-red-700 dark:text-red-300 max-w-md">{errorMsg}</p>
            <button
              type="button"
              id="btn-retry-weekly"
              data-testid="btn-retry-weekly"
              onClick={() => loadReport(weekParam)}
              className="mt-2 min-h-[44px] flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Loaded Content */}
        {!loading && !errorMsg && report && (
          <>
            {/* Week Date Range Banner */}
            <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              <span>
                Coverage: <strong>{report.start_date}</strong> to <strong>{report.end_date}</strong>
              </span>
              <button
                type="button"
                onClick={() => navigate('/progress/heatmap')}
                className="min-h-[44px] flex items-center text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline cursor-pointer"
              >
                View 365-day Heatmap →
              </button>
            </div>

            {/* Empty state when week has 0 activity */}
            {report.study_minutes === 0 && report.quiz_questions === 0 && report.flashcards_reviewed === 0 ? (
              <div
                id="weekly-empty-state"
                data-testid="weekly-empty-state"
                className="p-8 sm:p-12 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] text-center flex flex-col items-center justify-center gap-3 shadow-xs"
              >
                <div className="w-16 h-16 rounded-full bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center">
                  <Calendar className="w-8 h-8 text-[#7B3F57] dark:text-[#FFB7C5]" />
                </div>
                <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
                  No study activity recorded for this week
                </h3>
                <p className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-md">
                  Start a focus session or answer revision flashcards to generate insights, accuracy metrics, and AI study tips for this week.
                </p>
                <button
                  type="button"
                  id="btn-weekly-empty-start"
                  data-testid="btn-weekly-empty-start"
                  onClick={() => navigate('/study')}
                  className="mt-2 min-h-[44px] flex items-center px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Start studying now →
                </button>
              </div>
            ) : (
              <>
            {/* 6 Key Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {/* Stat 1: Study Minutes */}
              <div
                id="stat-weekly-minutes-card"
                className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
                  <span>Total study time</span>
                  <Clock className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
                </div>
                <div>
                  <div
                    id="stat-weekly-minutes"
                    data-testid="stat-weekly-minutes"
                    className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
                  >
                    {report.study_minutes} min
                  </div>
                  <div className="mt-1">{renderDiffBadge(report.diff.study_minutes_diff, 'm')}</div>
                </div>
              </div>

              {/* Stat 2: Active Days */}
              <div
                id="stat-weekly-active-days-card"
                className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
                  <span>Active days</span>
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <div
                    id="stat-weekly-active-days"
                    data-testid="stat-weekly-active-days"
                    className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
                  >
                    {report.active_days} / 7 days
                  </div>
                  <div className="mt-1">{renderDiffBadge(report.diff.active_days_diff, 'd')}</div>
                </div>
              </div>

              {/* Stat 3: Quiz Questions & Accuracy */}
              <div
                id="stat-weekly-quiz-accuracy-card"
                className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
                  <span>Quiz questions & accuracy</span>
                  <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <div
                    id="stat-weekly-quiz-accuracy"
                    data-testid="stat-weekly-quiz-accuracy"
                    className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
                  >
                    {report.quiz_accuracy_pct}% ({report.quiz_questions} Qs)
                  </div>
                  <div className="mt-1">{renderDiffBadge(report.diff.quiz_accuracy_diff, '%')}</div>
                </div>
              </div>

              {/* Stat 4: Flashcards Reviewed */}
              <div
                id="stat-weekly-flashcards-card"
                className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
                  <span>Flashcards reviewed</span>
                  <Layers className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <div
                    id="stat-weekly-flashcards"
                    data-testid="stat-weekly-flashcards"
                    className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
                  >
                    {report.flashcards_reviewed} cards
                  </div>
                  <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] mt-1 block">
                    Recall & spaced repetition
                  </span>
                </div>
              </div>

              {/* Stat 5: Mistakes Added & Fixed */}
              <div
                id="stat-weekly-mistakes-card"
                className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
                  <span>Mistakes progress</span>
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                </div>
                <div>
                  <div
                    id="stat-weekly-mistakes"
                    data-testid="stat-weekly-mistakes"
                    className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
                  >
                    {report.mistakes_fixed} fixed / {report.mistakes_added} added
                  </div>
                  <div className="mt-1">{renderDiffBadge(report.diff.mistakes_fixed_diff, ' fixed')}</div>
                </div>
              </div>

              {/* Stat 6: Best Study Day */}
              <div
                id="stat-weekly-best-day-card"
                className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
                  <span>Most productive day</span>
                  <Award className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <div
                    id="stat-weekly-best-day"
                    data-testid="stat-weekly-best-day"
                    className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
                  >
                    {report.best_day}
                  </div>
                  <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] mt-1 block">
                    {report.best_day_minutes} focus minutes logged
                  </span>
                </div>
              </div>
            </div>

            {/* Subject Breakdown with Cycling Palette */}
            <div
              id="weekly-subject-breakdown-card"
              data-testid="weekly-subject-breakdown-card"
              className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-4"
            >
              <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                Time Spent by Subject
              </h3>

              {report.subjects.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {/* Visual multi-segment bar */}
                  <div className="h-4 w-full rounded-full overflow-hidden flex bg-gray-100 dark:bg-gray-800">
                    {report.subjects.map((s, idx) => (
                      <div
                        key={idx}
                        style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                        title={`${s.name}: ${s.minutes} min (${s.pct}%)`}
                        className="h-full transition-all"
                      />
                    ))}
                  </div>

                  {/* Subject details list */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                    {report.subjects.map((s, idx) => (
                      <div key={idx} className="flex items-center gap-3 p-3 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325]">
                        <div className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="font-bold text-xs text-[var(--primitive-ink)] dark:text-white truncate">
                            {s.name}
                          </span>
                          <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                            {s.minutes} min ({s.pct}%)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 text-center text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                  No study sessions recorded for individual subjects this week.
                </div>
              )}
            </div>

            {/* Deterministic Recommendations & Insights */}
            <div
              id="weekly-tips-card"
              data-testid="weekly-tips"
              className="p-6 rounded-2xl bg-[#FFF0F4] dark:bg-[#3D2930] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-3"
            >
              <div className="flex items-center gap-2 text-[#7B3F57] dark:text-[#FFB7C5]">
                <Lightbulb className="w-5 h-5" />
                <h3 className="font-bold text-base">Key Insights & Recommendations</h3>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {report.tips.map((tip, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--primitive-ink)] dark:text-white">
                    <span className="font-bold text-[#7B3F57] dark:text-[#FFB7C5] mt-0.5">•</span>
                    <span>{tip}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
          </>
        )}
      </div>
  );

  return hideAppShell ? pageContent : <AppShell pageTitle="Weekly Study Report">{pageContent}</AppShell>;
};


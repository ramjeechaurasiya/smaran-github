import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  AlertCircle,
  RefreshCw,
  Users,
  Compass,
  Building,
  School,
  ShieldCheck,
  Info,
} from 'lucide-react';
import { adminFetch } from '../lib/api';

export interface BreakdownItem {
  name: string;
  count: number | string;
  raw_count?: number;
  percentage: number;
}

export interface ExamSplitResponse {
  total_active_students: number | string;
  raw_total_active_students?: number;
  exam_split: BreakdownItem[];
  board_split: BreakdownItem[];
  class_split: BreakdownItem[];
  note: string;
}

interface ColorPaletteItem {
  bgClass: string;
}

interface CardTheme {
  borderTop: string;
  iconBg: string;
  iconColor: string;
  palette: ColorPaletteItem[];
}

const EXAM_CARD_THEME: CardTheme = {
  borderTop: 'border-t-4 border-t-[#7B3F57] dark:border-t-[#FFB7C5]',
  iconBg: 'bg-[#FFB7C5]/20 dark:bg-[#FFB7C5]/10',
  iconColor: 'text-[#7B3F57] dark:text-[#FFB7C5]',
  palette: [
    { bgClass: 'bg-[#7B3F57] dark:bg-[#FFB7C5]' },
    { bgClass: 'bg-[#9A3412] dark:bg-[#FDBA74]' },
    { bgClass: 'bg-[#4338CA] dark:bg-[#A5B4FC]' },
    { bgClass: 'bg-[#0F766E] dark:bg-[#5EEAD4]' },
    { bgClass: 'bg-[#B45309] dark:bg-[#FCD34D]' },
  ],
};

const BOARD_CARD_THEME: CardTheme = {
  borderTop: 'border-t-4 border-t-[#059669] dark:border-t-[#34D399]',
  iconBg: 'bg-emerald-50 dark:bg-emerald-950/40',
  iconColor: 'text-emerald-600 dark:text-emerald-400',
  palette: [
    { bgClass: 'bg-[#059669] dark:bg-[#34D399]' },
    { bgClass: 'bg-[#0D9488] dark:bg-[#5FD6C8]' },
    { bgClass: 'bg-[#0284C7] dark:bg-[#7DD3FC]' },
    { bgClass: 'bg-[#65A30D] dark:bg-[#BEF264]' },
    { bgClass: 'bg-[#16A34A] dark:bg-[#86EFAC]' },
  ],
};

const CLASS_CARD_THEME: CardTheme = {
  borderTop: 'border-t-4 border-t-[#2563EB] dark:border-t-[#60A5FA]',
  iconBg: 'bg-blue-50 dark:bg-blue-950/40',
  iconColor: 'text-blue-600 dark:text-blue-400',
  palette: [
    { bgClass: 'bg-[#2563EB] dark:bg-[#60A5FA]' },
    { bgClass: 'bg-[#7C3AED] dark:bg-[#A78BFA]' },
    { bgClass: 'bg-[#DB2777] dark:bg-[#F472B6]' },
    { bgClass: 'bg-[#D97706] dark:bg-[#FBBF24]' },
    { bgClass: 'bg-[#4F46E5] dark:bg-[#818CF8]' },
  ],
};

export const ExamSplitPage: React.FC = () => {
  const [data, setData] = useState<ExamSplitResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBreakdown = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminFetch<ExamSplitResponse>('/analytics/exam-split');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Couldn’t load student demographics');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBreakdown();
  }, []);

  const isZeroStudents =
    data !== null &&
    (data.raw_total_active_students === 0 ||
      (typeof data.total_active_students === 'number' && data.total_active_students === 0));

  const renderBreakdownCard = (
    id: string,
    title: string,
    subtitle: string,
    icon: React.ElementType,
    items: BreakdownItem[],
    cardTheme: CardTheme
  ) => {
    const Icon = icon;
    const hasSuppressed = items.some((it) => it.count === '<5');

    return (
      <div
        id={id}
        data-testid={id}
        className={`p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] ${cardTheme.borderTop} shadow-xs flex flex-col justify-start gap-5`}
      >
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl ${cardTheme.iconBg} flex items-center justify-center ${cardTheme.iconColor} shrink-0`}>
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h3
              data-testid={`${id}-heading`}
              className="font-bold text-base text-[var(--primitive-near-black)] dark:text-white"
            >
              {title}
            </h3>
            <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Stacked Proportions Bar (Safe: only rendered when NO cohort is suppressed to protect student privacy) */}
        {items.length > 0 && (
          <div className="pt-1 pb-1">
            {hasSuppressed ? (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] bg-black/[0.02] dark:bg-white/[0.02] px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#059669] dark:text-[#34D399] shrink-0" />
                <span>Stacked proportion hidden (privacy boundary active for &lt;5 cohorts)</span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] font-medium">
                  <span>Relative cohort distribution</span>
                  <span>{items.length} cohorts</span>
                </div>
                <div
                  className="w-full h-2 rounded-full overflow-hidden flex bg-gray-100 dark:bg-gray-800"
                  role="presentation"
                  aria-hidden="true"
                >
                  {items.map((item, idx) => {
                    const colorDef = cardTheme.palette[idx % cardTheme.palette.length];
                    return (
                      <div
                        key={idx}
                        className={`h-full ${colorDef.bgClass} transition-all duration-300 first:rounded-l-full last:rounded-r-full`}
                        style={{ width: `${item.percentage}%` }}
                        title={`${item.name}: ${item.percentage}%`}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3.5">
          {items.map((item, idx) => {
            const countDisplay = typeof item.count === 'number' ? item.count.toLocaleString() : item.count;
            const pctDisplay = `${item.percentage}%`;
            const colorDef = cardTheme.palette[idx % cardTheme.palette.length];

            return (
              <div
                key={idx}
                className="space-y-1.5 p-2 -mx-2 rounded-xl hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                    {item.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--primitive-near-black)] dark:text-white">
                      {countDisplay} students
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5">
                      {pctDisplay}
                    </span>
                  </div>
                </div>

                {/* Accessible Bar with text value beside it */}
                <div className="w-full h-2.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${colorDef.bgClass} rounded-full transition-all duration-300`}
                    style={{ width: `${Math.max(4, item.percentage)}%` }}
                    role="progressbar"
                    aria-valuenow={item.percentage}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${item.name}: ${countDisplay} students, ${pctDisplay}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 sm:space-y-8 min-w-0" id="exam-split-page">
      {/* Breadcrumbs */}
      <nav
        aria-label="Breadcrumb"
        className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5"
      >
        <span>Admin</span>
        <span aria-hidden="true" className="opacity-50">/</span>
        <span>Demographics</span>
        <span aria-hidden="true" className="opacity-50">/</span>
        <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white" aria-current="page">
          Who is studying what
        </span>
      </nav>

      {/* Top Banner */}
      <div className="relative overflow-hidden p-6 sm:p-7 rounded-2xl bg-gradient-to-r from-[#FFF0F4] via-white to-[#FBF8FA] dark:from-[#2E1A22] dark:via-[#241B1D] dark:to-[#1C1517] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 text-[#7B3F57] dark:text-[#FFB7C5]">
              <Compass className="w-3.5 h-3.5" />
              Student Demographics
            </div>
            <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
              Who is studying what
            </h2>
            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Real enrollment breakdown by target examination, educational board, and class / stage.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white/90 dark:bg-black/30 border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] shadow-xs">
              <ShieldCheck className="w-4 h-4 text-[#059669] dark:text-[#34D399]" />
              Privacy Boundary Active (&lt;5 suppressed)
            </span>
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div id="exam-split-loading-state" className="space-y-6">
          <div className="h-32 p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-72 p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 animate-pulse shadow-xs"
              />
            ))}
          </div>
        </div>
      )}

      {/* Error State with Retry */}
      {!isLoading && error && (
        <div
          id="exam-split-error-state"
          className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-3 text-[#B42318] dark:text-[#FFB7C5]">
            <AlertCircle className="w-6 h-6 flex-shrink-0" />
            <h3 className="text-xl font-medium tracking-tight">Couldn’t load student demographics</h3>
          </div>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            {error}. Try again when you’re ready.
          </p>
          <div>
            <button
              id="btn-exam-split-retry"
              type="button"
              onClick={fetchBreakdown}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-medium transition-colors inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try again</span>
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && isZeroStudents && (
        <div
          id="exam-split-empty-state"
          className="p-10 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-center space-y-3 shadow-xs"
        >
          <div className="w-12 h-12 mx-auto rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-400">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[var(--primitive-near-black)] dark:text-white">
            No active students yet.
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-md mx-auto">
            When students register and complete onboarding, enrollment breakdowns will automatically appear here.
          </p>
        </div>
      )}

      {/* Loaded State */}
      {!isLoading && !error && !isZeroStudents && data && (
        <div id="exam-split-content" className="space-y-6">
          {/* Header KPI Card */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 border-t-[#7B3F57] dark:border-t-[#FFB7C5] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] uppercase tracking-wider">
                Platform Enrollment Cohort
              </span>
              <div className="text-3xl font-display font-bold text-[var(--primitive-near-black)] dark:text-white mt-1">
                {data.total_active_students} active students
              </div>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
                Registered students across Indian competitive examinations and secondary school boards.
              </p>
            </div>
            <div className="px-4 py-2 rounded-xl bg-black/5 dark:bg-white/5 border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-xs font-medium text-[var(--primitive-near-black)] dark:text-white self-start sm:self-center">
              Active accounts only
            </div>
          </div>

          {/* 3 Compact Breakdowns Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* 1. Exam Split */}
            {renderBreakdownCard(
              'exam-breakdown-card',
              'Exam split',
              'Competitive exam targets',
              GraduationCap,
              data.exam_split,
              EXAM_CARD_THEME
            )}

            {/* 2. Board Split */}
            {renderBreakdownCard(
              'board-breakdown-card',
              'Board split',
              'Educational board curriculums',
              Building,
              data.board_split,
              BOARD_CARD_THEME
            )}

            {/* 3. Class Split */}
            {renderBreakdownCard(
              'class-breakdown-card',
              'Class / Stage split',
              'Grade level and dropper cohorts',
              School,
              data.class_split,
              CLASS_CARD_THEME
            )}
          </div>

          {/* Documented Assumption Note */}
          <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/40 border border-[var(--primitive-border-light)] dark:border-[#4A383C] flex items-center gap-2.5 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            <Info className="w-4 h-4 shrink-0 text-[#7B3F57] dark:text-[#FFB7C5]" />
            <span>
              {data.note || 'Legacy student accounts with unspecified exam default to JEE per documented architecture assumption.'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};


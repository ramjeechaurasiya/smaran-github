import React, { useState, useEffect } from 'react';
import {
  Activity,
  AlertCircle,
  RefreshCw,
  FileText,
  BrainCircuit,
  MessageSquare,
  HelpCircle,
  CreditCard,
  Clock,
  BookOpen,
  FileCheck,
  ShieldCheck,
  Filter,
} from 'lucide-react';
import { adminFetch } from '../lib/api';

export interface DailyPoint {
  date: string;
  count: number | string;
}

export interface FeatureMetric {
  key: string;
  name: string;
  description: string;
  source_table: string;
  source_column: string;
  total_events: number | string;
  distinct_users: number | string;
  daily: DailyPoint[];
  raw_total?: number;
}

export interface FeatureUsageResponse {
  days: number;
  total_all_events: number | string;
  raw_total_all_events?: number;
  features: FeatureMetric[];
}

const FEATURE_ICONS: Record<string, React.ElementType> = {
  notes_created: FileText,
  study_packs_generated: BrainCircuit,
  tutor_chats: MessageSquare,
  quizzes_taken: HelpCircle,
  flashcard_reviews: CreditCard,
  focus_sessions: Clock,
  mistakes_logged: BookOpen,
  weekly_reports: FileCheck,
};

interface FeatureTheme {
  accent: string;
  iconBg: string;
  iconColor: string;
  barColor: string;
}

const FEATURE_THEMES: Record<string, FeatureTheme> = {
  notes_created: {
    accent: '#2563EB',
    iconBg: 'bg-blue-50 dark:bg-blue-950/40',
    iconColor: 'text-blue-600 dark:text-blue-400',
    barColor: 'bg-blue-600 dark:bg-blue-400',
  },
  study_packs_generated: {
    accent: '#7C3AED',
    iconBg: 'bg-purple-50 dark:bg-purple-950/40',
    iconColor: 'text-purple-600 dark:text-purple-400',
    barColor: 'bg-purple-600 dark:bg-purple-400',
  },
  tutor_chats: {
    accent: '#0D9488',
    iconBg: 'bg-teal-50 dark:bg-teal-950/40',
    iconColor: 'text-teal-600 dark:text-teal-400',
    barColor: 'bg-teal-600 dark:bg-teal-400',
  },
  quizzes_taken: {
    accent: '#D97706',
    iconBg: 'bg-amber-50 dark:bg-amber-950/40',
    iconColor: 'text-amber-600 dark:text-amber-400',
    barColor: 'bg-amber-600 dark:bg-amber-400',
  },
  flashcard_reviews: {
    accent: '#DB2777',
    iconBg: 'bg-pink-50 dark:bg-pink-950/40',
    iconColor: 'text-pink-600 dark:text-pink-400',
    barColor: 'bg-pink-600 dark:bg-pink-400',
  },
  focus_sessions: {
    accent: '#16A34A',
    iconBg: 'bg-green-50 dark:bg-green-950/40',
    iconColor: 'text-green-600 dark:text-green-400',
    barColor: 'bg-green-600 dark:bg-green-400',
  },
  mistakes_logged: {
    accent: '#7B3F57',
    iconBg: 'bg-[#FFF0F4] dark:bg-[#FFB7C5]/15',
    iconColor: 'text-[#7B3F57] dark:text-[#FFB7C5]',
    barColor: 'bg-[#7B3F57] dark:bg-[#FFB7C5]',
  },
  weekly_reports: {
    accent: '#0284C7',
    iconBg: 'bg-sky-50 dark:bg-sky-950/40',
    iconColor: 'text-sky-600 dark:text-sky-400',
    barColor: 'bg-sky-600 dark:bg-sky-400',
  },
};

const DEFAULT_THEME: FeatureTheme = {
  accent: '#7B3F57',
  iconBg: 'bg-[#FFF0F4] dark:bg-[#FFB7C5]/15',
  iconColor: 'text-[#7B3F57] dark:text-[#FFB7C5]',
  barColor: 'bg-[#7B3F57] dark:bg-[#FFB7C5]',
};

/**
 * FeatureTrendChart: Redesigned 7/30/90-day SVG activity trend chart.
 * - Plain SVG full width of card, 76px tall (>= 72px)
 * - Clear bars with rounded tops, theme accent color, gradient fill
 * - Baseline and 2 faint horizontal gridlines
 * - Start, middle, and end date axis labels in readable >= 12px text
 * - Highlighted peak day with value badge
 * - Interactive hover / focus tooltip with date and count
 * - Keyboard reachable with aria-label text summary
 * - Quiet baseline ticks for zero-activity days; "<5" suppressed bars kept visibly small
 * - Empty state notice when entire period has zero events
 */
const FeatureTrendChart: React.FC<{
  feature: FeatureMetric;
  days: number;
  theme: FeatureTheme;
}> = ({ feature, days, theme }) => {
  const [activePoint, setActivePoint] = useState<{
    date: string;
    displayCount: string;
  } | null>(null);

  const daily = feature.daily || [];
  const N = daily.length;

  if (N === 0) {
    return (
      <div className="pt-3 pb-1 text-center text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] italic">
        No feature activity recorded in this period.
      </div>
    );
  }

  const allZero = daily.every((dp) => dp.count === 0 || dp.count === '0');

  let peakIndex = -1;
  let peakValue = -1;
  let peakDate = '';
  let peakDisplay = '';

  daily.forEach((dp, idx) => {
    let numeric = 0;
    if (typeof dp.count === 'number') {
      numeric = dp.count;
    } else if (dp.count === '<5') {
      numeric = 2;
    }
    if (numeric > peakValue && numeric > 0) {
      peakValue = numeric;
      peakIndex = idx;
      peakDate = dp.date;
      peakDisplay = String(dp.count);
    }
  });

  const maxVal = Math.max(peakValue, 5);

  const svgWidth = 560;
  const svgHeight = 76;
  const padLeft = 14;
  const padRight = 14;
  const baselineY = 62;
  const topY = 16;
  const plotHeight = baselineY - topY;
  const plotWidth = svgWidth - padLeft - padRight;
  const slotWidth = plotWidth / Math.max(1, N);
  const barWidth = Math.max(2, Math.min(14, slotWidth - 2));

  const formatDateLabel = (dStr: string) => {
    try {
      const d = new Date(dStr);
      if (isNaN(d.getTime())) return dStr;
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return dStr;
    }
  };

  const startDateLabel = daily[0]?.date ? formatDateLabel(daily[0].date) : '';
  const midDateLabel = daily[Math.floor(N / 2)]?.date ? formatDateLabel(daily[Math.floor(N / 2)].date) : '';
  const endDateLabel = daily[N - 1]?.date ? formatDateLabel(daily[N - 1].date) : '';

  const summaryText = peakIndex >= 0
    ? `Peak ${peakDisplay} events on ${formatDateLabel(peakDate)}. Total ${feature.total_events} events over last ${days} days.`
    : `No activity recorded over last ${days} days.`;

  return (
    <div className="pt-3 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C]/60 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-2">
          <span>{days}-day activity trend</span>
          {peakIndex >= 0 && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-bold"
              style={{ backgroundColor: `${theme.accent}18`, color: theme.accent }}
            >
              Peak: {peakDisplay} ({formatDateLabel(peakDate)})
            </span>
          )}
        </span>
        {activePoint && (
          <span className="text-xs font-bold px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[var(--primitive-near-black)] dark:text-white transition-all">
            {activePoint.date}: <span style={{ color: theme.accent }}>{activePoint.displayCount} events</span>
          </span>
        )}
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-[76px] overflow-visible select-none"
          role="img"
          aria-label={`${feature.name} ${days}-day trend. ${summaryText}`}
        >
          <defs>
            <linearGradient id={`grad-${feature.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.accent} stopOpacity="0.9" />
              <stop offset="100%" stopColor={theme.accent} stopOpacity="0.4" />
            </linearGradient>
            <linearGradient id={`suppressed-grad-${feature.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.accent} stopOpacity="0.35" />
              <stop offset="100%" stopColor={theme.accent} stopOpacity="0.1" />
            </linearGradient>
          </defs>

          {/* Faint Horizontal Gridlines */}
          <line
            x1={padLeft}
            y1={topY}
            x2={svgWidth - padRight}
            y2={topY}
            stroke="currentColor"
            className="text-gray-200/60 dark:text-gray-700/40"
            strokeDasharray="2 3"
            strokeWidth="0.8"
          />
          <line
            x1={padLeft}
            y1={topY + plotHeight / 2}
            x2={svgWidth - padRight}
            y2={topY + plotHeight / 2}
            stroke="currentColor"
            className="text-gray-200/60 dark:text-gray-700/40"
            strokeDasharray="2 3"
            strokeWidth="0.8"
          />

          {/* Subtle Solid Baseline */}
          <line
            x1={padLeft}
            y1={baselineY}
            x2={svgWidth - padRight}
            y2={baselineY}
            stroke="currentColor"
            className="text-gray-300 dark:text-gray-700"
            strokeWidth="1"
          />

          {/* Empty period state banner inside chart */}
          {allZero ? (
            <text
              x={svgWidth / 2}
              y={baselineY - plotHeight / 2}
              textAnchor="middle"
              className="fill-[var(--primitive-text-secondary-light)] dark:fill-[var(--primitive-text-secondary-dark)]"
              fontSize="12"
            >
              No events recorded in this period.
            </text>
          ) : (
            daily.map((dp, i) => {
              const isSuppressed = dp.count === '<5';
              const rawNum = typeof dp.count === 'number' ? dp.count : (isSuppressed ? 2 : 0);
              const isZero = rawNum === 0;

              const barH = isZero
                ? 0
                : isSuppressed
                ? 7
                : Math.max(4, Math.round((rawNum / maxVal) * plotHeight));

              const x = padLeft + i * slotWidth + (slotWidth - barWidth) / 2;
              const y = baselineY - barH;
              const isPeak = i === peakIndex && peakValue > 0;
              const isHovered = activePoint?.date === formatDateLabel(dp.date);

              return (
                <g
                  key={i}
                  tabIndex={0}
                  role="button"
                  aria-label={`${dp.date}: ${dp.count} events`}
                  className="cursor-pointer focus:outline-none"
                  onMouseEnter={() =>
                    setActivePoint({
                      date: formatDateLabel(dp.date),
                      displayCount: String(dp.count),
                    })
                  }
                  onMouseLeave={() => setActivePoint(null)}
                  onFocus={() =>
                    setActivePoint({
                      date: formatDateLabel(dp.date),
                      displayCount: String(dp.count),
                    })
                  }
                  onBlur={() => setActivePoint(null)}
                >
                  {/* Invisible hit target for easy mouse/touch reach */}
                  <rect
                    x={x - 1}
                    y={topY}
                    width={barWidth + 2}
                    height={plotHeight + 6}
                    fill="transparent"
                  />

                  {/* If Zero, show quiet baseline tick */}
                  {isZero ? (
                    <circle
                      cx={x + barWidth / 2}
                      cy={baselineY}
                      r="1"
                      className="fill-gray-300 dark:fill-gray-700"
                    />
                  ) : (
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx={Math.min(2, barWidth / 2)}
                      fill={isSuppressed ? `url(#suppressed-grad-${feature.key})` : `url(#grad-${feature.key})`}
                      stroke={isHovered ? theme.accent : 'none'}
                      strokeWidth={isHovered ? 1.5 : 0}
                      opacity={isHovered ? 1 : isSuppressed ? 0.75 : 0.9}
                    />
                  )}

                  {/* Peak Marker */}
                  {isPeak && !isZero && (
                    <circle
                      cx={x + barWidth / 2}
                      cy={y}
                      r="3.5"
                      fill={theme.accent}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                  )}
                </g>
              );
            })
          )}
        </svg>
      </div>

      {/* Axis Date Labels (>= 12px readable size per prompt) */}
      <div className="flex justify-between items-center text-[12px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] px-1 font-medium">
        <span>{startDateLabel}</span>
        <span>{midDateLabel}</span>
        <span>{endDateLabel}</span>
      </div>
    </div>
  );
};

export const FeatureUsagePage: React.FC = () => {
  const [selectedDays, setSelectedDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<FeatureUsageResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUsage = async (days: 7 | 30 | 90 = selectedDays) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminFetch<FeatureUsageResponse>(`/analytics/feature-usage?days=${days}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Couldn’t load feature usage analytics');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsage(selectedDays);
  }, [selectedDays]);

  const isZeroActivity =
    data !== null &&
    (data.raw_total_all_events === 0 ||
      (typeof data.total_all_events === 'number' && data.total_all_events === 0));

  // Find maximum raw total to scale bar widths accurately
  const maxEvents =
    data?.features?.reduce((max, f) => {
      const num = typeof f.total_events === 'number' ? f.total_events : (f.raw_total || 4);
      return Math.max(max, num);
    }, 1) || 1;

  return (
    <div className="space-y-6 sm:space-y-8 min-w-0" id="feature-usage-page">
      {/* Breadcrumbs */}
      <nav
        aria-label="Breadcrumb"
        className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5"
      >
        <span>Admin</span>
        <span aria-hidden="true" className="opacity-50">/</span>
        <span>Analytics</span>
        <span aria-hidden="true" className="opacity-50">/</span>
        <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white" aria-current="page">
          Feature usage
        </span>
      </nav>

      {/* Welcome & Scope Header */}
      <div className="relative overflow-hidden p-6 sm:p-7 rounded-2xl bg-gradient-to-r from-[#FFF0F4] via-white to-[#FBF8FA] dark:from-[#2E1A22] dark:via-[#241B1D] dark:to-[#1C1517] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 text-[#7B3F57] dark:text-[#FFB7C5]">
              <Activity className="w-3.5 h-3.5" />
              Platform Analytics
            </div>
            <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
              Feature usage analytics
            </h2>
            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Real countable user events aggregated across primary Smaran features.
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

      {/* Controls & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primitive-near-black)] dark:text-white">
          <Filter className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
          <span>Date range filter:</span>
        </div>
        <div className="flex items-center gap-2">
          {([7, 30, 90] as const).map((days) => (
            <button
              key={days}
              type="button"
              id={`date-filter-${days}d`}
              onClick={() => setSelectedDays(days)}
              className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center cursor-pointer ${
                selectedDays === days
                  ? 'bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] shadow-sm'
                  : 'bg-black/5 dark:bg-white/5 text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/10 dark:hover:bg-white/10'
              }`}
            >
              Last {days} days
            </button>
          ))}
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div id="feature-usage-loading-state" className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-28 p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] flex flex-col justify-between animate-pulse shadow-xs"
              >
                <div className="h-4 w-28 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-8 w-20 bg-gray-200 dark:bg-gray-700 rounded" />
              </div>
            ))}
          </div>
          <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-xs">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-16 bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse" />
            ))}
          </div>
        </div>
      )}

      {/* Error State with Retry */}
      {!isLoading && error && (
        <div
          id="feature-usage-error-state"
          className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-3 text-[#B42318] dark:text-[#FFB7C5]">
            <AlertCircle className="w-6 h-6 flex-shrink-0" />
            <h3 className="text-xl font-medium tracking-tight">Couldn’t load feature usage analytics</h3>
          </div>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            {error}. Your underlying database records are safe. Try again when ready.
          </p>
          <div>
            <button
              id="btn-feature-usage-retry"
              type="button"
              onClick={() => fetchUsage(selectedDays)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-medium transition-colors inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try again</span>
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && isZeroActivity && (
        <div
          id="feature-usage-empty-state"
          className="p-10 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-center space-y-3 shadow-xs"
        >
          <div className="w-12 h-12 mx-auto rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-400">
            <Activity className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[var(--primitive-near-black)] dark:text-white">
            No feature activity in this period.
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-md mx-auto">
            Zero study events or feature interactions were recorded across the last {selectedDays} days.
          </p>
        </div>
      )}

      {/* Data Loaded State */}
      {!isLoading && !error && !isZeroActivity && data && (
        <div id="feature-usage-content" className="space-y-6">
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 border-t-[#7B3F57] dark:border-t-[#FFB7C5] shadow-xs flex flex-col justify-between">
              <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] uppercase tracking-wider">
                Total Feature Events
              </span>
              <div className="text-3xl font-display font-bold text-[var(--primitive-near-black)] dark:text-white mt-2">
                {data.total_all_events}
              </div>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
                Past {selectedDays} calendar days
              </span>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 border-t-[#059669] dark:border-t-[#34D399] shadow-xs flex flex-col justify-between">
              <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] uppercase tracking-wider">
                Tracked Features
              </span>
              <div className="text-3xl font-display font-bold text-[var(--primitive-near-black)] dark:text-white mt-2">
                {data.features.length}
              </div>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
                Real database audit tables
              </span>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 border-t-[#2563EB] dark:border-t-[#60A5FA] shadow-xs flex flex-col justify-between">
              <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] uppercase tracking-wider">
                Privacy Protection
              </span>
              <div className="text-base font-bold text-[#059669] dark:text-[#34D399] mt-2 flex items-center gap-1.5">
                <ShieldCheck className="w-5 h-5" />
                Active Boundary
              </div>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
                Zero study content exposed
              </span>
            </div>
          </div>

          {/* Sorted Feature Breakdown List */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-xs space-y-6">
            <div>
              <h3 className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white">
                Feature breakdown (Ranked by volume)
              </h3>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
                Counts of user interactions across core learning functions. Small cohorts (&lt;5) are suppressed.
              </p>
            </div>

            <div className="space-y-4">
              {data.features.map((feat) => {
                const Icon = FEATURE_ICONS[feat.key] || Activity;
                const theme = FEATURE_THEMES[feat.key] || DEFAULT_THEME;
                const rawCount = typeof feat.total_events === 'number' ? feat.total_events : (feat.raw_total || 3);
                const widthPercent = Math.min(100, Math.max(6, Math.round((rawCount / maxEvents) * 100)));

                return (
                  <div
                    key={feat.key}
                    id={`feature-card-${feat.key}`}
                    className="p-4 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] flex flex-col gap-3 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg ${theme.iconBg} flex items-center justify-center ${theme.iconColor} shrink-0`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="font-bold text-sm text-[var(--primitive-near-black)] dark:text-white">
                            {feat.name}
                          </div>
                          <div className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                            {feat.description} · <span className="font-mono text-[11px] opacity-75">{feat.source_table}.{feat.source_column}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 text-xs shrink-0 self-end sm:self-center">
                        <div className="text-right">
                          <span className="font-bold text-sm text-[var(--primitive-near-black)] dark:text-white">
                            {feat.total_events}
                          </span>
                          <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] ml-1">
                            events
                          </span>
                        </div>
                        <div className="h-6 w-px bg-gray-200 dark:bg-gray-700" />
                        <div className="text-right">
                          <span className="font-bold text-sm text-[var(--primitive-near-black)] dark:text-white">
                            {feat.distinct_users}
                          </span>
                          <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] ml-1">
                            students
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar & Value Display (Not relying on color only) */}
                    <div className="space-y-1">
                      <div className="w-full h-3 bg-gray-200 dark:bg-gray-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${theme.barColor} rounded-full transition-all duration-300`}
                          style={{ width: `${widthPercent}%` }}
                          aria-valuenow={rawCount}
                          aria-valuemin={0}
                          aria-valuemax={maxEvents}
                          role="progressbar"
                        />
                      </div>
                      <div className="flex justify-between items-center text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        <span>Relative volume</span>
                        <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                          {feat.total_events} events total
                        </span>
                      </div>
                    </div>

                    {/* Daily Activity Trend Chart */}
                    {feat.daily && feat.daily.length > 0 && (
                      <FeatureTrendChart feature={feat} days={selectedDays} theme={theme} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  Clock,
  BarChart2,
  RefreshCw,
  AlertCircle,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import {
  CHAT_DAILY_CALLS,
  GEMINI_RPM,
  GEMINI_RPD_SOFT,
  STUDENT_DAILY_CALLS,
} from '@smaran/shared';
import { api } from '../../lib/api.js';

interface AiUsageData {
  provider?: string;
  student_daily_calls: number;
  study_daily_calls?: number;
  calls_used: number;
  calls_remaining: number;
  chat_daily_calls: number;
  chat_calls_used: number;
  chat_calls_remaining: number;
  ocr_pages_used: number;
  ocr_pages_limit: number;
  gemini_calls_today: number;
  gemini_rpd_soft: number;
  gemini_rpd_hard: number;
  rpm_limiter: number;
  seconds_until_midnight_pt: number;
  resets_in_human: string;
  resets_at_time?: string;
  history_7d: Array<{ day: string; count: number }>;
  feature_breakdown: {
    ocr: number;
    flashcards: number;
    quiz: number;
    chat: number;
  };
  honesty_note: string;
}

export const AiUsageView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usage, setUsage] = useState<AiUsageData | null>(null);
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0);

  const loadUsage = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = (await api.ai.getUsage()) as any;
      setUsage(res);
      if (typeof res.seconds_until_midnight_pt === 'number') {
        setCountdownSeconds(res.seconds_until_midnight_pt);
      }
    } catch (err: any) {
      console.error('Failed to load AI usage:', err);
      setErrorMsg(err.message || 'Failed to load AI usage information.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsage();
  }, [loadUsage]);

  // Live countdown timer ticking down every second
  useEffect(() => {
    if (countdownSeconds <= 0) return;
    const interval = setInterval(() => {
      setCountdownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdownSeconds]);

  const formatCountdown = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div id="ai-usage-loading-skeleton" className="flex flex-col gap-5 animate-pulse">
        <div className="h-28 rounded-2xl bg-gray-200 dark:bg-gray-800" />
        <div className="grid grid-cols-2 gap-4">
          <div className="h-32 rounded-2xl bg-gray-200 dark:bg-gray-800" />
          <div className="h-32 rounded-2xl bg-gray-200 dark:bg-gray-800" />
        </div>
      </div>
    );
  }

  if (errorMsg || !usage) {
    return (
      <div
        id="ai-usage-error-state"
        className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-col items-center justify-center gap-3 text-center"
      >
        <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
        <h4 className="font-bold text-base text-red-800 dark:text-red-200">Unable to load AI usage metrics</h4>
        <p className="text-xs text-red-700 dark:text-red-300 max-w-sm">{errorMsg}</p>
        <button
          type="button"
          id="btn-retry-ai-usage"
          data-testid="btn-retry-ai-usage"
          onClick={loadUsage}
          className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const studentCallsUsed = usage.calls_used ?? 0;
  const studentCallsLimit = usage.student_daily_calls ?? STUDENT_DAILY_CALLS;
  const chatCallsLimit = usage.chat_daily_calls ?? CHAT_DAILY_CALLS;
  const studyCallsLimit = usage.study_daily_calls ?? Math.max(0, studentCallsLimit - chatCallsLimit);
  const globalCallsUsed = usage.gemini_calls_today ?? 0;
  const globalCallsSoft = usage.gemini_rpd_soft ?? GEMINI_RPD_SOFT;
  const globalCallsHard = usage.gemini_rpd_hard ?? 500;
  const rpm = usage.rpm_limiter ?? GEMINI_RPM;

  const studentPct = studentCallsLimit > 0 ? Math.min(100, Math.round((studentCallsUsed / studentCallsLimit) * 100)) : 0;
  const globalPct = globalCallsHard > 0 ? Math.min(100, Math.round((globalCallsUsed / globalCallsHard) * 100)) : 0;

  // Feature breakdown totals
  const totalFeatureCalls =
    (usage.feature_breakdown.ocr || 0) +
    (usage.feature_breakdown.flashcards || 0) +
    (usage.feature_breakdown.quiz || 0) +
    (usage.feature_breakdown.chat || 0);

  return (
    <div
      id="ai-usage-view"
      data-testid="ai-usage-view"
      className="flex flex-col gap-6 animate-fadeIn"
    >
      <div>
        <h2
          id="ai-usage-heading"
          data-testid="ai-usage-heading"
          className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
        >
          AI & Quota Usage
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Live quota meters, daily limits, rate limiting status and reset countdown.
        </p>
      </div>

      {/* Top 3 Quota Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Student Daily Calls */}
        <div
          id="ai-student-calls-card"
          className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
            <span>Your Daily Calls</span>
            <Cpu className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
          </div>
          <div>
            <div
              id="ai-student-calls"
              data-testid="ai-student-calls"
              className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
            >
              {studentCallsUsed} / {studentCallsLimit}
            </div>
            <span
              id="ai-student-calls-breakdown"
              className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5 block"
            >
              {studyCallsLimit} study &amp; OCR · {chatCallsLimit} chat
            </span>
          </div>
          {/* Progress bar */}
          <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
            <div
              className={`h-full transition-all ${
                studentPct > 80 ? 'bg-amber-500' : 'bg-[#7B3F57] dark:bg-[#FFB7C5]'
              }`}
              style={{ width: `${studentPct}%` }}
            />
          </div>
        </div>

        {/* Card 2: Global Quota */}
        <div
          id="ai-global-calls-card"
          className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
            <span>System Daily Quota</span>
            <ShieldAlert className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <div
              id="ai-global-calls"
              data-testid="ai-global-calls"
              className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white"
            >
              {globalCallsUsed} / {globalCallsHard}
            </div>
            <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5 block">
              Soft alert at {globalCallsSoft} calls
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
            <div
              className={`h-full transition-all ${
                globalPct > 80 ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${globalPct}%` }}
            />
          </div>
        </div>

        {/* Card 3: Rate Limiter & Separate Resets */}
        <div
          id="ai-rate-limiter-card"
          className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#241B1D] dark:text-white">
            <span>RPM & Quota Resets</span>
            <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>

          <div className="flex flex-col gap-2 pt-1 border-b border-[#E8DDE0] dark:border-[#4A383C] pb-2">
            {/* 1. Student's own daily limit reset */}
            <div id="ai-student-reset-line" data-testid="ai-student-reset-line" className="flex flex-col">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--primitive-ink)] dark:text-white">Student daily limit:</span>
                <span
                  id="ai-student-reset-countdown"
                  data-testid="ai-student-reset-countdown"
                  className="font-mono font-bold text-xs text-indigo-700 dark:text-indigo-300"
                >
                  {formatCountdown(countdownSeconds)}
                </span>
              </div>
              <span className="text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                Resets daily at midnight Pacific (12:30 PM / 1:30 PM local)
              </span>
            </div>

            {/* 2. Shared Gemini pool reset */}
            <div id="ai-pool-reset-line" data-testid="ai-pool-reset-line" className="flex flex-col pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--primitive-ink)] dark:text-white">Shared Gemini pool:</span>
                <span
                  id="ai-countdown-timer"
                  data-testid="ai-countdown-timer"
                  className="font-mono font-bold text-xs text-indigo-700 dark:text-indigo-300"
                >
                  {formatCountdown(countdownSeconds)}
                </span>
              </div>
              <span className="text-[10px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                Resets daily at midnight America/Los_Angeles
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
            <span>Rate limiter:</span>
            <span
              id="ai-rpm-limiter"
              data-testid="ai-rpm-limiter"
              data-badge="ai-rpm-limiter-badge"
              className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold"
            >
              {rpm} calls / min
            </span>
          </div>
        </div>
      </div>

      {/* 7-Day Call History Mini Chart */}
      <div
        id="ai-7day-chart-card"
        data-testid="ai-7day-chart"
        className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
            <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
              7-Day Activity History
            </h3>
          </div>
          <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Daily AI operations
          </span>
        </div>

        <div className="flex items-end justify-between gap-2 h-32 pt-4 px-2">
          {usage.history_7d.map((h, idx) => {
            const maxVal = Math.max(10, ...usage.history_7d.map((x) => x.count));
            const barHeightPct = Math.max(8, Math.round((h.count / maxVal) * 100));
            const dayLabel = new Date(h.day).toLocaleDateString(undefined, { weekday: 'short' });

            return (
              <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="text-[10px] font-bold text-[var(--primitive-ink)] dark:text-white">
                  {h.count}
                </span>
                <div
                  className="w-full max-w-[36px] rounded-t-lg bg-[#6DB8FF] hover:bg-[#5FD6C8] transition-all"
                  style={{ height: `${barHeightPct}%` }}
                  title={`${h.day}: ${h.count} calls`}
                />
                <span className="text-[10px] font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
                  {dayLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Today's Feature Breakdown */}
      <div
        id="ai-feature-breakdown-card"
        data-testid="ai-feature-breakdown"
        className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-500" />
            <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
              Today's Usage by Feature
            </h3>
          </div>
          <span className="text-xs font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
            {totalFeatureCalls} calls today
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">OCR & Scanning</span>
            <span className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
              {usage.feature_breakdown.ocr} calls
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">Flashcards</span>
            <span className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
              {usage.feature_breakdown.flashcards} calls
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">Quizzes</span>
            <span className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
              {usage.feature_breakdown.quiz} calls
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">Doubt Chat</span>
            <span className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
              {usage.feature_breakdown.chat} calls
            </span>
          </div>
        </div>
      </div>

      {/* Mandatory Honesty Note per AGENTS.md & RULES.md */}
      <div
        id="ai-honesty-note"
        data-testid="ai-honesty-note"
        className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-3"
      >
        <span className="font-bold">ℹ️</span>
        <span>
          {usage.honesty_note ||
            'Usage resets daily at midnight US Pacific Time (1:30 PM IST). Limits ensure fast responses for everyone.'}
        </span>
      </div>
    </div>
  );
};

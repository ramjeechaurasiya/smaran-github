import React from 'react';
import { Clock, AlertTriangle, Sparkles, BookOpen, MessageSquare } from 'lucide-react';
import { pluralize } from '@smaran/shared';

import { useAiUsage } from '../../lib/useAiUsage.js';

export interface TodayAiUsageData {
  calls_remaining?: number;
  student_daily_calls?: number;
  study_daily_calls?: number;
  study_calls_used?: number;
  study_calls_remaining?: number;
  calls_used?: number;
  chat_calls_remaining?: number;
  chat_calls_limit?: number;
  chat_daily_calls?: number;
  chat_calls_used?: number;
  ocr_pages_remaining?: number;
  ocr_pages_limit?: number;
  ocr_pages_used?: number;
  resets_at_time?: string;
  resets_at?: string;
  ocr_max_pages_per_file?: number;
  ocr_max_pages_typed?: number;
  ocr_max_file_size_mb?: number;
}

export interface TodayAiUsagePanelProps {
  usage?: TodayAiUsageData | null;
  className?: string;
}

export const TodayAiUsagePanel: React.FC<TodayAiUsagePanelProps> = ({ usage: propUsage, className = '' }) => {
  const store = useAiUsage(propUsage);
  const activeUsage = propUsage || store.usage;

  const chatCallsLimit = activeUsage?.chat_calls_limit ?? activeUsage?.chat_daily_calls ?? 10;
  const chatCallsRemaining = activeUsage?.chat_calls_remaining ?? 10;
  const isZeroChat = chatCallsRemaining === 0;

  const callsLimit = activeUsage?.student_daily_calls ? (activeUsage.student_daily_calls - chatCallsLimit) : 35;
  const callsRemaining = activeUsage?.calls_remaining ?? (activeUsage?.study_calls_remaining ?? 35);
  const pagesRemaining = activeUsage?.ocr_pages_remaining ?? 60;
  const pagesLimit = activeUsage?.ocr_pages_limit ?? 60;
  const resetsAtTime = activeUsage?.resets_at_time || '';

  const isLowCalls = callsRemaining <= Math.floor(callsLimit * 0.2);
  const isZeroCalls = callsRemaining === 0;

  return (
    <div
      id="panel-today-limits"
      data-testid="panel-today-limits"
      data-calls-remaining={callsRemaining}
      data-calls-limit={callsLimit}
      data-chat-remaining={chatCallsRemaining}
      data-chat-limit={chatCallsLimit}
      data-pages-remaining={pagesRemaining}
      data-pages-limit={pagesLimit}
      className={`p-3 rounded-[12px] bg-[#FAF7F8] dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-2 ${className}`}
    >
      <div className="flex items-center justify-between pb-1.5 border-b border-[#E8DDE0]/60 dark:border-[#3E2730]/60">
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
          <span className="text-[11px] font-bold text-[#241B1D] dark:text-white uppercase tracking-wider">
            Today
          </span>
        </div>
        <span
          id="text-today-resets-at"
          data-testid="text-today-resets-at"
          className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C] font-medium"
        >
          Resets at {resetsAtTime}
        </span>
      </div>

      <div className="flex flex-col gap-1.5 text-[11px]">
        {/* Calls Left */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {isLowCalls ? (
              <AlertTriangle className={`w-3.5 h-3.5 ${isZeroCalls ? 'text-red-500' : 'text-amber-500'}`} />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            )}
            <span
              id="text-today-calls-left"
              data-testid="text-today-calls-left"
              className={
                isZeroCalls
                  ? 'text-red-600 dark:text-red-400 font-bold'
                  : isLowCalls
                  ? 'text-amber-600 dark:text-amber-400 font-bold'
                  : 'text-[#241B1D] dark:text-white font-medium'
              }
            >
              {isLowCalls
                ? `Only ${callsRemaining} AI ${pluralize(callsRemaining, 'call', 'calls')} left today`
                : `AI calls left today: ${callsRemaining} of ${callsLimit}`}
            </span>
          </div>
        </div>

        {/* Chat Messages Left */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <MessageSquare className={`w-3.5 h-3.5 ${isZeroChat ? 'text-red-500' : 'text-[#7B3F57] dark:text-[#FFB7C5]'}`} />
            <span
              id="text-today-chat-left"
              data-testid="text-today-chat-left"
              className={
                isZeroChat
                  ? 'text-red-600 dark:text-red-400 font-bold'
                  : 'text-[#241B1D] dark:text-white font-medium'
              }
            >
              Chat messages left today: {chatCallsRemaining} of {chatCallsLimit}
            </span>
          </div>
        </div>

        {/* Reading Pages Left */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#645055] dark:text-[#A8989C]" />
            <span
              id="text-today-pages-left"
              data-testid="text-today-pages-left"
              className="text-[#645055] dark:text-[#A8989C]"
            >
              Reading pages left today: {pagesRemaining} of {pagesLimit}
            </span>
          </div>
        </div>
      </div>

      {isZeroCalls && (
        <div
          id="text-ai-disabled-reason"
          data-testid="text-ai-disabled-reason"
          className="p-1.5 rounded-[6px] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-[10px] text-red-600 dark:text-red-400 font-medium leading-snug"
        >
          Today's AI calls are finished. Resets at {resetsAtTime}.
        </div>
      )}

      {isZeroChat && (
        <div
          id="text-chat-disabled-reason"
          data-testid="text-chat-disabled-reason"
          className="p-1.5 rounded-[6px] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-[10px] text-amber-800 dark:text-amber-200 font-medium leading-snug"
        >
          You have used your {chatCallsLimit} chat messages for today. They reset at {resetsAtTime}. Study packs still work.
        </div>
      )}
    </div>
  );
};

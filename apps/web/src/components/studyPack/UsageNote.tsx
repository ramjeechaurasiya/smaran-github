import React from 'react';
import { STUDENT_DAILY_CALLS, pluralize } from '@smaran/shared';
import { useAiUsage, AiUsageData } from '../../lib/useAiUsage.js';
import { TodayAiUsagePanel } from './TodayAiUsagePanel.js';
import { MessageSquare, AlertTriangle } from 'lucide-react';

export type UsageNoteVariant =
  | 'today'
  | 'compact'
  | 'call_cost'
  | 'chat_line'
  | 'upload_hint'
  | 'note_status';

export interface UsageNoteProps {
  variant: UsageNoteVariant;
  neededCalls?: number;
  className?: string;
  usageOverride?: AiUsageData | null;
  id?: string;
  testId?: string;
}

export const UsageNote: React.FC<UsageNoteProps> = ({
  variant,
  neededCalls = 1,
  className = '',
  usageOverride,
  id,
  testId,
}) => {
  const {
    usage,
    callsRemaining,
    chatRemaining,
    chatLimit,
    pagesRemaining,
    pagesLimit,
    resetsAtTime,
    isZeroCalls,
    isLowChat,
    isZeroChat,
  } = useAiUsage(usageOverride);

  const activeUsage = usageOverride || usage;
  const totalCalls = activeUsage?.student_daily_calls ?? STUDENT_DAILY_CALLS;
  const currentCallsRemaining = activeUsage?.student_calls_remaining ?? callsRemaining;
  const isLowTotalCalls = currentCallsRemaining <= Math.floor(totalCalls * 0.2);

  // Variant 1: Full Today panel
  if (variant === 'today') {
    return <TodayAiUsagePanel usage={activeUsage} className={className} />;
  }

  // Variant 2: Chat line (explain card & chat inputs)
  if (variant === 'chat_line') {
    if (isZeroChat) {
      return (
        <div
          id={id || 'text-chat-disabled-reason'}
          data-testid={testId || 'text-chat-disabled-reason'}
          className={`p-2 rounded-[8px] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-[11px] text-amber-800 dark:text-amber-200 font-medium leading-snug flex items-center gap-1.5 ${className}`}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            You have used your {chatLimit} chat messages for today. They reset at {resetsAtTime}. Study packs still work.
          </span>
        </div>
      );
    }

    return (
      <div
        id={id || 'text-today-chat-compact'}
        data-testid={testId || 'text-today-chat-compact'}
        className={`flex items-center gap-1.5 text-[11px] font-medium transition-colors ${
          isLowChat
            ? 'text-[#C5A059] font-semibold'
            : 'text-[#645055] dark:text-[#A8989C]'
        } ${className}`}
      >
        <MessageSquare className="w-3.5 h-3.5 shrink-0 text-[#7B3F57] dark:text-[#FFB7C5]" />
        <span>
          Chat messages left today: {chatRemaining} of {chatLimit}. Resets at {resetsAtTime}
        </span>
      </div>
    );
  }

  // Variant 3: Call cost next to Make or Update button
  if (variant === 'call_cost' || variant === 'compact') {
    if (isZeroCalls || currentCallsRemaining === 0) {
      return (
        <span
          id={id || 'text-ai-disabled-reason'}
          data-testid={testId || 'text-ai-disabled-reason'}
          className={`text-xs text-red-600 dark:text-red-400 font-semibold ${className}`}
        >
          Today's AI calls are finished. Resets at {resetsAtTime}.
        </span>
      );
    }

    return (
      <span
        id={id || 'label-uses-left'}
        data-testid={testId || 'label-uses-left'}
        className={`text-xs font-medium transition-colors ${
          isLowTotalCalls
            ? 'text-[#C5A059] font-semibold'
            : 'text-[#6B5A5C] dark:text-[#B09FA3]'
        } ${className}`}
      >
        This uses about {neededCalls} {pluralize(neededCalls, 'call', 'calls')}. AI calls left today: {currentCallsRemaining} of {totalCalls}
      </span>
    );
  }

  // Variant 4: Upload area dynamic hint & reading limit
  if (variant === 'upload_hint') {
    const scannedMax = activeUsage?.ocr_max_pages_per_file ?? 6;
    const typedMax = activeUsage?.ocr_max_pages_typed ?? 60;
    const sizeMb = activeUsage?.ocr_max_file_size_mb ?? 5;

    return (
      <div className={`flex flex-col gap-1 ${className}`}>
        <p
          id="hint-upload-rules"
          data-testid="hint-upload-rules"
          className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C]"
        >
          Scanned PDF or photos: up to {scannedMax} pages per upload. Typed PDF: up to {typedMax} pages. Max {sizeMb} MB.
        </p>
        {isZeroCalls ? (
          <span
            id={id || 'text-ai-disabled-reason-upload'}
            data-testid={testId || 'text-ai-disabled-reason-upload'}
            className="text-[10px] text-red-600 dark:text-red-400 font-medium"
          >
            Today's AI calls are finished. Resets at {resetsAtTime}.
          </span>
        ) : pagesRemaining === 0 ? (
          <span
            id={id || 'text-ai-disabled-reason-upload'}
            data-testid={testId || 'text-ai-disabled-reason-upload'}
            className="text-[10px] text-red-600 dark:text-red-400 font-medium"
          >
            Today's reading pages are finished. Resets at {resetsAtTime}.
          </span>
        ) : (
          <span
            id={id || 'text-ocr-pages-left'}
            data-testid={testId || 'text-ocr-pages-left'}
            className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C]"
          >
            Reading pages left today: {pagesRemaining} of {pagesLimit}
          </span>
        )}
      </div>
    );
  }

  // Variant 5: Note reading status in notes list
  if (variant === 'note_status') {
    return (
      <span
        id={id}
        data-testid={testId}
        className={`text-[10px] text-[#8C7A7E] dark:text-[#A8989C] ${className}`}
      >
        Reading pages left today: {pagesRemaining} of {pagesLimit}
      </span>
    );
  }

  return null;
};

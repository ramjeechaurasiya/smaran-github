import { useState, useEffect } from 'react';
import { CHAT_DAILY_CALLS, OCR_DAILY_PAGES, STUDY_DAILY_CALLS } from '@smaran/shared';
import { api } from './api.js';

export interface AiUsageData {
  provider?: string;
  used?: number;
  limit?: number;
  remaining?: number;
  student_daily_calls?: number;
  study_daily_calls?: number;
  study_calls_used?: number;
  study_calls_remaining?: number;
  calls_used?: number;
  calls_remaining?: number;
  chat_daily_calls?: number;
  chat_calls_limit?: number;
  chat_calls_used?: number;
  chat_calls_remaining?: number;
  ai_daily_limit?: number;
  ocr_used?: number;
  ocr_limit?: number;
  ocr_remaining?: number;
  ocr_pages_used?: number;
  ocr_pages_limit?: number;
  ocr_pages_remaining?: number;
  ocr_max_pages_per_file?: number;
  ocr_max_pages_typed?: number;
  ocr_max_file_size_mb?: number;
  max_students?: number;
  gemini_calls_today?: number;
  gemini_calls_limit?: number;
  student_calls_used?: number;
  student_calls_remaining?: number;
  resets_at?: string;
  resets_at_time?: string;
  day?: string;
}

// In-memory shared singleton cache
let cachedUsage: AiUsageData | null = null;
let fetchPromise: Promise<AiUsageData | null> | null = null;
const subscribers = new Set<(usage: AiUsageData | null) => void>();

const bc = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('smaran_ai_usage_bus')
  : null;

if (bc) {
  bc.onmessage = (event) => {
    if (event.data?.detail) {
      cachedUsage = event.data.detail;
      subscribers.forEach((cb) => cb(cachedUsage));
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated', { detail: cachedUsage }));
    } else {
      refetchAiUsage();
    }
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'smaran:ai-usage-timestamp') {
      refetchAiUsage();
    }
  });
}

export async function refetchAiUsage(): Promise<AiUsageData | null> {
  if (fetchPromise) return fetchPromise;
  fetchPromise = (async () => {
    try {
      const data = await api.ai.getUsage();
      cachedUsage = data;
      subscribers.forEach((cb) => cb(cachedUsage));
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated', { detail: data }));
      if (bc) {
        try {
          bc.postMessage({ type: 'USAGE_UPDATED', detail: data });
        } catch {}
      }
      try {
        localStorage.setItem('smaran:ai-usage-timestamp', String(Date.now()));
      } catch {}
      return data;
    } catch (err) {
      console.error('[AiUsageStore] Failed to fetch usage:', err);
      return cachedUsage;
    } finally {
      fetchPromise = null;
    }
  })();
  return fetchPromise;
}

export function notifyAiUsageUpdated(): void {
  refetchAiUsage();
}

export function updateAiUsageDirect(partial: Partial<AiUsageData>): void {
  if (cachedUsage) {
    cachedUsage = { ...cachedUsage, ...partial };
  } else {
    cachedUsage = { ...partial } as AiUsageData;
  }
  subscribers.forEach((cb) => cb(cachedUsage));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated', { detail: cachedUsage }));
  }
  if (bc) {
    try {
      bc.postMessage({ type: 'USAGE_UPDATED', detail: cachedUsage });
    } catch {}
  }
}

export function useAiUsage(initialUsage?: AiUsageData | null): {
  usage: AiUsageData | null;
  refetch: () => Promise<AiUsageData | null>;
  callsRemaining: number;
  callsLimit: number;
  chatRemaining: number;
  chatLimit: number;
  pagesRemaining: number;
  pagesLimit: number;
  resetsAtTime: string;
  isLowCalls: boolean;
  isZeroCalls: boolean;
  isLowChat: boolean;
  isZeroChat: boolean;
} {
  const [usage, setUsage] = useState<AiUsageData | null>(initialUsage ?? cachedUsage);

  useEffect(() => {
    subscribers.add(setUsage);
    if (!cachedUsage) {
      refetchAiUsage();
    } else if (!initialUsage) {
      setUsage(cachedUsage);
    }

    // Refetch on window focus
    const handleFocus = () => {
      refetchAiUsage();
    };
    window.addEventListener('focus', handleFocus);

    // Sync state when custom event fired
    const handleUpdate = (e: any) => {
      if (e.detail) {
        setUsage(e.detail);
      } else {
        refetchAiUsage();
      }
    };
    window.addEventListener('smaran:ai-usage-updated', handleUpdate);

    return () => {
      subscribers.delete(setUsage);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('smaran:ai-usage-updated', handleUpdate);
    };
  }, [initialUsage]);

  const activeUsage = usage || initialUsage || cachedUsage;

  const chatLimit = activeUsage?.chat_calls_limit ?? activeUsage?.chat_daily_calls ?? CHAT_DAILY_CALLS;
  const chatRemaining = activeUsage?.chat_calls_remaining ?? chatLimit;
  const isZeroChat = chatRemaining === 0;
  const isLowChat = chatRemaining <= Math.floor(chatLimit * 0.2);

  const callsLimit =
    activeUsage?.study_daily_calls ??
    (activeUsage?.student_daily_calls !== undefined
      ? Math.max(0, activeUsage.student_daily_calls - chatLimit)
      : STUDY_DAILY_CALLS);
  const callsRemaining =
    activeUsage?.calls_remaining ?? activeUsage?.study_calls_remaining ?? callsLimit;
  const isZeroCalls = callsRemaining === 0;
  const isLowCalls = callsRemaining <= Math.floor(callsLimit * 0.2);

  const pagesLimit = activeUsage?.ocr_pages_limit ?? OCR_DAILY_PAGES;
  const pagesRemaining = activeUsage?.ocr_pages_remaining ?? pagesLimit;
  const resetsAtTime = activeUsage?.resets_at_time || 'midnight Pacific';

  return {
    usage: activeUsage,
    refetch: refetchAiUsage,
    callsRemaining,
    callsLimit,
    chatRemaining,
    chatLimit,
    pagesRemaining,
    pagesLimit,
    resetsAtTime,
    isLowCalls,
    isZeroCalls,
    isLowChat,
    isZeroChat,
  };
}

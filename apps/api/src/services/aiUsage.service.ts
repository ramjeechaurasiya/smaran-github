import { pool } from '../database/db.js';
import {
  STUDENT_DAILY_CALLS,
  CHAT_DAILY_CALLS,
  STUDY_DAILY_CALLS,
  AI_DAILY_LIMIT,
  getQuotaDayKey,
  getNextQuotaResetUtc,
  formatResetTimeInTimezone,
  DEFAULT_STUDENT_TIMEZONE,
  AI_COPY,
  pluralize,
  parsePositiveInt,
} from '@smaran/shared';

export interface ResolvedAiQuotaConfig {
  studentDailyCalls: number;
  chatDailyCalls: number;
  studyDailyCalls: number;
  aiDailyLimit: number;
}

/**
 * Resolves per-student daily AI quota settings from env with safe fallbacks.
 */
export function getResolvedAiQuotaConfig(): ResolvedAiQuotaConfig {
  const studentDailyCalls = parsePositiveInt(process.env.STUDENT_DAILY_CALLS, STUDENT_DAILY_CALLS);
  const chatDailyCalls = parsePositiveInt(process.env.CHAT_DAILY_CALLS, CHAT_DAILY_CALLS);
  const fallbackStudy = process.env.CHAT_DAILY_CALLS || process.env.STUDENT_DAILY_CALLS
    ? Math.max(0, studentDailyCalls - chatDailyCalls)
    : STUDY_DAILY_CALLS;
  const studyDailyCalls = parsePositiveInt(process.env.STUDY_DAILY_CALLS, fallbackStudy);
  const aiDailyLimit = parsePositiveInt(process.env.AI_DAILY_LIMIT, AI_DAILY_LIMIT);
  return { studentDailyCalls, chatDailyCalls, studyDailyCalls, aiDailyLimit };
}

/**
 * Validates that study share + chat share fit within STUDENT_DAILY_CALLS.
 * Logs a warning at start if configured env values exceed total daily calls.
 */
export function checkQuotaStartupConfig(): void {
  const { studentDailyCalls, chatDailyCalls, studyDailyCalls } = getResolvedAiQuotaConfig();
  if (studyDailyCalls + chatDailyCalls !== studentDailyCalls) {
    console.warn(
      `[AI Quota Warning] Daily call shares do not match: study share (${studyDailyCalls}) + chat share (${chatDailyCalls}) != total (${studentDailyCalls})`
    );
  }
}

// Check startup configuration at module load
checkQuotaStartupConfig();

export async function getStudentTimezone(userId: string): Promise<string> {
  try {
    const res = await pool.query<{ timezone: string }>(
      'SELECT timezone FROM user_settings WHERE user_id = $1',
      [userId]
    );
    return res.rows[0]?.timezone || DEFAULT_STUDENT_TIMEZONE;
  } catch {
    return DEFAULT_STUDENT_TIMEZONE;
  }
}

export async function getStudentCallsToday(userId: string): Promise<number> {
  const day = getQuotaDayKey();
  const res = await pool.query<{ total: string }>(
    `SELECT COALESCE(SUM(calls), 0)::int as total FROM ai_usage WHERE user_id = $1 AND day = $2`,
    [userId, day]
  );
  return parseInt(res.rows[0]?.total || '0', 10);
}

export async function getStudentChatCallsToday(userId: string): Promise<number> {
  const day = getQuotaDayKey();
  const res = await pool.query<{ total: string }>(
    `SELECT COALESCE(SUM(calls), 0)::int as total FROM ai_usage WHERE user_id = $1 AND day = $2 AND kind IN ('chat', 'explain')`,
    [userId, day]
  );
  return parseInt(res.rows[0]?.total || '0', 10);
}

export async function getStudentStudyCallsToday(userId: string): Promise<number> {
  const day = getQuotaDayKey();
  const res = await pool.query<{ total: string }>(
    `SELECT COALESCE(SUM(calls), 0)::int as total FROM ai_usage WHERE user_id = $1 AND day = $2 AND kind NOT IN ('chat', 'explain')`,
    [userId, day]
  );
  return parseInt(res.rows[0]?.total || '0', 10);
}

export async function getStudentActionsToday(userId: string): Promise<number> {
  const day = getQuotaDayKey();
  const res = await pool.query<{ count: string }>(
    `SELECT count(*)::int as count FROM ai_usage WHERE user_id = $1 AND day = $2 AND kind != 'ocr'`,
    [userId, day]
  );
  return parseInt(res.rows[0]?.count || '0', 10);
}

/**
 * Checks if the student has enough calls left in their daily study share (STUDY_DAILY_CALLS, default 35)
 * for study packs and OCR.
 * Day resets at midnight America/Los_Angeles.
 */
export async function checkStudentCallShare(
  userId: string,
  callsNeeded: number = 1
): Promise<{
  allowed: boolean;
  callsRemaining: number;
  studentDailyCalls: number;
  studyDailyCalls: number;
  resetTime: string;
  message: string | null;
  code?: 'AI_CALL_LIMIT' | 'AI_ACTION_LIMIT';
}> {
  const { studentDailyCalls, studyDailyCalls, aiDailyLimit } = getResolvedAiQuotaConfig();

  const timezone = await getStudentTimezone(userId);
  const nextReset = getNextQuotaResetUtc();
  const resetTime = formatResetTimeInTimezone(nextReset, timezone);

  const studyCallsUsed = await getStudentStudyCallsToday(userId);
  const totalCallsUsed = await getStudentCallsToday(userId);
  const shareRemaining = Math.max(0, studyDailyCalls - studyCallsUsed);
  const totalRemaining = Math.max(0, studentDailyCalls - totalCallsUsed);
  const callsRemaining = Math.min(shareRemaining, totalRemaining);

  if (callsRemaining < callsNeeded) {
    const message = AI_COPY.formatCallShareLimit(callsRemaining, callsNeeded, resetTime);
    return {
      allowed: false,
      callsRemaining,
      studentDailyCalls,
      studyDailyCalls,
      resetTime,
      message,
      code: 'AI_CALL_LIMIT',
    };
  }

  // Second guard: action count
  const actionsUsed = await getStudentActionsToday(userId);
  if (actionsUsed >= aiDailyLimit) {
    const message = `You have used all ${aiDailyLimit} AI ${pluralize(aiDailyLimit, 'action', 'actions')} for today. They reset at ${resetTime}.`;
    return {
      allowed: false,
      callsRemaining,
      studentDailyCalls,
      studyDailyCalls,
      resetTime,
      message,
      code: 'AI_ACTION_LIMIT',
    };
  }

  return {
    allowed: true,
    callsRemaining,
    studentDailyCalls,
    studyDailyCalls,
    resetTime,
    message: null,
  };
}

/**
 * Checks if the student has enough calls left in their daily chat share (CHAT_DAILY_CALLS, default 10)
 * for chat-type actions (explain, Ask AI chat).
 * Day resets at midnight America/Los_Angeles.
 */
export async function checkStudentChatShare(
  userId: string,
  callsNeeded: number = 1
): Promise<{
  allowed: boolean;
  callsRemaining: number;
  chatDailyCalls: number;
  resetTime: string;
  message: string | null;
  code?: 'AI_CHAT_LIMIT' | 'AI_ACTION_LIMIT';
}> {
  const { studentDailyCalls, chatDailyCalls, aiDailyLimit } = getResolvedAiQuotaConfig();

  const timezone = await getStudentTimezone(userId);
  const nextReset = getNextQuotaResetUtc();
  const resetTime = formatResetTimeInTimezone(nextReset, timezone);

  const chatCallsUsed = await getStudentChatCallsToday(userId);
  const totalCallsUsed = await getStudentCallsToday(userId);
  const chatShareRemaining = Math.max(0, chatDailyCalls - chatCallsUsed);
  const totalRemaining = Math.max(0, studentDailyCalls - totalCallsUsed);
  const callsRemaining = Math.min(chatShareRemaining, totalRemaining);

  if (callsRemaining < callsNeeded) {
    const message =
      chatShareRemaining >= callsNeeded && totalRemaining < callsNeeded
        ? `You have used your ${studentDailyCalls} AI calls for today. They reset at ${resetTime}.`
        : `You have used your ${chatDailyCalls} chat messages for today. They reset at ${resetTime}. Study packs still work.`;
    return {
      allowed: false,
      callsRemaining,
      chatDailyCalls,
      resetTime,
      message,
      code: 'AI_CHAT_LIMIT',
    };
  }

  // Second guard: action count
  const actionsUsed = await getStudentActionsToday(userId);
  if (actionsUsed >= aiDailyLimit) {
    const message = `You have used all ${aiDailyLimit} AI ${pluralize(aiDailyLimit, 'action', 'actions')} for today. They reset at ${resetTime}.`;
    return {
      allowed: false,
      callsRemaining,
      chatDailyCalls,
      resetTime,
      message,
      code: 'AI_ACTION_LIMIT',
    };
  }

  return {
    allowed: true,
    callsRemaining,
    chatDailyCalls,
    resetTime,
    message: null,
  };
}

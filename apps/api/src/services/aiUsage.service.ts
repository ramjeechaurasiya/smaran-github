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
} from '@smaran/shared';

/**
 * Validates that study share + chat share sum to STUDENT_DAILY_CALLS.
 * Logs a warning at start if configured env values do not fit.
 */
export function checkQuotaStartupConfig(): void {
  const studentDaily = parseInt(process.env.STUDENT_DAILY_CALLS || '', 10) || STUDENT_DAILY_CALLS;
  const chatDaily = parseInt(process.env.CHAT_DAILY_CALLS || '', 10) || CHAT_DAILY_CALLS;
  const studyDaily = parseInt(process.env.STUDY_DAILY_CALLS || '', 10) || Math.max(0, studentDaily - chatDaily);
  if (studyDaily + chatDaily !== studentDaily) {
    console.warn(
      `[AI Quota Warning] Daily call shares do not match: study share (${studyDaily}) + chat share (${chatDaily}) != total (${studentDaily})`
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
  const studentDailyCalls = parseInt(process.env.STUDENT_DAILY_CALLS || '', 10) || STUDENT_DAILY_CALLS;
  const chatDailyCalls = parseInt(process.env.CHAT_DAILY_CALLS || '', 10) || CHAT_DAILY_CALLS;
  const studyDailyCalls = parseInt(process.env.STUDY_DAILY_CALLS || '', 10) || Math.max(0, studentDailyCalls - chatDailyCalls);
  const aiDailyLimit = parseInt(process.env.AI_DAILY_LIMIT || '', 10) || AI_DAILY_LIMIT;

  const timezone = await getStudentTimezone(userId);
  const nextReset = getNextQuotaResetUtc();
  const resetTime = formatResetTimeInTimezone(nextReset, timezone);

  const studyCallsUsed = await getStudentStudyCallsToday(userId);
  const callsRemaining = Math.max(0, studyDailyCalls - studyCallsUsed);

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
  const chatDailyCalls = parseInt(process.env.CHAT_DAILY_CALLS || '', 10) || CHAT_DAILY_CALLS;
  const aiDailyLimit = parseInt(process.env.AI_DAILY_LIMIT || '', 10) || AI_DAILY_LIMIT;

  const timezone = await getStudentTimezone(userId);
  const nextReset = getNextQuotaResetUtc();
  const resetTime = formatResetTimeInTimezone(nextReset, timezone);

  const chatCallsUsed = await getStudentChatCallsToday(userId);
  const callsRemaining = Math.max(0, chatDailyCalls - chatCallsUsed);

  if (callsRemaining < callsNeeded) {
    const message = `You have used your ${chatDailyCalls} chat messages for today. They reset at ${resetTime}. Study packs still work.`;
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

import express, { Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth, optionalAuth } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import { verifyActiveEnrollmentNode } from '../services/notes.service.js';
import {
  AI_DAILY_LIMIT,
  CHAT_DAILY_CALLS,
  CHAT_MAX_QUESTION_CHARS,
  DEFAULT_STUDENT_TIMEZONE,
  GEMINI_RPM,
  GEMINI_RPD_SOFT,
  MAX_STUDENT_ACCOUNTS,
  OCR_DAILY_LIMIT,
  OCR_DAILY_PAGES,
  OCR_MAX_PAGES,
  OCR_MAX_PAGES_PER_FILE,
  STUDENT_DAILY_CALLS,
  TEST_HOOK_HEADERS,
  AI_COPY,
  formatResetTimeInTimezone,
  getNextQuotaResetUtc,
  getQuotaDayKey,
  parsePositiveInt,
} from '@smaran/shared';
import { isTestHookAllowed } from '../server.js';
import { getActiveUserEnrollment } from '../lib/syllabusQueries.js';
import { getAIProvider } from '../services/ai/geminiProvider.js';
import { MockAIProvider } from '../services/ai/mockProvider.js';
import {
  getResolvedAiQuotaConfig,
  getStudentCallsToday,
  getStudentChatCallsToday,
  getStudentStudyCallsToday,
  getStudentTimezone,
} from '../services/aiUsage.service.js';
import { executeChatAction, stripHtml } from '../services/chat.service.js';

export const aiRouter = express.Router();

async function sendAiActionError(
  res: Response,
  userId: string,
  err: any,
  routeLabel: string
): Promise<void> {
  if (err?.status && err?.code) {
    let resetTime: string | undefined = err.resetTime;
    if (!resetTime && (err.code === 'AI_DAILY_QUOTA_EXHAUSTED' || err.code === 'AI_RATE_LIMIT')) {
      const timezone = await getStudentTimezone(userId);
      resetTime = formatResetTimeInTimezone(getNextQuotaResetUtc(), timezone);
    }
    let message: string = err.message || AI_COPY.ERROR_MESSAGE;
    if (
      err.code === 'AI_DAILY_QUOTA_EXHAUSTED' &&
      resetTime &&
      !message.toLowerCase().includes('come back after') &&
      !message.toLowerCase().includes('reset')
    ) {
      message = `${message} Come back after ${resetTime}.`;
    }
    res.status(err.status).json({
      error: message,
      message,
      code: err.code,
      calls_remaining: err.callsRemaining,
      chat_daily_calls: err.chatDailyCalls,
      resets_at_time: resetTime,
    });
    return;
  }

  console.error(`Error in ${routeLabel}:`, err);
  res.status(500).json({
    error: AI_COPY.ERROR_TITLE,
    message: AI_COPY.ERROR_MESSAGE,
    code: 'AI_SERVICE_ERROR',
  });
}

/**
 * GET /api/ai/usage
 * Returns student's daily AI usage, call share, limits, page budget, and reset time.
 * Day resets at midnight America/Los_Angeles (aligned with Google).
 * When unauthenticated, returns strictly { "provider": "real" | "mock" }.
 */
aiRouter.get('/usage', optionalAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user?.id;
  const activeProvider = getAIProvider();
  const isMock = process.env.AI_PROVIDER === 'mock' || activeProvider instanceof MockAIProvider;

  try {
    if (!userId) {
      res.json({
        provider: isMock ? 'mock' : 'real',
      });
      return;
    }

    const tzRes = await pool.query<{ timezone: string }>(
      'SELECT timezone FROM user_settings WHERE user_id = $1',
      [userId]
    );
    const timezone = tzRes.rows[0]?.timezone || DEFAULT_STUDENT_TIMEZONE;
    const allowTest = isTestHookAllowed(req);
    const customNowHeader = allowTest && req.headers[TEST_HOOK_HEADERS.NOW_UTC] ? (req.headers[TEST_HOOK_HEADERS.NOW_UTC] as string) : undefined;
    const refDate = customNowHeader ? new Date(customNowHeader) : new Date();
    const day = (allowTest && (req.headers[TEST_HOOK_HEADERS.QUOTA_DAY] as string)) || getQuotaDayKey(refDate);
    const nextReset = getNextQuotaResetUtc(refDate);
    const resetsAt = nextReset.toISOString();
    const resetsAtTime = formatResetTimeInTimezone(nextReset, timezone);

    const {
      studentDailyCalls,
      chatDailyCalls,
      studyDailyCalls,
      aiDailyLimit,
    } = getResolvedAiQuotaConfig();
    const ocrMaxPagesPerFile = parsePositiveInt(process.env.OCR_MAX_PAGES_PER_FILE, OCR_MAX_PAGES_PER_FILE);
    const ocrMaxPagesTyped = parsePositiveInt(process.env.OCR_MAX_PAGES, OCR_MAX_PAGES);
    const maxStudentAccounts = parsePositiveInt(process.env.MAX_STUDENT_ACCOUNTS, MAX_STUDENT_ACCOUNTS);
    const ocrMaxFileSizeMb = 5;

    // Study share queries (study packs and OCR)
    const studyCallsUsed = await getStudentStudyCallsToday(userId);

    // Total calls query (for global limits)
    const totalCallsUsed = await getStudentCallsToday(userId);
    const totalCallsRemaining = Math.max(0, studentDailyCalls - totalCallsUsed);

    // Chat share queries
    const chatCallsUsed = await getStudentChatCallsToday(userId);
    let chatCallsRemaining = Math.min(
      Math.max(0, chatDailyCalls - chatCallsUsed),
      totalCallsRemaining
    );
    if (allowTest && (req.headers[TEST_HOOK_HEADERS.ZERO_CHAT] === '1' || req.headers[TEST_HOOK_HEADERS.ZERO_CHAT] === 'true')) {
      chatCallsRemaining = 0;
    }

    const studyCallsRemaining = Math.min(
      Math.max(0, studyDailyCalls - studyCallsUsed),
      totalCallsRemaining
    );

    const usageRes = await pool.query<{ count: string }>(
      `SELECT count(*)::int as count FROM ai_usage WHERE user_id = $1 AND day = $2 AND kind != 'ocr'`,
      [userId, day]
    );

    const ocrUsageRes = await pool.query<{ count: string }>(
      `SELECT count(*)::int as count FROM ai_usage WHERE user_id = $1 AND day = $2 AND kind = 'ocr'`,
      [userId, day]
    );

    const pageUsageRes = await pool.query<{ total: string }>(
      `SELECT COALESCE(SUM(pages), 0)::int as total FROM ai_usage WHERE user_id = $1 AND day = $2 AND kind = 'ocr'`,
      [userId, day]
    );

    const used = parseInt(usageRes.rows[0]?.count || '0', 10);
    const limit = aiDailyLimit;
    const remaining = Math.max(0, limit - used);

    const ocrUsed = parseInt(ocrUsageRes.rows[0]?.count || '0', 10);
    const ocrLimit = OCR_DAILY_LIMIT;
    const ocrRemaining = Math.max(0, ocrLimit - ocrUsed);

    const ocrPagesUsed = parseInt(pageUsageRes.rows[0]?.total || '0', 10);
    const ocrPagesLimit = parseInt(process.env.OCR_DAILY_PAGES || '', 10) || OCR_DAILY_PAGES;
    const ocrPagesRemaining = Math.max(0, ocrPagesLimit - ocrPagesUsed);

    const geminiCallsToday = totalCallsUsed;
    const geminiCallsLimit = parseInt(process.env.GEMINI_RPD_SOFT || '', 10) || GEMINI_RPD_SOFT;

    // 7-day history query
    const historyRes = await pool.query<{ day: string; calls: number }>(
      `SELECT day, count(*)::int as calls 
       FROM ai_usage 
       WHERE user_id = $1 
         AND created_at >= now() - interval '7 days'
       GROUP BY day 
       ORDER BY day ASC`,
      [userId]
    );

    const history7d: { day: string; calls: number; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(refDate.getTime() - i * 86400000);
      const dStr = i === 0 ? day : getQuotaDayKey(d);
      const match = historyRes.rows.find((r) => r.day === dStr);
      history7d.push({ day: dStr, calls: match ? match.calls : 0, count: match ? match.calls : 0 });
    }

    // Feature breakdown query for today
    const breakdownRes = await pool.query<{ kind: string; cnt: number }>(
      `SELECT kind, count(*)::int as cnt FROM ai_usage WHERE user_id = $1 AND day = $2 GROUP BY kind`,
      [userId, day]
    );
    const featureBreakdown = {
      ocr: ocrUsed,
      flashcards: 0,
      quiz: 0,
      chat: chatCallsUsed,
      other: 0,
    };
    for (const b of breakdownRes.rows) {
      if (b.kind === 'flashcards') featureBreakdown.flashcards = b.cnt;
      else if (b.kind === 'quiz') featureBreakdown.quiz = b.cnt;
      else if (b.kind === 'ocr') featureBreakdown.ocr = b.cnt;
      else if (b.kind === 'chat') featureBreakdown.chat = b.cnt;
      else featureBreakdown.other += b.cnt;
    }

    // Countdown to midnight America/Los_Angeles
    const nowMs = Date.now();
    const resetMs = nextReset.getTime();
    const diffMs = Math.max(0, resetMs - nowMs);
    const countdownHours = Math.floor(diffMs / (1000 * 60 * 60));
    const countdownMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    const countdownFormatted = `${countdownHours}h ${countdownMinutes}m`;

    const rpmLimiter = parsePositiveInt(process.env.GEMINI_RPM, GEMINI_RPM);
    const geminiRpdSoft = parsePositiveInt(process.env.GEMINI_RPD_SOFT, GEMINI_RPD_SOFT);
    const geminiRpdHard = 500;

    res.json({
      provider: isMock ? 'mock' : 'real',
      used,
      limit,
      remaining,
      student_daily_calls: studentDailyCalls,
      study_daily_calls: studyDailyCalls,
      study_calls_used: studyCallsUsed,
      study_calls_remaining: studyCallsRemaining,
      student_calls_used: totalCallsUsed,
      student_calls_remaining: totalCallsRemaining,
      calls_used: studyCallsUsed,
      calls_remaining: studyCallsRemaining,
      chat_daily_calls: chatDailyCalls,
      chat_calls_limit: chatDailyCalls,
      chat_calls_used: chatCallsUsed,
      chat_calls_remaining: chatCallsRemaining,
      ai_daily_limit: aiDailyLimit,
      ocr_used: ocrUsed,
      ocr_limit: ocrLimit,
      ocr_remaining: ocrRemaining,
      ocr_pages_used: ocrPagesUsed,
      ocr_pages_limit: ocrPagesLimit,
      ocr_pages_remaining: ocrPagesRemaining,
      ocr_max_pages_per_file: ocrMaxPagesPerFile,
      ocr_max_pages_typed: ocrMaxPagesTyped,
      ocr_max_file_size_mb: ocrMaxFileSizeMb,
      max_students: maxStudentAccounts,
      max_student_accounts: maxStudentAccounts,
      gemini_calls_today: geminiCallsToday,
      gemini_calls_limit: geminiCallsLimit,
      gemini_rpd_soft: geminiRpdSoft,
      gemini_rpd_hard: geminiRpdHard,
      gemini_rpm: rpmLimiter,
      rpm_limiter: rpmLimiter,
      countdown: countdownFormatted,
      countdown_hours: countdownHours,
      countdown_minutes: countdownMinutes,
      seconds_until_midnight_pt: Math.floor(diffMs / 1000),
      student_reset_description: `Resets daily at midnight America/Los_Angeles (${resetsAtTime} local time in ${timezone})`,
      shared_pool_description: 'Resets daily at midnight US Pacific Time (America/Los_Angeles)',
      student_reset_countdown_seconds: Math.floor(diffMs / 1000),
      pool_reset_countdown_seconds: Math.floor(diffMs / 1000),
      history_7d: history7d,
      feature_breakdown: featureBreakdown,
      honesty_note: 'Usage resets daily at midnight US Pacific Time (1:30 PM IST). Limits ensure fast responses for everyone.',
      resets_at: resetsAt,
      resets_at_time: resetsAtTime,
      day,
    });
  } catch (err) {
    console.error('Error in GET /api/ai/usage:', err);
    res.status(500).json({ error: 'Failed to retrieve AI usage' });
  }
});

/**
 * POST /api/ai/explain
 * Body: { pack_id, item_n, language?: 'english' | 'hindi' | 'hinglish' }
 * Uses executeChatAction to generate simple explanation of concept.
 * Counts against CHAT_DAILY_CALLS budget.
 */
aiRouter.post('/explain', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { pack_id, item_n, language = 'english' } = req.body || {};

  if (!pack_id || item_n === undefined || item_n === null) {
    res.status(400).json({ error: 'pack_id and item_n are required', code: 'INVALID_INPUT' });
    return;
  }

  const langLower = String(language).toLowerCase() as 'english' | 'hindi' | 'hinglish';
  if (!['english', 'hindi', 'hinglish'].includes(langLower)) {
    res.status(400).json({ error: 'Invalid language. Supported: english, hindi, hinglish', code: 'INVALID_LANGUAGE' });
    return;
  }

  try {
    const activeEnrollment = await getActiveUserEnrollment(userId);
    if (!activeEnrollment) {
      res.status(404).json({ error: 'Active enrollment not found', code: 'NO_ACTIVE_ENROLLMENT' });
      return;
    }

    const packRes = await pool.query(
      `SELECT * FROM study_packs WHERE id = $1 AND user_id = $2`,
      [pack_id, userId]
    );

    if (packRes.rowCount === 0) {
      res.status(404).json({ error: 'Study pack not found', code: 'NOT_FOUND' });
      return;
    }

    const pack = packRes.rows[0];
    if (pack.enrollment_id !== activeEnrollment.id) {
      res.status(404).json({ error: 'Study pack not found in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    const items = Array.isArray(pack.items) ? pack.items : [];
    const index = typeof item_n === 'number' ? item_n : parseInt(item_n, 10);
    if (isNaN(index) || index < 0 || index >= items.length) {
      res.status(400).json({ error: 'item_n out of bounds', code: 'ITEM_OUT_OF_BOUNDS' });
      return;
    }

    const item = items[index];
    let conceptText = '';
    if (item.formula_text) {
      conceptText = `${item.formula_text}${item.meaning ? ` (${item.meaning})` : ''}`;
    } else if (item.front && item.back) {
      conceptText = `${item.front} - ${item.back}`;
    } else if (item.question) {
      conceptText = item.question;
    } else if (item.text) {
      conceptText = item.text;
    } else {
      conceptText = JSON.stringify(item);
    }

    // Determine target node_id (scope)
    let nodeId = pack.node_id;
    if (!nodeId && pack.note_id) {
      const noteRes = await pool.query<{ node_id: string }>(
        `SELECT node_id FROM notes WHERE id = $1 AND user_id = $2`,
        [pack.note_id, userId]
      );
      nodeId = noteRes.rows[0]?.node_id;
    }

    if (!nodeId) {
      res.status(400).json({ error: 'Pack has no associated topic node', code: 'NO_SCOPE' });
      return;
    }

    const selectedNoteIds = Array.isArray(pack.scope_notes)
      ? pack.scope_notes.map((sn: any) => sn.note_id).filter(Boolean)
      : undefined;

    // Route through shared executeChatAction function
    const chatResult = await executeChatAction({
      userId,
      nodeId,
      question: `Explain this concept simply: ${conceptText}`,
      selectedNoteIds,
      language: langLower,
      kind: 'explain',
    });

    res.json({
      explanation: chatResult.explanation || chatResult.reply,
      ai_generated: true,
      language: langLower,
      calls_remaining: chatResult.calls_remaining,
      model: chatResult.model,
    });
  } catch (err: any) {
    await sendAiActionError(res, userId, err, 'POST /api/ai/explain');
  }
});

const inFlightChatRequests = new Map<string, Promise<any>>();

/**
 * POST /api/ai/chat
 * Free-form Ask AI chat endpoint.
 * Body: { node_id, question?, message?, thread_id?, mode?, language?, client_request_id? }
 * Requires Authentication and CSRF token.
 */
aiRouter.post('/chat', requireAuth, requireCsrf, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { node_id, question, message, thread_id, mode, language = 'english', parent_message_id } = req.body || {};
  const rawClientRequestId = req.body?.client_request_id || (req.headers['x-client-request-id'] as string);
  const client_request_id = typeof rawClientRequestId === 'string' && rawClientRequestId.trim().length > 0
    ? rawClientRequestId.trim()
    : undefined;

  if (!node_id) {
    res.status(400).json({ error: 'node_id is required', code: 'INVALID_SCOPE' });
    return;
  }

  const effectiveQuestion = (question || message || '').trim();
  if (!effectiveQuestion) {
    res.status(400).json({ error: 'question is required', code: 'INVALID_QUESTION' });
    return;
  }

  const maxQuestionChars = parsePositiveInt(
    process.env.CHAT_MAX_QUESTION_CHARS,
    CHAT_MAX_QUESTION_CHARS
  );
  if (effectiveQuestion.length > maxQuestionChars) {
    const msg = `Question must be ${maxQuestionChars.toLocaleString('en-US')} characters or less`;
    res.status(400).json({
      error: msg,
      message: msg,
      code: 'QUESTION_TOO_LONG',
    });
    return;
  }

  // Idempotency check 1: check if message was already processed and stored
  if (client_request_id) {
    const existingMsg = await pool.query<{
      id: string;
      thread_id: string;
      mode: string;
      parent_message_id: string | null;
      status: string;
      reason_code: string | null;
      answer: any;
      structured_answer: any;
      citations: any;
      ladder_unlocked: string[];
      model: string;
      attempts: number;
    }>(
      `SELECT id, thread_id, mode, parent_message_id, status, reason_code, answer, structured_answer, citations, ladder_unlocked, model, attempts
       FROM chat_messages_v2
       WHERE user_id = $1 AND client_request_id = $2 AND deleted_at IS NULL`,
      [userId, client_request_id]
    );

    if (existingMsg.rows.length > 0) {
      const row = existingMsg.rows[0];
      if (row.status === 'complete') {
        if (row.mode === 'numerical') {
          const unlocked: string[] = Array.isArray(row.ladder_unlocked) ? row.ladder_unlocked : [];
          res.json({
            thread_id: row.thread_id,
            message_id: row.id,
            mode: 'numerical',
            ladder_state: unlocked.length > 0 ? unlocked[unlocked.length - 1] : 'attempt',
            ladder_unlocked: unlocked,
            reply: 'Try solving the problem first, or unlock a hint if you are stuck.',
            message: 'Try solving the problem first, or unlock a hint if you are stuck.',
            ai_generated: true,
            model: row.model,
            attempts: row.attempts,
            idempotent: true,
          });
          return;
        }

        if (row.mode === 'explain' || row.mode === 'alternate') {
          let answerObj: any = {};
          if (typeof row.answer === 'string') {
            try { answerObj = JSON.parse(row.answer); } catch { answerObj = { answer: row.answer }; }
          } else if (typeof row.answer === 'object' && row.answer !== null) {
            answerObj = row.answer;
          }
          const sa = typeof row.structured_answer === 'object' && row.structured_answer !== null ? row.structured_answer : {};
          const cleanSummary = sa.summary || answerObj.summary || '';
          const cleanSections = sa.sections || answerObj.sections || [];
          const cleanExplanation = sa.explanation || answerObj.explanation || answerObj.reply || '';
          const cleanExample = sa.example || answerObj.example || '';
          const rawFormulas = Array.isArray(sa.formulas) ? sa.formulas : (Array.isArray(answerObj.formulas) ? answerObj.formulas : []);
          res.json({
            thread_id: row.thread_id,
            message_id: row.id,
            parent_message_id: row.parent_message_id,
            mode: row.mode,
            label: 'AI explanation, not from your notes',
            summary: cleanSummary,
            sections: cleanSections,
            explanation: cleanExplanation,
            example: cleanExample,
            formulas: rawFormulas,
            reply: cleanSummary || cleanExplanation,
            answer: cleanSummary || cleanExplanation,
            ai_generated: true,
            model: row.model,
            attempts: row.attempts,
            idempotent: true,
          });
          return;
        }

        // Mode notes
        let answerObj: any = {};
        if (typeof row.answer === 'string') {
          try { answerObj = JSON.parse(row.answer); } catch { answerObj = { answer: row.answer }; }
        } else if (typeof row.answer === 'object' && row.answer !== null) {
          answerObj = row.answer;
        }
        const answerText = answerObj.answer || answerObj.reply || answerObj.message || '';
        const citations = Array.isArray(row.citations) ? row.citations : (row.citations?.citations || []);
        res.json({
          thread_id: row.thread_id,
          message_id: row.id,
          found: answerObj.found !== undefined ? answerObj.found : true,
          answer: answerText,
          reply: answerText,
          citations,
          next_action: answerObj.next_action,
          message: answerText,
          ai_generated: true,
          model: row.model,
          attempts: row.attempts,
          idempotent: true,
        });
        return;
      }

      if (row.status === 'failed') {
        const code = row.reason_code || 'AI_SERVICE_ERROR';
        const isTimeout = code === 'AI_TIMEOUT';
        const msg = isTimeout
          ? 'AI took too long to answer. Try again.'
          : (code === 'OUTPUT_TRUNCATED'
            ? 'AI output was truncated due to token limit.'
            : (code === 'INVALID_AI_OUTPUT'
              ? 'Invalid AI output. Try again.'
              : 'Could not get an answer. Try again.'));
        res.status(isTimeout ? 504 : 500).json({
          error: msg,
          message: msg,
          code,
          status: 'failed',
          idempotent: true,
        });
        return;
      }
    }

    // Idempotency check 2: check if identical request is currently in-flight
    const inFlightKey = `${userId}:${client_request_id}`;
    if (inFlightChatRequests.has(inFlightKey)) {
      try {
        const inFlightResult = await inFlightChatRequests.get(inFlightKey)!;
        res.json(inFlightResult);
        return;
      } catch (err: any) {
        await sendAiActionError(res, userId, err, 'POST /api/ai/chat (in-flight)');
        return;
      }
    }
  }

  const allowTest = isTestHookAllowed(req);
  const delayMs = allowTest && req.headers[TEST_HOOK_HEADERS.CHAT_DELAY_MS]
    ? parseInt(req.headers[TEST_HOOK_HEADERS.CHAT_DELAY_MS] as string, 10)
    : undefined;
  const forceTimeout = allowTest && (
    req.headers[TEST_HOOK_HEADERS.FORCE_CHAT_TIMEOUT] === '1' ||
    req.headers[TEST_HOOK_HEADERS.FORCE_CHAT_TIMEOUT] === 'true'
  );

  const inFlightKey = client_request_id ? `${userId}:${client_request_id}` : null;
  const chatActionPromise = executeChatAction({
    userId,
    nodeId: node_id,
    threadId: thread_id,
    mode,
    question: effectiveQuestion,
    language: String(language),
    parentMessageId: parent_message_id,
    clientRequestId: client_request_id,
    delayMs,
    forceTimeout,
    worked_numerical_example: req.body.worked_numerical_example === true,
    kind: 'chat',
  });

  if (inFlightKey) {
    inFlightChatRequests.set(inFlightKey, chatActionPromise);
  }

  try {
    const chatResult = await chatActionPromise;

    if (chatResult.kind === 'need_problem') {
      res.json({
        thread_id: chatResult.thread_id,
        kind: 'need_problem',
        message: chatResult.message || 'Numerical help works on a problem with numbers. Type your numerical, or ask for a solved example.',
        suggestion: chatResult.suggestion || 'A 5 kg block is pushed with 20 N. Find its acceleration.',
        reply: chatResult.reply,
        calls_remaining: chatResult.calls_remaining,
        chat_calls_remaining: chatResult.chat_calls_remaining,
        chat_calls_used: chatResult.chat_calls_used,
        calls_used: 0,
      });
      return;
    }

    if (chatResult.noNotes) {
      res.json({
        noNotes: true,
        message: chatResult.message || 'No notes in this topic yet. Add notes or use Explain simply.',
        reply: chatResult.reply || 'No notes in this topic yet. Add notes or use Explain simply.',
        calls_remaining: chatResult.calls_remaining,
        calls_used: 0,
      });
      return;
    }

    if (chatResult.mode === 'numerical') {
      res.json({
        thread_id: chatResult.thread_id,
        message_id: chatResult.message_id,
        mode: 'numerical',
        ladder_state: chatResult.ladder_state || 'attempt',
        ladder_unlocked: chatResult.ladder_unlocked || [],
        reply: chatResult.reply,
        message: chatResult.message,
        ai_generated: chatResult.ai_generated,
        language: chatResult.language,
        calls_remaining: chatResult.calls_remaining,
        chat_calls_remaining: chatResult.chat_calls_remaining,
        chat_calls_used: chatResult.chat_calls_used,
        calls_used: chatResult.calls_used,
        model: chatResult.model,
        attempts: chatResult.attempts,
      });
      return;
    }

    if (chatResult.mode === 'explain' || chatResult.mode === 'alternate') {
      res.json({
        thread_id: chatResult.thread_id,
        message_id: chatResult.message_id,
        parent_message_id: chatResult.parent_message_id,
        mode: chatResult.mode,
        label: chatResult.label || 'AI explanation, not from your notes',
        summary: chatResult.summary,
        sections: chatResult.sections || [],
        explanation: chatResult.explanation,
        example: chatResult.example,
        formulas: chatResult.formulas || [],
        reply: chatResult.reply,
        answer: chatResult.answer,
        ai_generated: chatResult.ai_generated,
        language: chatResult.language,
        calls_remaining: chatResult.calls_remaining,
        chat_calls_remaining: chatResult.chat_calls_remaining,
        chat_calls_used: chatResult.chat_calls_used,
        calls_used: chatResult.calls_used,
        model: chatResult.model,
        attempts: chatResult.attempts,
      });
      return;
    }

    res.json({
      thread_id: chatResult.thread_id,
      message_id: chatResult.message_id,
      found: chatResult.found,
      answer: chatResult.answer,
      reply: chatResult.reply,
      citations: chatResult.citations || [],
      next_action: chatResult.next_action,
      message: chatResult.message,
      ai_generated: chatResult.ai_generated,
      language: chatResult.language,
      calls_remaining: chatResult.calls_remaining,
      chat_calls_remaining: chatResult.chat_calls_remaining,
      chat_calls_used: chatResult.chat_calls_used,
      calls_used: chatResult.calls_used,
      model: chatResult.model,
      attempts: chatResult.attempts,
    });
  } catch (err: any) {
    await sendAiActionError(res, userId, err, 'POST /api/ai/chat');
  } finally {
    if (inFlightKey) {
      inFlightChatRequests.delete(inFlightKey);
    }
  }
});

/**
 * GET /api/ai/chat/threads?node_id=...
 * Lists threads for a scope, most recently updated first, paged.
 * Only threads with at least one complete message are listed. Deleted threads never listed.
 */
aiRouter.get('/chat/threads', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const nodeId = req.query.node_id as string | undefined;

  if (!nodeId) {
    res.status(400).json({ error: 'node_id is required', code: 'INVALID_SCOPE' });
    return;
  }

  const nodeCheck = await verifyActiveEnrollmentNode(userId, nodeId);
  if (!nodeCheck) {
    res.status(404).json({ error: 'Topic not found or access denied', code: 'INVALID_SCOPE' });
    return;
  }

  const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || '50', 10) || 50));
  const offset = Math.max(0, parseInt((req.query.offset as string) || '0', 10) || 0);

  try {
    const threadRes = await pool.query<{
      id: string;
      title: string;
      updated_at: string;
      message_count: number;
    }>(
      `SELECT
        t.id,
        t.title,
        t.updated_at,
        COUNT(m.id)::int as message_count
       FROM chat_threads_v2 t
       JOIN chat_messages_v2 m ON m.thread_id = t.id AND m.status = 'complete' AND m.deleted_at IS NULL
       WHERE t.user_id = $1 AND t.node_id = $2 AND t.deleted_at IS NULL
       GROUP BY t.id, t.title, t.updated_at
       ORDER BY t.updated_at DESC
       LIMIT $3 OFFSET $4`,
      [userId, nodeId, limit, offset]
    );

    res.json({ threads: threadRes.rows });
  } catch (err: any) {
    console.error('Error in GET /api/ai/chat/threads:', err);
    res.status(500).json({ error: 'Failed to retrieve chat threads', code: 'INTERNAL_ERROR' });
  }
});

/**
 * GET /api/ai/chat/threads/:id/messages
 * Returns complete messages of a thread, oldest first.
 * Owner only; another student's id returns 404.
 */
aiRouter.get('/chat/threads/:id/messages', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const threadId = req.params.id;

  try {
    const threadRes = await pool.query<{ id: string }>(
      `SELECT id FROM chat_threads_v2 WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [threadId, userId]
    );
    if (threadRes.rows.length === 0) {
      res.status(404).json({ error: 'Chat thread not found', code: 'NOT_FOUND' });
      return;
    }

    const messagesRes = await pool.query(
      `SELECT
        id,
        thread_id,
        node_id,
        mode,
        language,
        question,
        answer,
        structured_answer,
        citations,
        parent_message_id,
        ladder_unlocked,
        attempt_text,
        understood,
        flagged,
        status,
        client_request_id,
        created_at
       FROM chat_messages_v2
       WHERE thread_id = $1 AND user_id = $2 AND status = 'complete' AND deleted_at IS NULL
       ORDER BY created_at ASC`,
      [threadId, userId]
    );

    const safeMessages = messagesRes.rows.map((msg: any) => {
      if (msg.mode === 'numerical') {
        const unlocked: string[] = Array.isArray(msg.ladder_unlocked) ? msg.ladder_unlocked : [];
        const sa = typeof msg.structured_answer === 'object' && msg.structured_answer !== null ? msg.structured_answer : {};
        const safeAnswer: Record<string, any> = {
          ladder_state: unlocked.length > 0 ? unlocked[unlocked.length - 1] : 'attempt',
          ladder_unlocked: unlocked,
        };
        if (unlocked.includes('hint')) safeAnswer.hint = sa.hint;
        if (unlocked.includes('steps')) safeAnswer.steps = sa.steps;
        if (unlocked.includes('full_solution')) safeAnswer.full_solution = sa.full_solution;
        if (unlocked.includes('solved_example')) safeAnswer.solved_example = sa.solved_example;
        msg.answer = safeAnswer;
      } else if (msg.mode === 'explain' || msg.mode === 'alternate') {
        const sa = typeof msg.structured_answer === 'object' && msg.structured_answer !== null ? msg.structured_answer : {};
        if (typeof msg.answer === 'string') {
          try { msg.answer = JSON.parse(msg.answer); } catch { msg.answer = { reply: msg.answer }; }
        }
        if (msg.answer && typeof msg.answer === 'object') {
          msg.answer.summary = sa.summary || msg.answer.summary;
          msg.answer.sections = sa.sections || msg.answer.sections;
          msg.answer.formulas = sa.formulas || msg.answer.formulas || [];
          msg.summary = sa.summary || msg.answer.summary;
          msg.sections = sa.sections || msg.answer.sections;
          msg.formulas = sa.formulas || msg.answer.formulas || [];
        }
      }
      delete msg.structured_answer;
      return msg;
    });

    res.json({ messages: safeMessages });
  } catch (err: any) {
    console.error('Error in GET /api/ai/chat/threads/:id/messages:', err);
    res.status(500).json({ error: 'Failed to retrieve messages', code: 'INTERNAL_ERROR' });
  }
});

/**
 * DELETE /api/ai/chat/threads/:id
 * Soft-deletes thread and its messages.
 * Owner only; another student's id returns 404.
 */
aiRouter.delete('/chat/threads/:id', requireAuth, requireCsrf, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const threadId = req.params.id;

  try {
    const threadRes = await pool.query<{ id: string }>(
      `SELECT id FROM chat_threads_v2 WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [threadId, userId]
    );
    if (threadRes.rows.length === 0) {
      res.status(404).json({ error: 'Chat thread not found', code: 'NOT_FOUND' });
      return;
    }

    await pool.query(
      `UPDATE chat_threads_v2 SET deleted_at = now() WHERE id = $1 AND user_id = $2`,
      [threadId, userId]
    );
    await pool.query(
      `UPDATE chat_messages_v2 SET deleted_at = now() WHERE thread_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [threadId, userId]
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Error in DELETE /api/ai/chat/threads/:id:', err);
    res.status(500).json({ error: 'Failed to delete thread', code: 'INTERNAL_ERROR' });
  }
});

/**
 * GET /api/ai/chat/messages/:id
 * Owner only; another student's id returns 404.
 * Locked numerical parts are filtered out.
 */
aiRouter.get('/chat/messages/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const messageId = req.params.id;

  try {
    const msgRes = await pool.query(
      `SELECT
        id,
        thread_id,
        node_id,
        mode,
        language,
        question,
        answer,
        structured_answer,
        citations,
        parent_message_id,
        ladder_unlocked,
        attempt_text,
        understood,
        flagged,
        status,
        created_at
       FROM chat_messages_v2
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [messageId, userId]
    );
    if (msgRes.rows.length === 0) {
      res.status(404).json({ error: 'Message not found', code: 'NOT_FOUND' });
      return;
    }

    const msg: any = msgRes.rows[0];
    if (msg.mode === 'numerical') {
      const unlocked: string[] = Array.isArray(msg.ladder_unlocked) ? msg.ladder_unlocked : [];
      const sa = typeof msg.structured_answer === 'object' && msg.structured_answer !== null ? msg.structured_answer : {};
      const safeAnswer: Record<string, any> = {
        ladder_state: unlocked.length > 0 ? unlocked[unlocked.length - 1] : 'attempt',
        ladder_unlocked: unlocked,
      };
      if (unlocked.includes('hint')) safeAnswer.hint = sa.hint;
      if (unlocked.includes('steps')) safeAnswer.steps = sa.steps;
      if (unlocked.includes('full_solution')) safeAnswer.full_solution = sa.full_solution;
      if (unlocked.includes('solved_example')) safeAnswer.solved_example = sa.solved_example;
      msg.answer = safeAnswer;
    }
    delete msg.structured_answer;

    res.json({ message: msg });
  } catch (err: any) {
    console.error('Error in GET /api/ai/chat/messages/:id:', err);
    res.status(500).json({ error: 'Failed to retrieve message', code: 'INTERNAL_ERROR' });
  }
});

/**
 * POST /api/ai/chat/messages/:id/flag
 * Sets flagged=true. Owner only. No AI call.
 */
aiRouter.post('/chat/messages/:id/flag', requireAuth, requireCsrf, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const messageId = req.params.id;

  try {
    const updateRes = await pool.query(
      `UPDATE chat_messages_v2
       SET flagged = true
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       RETURNING id, flagged`,
      [messageId, userId]
    );
    if (updateRes.rows.length === 0) {
      res.status(404).json({ error: 'Message not found', code: 'NOT_FOUND' });
      return;
    }

    res.json({ success: true, flagged: true });
  } catch (err: any) {
    console.error('Error in POST /api/ai/chat/messages/:id/flag:', err);
    res.status(500).json({ error: 'Failed to flag message', code: 'INTERNAL_ERROR' });
  }
});

/**
 * POST /api/ai/chat/messages/:id/unlock
 * Body: { level: 'hint' | 'steps' | 'full_solution' | 'solved_example', attempt?: string, skipped?: boolean }
 * Strictly enforces unlock hierarchy. Idempotent. 0 AI cost.
 */
aiRouter.post('/chat/messages/:id/unlock', requireAuth, requireCsrf, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const messageId = req.params.id;
  const { level, attempt, skipped } = req.body || {};

  const validLevels = ['hint', 'steps', 'full_solution', 'solved_example'];
  if (!level || !validLevels.includes(level)) {
    res.status(400).json({ error: 'Invalid unlock level', code: 'INVALID_LEVEL' });
    return;
  }

  if (attempt !== undefined && attempt !== null) {
    if (typeof attempt !== 'string' || attempt.length > 1000) {
      res.status(400).json({ error: 'Attempt must be 1,000 characters or less', code: 'ATTEMPT_TOO_LONG' });
      return;
    }
  }

  try {
    const msgRes = await pool.query<{
      id: string;
      user_id: string;
      mode: string;
      structured_answer: any;
      ladder_unlocked: string[];
      attempt_text: string | null;
    }>(
      `SELECT id, user_id, mode, structured_answer, ladder_unlocked, attempt_text
       FROM chat_messages_v2
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [messageId, userId]
    );

    if (msgRes.rows.length === 0) {
      res.status(404).json({ error: 'Message not found', code: 'NOT_FOUND' });
      return;
    }

    const msg = msgRes.rows[0];
    if (msg.mode !== 'numerical') {
      res.status(400).json({ error: 'Message is not a numerical problem', code: 'INVALID_MODE' });
      return;
    }

    const currentUnlocked: string[] = Array.isArray(msg.ladder_unlocked) ? msg.ladder_unlocked : [];
    const structured = typeof msg.structured_answer === 'object' && msg.structured_answer !== null
      ? msg.structured_answer
      : {};

    // Idempotency: if already unlocked, return the requested part and unlocked levels
    if (currentUnlocked.includes(level)) {
      res.json({
        message_id: messageId,
        level,
        content: structured[level],
        [level]: structured[level],
        ladder_unlocked: currentUnlocked,
        already_unlocked: true,
      });
      return;
    }

    // Strict order enforcement
    if (level === 'hint') {
      const cleanAttempt = typeof attempt === 'string' ? attempt.trim() : '';
      if (!cleanAttempt && skipped !== true) {
        res.status(409).json({
          error: 'Please provide an attempt or choose to skip to unlock the hint.',
          message: 'Please provide an attempt or choose to skip to unlock the hint.',
          code: 'ATTEMPT_OR_SKIP_REQUIRED',
        });
        return;
      }
    } else if (level === 'steps') {
      if (!currentUnlocked.includes('hint')) {
        res.status(409).json({
          error: 'You must unlock the hint before unlocking steps.',
          message: 'You must unlock the hint before unlocking steps.',
          code: 'UNLOCK_ORDER_VIOLATION',
        });
        return;
      }
    } else if (level === 'full_solution') {
      if (!currentUnlocked.includes('steps')) {
        res.status(409).json({
          error: 'You must unlock steps before unlocking full solution.',
          message: 'You must unlock steps before unlocking full solution.',
          code: 'UNLOCK_ORDER_VIOLATION',
        });
        return;
      }
    } else if (level === 'solved_example') {
      if (!currentUnlocked.includes('hint')) {
        res.status(409).json({
          error: 'You must unlock the hint before unlocking solved example.',
          message: 'You must unlock the hint before unlocking solved example.',
          code: 'UNLOCK_ORDER_VIOLATION',
        });
        return;
      }
    }

    const newUnlocked = [...currentUnlocked, level];
    const cleanAttempt = typeof attempt === 'string' && attempt.trim().length > 0
      ? stripHtml(attempt.trim())
      : (msg.attempt_text || null);

    await pool.query(
      `UPDATE chat_messages_v2
       SET ladder_unlocked = $1, attempt_text = $2
       WHERE id = $3 AND user_id = $4`,
      [newUnlocked, cleanAttempt, messageId, userId]
    );

    res.json({
      message_id: messageId,
      level,
      content: structured[level],
      [level]: structured[level],
      ladder_unlocked: newUnlocked,
      already_unlocked: false,
    });
  } catch (err: any) {
    console.error('Error in POST /api/ai/chat/messages/:id/unlock:', err);
    res.status(500).json({ error: 'Failed to unlock level', code: 'INTERNAL_ERROR' });
  }
});

/**
 * POST /api/ai/chat/messages/:id/understood
 * Body: { understood: boolean }
 * Explain and alternate messages only; owner only. 0 AI cost.
 */
aiRouter.post('/chat/messages/:id/understood', requireAuth, requireCsrf, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const messageId = req.params.id;
  const { understood } = req.body || {};

  if (typeof understood !== 'boolean') {
    res.status(400).json({ error: 'understood must be a boolean', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const msgRes = await pool.query<{ id: string; mode: string }>(
      `SELECT id, mode FROM chat_messages_v2 WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [messageId, userId]
    );

    if (msgRes.rows.length === 0) {
      res.status(404).json({ error: 'Message not found', code: 'NOT_FOUND' });
      return;
    }

    const msg = msgRes.rows[0];
    if (msg.mode !== 'explain' && msg.mode !== 'alternate') {
      res.status(400).json({ error: 'Understood is only allowed on explain and alternate messages', code: 'INVALID_MODE' });
      return;
    }

    await pool.query(
      `UPDATE chat_messages_v2 SET understood = $1 WHERE id = $2 AND user_id = $3`,
      [understood, messageId, userId]
    );

    res.json({ success: true, message_id: messageId, understood });
  } catch (err: any) {
    console.error('Error in POST /api/ai/chat/messages/:id/understood:', err);
    res.status(500).json({ error: 'Failed to update understood status', code: 'INTERNAL_ERROR' });
  }
});

/**
 * POST /api/ai/chat/messages/:id/save-to-notes
 * Explain and alternate messages only; owner only.
 * Creates a note on the message's node_id clearly marked as saved from an AI explanation.
 * Not ticked for study packs. Idempotent. 0 AI cost.
 */
aiRouter.post('/chat/messages/:id/save-to-notes', requireAuth, requireCsrf, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const messageId = req.params.id;

  try {
    const msgRes = await pool.query<{
      id: string;
      user_id: string;
      enrollment_id: string;
      node_id: string;
      mode: string;
      structured_answer: any;
      answer: any;
    }>(
      `SELECT id, user_id, enrollment_id, node_id, mode, structured_answer, answer
       FROM chat_messages_v2
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [messageId, userId]
    );

    if (msgRes.rows.length === 0) {
      res.status(404).json({ error: 'Message not found', code: 'NOT_FOUND' });
      return;
    }

    const msg = msgRes.rows[0];
    if (msg.mode !== 'explain' && msg.mode !== 'alternate') {
      res.status(400).json({ error: 'Save to notes is only allowed on explain and alternate messages', code: 'INVALID_MODE' });
      return;
    }

    let answerObj: any = {};
    if (typeof msg.answer === 'string') {
      try { answerObj = JSON.parse(msg.answer); } catch { answerObj = {}; }
    } else if (typeof msg.answer === 'object' && msg.answer !== null) {
      answerObj = msg.answer;
    }

    // Idempotency: check if note was already created
    if (answerObj.saved_to_note_id) {
      const noteCheck = await pool.query(
        `SELECT id FROM notes WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [answerObj.saved_to_note_id, userId]
      );
      if (noteCheck.rows.length > 0) {
        res.json({
          success: true,
          note_id: answerObj.saved_to_note_id,
          already_saved: true,
        });
        return;
      }
    }

    const sa = msg.structured_answer || answerObj;

    let noteBody = '';
    if (Array.isArray(sa.sections) && sa.sections.length > 0) {
      const summaryPart = sa.summary ? `${sa.summary}\n\n` : '';
      const sectionsPart = sa.sections.map((sec: any) => {
        let secText = `### ${sec.title || 'Explanation'}\n${sec.explanation || ''}`;
        if (Array.isArray(sec.formulas) && sec.formulas.length > 0) {
          const formulaLines = sec.formulas
            .filter((f: any) => f && typeof f.formula === 'string')
            .map((f: any) => `${f.formula}${f.meaning ? ': ' + f.meaning : ''}`)
            .join('\n');
          if (formulaLines.length > 0) {
            secText += `\n\nFormulas:\n${formulaLines}`;
          }
        }
        if (sec.example) {
          secText += `\n\nExample:\n${sec.example}`;
        }
        return secText;
      }).join('\n\n');

      noteBody = `[Saved from AI explanation]\n${summaryPart}${sectionsPart}`.trim();
    } else {
      // Legacy shape
      const explanation = sa.explanation || answerObj.explanation || answerObj.reply || '';
      const example = sa.example || answerObj.example || '';

      let formulasSection = '';
      const rawFormulas = Array.isArray(sa.formulas) ? sa.formulas : (Array.isArray(answerObj.formulas) ? answerObj.formulas : []);
      if (rawFormulas.length > 0) {
        const formulaLines = rawFormulas
          .filter((f: any) => f && typeof f.formula === 'string')
          .map((f: any) => `${f.formula}${f.meaning ? ': ' + f.meaning : ''}`)
          .join('\n');
        if (formulaLines.length > 0) {
          formulasSection = `\n\nFormulas:\n${formulaLines}`;
        }
      }

      noteBody = `[Saved from AI explanation]\nExplanation: ${explanation}\nExample: ${example}${formulasSection}`.trim();
    }

    const insertRes = await pool.query<{ id: string }>(
      `INSERT INTO notes (user_id, enrollment_id, node_id, kind, body, created_at, updated_at)
       VALUES ($1, $2, $3, 'text', $4, now(), now())
       RETURNING id`,
      [userId, msg.enrollment_id, msg.node_id, noteBody]
    );
    const newNoteId = insertRes.rows[0].id;

    const updatedAnswer = { ...answerObj, saved_to_note_id: newNoteId };
    await pool.query(
      `UPDATE chat_messages_v2 SET answer = $1 WHERE id = $2 AND user_id = $3`,
      [JSON.stringify(updatedAnswer), messageId, userId]
    );

    res.json({
      success: true,
      note_id: newNoteId,
      already_saved: false,
    });
  } catch (err: any) {
    console.error('Error in POST /api/ai/chat/messages/:id/save-to-notes:', err);
    res.status(500).json({ error: 'Failed to save note', code: 'INTERNAL_ERROR' });
  }
});

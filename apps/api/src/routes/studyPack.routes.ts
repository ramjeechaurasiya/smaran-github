import express, { Request, Response } from 'express';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getActiveUserEnrollment } from '../lib/syllabusQueries.js';
import {
  AI_DAILY_LIMIT,
  STUDY_PACK_KINDS,
  StudyPackKind,
  getLocalDateString,
  getQuotaDayKey,
  DEFAULT_STUDENT_TIMEZONE,
  MAX_STUDY_PACK_CHARS,
  AI_COPY,
  StudyPackStatus,
  getScopeLines,
  ScopeNoteInput,
  TEST_HOOK_HEADERS,
} from '@smaran/shared';
import { checkStudentCallShare } from '../services/aiUsage.service.js';
import { getAIProvider } from '../services/ai/geminiProvider.js';
import {
  buildStudyPackPrompt,
  validateStudyPackItems,
} from '../services/studyPack.service.js';
import { generateMindMapTree } from '../services/mindMap.service.js';
import { generateFlowcharts } from '../services/flowchart.service.js';
import { generateCheatSheet } from '../services/cheatSheet.service.js';
import { generateFormulaSheet } from '../services/formulaSheet.service.js';
import { generateFlashcards } from '../services/flashcards.service.js';
import { generateQuiz } from '../services/quiz.service.js';
import { getActiveExamForUser } from '../services/examScope.service.js';
import {
  loadScopeNotes,
  isScopeChanged,
} from '../services/notes.service.js';
import { isTestHookAllowed } from '../server.js';
import { recordStudyEvent } from '../services/studyEvent.service.js';
import { getLeitnerDueDate } from '@smaran/shared';

export const studyPackRouter = express.Router();

// In-flight generation deduplication map: key = `${userId}:${node_id}:${kind}`
const inFlightGenerations = new Map<string, Promise<{ status: number; body: any }>>();

/**
 * Helper to fetch student timezone.
 */
async function getStudentTimezone(userId: string): Promise<string> {
  const tzRes = await pool.query<{ timezone: string }>(
    'SELECT timezone FROM user_settings WHERE user_id = $1',
    [userId]
  );
  return tzRes.rows[0]?.timezone || DEFAULT_STUDENT_TIMEZONE;
}

/**
 * Check if a study pack kind returned zero items (Part 2: Empty is never success)
 * Exception: flowchart NO_PROCESS is permitted with its own honest message.
 */
export function checkIfZeroItems(kind: StudyPackKind, status: string, items: any): boolean {
  if (kind === 'flowchart' && status === 'NO_PROCESS') {
    return false; // NO_PROCESS is permitted with its own honest message
  }
  if (kind === 'formula_sheet' && (status === 'NO_FORMULAS' || status === 'EMPTY_FORMULAS' || items?.empty_reason)) {
    return false; // NO_FORMULAS or empty_reason is permitted with its honest message "No formulas found in your notes."
  }
  if (!items) return true;
  if (Array.isArray(items)) {
    return items.length === 0;
  }
  if (typeof items === 'object') {
    if (kind === 'mind_map') {
      const branches = items.branches || items.children || [];
      if (!Array.isArray(branches) || branches.length === 0) {
        return true;
      }
      return false;
    }
    if (kind === 'flowchart') {
      const charts = items.charts || items.steps || items.nodes || [];
      if (!Array.isArray(charts) || charts.length === 0) {
        return true;
      }
      return false;
    }
    if (kind === 'cheat_sheet') {
      if (items.pages && Array.isArray(items.pages) && items.pages.length > 0) {
        return false;
      }
      if (items.layout === 'grid' && items.grid) {
        const columns = items.grid.columns || [];
        const cells = items.grid.cells || [];
        return !Array.isArray(columns) || columns.length === 0 || !Array.isArray(cells) || cells.length === 0;
      }
      const sections = items.sections || (Array.isArray(items) ? items : []);
      if (Array.isArray(sections) && sections.length > 0) {
        return false;
      }
      if (items.remainder_lines && Array.isArray(items.remainder_lines) && items.remainder_lines.length > 0) {
        return false;
      }
      return true;
    }
    if (kind === 'formula_sheet') {
      if (items.empty_reason) {
        return false;
      }
      const groups = items.groups || (Array.isArray(items) ? items : []);
      if (!Array.isArray(groups) || groups.length === 0) {
        return true;
      }
      const formulaCount = groups.reduce((acc: number, g: any) => acc + (Array.isArray(g.formulas) ? g.formulas.length : 0), 0);
      return formulaCount === 0;
    }
    if (kind === 'flashcards') {
      const cards = items.cards || (Array.isArray(items) ? items : []);
      const remainder = items.remainder_cards || [];
      return cards.length === 0 && remainder.length === 0;
    }
    if (kind === 'daily_quiz') {
      const q = items.questions || (Array.isArray(items) ? items : []);
      const sq = items.server_questions || [];
      const rev = items.revise_units || [];
      return q.length === 0 && sq.length === 0 && rev.length === 0;
    }
    return Object.keys(items).length === 0;
  }
  return false;
}

/**
 * Helper to map and send honest AI errors to client (Part 7: Specific Failure Reasons)
 */
function sendHonestAIError(res: Response, err: any): void {
  const errMsg = (err?.message || '').toLowerCase();
  const errCode = err?.code || '';
  const status = err?.status || err?.statusCode || 500;

  console.error('AI generation error:', err);

  if (errCode === 'ZERO_ITEMS' || errMsg.includes('nothing could be made') || errMsg.includes('zero items')) {
    res.status(400).json({
      error: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
      message: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
      code: 'ZERO_ITEMS',
    });
    return;
  }

  if (errCode === 'NO_NOTES_SELECTED' || errMsg.includes('no notes selected')) {
    res.status(400).json({
      error: 'No notes selected to generate study pack. Check at least one note, then retry.',
      message: 'No notes selected to generate study pack. Check at least one note, then retry.',
      code: 'NO_NOTES_SELECTED',
    });
    return;
  }

  if (errCode === 'NO_READABLE_TEXT' || errMsg.includes('no readable text') || errMsg.includes('too short')) {
    res.status(400).json({
      error: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
      message: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
      code: 'NO_READABLE_TEXT',
    });
    return;
  }

  if (errCode === 'SCOPE_TOO_LARGE' || status === 413 || errMsg.includes('too large')) {
    res.status(413).json({
      error: 'Notes are too large. Uncheck some notes, then retry.',
      message: 'Notes are too large. Uncheck some notes, then retry.',
      code: 'SCOPE_TOO_LARGE',
    });
    return;
  }

  if (errCode === 'AI_NOT_CONFIGURED' || errMsg.includes('api key') || errMsg.includes('not configured')) {
    res.status(503).json({
      error: 'AI service not configured.',
      message: 'AI service not configured.',
      code: 'AI_NOT_CONFIGURED',
    });
    return;
  }

  if (errCode === 'AI_DAILY_LIMIT' || errMsg.includes("today's limit")) {
    res.status(429).json({
      error: "Today's limit is finished. It resets tomorrow.",
      message: "Today's limit is finished. It resets tomorrow.",
      code: 'AI_DAILY_LIMIT',
    });
    return;
  }

  if (errCode === 'AI_CALL_LIMIT' || errMsg.includes('ai calls left today')) {
    res.status(429).json({
      error: err.message || 'You have 0 AI calls left today. This needs about 1.',
      message: err.message || 'You have 0 AI calls left today. This needs about 1.',
      code: 'AI_CALL_LIMIT',
    });
    return;
  }

  if (
    status === 429 ||
    errCode === 'AI_RATE_LIMIT' ||
    errCode === 'AI_DAILY_QUOTA_EXHAUSTED' ||
    errCode === 'RESOURCE_EXHAUSTED' ||
    errMsg.includes('429') ||
    errMsg.includes('quota') ||
    errMsg.includes('resource_exhausted') ||
    errMsg.includes('rate limit')
  ) {
    res.status(429).json({
      error: AI_COPY.SERVICE_BUSY,
      message: AI_COPY.SERVICE_BUSY,
      code: 'AI_RATE_LIMIT',
      retryAfter: 60,
    });
    return;
  }

  if (
    status === 504 ||
    errCode === 'AI_TIMEOUT' ||
    errMsg.includes('timeout') ||
    errMsg.includes('deadline') ||
    errMsg.includes('took too long') ||
    errMsg.includes('aborted')
  ) {
    res.status(504).json({
      error: 'Took too long. Retry.',
      message: 'Took too long. Retry.',
      code: 'AI_TIMEOUT',
    });
    return;
  }

  if (errCode === 'INVALID_AI_RESPONSE' || errMsg.includes('invalid') || errMsg.includes('unexpected response')) {
    res.status(502).json({
      error: 'AI returned an unexpected response. Retry.',
      message: 'AI returned an unexpected response. Retry.',
      code: 'INVALID_AI_RESPONSE',
    });
    return;
  }

  res.status(500).json({
    error: 'Something went wrong on our side.',
    message: 'Something went wrong on our side.',
    code: 'AI_SERVICE_ERROR',
    detail: err?.message,
  });
}

/**
 * 1. POST /api/study-pack/generate
 * Body: { node_id, kind }
 * Generates a study pack for the entire scope (chapter or subtopic) using all readable notes of that scope.
 */
studyPackRouter.post('/generate', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { node_id, kind, run_id, selected_note_ids, set_label, test_force_fail, is_retry } = req.body || {};

  if (!node_id || !kind) {
    res.status(400).json({ error: 'node_id and kind are required', code: 'INVALID_INPUT' });
    return;
  }

  if (!STUDY_PACK_KINDS.includes(kind as StudyPackKind)) {
    res.status(400).json({ error: `Invalid study pack kind: ${kind}`, code: 'INVALID_KIND' });
    return;
  }

  // Deduplicate concurrent requests of same kind and scope (return existing run instead of duplicate)
  const flightKey = `${userId}:${node_id}:${kind}`;
  if (inFlightGenerations.has(flightKey)) {
    console.log(`[StudyPack In-Flight] Returning existing run for ${flightKey}`);
    try {
      const existing = await inFlightGenerations.get(flightKey)!;
      res.status(existing.status).json(existing.body);
      return;
    } catch (err: any) {
      sendHonestAIError(res, err);
      return;
    }
  }

  let resolveFlight!: (val: { status: number; body: any }) => void;
  let rejectFlight!: (err: any) => void;
  const flightPromise = new Promise<{ status: number; body: any }>((resolve, reject) => {
    resolveFlight = resolve;
    rejectFlight = reject;
  });
  inFlightGenerations.set(flightKey, flightPromise);

  try {
    // Verify user's active enrollment
    const activeEnrollment = await getActiveUserEnrollment(userId);
    if (!activeEnrollment) {
      res.status(404).json({ error: 'Active enrollment not found', code: 'NO_ACTIVE_ENROLLMENT' });
      return;
    }

    // Load scope notes using shared loader
    const scopeRes = await loadScopeNotes(userId, node_id);
    if (!scopeRes) {
      res.status(404).json({ error: 'Scope node not found or not in active enrollment', code: 'NODE_NOT_FOUND' });
      return;
    }

    // Filter by selected_note_ids if provided
    let effectiveReadableNotes = scopeRes.readableNotes;
    let effectiveLines = scopeRes.lines;
    let effectiveScopeNotesMeta = scopeRes.scopeNotesMeta;

    if (Array.isArray(selected_note_ids)) {
      if (selected_note_ids.length === 0) {
        res.status(400).json({ error: 'No notes selected to generate study pack', code: 'NO_NOTES_SELECTED' });
        return;
      }
      const selectedSet = new Set(selected_note_ids);
      effectiveReadableNotes = scopeRes.readableNotes.filter((n) => selectedSet.has(n.id));
      const scopeNotesInput: ScopeNoteInput[] = effectiveReadableNotes.map((n) => ({
        id: n.id,
        label: (n as any).subtopic_name || (n as any).file_original_name || (n as any).note_label || 'Note',
        body: n.body,
        version: n.version,
      }));
      effectiveLines = getScopeLines(scopeNotesInput);
      effectiveScopeNotesMeta = scopeRes.scopeNotesMeta.filter((m) => selectedSet.has(m.note_id));

      if (effectiveReadableNotes.length === 0 || effectiveLines.length === 0) {
        res.status(400).json({ error: 'No readable text in selected notes', code: 'NO_READABLE_TEXT' });
        return;
      }
    } else {
      if (scopeRes.readableNotes.length === 0 || scopeRes.lines.length === 0) {
        res.status(400).json({ error: 'No readable text in scope notes', code: 'NO_READABLE_TEXT' });
        return;
      }
    }

    // Check size guard limit on effective lines
    const totalChars = effectiveLines.reduce((sum, l) => sum + l.text.length, 0);
    if (totalChars > MAX_STUDY_PACK_CHARS) {
      res.status(413).json({
        error: AI_COPY.SCOPE_TOO_LARGE,
        message: AI_COPY.SCOPE_TOO_LARGE,
        code: 'SCOPE_TOO_LARGE',
        totalChars,
        maxChars: MAX_STUDY_PACK_CHARS,
      });
      return;
    }

    // Check daily AI limit (counted per student per day using timezone)
    const timezone = await getStudentTimezone(userId);
    const day = getQuotaDayKey(); // Quota day resets at midnight America/Los_Angeles

    let isAlreadyCharged = false;
    if (is_retry) {
      isAlreadyCharged = true;
    } else if (run_id) {
      const runRes = await pool.query(
        `SELECT id FROM ai_usage WHERE user_id = $1 AND day = $2 AND kind = $3 LIMIT 1`,
        [userId, day, `run:${run_id}`]
      );
      isAlreadyCharged = runRes.rows.length > 0;
    }

    if (!isAlreadyCharged) {
      // Check 20-set cap before charging quota or generating
      const setCountRes = await pool.query<{ count: string }>(
        `SELECT count(DISTINCT run_id)::int as count FROM study_packs WHERE node_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [node_id, userId]
      );
      const currentSetCount = parseInt(setCountRes.rows[0]?.count || '0', 10);
      if (currentSetCount >= 20) {
        res.status(400).json({
          error: 'SET_CAP_REACHED',
          message: 'Maximum of 20 study pack sets reached for this topic. Please delete an older set before creating a new one.',
          code: 'SET_CAP_REACHED',
          currentSetCount,
          maxSets: 20,
        });
        return;
      }

      // Check per-student call share before generating (L3)
      const callShare = await checkStudentCallShare(userId, 1);
      if (!callShare.allowed) {
        res.status(429).json({
          error: callShare.message,
          message: callShare.message,
          code: callShare.code || 'AI_CALL_LIMIT',
          callsRemaining: callShare.callsRemaining,
          studentDailyCalls: callShare.studentDailyCalls,
          resetTime: callShare.resetTime,
        });
        return;
      }
    }

    if (run_id && !isAlreadyCharged && !is_retry) {
      await pool.query(
        'INSERT INTO ai_usage (user_id, day, kind, calls) VALUES ($1, $2, $3, 0)',
        [userId, day, `run:${run_id}`]
      );
      isAlreadyCharged = true;
    }

    // Support forced simulated errors for testing D2
    const allowTest = isTestHookAllowed(req);
    const testForceCode = allowTest
      ? ((req.headers[TEST_HOOK_HEADERS.FORCE_ERROR_CODE] || req.headers[TEST_HOOK_HEADERS.FORCE_FAIL_CODE]) as string)
      : undefined;
    if (testForceCode) {
      if (testForceCode === 'ZERO_ITEMS') {
        res.status(400).json({
          error: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
          message: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
          code: 'ZERO_ITEMS',
        });
        return;
      }
      if (testForceCode === 'limit') {
        res.status(429).json({
          error: "Today's limit is finished. It resets tomorrow.",
          message: "Today's limit is finished. It resets tomorrow.",
          code: 'AI_DAILY_LIMIT',
        });
        return;
      }
      if (testForceCode === '429') {
        res.status(429).json({
          error: 'AI limit reached for now. Try again later.',
          message: 'AI limit reached for now. Try again later.',
          code: 'AI_RATE_LIMIT',
          retryAfter: 60,
        });
        return;
      }
      if (testForceCode === 'timeout') {
        res.status(504).json({
          error: 'Took too long. Retry.',
          message: 'Took too long. Retry.',
          code: 'AI_TIMEOUT',
        });
        return;
      }
      if (testForceCode === '500') {
        res.status(500).json({
          error: 'Something went wrong on our side.',
          message: 'Something went wrong on our side.',
          code: 'AI_SERVICE_ERROR',
        });
        return;
      }
      if (testForceCode === 'not_configured') {
        res.status(503).json({
          error: 'AI service not configured.',
          message: 'AI service not configured.',
          code: 'AI_NOT_CONFIGURED',
        });
        return;
      }
    }

    if (allowTest && req.headers[TEST_HOOK_HEADERS.FORCE_FAIL_KIND] === 'flowchart_no_process') {
      res.status(200).json({
        id: `mock_flowchart_${Date.now()}`,
        status: 'NO_PROCESS',
        kind: 'flowchart',
        message: 'No step-by-step process found in these notes',
        items: { empty_reason: 'NO_PROCESS', charts: [] },
      });
      return;
    }

    // Support forced simulated failure for testing V4
    if (
      allowTest &&
      (req.headers[TEST_HOOK_HEADERS.FORCE_FAIL] === 'true' ||
        req.headers[TEST_HOOK_HEADERS.FORCE_FAIL_KIND] === kind ||
        test_force_fail === true)
    ) {
      res.status(500).json({
        error: 'Something went wrong on our side.',
        message: 'Simulated failure for ' + kind,
        code: 'AI_SERVICE_ERROR',
      });
      return;
    }

    // Check simulated or real missing key
    if (allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_MISSING_KEY] === 'true') {
      res.status(503).json({ error: 'AI service not configured.', message: 'AI service not configured.', code: 'AI_NOT_CONFIGURED' });
      return;
    }

    const aiProvider = getAIProvider();
    const runStartTime = Date.now();
    let totalPromptTokens = 0;
    let totalOutputTokens = 0;
    let finalStatus: StudyPackStatus = 'draft';
    let finalItems: any = [];
    let coversLines = 0;
    let totalLines = effectiveLines.length;
    let returnMessage: string | undefined = undefined;
    let callsCount = 1;
    let callsUsed = 1;

    if (kind === 'mind_map') {
      const scopeTitle = scopeRes.node?.name || 'Mind Map';
      try {
        const mmResult = await generateMindMapTree(
          effectiveLines,
          scopeTitle,
          aiProvider,
          {
            testSimulateChunkFail: allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_CHUNK_FAIL] === 'true',
          }
        );
        finalStatus = mmResult.status;
        finalItems = mmResult.tree;
        coversLines = mmResult.covers_lines;
        totalLines = mmResult.total_lines;
        returnMessage = mmResult.message;
        totalPromptTokens = mmResult.prompt_tokens || 0;
        totalOutputTokens = mmResult.output_tokens || 0;
      } catch (err: any) {
        sendHonestAIError(res, err);
        return;
      }
    } else if (kind === 'flowchart') {
      const scopeTitle = scopeRes.node?.name || 'Flowchart';
      try {
        const fcResult = await generateFlowcharts(
          effectiveLines,
          scopeTitle,
          aiProvider,
          {
            testSimulateChunkFail: allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_CHUNK_FAIL] === 'true',
          }
        );
        finalStatus = fcResult.status;
        finalItems = fcResult.data;
        coversLines = fcResult.covers_lines;
        totalLines = fcResult.total_lines;
        returnMessage = fcResult.message;
        totalPromptTokens = (fcResult as any)?.prompt_tokens || 0;
        totalOutputTokens = (fcResult as any)?.output_tokens || 0;
      } catch (err: any) {
        sendHonestAIError(res, err);
        return;
      }
    } else if (kind === 'cheat_sheet') {
      const scopeTitle = scopeRes.node?.name || 'Cheat Sheet';
      try {
        const csResult = await generateCheatSheet(
          effectiveLines,
          scopeTitle,
          aiProvider,
          {
            testSimulateChunkFail: allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_CHUNK_FAIL] === 'true',
          }
        );
        finalStatus = csResult.status;
        finalItems = csResult.data;
        coversLines = csResult.covers_lines;
        totalLines = csResult.total_lines;
        returnMessage = csResult.message;
        totalPromptTokens = csResult.prompt_tokens || 0;
        totalOutputTokens = csResult.output_tokens || 0;
      } catch (err: any) {
        sendHonestAIError(res, err);
        return;
      }
    } else if (kind === 'formula_sheet') {
      const scopeTitle = scopeRes.node?.name || 'Formula Sheet';
      try {
        const fsResult = await generateFormulaSheet(
          effectiveLines,
          scopeTitle,
          aiProvider,
          {
            testSimulateChunkFail: allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_CHUNK_FAIL] === 'true',
          }
        );
        finalStatus = fsResult.status;
        finalItems = fsResult.data;
        coversLines = fsResult.covers_lines;
        totalLines = fsResult.total_lines;
        returnMessage = fsResult.message;
        totalPromptTokens = fsResult.prompt_tokens || 0;
        totalOutputTokens = fsResult.output_tokens || 0;
        callsCount = fsResult.calls_used || 0;
        callsUsed = fsResult.calls_used || 0;
      } catch (err: any) {
        sendHonestAIError(res, err);
        return;
      }
    } else if (kind === 'flashcards') {
      const scopeTitle = scopeRes.node?.name || 'Flashcards';
      try {
        const flashResult = await generateFlashcards(
          effectiveLines,
          scopeTitle,
          aiProvider,
          {
            testSimulateChunkFail: allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_CHUNK_FAIL] === 'true',
          }
        );
        finalStatus = flashResult.status;
        finalItems = flashResult.data;
        coversLines = flashResult.covers_lines;
        totalLines = flashResult.total_lines;
        returnMessage = flashResult.message;
        totalPromptTokens = flashResult.prompt_tokens || 0;
        totalOutputTokens = flashResult.output_tokens || 0;
        callsCount = flashResult.calls_used || 0;
        callsUsed = flashResult.calls_used || 0;
      } catch (err: any) {
        sendHonestAIError(res, err);
        return;
      }
    } else if (kind === 'daily_quiz') {
      try {
        const quizResult = await generateQuiz(
          effectiveLines,
          aiProvider,
          {
            runId: `quiz_${Date.now()}`,
          }
        );
        finalStatus = ((quizResult.questions?.length || 0) > 0 || (quizResult.server_questions?.length || 0) > 0 || (quizResult.revise_units?.length || 0) > 0) ? 'draft' : 'NO_PROCESS';
        finalItems = quizResult;
        coversLines = quizResult.covers_lines || 0;
        totalLines = quizResult.total_lines || 0;
        returnMessage = quizResult.long_note_message;
        totalPromptTokens = quizResult.prompt_tokens || 0;
        totalOutputTokens = quizResult.output_tokens || 0;
        callsCount = quizResult.calls || 1;
        callsUsed = quizResult.calls || 1;
      } catch (err: any) {
        sendHonestAIError(res, err);
        return;
      }
    } else {
      let rawItems: any[] = [];
      callsCount = 0;
      let isBudgetReached = false;

      if (effectiveLines.length <= 200) {
        // Single main Gemini call when notes fit in one request (up to 200 lines / ~6000 words)
        const { prompt, schema } = buildStudyPackPrompt(kind as StudyPackKind, effectiveLines);
        callsCount++;
        try {
          const genTimeout = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
          const aiResult = await aiProvider.generate(prompt, schema, genTimeout, { purpose: 'main' });
          rawItems = aiResult?.items || [];
          if ((aiResult as any)?._usage) {
            totalPromptTokens += (aiResult as any)._usage.tokensIn || 0;
            totalOutputTokens += (aiResult as any)._usage.tokensOut || 0;
            const attempts = (aiResult as any)._usage.attempts || 1;
            if (attempts > 1) {
              callsCount += (attempts - 1);
            }
          }
        } catch (err: any) {
          sendHonestAIError(res, err);
          return;
        }
      } else {
        // Notes set too large for one request -> Split into chunks plus one merge call (at most 15 calls)
        const CHUNK_LINES = 150;
        const lineChunks: typeof effectiveLines[] = [];
        for (let i = 0; i < effectiveLines.length; i += CHUNK_LINES) {
          lineChunks.push(effectiveLines.slice(i, i + CHUNK_LINES));
        }

        for (let c = 0; c < lineChunks.length; c++) {
          if (callsCount >= 14) {
            isBudgetReached = true;
            break;
          }
          const chunkLines = lineChunks[c];
          const { prompt, schema } = buildStudyPackPrompt(kind as StudyPackKind, chunkLines);
          callsCount++;
          try {
            const genTimeout = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
            const chunkRes = await aiProvider.generate(prompt, schema, genTimeout, { purpose: 'chunk' });
            if (Array.isArray(chunkRes?.items)) {
              rawItems.push(...chunkRes.items);
            }
            if ((chunkRes as any)?._usage) {
              totalPromptTokens += (chunkRes as any)._usage.tokensIn || 0;
              totalOutputTokens += (chunkRes as any)._usage.tokensOut || 0;
              const attempts = (chunkRes as any)._usage.attempts || 1;
              if (attempts > 1) {
                callsCount += (attempts - 1);
              }
            }
          } catch (err: any) {
            console.warn(`[StudyPack Chunk Error] kind=${kind}, chunk=${c + 1}:`, err.message);
          }
        }

        // Client-side deduplication filter if multiple chunks
        if (rawItems.length > 20) {
          const seen = new Set<string>();
          rawItems = rawItems.filter((item) => {
            const key = item.text || item.front || item.question || item.formula_text || JSON.stringify(item);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        }
      }

      // Server-side validation of items (S1 validation unchanged, items store note reference and line)
      const validation = validateStudyPackItems(kind as StudyPackKind, rawItems, effectiveLines);
      finalStatus = isBudgetReached ? 'partial' : validation.status;
      finalItems = validation.items;
      coversLines = validation.covers_lines;
      totalLines = validation.total_lines;
      returnMessage = isBudgetReached
        ? 'Partial generation: Reached call budget limit of 15 calls.'
        : validation.message;
    }

    // Determine calls used for this run
    if (kind === 'mind_map') {
      callsUsed = (finalItems as any)?.total_gemini_calls || 1;
    } else if (kind === 'flowchart') {
      callsUsed = (finalItems as any)?.total_gemini_calls || 1;
    } else if (kind === 'formula_sheet') {
      callsUsed = (finalItems as any)?.total_gemini_calls !== undefined ? (finalItems as any).total_gemini_calls : callsCount;
    } else if (kind === 'cheat_sheet') {
      callsUsed = (finalItems as any)?.total_gemini_calls !== undefined ? (finalItems as any).total_gemini_calls : callsCount;
    } else {
      callsUsed = Math.max(1, callsCount);
    }

    // Log one line per run: kind, calls used, tokens in/out if returned, outcome
    console.log(`[AI Run Log] kind=${kind}, calls=${callsUsed}, tokens_in=${totalPromptTokens || 'N/A'}, tokens_out=${totalOutputTokens || 'N/A'}, outcome=${finalStatus}`);

    // Calculate set label if not provided
    const notesCount = effectiveScopeNotesMeta.length;
    const now = new Date();
    const datePart = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const timePart = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    const finalSetLabel = set_label || `${datePart}, ${timePart} · ${notesCount} note${notesCount === 1 ? '' : 's'}`;
    const effectiveRunId = run_id || `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    // Count real Gemini calls per run and per student per day in ai_usage
    if (run_id && callsUsed > 0) {
      await pool.query(
        `UPDATE ai_usage
         SET calls = COALESCE(calls, 0) + $1,
             tokens_in = COALESCE(tokens_in, 0) + $2,
             tokens_out = COALESCE(tokens_out, 0) + $3
         WHERE user_id = $4 AND day = $5 AND kind = $6`,
        [callsUsed, totalPromptTokens || 0, totalOutputTokens || 0, userId, day, `run:${effectiveRunId}`]
      ).catch(() => {});
    } else if (!run_id) {
      // Increment AI usage ONLY when not using run_id (legacy single-pack calls)
      const effectiveCallsToCharge = callsUsed !== undefined ? callsUsed : callsCount;
      if (effectiveCallsToCharge > 0) {
        await pool.query(
          'INSERT INTO ai_usage (user_id, day, kind, calls, tokens_in, tokens_out) VALUES ($1, $2, $3, $4, $5, $6)',
          [userId, day, kind, effectiveCallsToCharge, totalPromptTokens || 0, totalOutputTokens || 0]
        );
      }
    }

    // PART 2: EMPTY IS NEVER SUCCESS
    // For every output kind, if result has zero items, fail with honest message
    const isZero = checkIfZeroItems(kind as StudyPackKind, finalStatus, finalItems);
    if (finalStatus === 'failed' || isZero) {
      const emptyMsg = returnMessage || 'Nothing could be made from these notes. Check that the notes have enough text, then retry.';
      res.status(400).json({
        error: emptyMsg,
        message: emptyMsg,
        code: 'ZERO_ITEMS',
      });
      return;
    }

    if (kind === 'flowchart' && finalStatus === 'NO_PROCESS') {
      returnMessage = 'No step-by-step process found in these notes';
    }

    // Save as draft (or NO_PROCESS or partial) with run_id and set_label
    const insertRes = await pool.query(
      `INSERT INTO study_packs (
        user_id, enrollment_id, node_id, scope_notes, kind, status, items, covers_lines, total_lines, run_id, set_label
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        userId,
        activeEnrollment.id,
        node_id,
        JSON.stringify(effectiveScopeNotesMeta),
        kind,
        finalStatus,
        JSON.stringify(finalItems),
        coversLines,
        totalLines,
        effectiveRunId,
        finalSetLabel,
      ]
    );

    const pack = insertRes.rows[0];

    const finalHttpStatus = finalStatus === 'NO_PROCESS' ? 200 : 201;
    const finalResponseBody = {
      ...pack,
      calls: callsUsed,
      message: returnMessage,
      prompt_tokens: totalPromptTokens || undefined,
      output_tokens: totalOutputTokens || undefined,
      duration_seconds: Number(((Date.now() - runStartTime) / 1000).toFixed(2)),
    };

    resolveFlight({ status: finalHttpStatus, body: finalResponseBody });
    res.status(finalHttpStatus).json(finalResponseBody);
  } catch (err: any) {
    if (rejectFlight) rejectFlight(err);
    console.error('Error in POST /api/study-pack/generate:', err);
    sendHonestAIError(res, err);
  } finally {
    inFlightGenerations.delete(flightKey);
  }
});

/**
 * Background worker executing a 6-pack run in the background (Parts 1, 5, 6)
 */
async function runStudyPackJob(
  runId: string,
  userId: string,
  enrollmentId: string,
  nodeId: string,
  selectedNoteIds: string[] | undefined,
  setLabel: string,
  forceFailKind?: string
): Promise<void> {
  try {
    const scopeRes = await loadScopeNotes(userId, nodeId);
    if (!scopeRes) {
      await pool.query(
        `UPDATE study_pack_runs SET status = 'failed', error_message = 'Scope node not found', updated_at = now() WHERE id = $1`,
        [runId]
      );
      return;
    }

    let effectiveReadableNotes = scopeRes.readableNotes;
    let effectiveLines = scopeRes.lines;
    let effectiveScopeNotesMeta = scopeRes.scopeNotesMeta;

    if (Array.isArray(selectedNoteIds) && selectedNoteIds.length > 0) {
      const selectedSet = new Set(selectedNoteIds);
      effectiveReadableNotes = scopeRes.readableNotes.filter((n) => selectedSet.has(n.id));
      const scopeNotesInput: ScopeNoteInput[] = effectiveReadableNotes.map((n) => ({
        id: n.id,
        label: (n as any).subtopic_name || (n as any).file_original_name || (n as any).note_label || 'Note',
        body: n.body,
        version: n.version,
      }));
      effectiveLines = getScopeLines(scopeNotesInput);
      effectiveScopeNotesMeta = scopeRes.scopeNotesMeta.filter((m) => selectedSet.has(m.note_id));
    }

    if (effectiveReadableNotes.length === 0 || effectiveLines.length === 0) {
      await pool.query(
        `UPDATE study_pack_runs SET status = 'failed', error_message = 'Nothing could be made from these notes. Check that the notes have enough text, then retry.', updated_at = now() WHERE id = $1`,
        [runId]
      );
      return;
    }

    const aiProvider = getAIProvider();
    let successCount = 0;
    let failCount = 0;
    let saw429orQuota = false;
    let fatalErrorMsg: string | null = null;

    const currentKindsStatus: Record<string, string> = {
      mind_map: 'waiting',
      flowchart: 'waiting',
      formula_sheet: 'waiting',
      cheat_sheet: 'waiting',
      flashcards: 'waiting',
      daily_quiz: 'waiting',
    };
    const currentKindsErrors: Record<string, string | null> = {};

    for (const kind of STUDY_PACK_KINDS) {
      if (saw429orQuota) {
        currentKindsStatus[kind] = 'failed';
        currentKindsErrors[kind] = fatalErrorMsg;
        failCount++;
        continue;
      }

      if (forceFailKind && (forceFailKind === kind || forceFailKind === 'all')) {
        currentKindsStatus[kind] = 'failed';
        currentKindsErrors[kind] = 'Simulated failure for ' + kind;
        failCount++;
        await pool.query(
          `UPDATE study_pack_runs SET kinds_status = $1, kinds_errors = $2, last_progress_at = now(), updated_at = now() WHERE id = $3`,
          [JSON.stringify(currentKindsStatus), JSON.stringify(currentKindsErrors), runId]
        );
        continue;
      }

      currentKindsStatus[kind] = 'making';
      await pool.query(
        `UPDATE study_pack_runs SET kinds_status = $1, kinds_errors = $2, last_progress_at = now(), updated_at = now() WHERE id = $3`,
        [JSON.stringify(currentKindsStatus), JSON.stringify(currentKindsErrors), runId]
      );

      try {
        let finalStatus: StudyPackStatus = 'draft';
        let finalItems: any = [];
        let coversLines = 0;
        let totalLines = effectiveLines.length;
        let returnMessage: string | undefined = undefined;

        if (kind === 'mind_map') {
          const mmResult = await generateMindMapTree(effectiveLines, scopeRes.node?.name || 'Mind Map', aiProvider);
          finalStatus = mmResult.status;
          finalItems = mmResult.tree;
          coversLines = mmResult.covers_lines;
          totalLines = mmResult.total_lines;
          returnMessage = mmResult.message;
        } else if (kind === 'flowchart') {
          const fcResult = await generateFlowcharts(effectiveLines, scopeRes.node?.name || 'Flowchart', aiProvider);
          finalStatus = fcResult.status;
          finalItems = fcResult.data;
          coversLines = fcResult.covers_lines;
          totalLines = fcResult.total_lines;
          returnMessage = fcResult.message;
        } else if (kind === 'cheat_sheet') {
          const csResult = await generateCheatSheet(effectiveLines, scopeRes.node?.name || 'Cheat Sheet', aiProvider);
          finalStatus = csResult.status;
          finalItems = csResult.data;
          coversLines = csResult.covers_lines;
          totalLines = csResult.total_lines;
          returnMessage = csResult.message;
        } else if (kind === 'formula_sheet') {
          const fsResult = await generateFormulaSheet(effectiveLines, scopeRes.node?.name || 'Formula Sheet', aiProvider);
          finalStatus = fsResult.status;
          finalItems = fsResult.data;
          coversLines = fsResult.covers_lines;
          totalLines = fsResult.total_lines;
          returnMessage = fsResult.message;
        } else if (kind === 'flashcards') {
          const flashResult = await generateFlashcards(effectiveLines, scopeRes.node?.name || 'Flashcards', aiProvider);
          finalStatus = flashResult.status;
          finalItems = flashResult.data;
          coversLines = flashResult.covers_lines;
          totalLines = flashResult.total_lines;
          returnMessage = flashResult.message;
        } else if (kind === 'daily_quiz') {
          const quizResult = await generateQuiz(effectiveLines, aiProvider, { runId: `pack_${runId}` });
          finalStatus = ((quizResult.questions?.length || 0) > 0 || (quizResult.server_questions?.length || 0) > 0 || (quizResult.revise_units && quizResult.revise_units.length > 0)) ? 'draft' : 'NO_PROCESS';
          finalItems = quizResult;
          coversLines = quizResult.covers_lines || 0;
          totalLines = quizResult.total_lines || 0;
          returnMessage = quizResult.long_note_message;
        } else {
          const { prompt, schema } = buildStudyPackPrompt(kind as StudyPackKind, effectiveLines);
          const aiResult = await aiProvider.generate(prompt, schema, 90000, { purpose: 'main' });
          const rawItems = aiResult?.items || [];
          const validation = validateStudyPackItems(kind as StudyPackKind, rawItems, effectiveLines);
          finalStatus = validation.status;
          finalItems = validation.items;
          coversLines = validation.covers_lines;
          totalLines = validation.total_lines;
          returnMessage = validation.message;
        }

        const isZero = checkIfZeroItems(kind as StudyPackKind, finalStatus, finalItems);
        if (finalStatus === 'failed' || isZero) {
          currentKindsStatus[kind] = 'failed';
          const msg = returnMessage || 'Nothing could be made from these notes. Check that the notes have enough text, then retry.';
          currentKindsErrors[kind] = msg;
          failCount++;
        } else {
          if (kind === 'flowchart' && finalStatus === 'NO_PROCESS') {
            returnMessage = 'No step-by-step process found in these notes';
          }
          await pool.query(
            `INSERT INTO study_packs (
              user_id, enrollment_id, node_id, scope_notes, kind, status, items, covers_lines, total_lines, run_id, set_label
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              userId,
              enrollmentId,
              nodeId,
              JSON.stringify(effectiveScopeNotesMeta),
              kind,
              finalStatus,
              JSON.stringify(finalItems),
              coversLines,
              totalLines,
              runId,
              setLabel,
            ]
          );
          currentKindsStatus[kind] = 'done';
          currentKindsErrors[kind] = null;
          successCount++;
        }
      } catch (err: any) {
        const honestMsg = (err?.code === 'AI_RATE_LIMIT' || err?.status === 429)
          ? AI_COPY.SERVICE_BUSY
          : (err?.code === 'AI_TIMEOUT' || err?.status === 504)
          ? 'Took too long. Retry.'
          : 'Something went wrong on our side.';
        currentKindsStatus[kind] = 'failed';
        currentKindsErrors[kind] = honestMsg;
        failCount++;

        if (err?.status === 429 || err?.code === 'AI_RATE_LIMIT' || err?.code === 'AI_DAILY_QUOTA_EXHAUSTED' || err?.code === 'RESOURCE_EXHAUSTED') {
          saw429orQuota = true;
          fatalErrorMsg = honestMsg;
        }
      }

      await pool.query(
        `UPDATE study_pack_runs SET kinds_status = $1, kinds_errors = $2, last_progress_at = now(), updated_at = now() WHERE id = $3`,
        [JSON.stringify(currentKindsStatus), JSON.stringify(currentKindsErrors), runId]
      );
    }

    if (successCount > 0) {
      const finalRunStatus = successCount === STUDY_PACK_KINDS.length ? 'completed' : 'partial';
      await pool.query(
        `UPDATE study_pack_runs SET status = $1, last_progress_at = now(), updated_at = now() WHERE id = $2`,
        [finalRunStatus, runId]
      );
    } else {
      const failReason = fatalErrorMsg || Object.values(currentKindsErrors).find(Boolean) || 'Nothing could be made from these notes. Check that the notes have enough text, then retry.';
      await pool.query(
        `UPDATE study_pack_runs SET status = 'failed', error_message = $1, last_progress_at = now(), updated_at = now() WHERE id = $2`,
        [failReason, runId]
      );
      await pool.query(
        `DELETE FROM ai_usage WHERE user_id = $1 AND kind = $2`,
        [userId, `run:${runId}`]
      ).catch(() => {});
    }
  } catch (outerErr: any) {
    console.error(`[runStudyPackJob Error] runId=${runId}:`, outerErr);
    await pool.query(
      `UPDATE study_pack_runs SET status = 'failed', error_message = 'Something went wrong on our side.', updated_at = now() WHERE id = $1`,
      [runId]
    ).catch(() => {});
  }
}

/**
 * 1b. POST /api/study-pack/start-run
 * Initiates an asynchronous study pack run on the server (Parts 1, 5).
 */
studyPackRouter.post('/start-run', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { node_id, selected_note_ids, set_label, is_retry } = req.body || {};

  if (!node_id) {
    res.status(400).json({ error: 'node_id is required', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const activeEnrollment = await getActiveUserEnrollment(userId);
    if (!activeEnrollment) {
      res.status(404).json({ error: 'Active enrollment not found', code: 'NO_ACTIVE_ENROLLMENT' });
      return;
    }

    // Check student call share if not a retry
    if (!is_retry) {
      const callShare = await checkStudentCallShare(userId, 1);
      if (!callShare.allowed) {
        res.status(429).json({
          error: callShare.message,
          message: callShare.message,
          code: callShare.code || 'AI_CALL_LIMIT',
          callsRemaining: callShare.callsRemaining,
          studentDailyCalls: callShare.studentDailyCalls,
          resetTime: callShare.resetTime,
        });
        return;
      }

      // Check 20-set cap
      const setCountRes = await pool.query<{ count: string }>(
        `SELECT count(DISTINCT run_id)::int as count FROM study_packs WHERE node_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [node_id, userId]
      );
      const currentSetCount = parseInt(setCountRes.rows[0]?.count || '0', 10);
      if (currentSetCount >= 20) {
        res.status(400).json({
          error: 'SET_CAP_REACHED',
          message: 'Maximum of 20 study pack sets reached for this topic. Please delete an older set before creating a new one.',
          code: 'SET_CAP_REACHED',
        });
        return;
      }
    }

    // Load scope notes
    const scopeRes = await loadScopeNotes(userId, node_id);
    if (!scopeRes) {
      res.status(404).json({ error: 'Scope node not found', code: 'NODE_NOT_FOUND' });
      return;
    }

    let effectiveReadableNotes = scopeRes.readableNotes;
    let effectiveLines = scopeRes.lines;
    let effectiveScopeNotesMeta = scopeRes.scopeNotesMeta;

    if (Array.isArray(selected_note_ids)) {
      if (selected_note_ids.length === 0) {
        res.status(400).json({
          error: 'No notes selected to generate study pack. Check at least one note, then retry.',
          message: 'No notes selected to generate study pack. Check at least one note, then retry.',
          code: 'NO_NOTES_SELECTED',
        });
        return;
      }
      const selectedSet = new Set(selected_note_ids);
      effectiveReadableNotes = scopeRes.readableNotes.filter((n) => selectedSet.has(n.id));
      const scopeNotesInput: ScopeNoteInput[] = effectiveReadableNotes.map((n) => ({
        id: n.id,
        label: (n as any).subtopic_name || (n as any).file_original_name || (n as any).note_label || 'Note',
        body: n.body,
        version: n.version,
      }));
      effectiveLines = getScopeLines(scopeNotesInput);
      effectiveScopeNotesMeta = scopeRes.scopeNotesMeta.filter((m) => selectedSet.has(m.note_id));
    }

    if (effectiveReadableNotes.length === 0 || effectiveLines.length === 0) {
      res.status(400).json({
        error: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
        message: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
        code: 'NO_READABLE_TEXT',
      });
      return;
    }

    // Size guard limit
    const totalChars = effectiveLines.reduce((sum, l) => sum + l.text.length, 0);
    if (totalChars > MAX_STUDY_PACK_CHARS) {
      res.status(413).json({
        error: AI_COPY.SCOPE_TOO_LARGE,
        message: AI_COPY.SCOPE_TOO_LARGE,
        code: 'SCOPE_TOO_LARGE',
      });
      return;
    }

    const runId = 'run_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const notesCount = effectiveScopeNotesMeta.length;
    const now = new Date();
    const datePart = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const timePart = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    const finalSetLabel = set_label || `${datePart}, ${timePart} · ${notesCount} note${notesCount === 1 ? '' : 's'}`;

    const initialKindsStatus = {
      mind_map: 'waiting',
      flowchart: 'waiting',
      formula_sheet: 'waiting',
      cheat_sheet: 'waiting',
      flashcards: 'waiting',
      daily_quiz: 'waiting',
    };

    const insertRunRes = await pool.query(
      `INSERT INTO study_pack_runs (
        id, user_id, enrollment_id, node_id, status, set_label, scope_notes, selected_note_ids, kinds_status, kinds_errors, last_progress_at
      ) VALUES ($1, $2, $3, $4, 'running', $5, $6, $7, $8, '{}', now())
      RETURNING *`,
      [
        runId,
        userId,
        activeEnrollment.id,
        node_id,
        finalSetLabel,
        JSON.stringify(effectiveScopeNotesMeta),
        JSON.stringify(selected_note_ids || []),
        JSON.stringify(initialKindsStatus),
      ]
    );

    const createdRun = insertRunRes.rows[0];

    // Charge 1 call in ai_usage for the run if not a retry
    if (!is_retry) {
      const day = getQuotaDayKey();
      await pool.query(
        'INSERT INTO ai_usage (user_id, day, kind, calls) VALUES ($1, $2, $3, 1)',
        [userId, day, `run:${runId}`]
      ).catch(() => {});
    }

    const allowTest = isTestHookAllowed(req);
    const forceFailKind = allowTest ? (req.headers[TEST_HOOK_HEADERS.FORCE_FAIL_KIND] as string) : undefined;

    // Spawn background execution
    setImmediate(() => {
      runStudyPackJob(runId, userId, activeEnrollment.id, node_id, selected_note_ids, finalSetLabel, forceFailKind)
        .catch((err) => console.error(`[Background Run Error] run_id=${runId}:`, err));
    });

    res.status(202).json({ run: createdRun });
  } catch (err: any) {
    console.error('Error starting study pack run:', err);
    sendHonestAIError(res, err);
  }
});

/**
 * 1c. GET /api/study-pack/active-run
 * Returns active or recently finished/failed run for a scope node (Parts 1, 5).
 */
studyPackRouter.get('/active-run', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const nodeId = req.query.node_id as string;

  if (!nodeId) {
    res.status(400).json({ error: 'node_id is required', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const runRes = await pool.query(
      `SELECT * FROM study_pack_runs
       WHERE user_id = $1 AND node_id = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, nodeId]
    );

    if (runRes.rows.length === 0) {
      res.json({ active_run: null });
      return;
    }

    const run = runRes.rows[0];

    // If still running, return active_run
    if (run.status === 'running') {
      res.json({ active_run: run });
      return;
    }

    // If failed recently (within 5 minutes), return active_run so failed card is shown with Retry button
    if (run.status === 'failed') {
      const ageMs = Date.now() - new Date(run.updated_at || run.created_at).getTime();
      if (ageMs < 5 * 60 * 1000) {
        res.json({ active_run: run });
        return;
      }
    }

    // If finished recently (within 10 seconds), return to help UI transition
    if (run.status === 'completed' || run.status === 'partial') {
      const ageMs = Date.now() - new Date(run.updated_at || run.created_at).getTime();
      if (ageMs < 10 * 1000) {
        res.json({ active_run: run });
        return;
      }
    }

    res.json({ active_run: null });
  } catch (err: any) {
    console.error('Error fetching active run:', err);
    res.status(500).json({ error: 'Failed to fetch active run' });
  }
});

/**
 * 1d. DELETE /api/study-pack/active-run/:run_id
 * Dismisses or cancels an active/failed run card.
 */
studyPackRouter.delete('/active-run/:run_id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const runId = req.params.run_id;

  try {
    await pool.query(
      `UPDATE study_pack_runs
       SET status = 'dismissed', updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [runId, userId]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to dismiss active run' });
  }
});

/**
 * 2. GET /api/study-pack?node_id=
 * Lists active study pack sets and individual packs for a scope node.
 * Soft-deleted sets and failed/empty runs are excluded (Part 1).
 */
studyPackRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const nodeId = req.query.node_id as string;

  if (!nodeId) {
    res.status(400).json({ error: 'node_id query parameter is required', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const scopeRes = await loadScopeNotes(userId, nodeId);
    if (!scopeRes) {
      res.status(404).json({ error: 'Scope node not found or not in active enrollment', code: 'NODE_NOT_FOUND' });
      return;
    }

    const packsRes = await pool.query(
      `SELECT * FROM study_packs
       WHERE node_id = $1 AND user_id = $2 AND deleted_at IS NULL AND status != 'reported_removed'
       ORDER BY created_at DESC`,
      [nodeId, userId]
    );

    const packsWithChange = packsRes.rows.map((pack) => ({
      ...pack,
      changed_since_generated: isScopeChanged(scopeRes.scopeNotesMeta, pack.scope_notes),
    }));

    // Group packs by run_id into sets
    const setMap = new Map<string, {
      run_id: string;
      node_id: string;
      set_label: string;
      created_at: string;
      scope_notes: Array<{ note_id: string; version: number }>;
      packs: Record<string, any>;
      latestTime: number;
    }>();

    for (const pack of packsWithChange) {
      if (checkIfZeroItems(pack.kind, pack.status, pack.items)) {
        continue;
      }
      const rId = pack.run_id || `run_legacy_${pack.node_id.replace(/-/g, '')}`;
      if (!setMap.has(rId)) {
        setMap.set(rId, {
          run_id: rId,
          node_id: pack.node_id,
          set_label: pack.set_label || 'Study pack set',
          created_at: pack.created_at,
          scope_notes: pack.scope_notes || [],
          packs: {},
          latestTime: new Date(pack.created_at).getTime(),
        });
      }
      const s = setMap.get(rId)!;
      s.packs[pack.kind] = pack;
      const packTime = new Date(pack.created_at).getTime();
      if (packTime > s.latestTime) {
        s.latestTime = packTime;
        s.created_at = pack.created_at;
      }
      if ((!s.scope_notes || s.scope_notes.length === 0) && pack.scope_notes?.length > 0) {
        s.scope_notes = pack.scope_notes;
      }
    }

    // Sort sets newest first (excluding any sets with zero ready packs)
    const setsList = Array.from(setMap.values())
      .filter((s) => Object.keys(s.packs).length > 0)
      .sort((a, b) => b.latestTime - a.latestTime);

    // Format sets with is_newest flag
    const sets = setsList.map((s, idx) => {
      const isNewest = idx === 0;
      const changed = isScopeChanged(scopeRes.scopeNotesMeta, s.scope_notes);
      const readyKinds = Object.keys(s.packs).length;
      return {
        run_id: s.run_id,
        node_id: s.node_id,
        set_label: s.set_label,
        created_at: s.created_at,
        notes_count: Array.isArray(s.scope_notes) ? s.scope_notes.length : 0,
        scope_notes: s.scope_notes,
        packs: s.packs,
        status: readyKinds >= 6 ? 'complete' : 'partial',
        is_newest: isNewest,
        changed_since_generated: changed,
      };
    });

    res.json({ sets, packs: packsWithChange });
  } catch (err) {
    console.error('Error in GET /api/study-pack:', err);
    res.status(500).json({ error: 'Failed to fetch study packs' });
  }
});

/**
 * 2b. DELETE /api/study-pack/sets/:run_id
 * Soft deletes a study pack set (deleted_at = now()). Never automatic. Does not refund AI quota.
 */
studyPackRouter.delete('/sets/:run_id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const runId = req.params.run_id;

  if (!runId) {
    res.status(400).json({ error: 'run_id parameter is required', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const result = await pool.query(
      `UPDATE study_packs
       SET deleted_at = now()
       WHERE user_id = $1 AND run_id = $2 AND deleted_at IS NULL
       RETURNING id`,
      [userId, runId]
    );

    res.json({
      success: true,
      deleted_count: result.rowCount,
    });
  } catch (err) {
    console.error('Error in DELETE /api/study-pack/sets/:run_id:', err);
    res.status(500).json({ error: 'Failed to delete study pack set' });
  }
});

/**
 * 2b-refund. POST /api/study-pack/refund
 * Refunds AI usage if all kinds in a run failed, and cleans up any empty/failed set rows.
 */
studyPackRouter.post('/refund', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const { run_id } = req.body || {};

  if (!run_id) {
    res.status(400).json({ error: 'run_id is required', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const delUsageRes = await pool.query(
      `DELETE FROM ai_usage WHERE user_id = $1 AND kind = $2`,
      [userId, `run:${run_id}`]
    );

    // Also soft-delete any orphaned/failed records for this run so no empty set is left
    await pool.query(
      `UPDATE study_packs SET deleted_at = now() WHERE user_id = $1 AND run_id = $2 AND deleted_at IS NULL`,
      [userId, run_id]
    );

    res.json({
      success: true,
      refunded: (delUsageRes.rowCount ?? 0) > 0,
      deleted_usage_count: delUsageRes.rowCount ?? 0,
    });
  } catch (err) {
    console.error('Error in POST /api/study-pack/refund:', err);
    res.status(500).json({ error: 'Failed to refund run' });
  }
});

/**
 * 2c. POST /api/study-pack/:id/retry-failed-parts
 * Retries ONLY failed chunks for a partial mind map study pack.
 * Does NOT deduct AI usage / quota.
 */
studyPackRouter.post('/:id/retry-failed-parts', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const packId = req.params.id;

  try {
    const packRes = await pool.query(
      `SELECT * FROM study_packs WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [packId, userId]
    );

    if (packRes.rows.length === 0) {
      res.status(404).json({ error: 'Study pack not found', code: 'NOT_FOUND' });
      return;
    }

    const pack = packRes.rows[0];
    if (pack.kind !== 'mind_map' && pack.kind !== 'flowchart' && pack.kind !== 'cheat_sheet' && pack.kind !== 'formula_sheet' && pack.kind !== 'flashcards' && pack.kind !== 'daily_quiz') {
      res.status(400).json({ error: 'Only study pack kinds support partial retry', code: 'INVALID_KIND' });
      return;
    }

    if (pack.kind === 'daily_quiz') {
      const scopeRes = await loadScopeNotes(userId, pack.node_id);
      if (!scopeRes) {
        res.status(404).json({ error: 'Scope node not found', code: 'NODE_NOT_FOUND' });
        return;
      }
      const scopeLines = scopeRes.lines;
      const aiProvider = getAIProvider();

      const result = await generateQuiz(scopeLines, aiProvider, { runId: `retry_${packId}` });
      const finalStatus = ((result.questions?.length || 0) > 0 || (result.server_questions?.length || 0) > 0 || (result.revise_units && result.revise_units.length > 0)) ? 'draft' : 'NO_PROCESS';

      const updateRes = await pool.query(
        `UPDATE study_packs
         SET items = $1, status = $2, covers_lines = $3, total_lines = $4
         WHERE id = $5 AND user_id = $6
         RETURNING *`,
        [
          JSON.stringify(result),
          finalStatus,
          result.covers_lines,
          result.total_lines,
          packId,
          userId,
        ]
      );

      res.json({
        pack: updateRes.rows[0],
        message: result.long_note_message,
      });
      return;
    }

    if (pack.kind === 'flashcards') {
      const scopeRes = await loadScopeNotes(userId, pack.node_id);
      if (!scopeRes) {
        res.status(404).json({ error: 'Scope node not found', code: 'NODE_NOT_FOUND' });
        return;
      }
      const scopeLines = scopeRes.lines;
      const noteTitle = scopeRes.node?.name || 'Flashcards';
      const aiProvider = getAIProvider();

      const result = await generateFlashcards(scopeLines, noteTitle, aiProvider);

      const updateRes = await pool.query(
        `UPDATE study_packs
         SET items = $1, status = $2, covers_lines = $3, total_lines = $4
         WHERE id = $5 AND user_id = $6
         RETURNING *`,
        [
          JSON.stringify(result.data),
          result.status,
          result.covers_lines,
          result.total_lines,
          packId,
          userId,
        ]
      );

      res.json({
        pack: updateRes.rows[0],
        message: result.message,
      });
      return;
    }

    if (pack.kind === 'formula_sheet') {
      const items = pack.items || {};
      const scopeRes = await loadScopeNotes(userId, pack.node_id);
      if (!scopeRes) {
        res.status(404).json({ error: 'Scope node not found', code: 'NODE_NOT_FOUND' });
        return;
      }
      const scopeLines = scopeRes.lines;
      const noteTitle = scopeRes.node?.name || 'Formula Sheet';
      const aiProvider = getAIProvider();

      const result = await generateFormulaSheet(scopeLines, noteTitle, aiProvider, {
        existingData: items,
      });

      const updateRes = await pool.query(
        `UPDATE study_packs
         SET items = $1, status = $2, covers_lines = $3, total_lines = $4
         WHERE id = $5 AND user_id = $6
         RETURNING *`,
        [
          JSON.stringify(result.data),
          result.status,
          result.covers_lines,
          result.total_lines,
          packId,
          userId,
        ]
      );

      res.json({
        pack: updateRes.rows[0],
        message: result.message,
      });
      return;
    }

    if (pack.kind === 'cheat_sheet') {
      const items = pack.items || {};
      const scopeRes = await loadScopeNotes(userId, pack.node_id);
      if (!scopeRes) {
        res.status(404).json({ error: 'Scope node not found', code: 'NODE_NOT_FOUND' });
        return;
      }
      const scopeLines = scopeRes.lines;
      const noteTitle = scopeRes.node?.name || 'Cheat Sheet';
      const aiProvider = getAIProvider();

      const result = await generateCheatSheet(scopeLines, noteTitle, aiProvider, {
        existingData: items,
      });

      const updateRes = await pool.query(
        `UPDATE study_packs
         SET items = $1, status = $2, covers_lines = $3, total_lines = $4
         WHERE id = $5 AND user_id = $6
         RETURNING *`,
        [
          JSON.stringify(result.data),
          result.status,
          result.covers_lines,
          result.total_lines,
          packId,
          userId,
        ]
      );

      res.json({
        pack: updateRes.rows[0],
        message: result.message,
      });
      return;
    }

    if (pack.kind === 'flowchart') {
      const items = pack.items || {};
      const failedCharts: string[] = items.failed_charts || [];

      const scopeRes = await loadScopeNotes(userId, pack.node_id);
      if (!scopeRes) {
        res.status(404).json({ error: 'Scope node not found', code: 'NODE_NOT_FOUND' });
        return;
      }
      const scopeLines = scopeRes.lines;
      const noteTitle = scopeRes.node?.name || 'Flowchart';
      const aiProvider = getAIProvider();

      const result = await generateFlowcharts(scopeLines, noteTitle, aiProvider, {
        retryCharts: failedCharts.length > 0 ? failedCharts : undefined,
        existingData: items,
      });

      const updateRes = await pool.query(
        `UPDATE study_packs
         SET items = $1, status = $2, covers_lines = $3, total_lines = $4
         WHERE id = $5 AND user_id = $6
         RETURNING *`,
        [
          JSON.stringify(result.data),
          result.status,
          result.covers_lines,
          result.total_lines,
          packId,
          userId,
        ]
      );

      res.json({
        pack: updateRes.rows[0],
        message: result.message,
      });
      return;
    }

    const items = pack.items || {};
    const failedChunks: number[] = items.failed_chunks || [];

    // Load scope lines for node_id
    const scopeRes = await loadScopeNotes(userId, pack.node_id);
    if (!scopeRes) {
      res.status(404).json({ error: 'Scope node not found', code: 'NODE_NOT_FOUND' });
      return;
    }
    const scopeLines = scopeRes.lines;
    const noteTitle = scopeRes.node?.name || 'Mind Map';

    const aiProvider = getAIProvider();

    // Rerun generation targeting only failed chunks
    const result = await generateMindMapTree(scopeLines, noteTitle, aiProvider, {
      retryChunks: failedChunks.length > 0 ? failedChunks : [0],
      existingTree: items,
    });

    // Update study pack row - NO ai_usage insertion!
    const updateRes = await pool.query(
      `UPDATE study_packs
       SET items = $1, status = $2, covers_lines = $3, total_lines = $4
       WHERE id = $5 AND user_id = $6
       RETURNING *`,
      [
        JSON.stringify(result.tree),
        result.status,
        result.covers_lines,
        result.total_lines,
        packId,
        userId,
      ]
    );

    res.json({
      pack: updateRes.rows[0],
      message: result.message,
    });
  } catch (err: any) {
    console.error('Error in retry-failed-parts:', err);
    res.status(500).json({ error: err.message || 'Failed to retry failed parts' });
  }
});

/**
 * 3. GET /api/study-pack/scope?node_id=
 * Returns { notes: [{ id, label, kind, title?, version }], unreadFiles: [...], totalLines }
 */
studyPackRouter.get('/scope', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const nodeId = req.query.node_id as string;

  if (!nodeId) {
    res.status(400).json({ error: 'node_id query parameter is required', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const scopeRes = await loadScopeNotes(userId, nodeId);
    if (!scopeRes) {
      res.status(404).json({ error: 'Scope node not found or not in active enrollment', code: 'NODE_NOT_FOUND' });
      return;
    }

    res.json({
      notes: scopeRes.scopeNotes,
      unreadFiles: scopeRes.unreadFiles,
      totalLines: scopeRes.totalLines,
      lines: scopeRes.lines,
      isChapter: scopeRes.isChapter,
    });
  } catch (err) {
    console.error('Error in GET /api/study-pack/scope:', err);
    res.status(500).json({ error: 'Failed to fetch study pack scope' });
  }
});

/**
 * 4. GET /api/study-pack/:id
 * Returns pack details with quiz answers masked if not yet attempted.
 */
studyPackRouter.get('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const packId = req.params.id;

  try {
    const packRes = await pool.query(
      `SELECT * FROM study_packs WHERE id = $1 AND user_id = $2`,
      [packId, userId]
    );

    if (packRes.rowCount === 0) {
      res.status(404).json({ error: 'Study pack not found', code: 'PACK_NOT_FOUND' });
      return;
    }

    const pack = packRes.rows[0];

    // Compute changed_since_generated using scope
    let changed_since_generated = false;
    if (pack.node_id) {
      const scopeRes = await loadScopeNotes(userId, pack.node_id);
      if (scopeRes) {
        changed_since_generated = isScopeChanged(scopeRes.scopeNotesMeta, pack.scope_notes);
      }
    }

    // Mask quiz answers until tried
    if (pack.kind === 'daily_quiz') {
      const attemptsRes = await pool.query(
        `SELECT item_n, selected_index, is_correct
         FROM study_pack_quiz_attempts
         WHERE pack_id = $1 AND user_id = $2`,
        [packId, userId]
      );

      const attemptMap = new Map<number, any>();
      for (const a of attemptsRes.rows) {
        attemptMap.set(a.item_n, a);
      }

      if (Array.isArray(pack.items)) {
        const maskedItems = (pack.items || []).map((item: any, idx: number) => {
          const attempt = attemptMap.get(idx);
          if (attempt) {
            return {
              ...item,
              attempted: true,
              selected_index: attempt.selected_index,
              is_correct: attempt.is_correct,
            };
          }
          const { correct_index, explanation, ...safeItem } = item;
          return {
            ...safeItem,
            attempted: false,
          };
        });

        res.json({
          ...pack,
          items: maskedItems,
          changed_since_generated,
        });
        return;
      } else if (pack.items && typeof pack.items === 'object') {
        const maskList = (list: any[], offset: number) => {
          return (list || []).map((item: any, idx: number) => {
            const globalIdx = offset + idx;
            const attempt = attemptMap.get(globalIdx);
            if (attempt) {
              return {
                ...item,
                attempted: true,
                selected_index: attempt.selected_index,
                is_correct: attempt.is_correct,
              };
            }
            const { correct_index, explanation, ...safeItem } = item;
            return {
              ...safeItem,
              attempted: false,
            };
          });
        };

        const aiLen = (pack.items.questions || []).length;
        const maskedData = {
          ...pack.items,
          questions: maskList(pack.items.questions, 0),
          server_questions: maskList(pack.items.server_questions, aiLen),
        };

        res.json({
          ...pack,
          items: maskedData,
          changed_since_generated,
        });
        return;
      }
    }

    res.json({
      ...pack,
      changed_since_generated,
    });
  } catch (err) {
    console.error('Error in GET /api/study-pack/:id:', err);
    res.status(500).json({ error: 'Failed to fetch study pack' });
  }
});

/**
 * 5. POST /api/study-pack/:id/approve
 * Draft -> approved. Double approve is idempotent.
 */
studyPackRouter.post('/:id/approve', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const packId = req.params.id;

  try {
    const packRes = await pool.query(
      `SELECT * FROM study_packs WHERE id = $1 AND user_id = $2`,
      [packId, userId]
    );

    if (packRes.rowCount === 0) {
      res.status(404).json({ error: 'Study pack not found', code: 'PACK_NOT_FOUND' });
      return;
    }

    const pack = packRes.rows[0];
    if (pack.status === 'approved') {
      res.json({
        ...pack,
        message: AI_COPY.APPROVED_AND_SAVED,
      });
      return;
    }

    const updateRes = await pool.query(
      `UPDATE study_packs
       SET status = 'approved', approved_at = now()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [packId, userId]
    );

    res.json({
      ...updateRes.rows[0],
      message: AI_COPY.APPROVED_AND_SAVED,
    });
  } catch (err) {
    console.error('Error in POST /api/study-pack/:id/approve:', err);
    res.status(500).json({ error: 'Failed to approve study pack' });
  }
});

/**
 * 6. POST /api/study-pack/:id/report
 * Body: { item_n?: number | null, reason?: string }
 * Records report in study_pack_reports. Removes reported item or entire pack.
 */
studyPackRouter.post('/:id/report', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const packId = req.params.id;
  const { item_n, reason } = req.body || {};

  try {
    const packRes = await pool.query(
      `SELECT * FROM study_packs WHERE id = $1 AND user_id = $2`,
      [packId, userId]
    );

    if (packRes.rowCount === 0) {
      res.status(404).json({ error: 'Study pack not found', code: 'PACK_NOT_FOUND' });
      return;
    }

    const pack = packRes.rows[0];

    // Store report
    await pool.query(
      `INSERT INTO study_pack_reports (pack_id, user_id, item_n, reason)
       VALUES ($1, $2, $3, $4)`,
      [packId, userId, item_n !== undefined && item_n !== null ? item_n : null, reason || null]
    );

    // If specific item reported, remove it from the pack items
    if (item_n !== undefined && item_n !== null) {
      const idx = typeof item_n === 'number' ? item_n : parseInt(item_n, 10);
      let updatedItems: any = pack.items;
      if (Array.isArray(pack.items)) {
        updatedItems = pack.items.filter((_: any, i: number) => i !== idx);
      } else if (pack.items && typeof pack.items === 'object') {
        const qList = pack.items.questions || [];
        if (idx < qList.length) {
          updatedItems = {
            ...pack.items,
            questions: qList.filter((_: any, i: number) => i !== idx),
          };
        } else {
          const sqIdx = idx - qList.length;
          const sqList = pack.items.server_questions || [];
          updatedItems = {
            ...pack.items,
            server_questions: sqList.filter((_: any, i: number) => i !== sqIdx),
          };
        }
      }

      const updateRes = await pool.query(
        `UPDATE study_packs SET items = $1 WHERE id = $2 RETURNING *`,
        [JSON.stringify(updatedItems), packId]
      );

      res.json({
        success: true,
        message: 'Report recorded and item removed',
        pack: updateRes.rows[0],
      });
      return;
    }

    // Otherwise mark whole pack reported_removed
    const updateRes = await pool.query(
      `UPDATE study_packs SET status = 'reported_removed' WHERE id = $1 RETURNING *`,
      [packId]
    );

    res.json({
      success: true,
      message: 'Report recorded and pack removed',
      pack: updateRes.rows[0],
    });
  } catch (err) {
    console.error('Error in POST /api/study-pack/:id/report:', err);
    res.status(500).json({ error: 'Failed to record report' });
  }
});

/**
 * 7. POST /api/study-pack/:id/items/:n/attempt
 * Body: { selected_index }
 * Records the quiz attempt and reveals the correct answer and explanation.
 */
studyPackRouter.post('/:id/items/:n/attempt', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const packId = req.params.id;
  const itemN = parseInt(req.params.n, 10);
  const { selected_index } = req.body || {};

  if (isNaN(itemN) || selected_index === undefined || typeof selected_index !== 'number') {
    res.status(400).json({ error: 'Valid item index and selected_index are required', code: 'INVALID_INPUT' });
    return;
  }

  try {
    const packRes = await pool.query(
      `SELECT * FROM study_packs WHERE id = $1 AND user_id = $2`,
      [packId, userId]
    );

    if (packRes.rowCount === 0) {
      res.status(404).json({ error: 'Study pack not found', code: 'PACK_NOT_FOUND' });
      return;
    }

    const pack = packRes.rows[0];
    const rawItems = pack.items;
    const items = Array.isArray(rawItems)
      ? rawItems
      : [...(rawItems?.questions || []), ...(rawItems?.server_questions || [])];

    if (itemN < 0 || itemN >= items.length) {
      res.status(404).json({ error: 'Item not found in study pack', code: 'ITEM_NOT_FOUND' });
      return;
    }

    const item = items[itemN];
    const isCorrect = selected_index === item.correct_index;

    // Record or update attempt
    await pool.query(
      `INSERT INTO study_pack_quiz_attempts (pack_id, user_id, item_n, selected_index, is_correct)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (pack_id, user_id, item_n)
       DO UPDATE SET selected_index = EXCLUDED.selected_index, is_correct = EXCLUDED.is_correct`,
      [packId, userId, itemN, selected_index, isCorrect]
    );

    // Record to quiz_sessions for today's loop
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      await pool.query(
        `INSERT INTO quiz_sessions (user_id, quiz_date, pack_ids, score, total, finished_at)
         VALUES ($1, $2::date, $3::uuid[], $4, $5, now())
         ON CONFLICT DO NOTHING`,
        [userId, todayStr, [packId], isCorrect ? 1 : 0, 1]
      );
    } catch {}

    const sourceKey = `${packId}_${itemN}`;

    // Study Event: quiz_answered
    await recordStudyEvent(
      userId,
      'quiz_answered',
      {
        pack_id: packId,
        item_n: itemN,
        is_correct: isCorrect,
        selected_index,
        correct_index: item.correct_index,
      },
      {
        subjectId: pack.subject_id || null,
        topicId: pack.topic_id || pack.node_id || null,
        noteId: pack.note_id || null,
        refKey: `quiz_${packId}_${itemN}_${Date.now()}`,
      }
    );

    if (!isCorrect) {
      // Wrong answer creates or updates a mistake (times_wrong + 1)
      const optionsJson = JSON.stringify(item.options || []);
      const correctAnswer = item.options ? item.options[item.correct_index] : (item.answer || '');
      const userAnswer = item.options ? item.options[selected_index] : '';
      const sourceLines = item.line_indices || item.source_lines || [];
      const activeExam = await getActiveExamForUser(userId);

      const mistakeRes = await pool.query(
        `INSERT INTO mistakes (
           user_id, source, source_key, subject_id, topic_id, note_id,
           question, options, correct_answer, user_answer, explanation,
           source_lines, status, times_wrong, last_wrong_at, created_at,
           right_answer, wrong_answer, exam_type
         )
         VALUES ($1, 'quiz', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'open', 1, now(), now(), $8, $9, $12)
         ON CONFLICT (user_id, source, source_key)
         DO UPDATE SET
           times_wrong = mistakes.times_wrong + 1,
           last_wrong_at = now(),
           status = 'open',
           options = EXCLUDED.options,
           correct_answer = EXCLUDED.correct_answer,
           user_answer = EXCLUDED.user_answer,
           explanation = EXCLUDED.explanation,
           right_answer = EXCLUDED.correct_answer,
           wrong_answer = EXCLUDED.user_answer,
           exam_type = EXCLUDED.exam_type
         RETURNING id`,
        [
          userId,
          sourceKey,
          pack.subject_id || null,
          pack.topic_id || pack.node_id || null,
          pack.note_id || null,
          item.question,
          optionsJson,
          correctAnswer,
          userAnswer,
          item.explanation || '',
          sourceLines,
          activeExam,
        ]
      );

      const mistakeId = mistakeRes.rows[0]?.id;
      if (mistakeId) {
        // Upsert into recall_state (box 1, due today)
        await pool.query(
          `INSERT INTO recall_state (user_id, item_type, item_key, box, due_at, last_result, streak_correct, updated_at, exam_type)
           VALUES ($1, 'mistake', $2, 1, now(), 'again', 0, now(), $3)
           ON CONFLICT (user_id, item_type, item_key)
           DO UPDATE SET box = 1, due_at = now(), last_result = 'again', streak_correct = 0, updated_at = now(), exam_type = EXCLUDED.exam_type`,
          [userId, mistakeId, activeExam]
        );
      }
    } else {
      // Correct answer moves an open mistake to 'revising'
      await pool.query(
        `UPDATE mistakes
         SET status = 'revising'
         WHERE user_id = $1 AND source = 'quiz' AND source_key = $2 AND status = 'open'`,
        [userId, sourceKey]
      );
    }

    // Reveal correct index and explanation
    res.json({
      item_n: itemN,
      selected_index,
      is_correct: isCorrect,
      correct_index: item.correct_index,
      explanation: item.explanation,
    });
  } catch (err) {
    console.error('Error in POST /api/study-pack/:id/items/:n/attempt:', err);
    res.status(500).json({ error: 'Failed to record attempt' });
  }
});

/**
 * POST /api/study-pack/:id/flashcards/:n/review
 * Record Known / Again review on a flashcard
 */
studyPackRouter.post('/:id/flashcards/:n/review', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).user.id;
  const packId = req.params.id;
  const itemN = parseInt(req.params.n, 10);
  const { rating, card } = req.body || {};

  if (!rating || !['known', 'again'].includes(rating)) {
    res.status(400).json({ error: "Rating must be 'known' or 'again'", code: 'INVALID_RATING' });
    return;
  }

  try {
    const packRes = await pool.query(
      `SELECT * FROM study_packs WHERE id = $1 AND user_id = $2`,
      [packId, userId]
    );

    if (packRes.rowCount === 0) {
      res.status(404).json({ error: 'Study pack not found', code: 'PACK_NOT_FOUND' });
      return;
    }

    const pack = packRes.rows[0];
    const rawItems = pack.items || {};
    const aiCards = Array.isArray(rawItems.cards) ? rawItems.cards : [];
    const remainderCards = Array.isArray(rawItems.remainder_cards) ? rawItems.remainder_cards : [];
    const allCards = [...aiCards, ...remainderCards];
    const targetCard = card || allCards[itemN] || {};
    const isRemainder = !!targetCard.is_remainder;
    const itemKey = `${packId}_${itemN}`;

    // Record study event: flashcard_reviewed
    await recordStudyEvent(
      userId,
      'flashcard_reviewed',
      {
        pack_id: packId,
        card_index: itemN,
        rating,
        is_remainder: isRemainder,
      },
      {
        subjectId: pack.subject_id || null,
        topicId: pack.topic_id || pack.node_id || null,
        noteId: pack.note_id || null,
        refKey: `flashcard_${packId}_${itemN}_${Date.now()}`,
      }
    );

    if (rating === 'again') {
      const activeExam = await getActiveExamForUser(userId);
      // Upsert into recall_state (box 1, due today)
      await pool.query(
        `INSERT INTO recall_state (user_id, item_type, item_key, box, due_at, last_result, streak_correct, updated_at, exam_type)
         VALUES ($1, 'flashcard', $2, 1, now(), 'again', 0, now(), $3)
         ON CONFLICT (user_id, item_type, item_key)
         DO UPDATE SET box = 1, due_at = now(), last_result = 'again', streak_correct = 0, updated_at = now(), exam_type = EXCLUDED.exam_type`,
        [userId, itemKey, activeExam]
      );

      // "A flashcard 'Again' creates one only for AI-generated cards (front and back)."
      if (!isRemainder) {
        const question = targetCard.front || 'Flashcard Question';
        const answer = targetCard.back || '';
        const sourceLines = targetCard.source_lines || (targetCard.source_line ? [targetCard.source_line] : []);

        await pool.query(
          `INSERT INTO mistakes (
             user_id, source, source_key, subject_id, topic_id, note_id,
             question, correct_answer, user_answer, explanation,
             source_lines, status, times_wrong, last_wrong_at, created_at,
             right_answer, wrong_answer, exam_type
           )
           VALUES ($1, 'flashcard', $2, $3, $4, $5, $6, $7, 'Again', $8, $9, 'open', 1, now(), now(), $7, 'Again', $10)
           ON CONFLICT (user_id, source, source_key)
           DO UPDATE SET
             times_wrong = mistakes.times_wrong + 1,
             last_wrong_at = now(),
             status = 'open',
             explanation = COALESCE(EXCLUDED.explanation, mistakes.explanation),
             correct_answer = EXCLUDED.correct_answer,
             right_answer = EXCLUDED.correct_answer,
             exam_type = EXCLUDED.exam_type`,
          [
            userId,
            itemKey,
            pack.subject_id || null,
            pack.topic_id || pack.node_id || null,
            pack.note_id || null,
            question,
            answer,
            targetCard.explanation || '',
            sourceLines,
            activeExam,
          ]
        );
      }
    } else {
      // rating === 'known'
      const existingRecall = await pool.query(
        `SELECT * FROM recall_state WHERE user_id = $1 AND item_type = 'flashcard' AND item_key = $2`,
        [userId, itemKey]
      );
      if (existingRecall.rowCount && existingRecall.rowCount > 0) {
        const r = existingRecall.rows[0];
        const newBox = Math.min(5, (r.box || 1) + 1);
        const dueDate = getLeitnerDueDate(newBox);
        await pool.query(
          `UPDATE recall_state
           SET box = $1, due_at = $2, streak_correct = streak_correct + 1, last_result = 'known', updated_at = now()
           WHERE id = $3`,
          [newBox, dueDate, r.id]
        );
      }
    }

    res.json({ success: true, rating });
  } catch (err) {
    console.error('Error in POST /api/study-pack/:id/flashcards/:n/review:', err);
    res.status(500).json({ error: 'Failed to record flashcard review' });
  }
});

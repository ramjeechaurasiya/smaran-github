import fs from 'fs';
import path from 'path';
import {
  ScopeLine,
  NoteLineUnit,
  buildNoteLineUnits,
  parseUnitRef,
  mapUnitIdsToLineNumbers,
  formatSourceRangeCompact,
  isMeaningfulLine,
  isFigureId,
  calculateAdaptiveCallPlan,
  buildServerQuizQuestionsAndReviseList,
  shuffleOptionsDeterministically,
  QuizQuestionItem,
  QuizData,
  repairLatexControlChars,
  parseJsonTolerant,
} from '@smaran/shared';
import { AIProvider } from './ai/geminiProvider.js';

/**
 * Saves raw model response to %TEMP%\smaran_raw\quiz_<run>_<purpose>_<n>.txt (Dev only, Task P5-Q)
 */
export function saveRawQuizResponse(
  runId: string,
  purpose: string,
  callIdx: number,
  raw: string
): boolean {
  if (process.env.DEBUG_AI_RAW !== '1') return false;
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const tempDir = process.env.TEMP || process.env.TMP || '/tmp';
    const targetDir = path.join(tempDir, 'smaran_raw');
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    const cleanRunId = (runId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanPurpose = (purpose || 'call').replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetFile = path.join(targetDir, `quiz_${cleanRunId}_${cleanPurpose}_${callIdx}.txt`);
    const slice = (raw || '').slice(0, 2000);
    fs.writeFileSync(targetFile, slice, 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export const AI_MAX_PARALLEL = 2;
export const QUIZ_MAX_OUTPUT_TOKENS = 8192;
const TIMEOUT_CHUNK_MS = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
const MAX_CALLS_HARD_CAP = 15;

export function isTruncatedError(err: any): boolean {
  if (!err) return false;
  return (
    err.code === 'OUTPUT_TRUNCATED' ||
    err.isTruncated === true ||
    /output was truncated/i.test(err.message || '') ||
    /finishReason: MAX_TOKENS/i.test(err.message || '') ||
    /MAX_TOKENS/i.test(err.message || '')
  );
}

function stripHtml(raw: string): string {
  if (!raw) return '';
  return raw.replace(/<[^>]*>/g, '').trim();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function callAIWithBackoff(
  aiProvider: AIProvider,
  prompt: string,
  schema: any,
  timeoutMs: number,
  maxRetries = 4,
  purpose = 'main',
  generationConfig: Record<string, any> = { maxOutputTokens: QUIZ_MAX_OUTPUT_TOKENS }
): Promise<any> {
  let attempt = 0;
  while (true) {
    try {
      return await aiProvider.generate(prompt, schema, timeoutMs, { purpose, generationConfig });
    } catch (err: any) {
      attempt++;
      const isRetryable =
        err.status === 429 ||
        err.status === 503 ||
        err.code === 'AI_RATE_LIMIT' ||
        err.message?.includes('429') ||
        err.message?.includes('503') ||
        /rate limit/i.test(err.message || '');

      if (isRetryable && attempt <= maxRetries) {
        const waitMs = Math.max(err.retryAfter ? err.retryAfter * 1000 : 0, attempt * 2500);
        console.warn(`[Quiz AI Backoff] ${err.message || 'Transient error'}, retrying in ${waitMs}ms (attempt ${attempt}/${maxRetries})...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
}

/**
 * Concurrency runner capping active promises to limit (max 2 parallel Gemini calls)
 */
async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Quiz structured output schema (P5-Q Item B3)
 * Requires "questions" array FIRST and non-empty.
 */
export const QUIZ_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          options: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            minItems: 4,
            maxItems: 4,
          },
          correct_index: { type: 'INTEGER' },
          explanation: { type: 'STRING' },
          figure_id: { type: 'STRING' },
          source_units: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['question', 'options', 'correct_index', 'explanation', 'source_units'],
      },
      minItems: 1,
    },
    unused_units: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['questions'],
};

/**
 * Builds the primary quiz chunk prompt.
 * "questions" FIRST and required non-empty.
 * One complete JSON example with 3 filled questions.
 */
export function buildQuizPrompt(units: NoteLineUnit[]): string {
  const unitsBlock = units
    .map((u) => `[${u.id}] (lines ${u.line_numbers.join(', ')}): ${u.text}`)
    .join('\n');

  const maxUnused = Math.max(1, Math.floor(units.length * 0.2));

  return `You are an expert exam preparation tutor creating multiple-choice quiz questions from syllabus study notes.

INPUT UNITS:
${unitsBlock}

STRICT GENERATION RULES:
1. You MUST generate a JSON object with the "questions" array FIRST.
2. The "questions" array MUST NOT be empty. Target about 1 question per 3 units (generate between 3 and 14 questions).
3. Every question object MUST have:
   - "question": clear question stem (max 200 characters, no HTML).
   - "options": an array of EXACTLY 4 distinct plausible options (each max 90 characters, taken from the notes' topic).
     * NEVER use "all of the above", "none of the above", or "both A and B".
     * No HTML tags.
   - "correct_index": integer from 0 to 3 pointing to the single correct option.
   - "explanation": concise explanation why the answer is correct based on the notes (max 200 characters).
   - "figure_id": optional string if a relevant illustration fits (e.g. "atom_bohr", "projectile", "logic_gates", "spring_mass", "prism", "carnot_engine"). If none fits, omit or set to null. NEVER invent figures.
   - "source_units": array of unit IDs covered, e.g. ["U1"] or ["U2", "U3"].
4. "unused_units": optional array listing units that genuinely contained no question-worthy content.
   * CAPPED at at most ${maxUnused} units (${Math.min(20, Math.round((maxUnused / units.length) * 100))}% of units sent).
   * Listing unused units NEVER excuses leaving the "questions" array empty.

COMPLETE JSON FORMAT EXAMPLE (with 3 filled questions):
{
  "questions": [
    {
      "question": "What is the SI unit of electric potential difference?",
      "options": ["Volt", "Ampere", "Ohm", "Coulomb"],
      "correct_index": 0,
      "explanation": "Electric potential difference is measured in Volts (V), defined as work done per unit charge.",
      "figure_id": null,
      "source_units": ["U1"]
    },
    {
      "question": "Which physical quantity has the dimensional formula [M L^2 T^-2]?",
      "options": ["Work or Energy", "Force", "Power", "Momentum"],
      "correct_index": 0,
      "explanation": "Work equals force times displacement, which gives dimensions [M L T^-2] * [L] = [M L^2 T^-2].",
      "figure_id": null,
      "source_units": ["U2", "U3"]
    },
    {
      "question": "In Bohr's atomic model, what is quantized for an electron orbiting the nucleus?",
      "options": ["Angular momentum", "Linear velocity", "Magnetic moment", "Kinetic energy"],
      "correct_index": 0,
      "explanation": "Bohr postulated that the orbital angular momentum is an integral multiple of h / (2 * pi).",
      "figure_id": "atom_bohr",
      "source_units": ["U4"]
    }
  ],
  "unused_units": []
}

Generate the JSON response for the given units now:`;
}

/**
 * Builds the sticky "re-ask style" quiz chunk prompt.
 */
export function buildQuizReaskPrompt(units: NoteLineUnit[]): string {
  const unitsBlock = units
    .map((u) => `[${u.id}] (lines ${u.line_numbers.join(', ')}): ${u.text}`)
    .join('\n');

  return `CRITICAL INSTRUCTION - RECOVERY MODE:
Your previous response was rejected because the "questions" array was empty or you only returned unused units.
You MUST output the non-empty "questions" array FIRST.
Convert the provided note units into high-quality multiple-choice questions with 4 distinct options.
Do NOT finish by listing unused units.

INPUT UNITS:
${unitsBlock}

STRICT REQUIREMENTS:
1. "questions" array FIRST and MUST NOT be empty.
2. Every item must have "question" (max 200 chars), "options" (exactly 4 distinct plausible options, max 90 chars each), "correct_index" (0 to 3), "explanation" (max 200 chars), and "source_units".
3. No "all of the above". No HTML tags.
4. "unused_units" array must not exceed 20% of the units sent.

Return ONLY a valid JSON object matching this schema.`;
}

export interface ValidatedQuizResult {
  validQuestions: QuizQuestionItem[];
  rawCount: number;
  rawUnitRefsCount: number;
  validUnitRefsCount: number;
  unusedUnits: string[];
}

/**
 * Validates and sanitizes raw model questions:
 * - strips HTML
 * - enforces caps (question 200, options 90, explanation 200)
 * - requires exactly 4 distinct non-empty options
 * - requires valid correct_index (0..3)
 * - drops invalid figure_ids
 * - drops questions with no valid source_units
 * - shuffles options with seeded shuffle and recomputes correct_index
 * - deduplicates questions
 */
export function validateAndSanitizeQuestions(
  rawJson: any,
  unitMap: Map<string, NoteLineUnit>,
  chunkIndex = 0
): ValidatedQuizResult {
  const rawQuestions = Array.isArray(rawJson?.questions) ? rawJson.questions : [];
  const rawCount = rawQuestions.length;
  let rawUnitRefsCount = 0;
  let validUnitRefsCount = 0;

  const validQuestions: QuizQuestionItem[] = [];
  const seenQuestions = new Set<string>();

  for (let i = 0; i < rawQuestions.length; i++) {
    const item = rawQuestions[i];
    if (!item || typeof item !== 'object') continue;

    // 1. Question stem (with LaTeX repair)
    const rawQ = typeof item.question === 'string' ? item.question : '';
    const cleanQ = repairLatexControlChars(stripHtml(rawQ).slice(0, 200).trim(), false);
    if (!cleanQ) continue;

    // Deduplicate questions
    const normQ = cleanQ.toLowerCase();
    if (seenQuestions.has(normQ)) continue;

    // 2. Options: exactly 4 distinct non-empty options (with LaTeX repair)
    if (!Array.isArray(item.options) || item.options.length !== 4) continue;
    const cleanOptions = item.options.map((opt: any) =>
      repairLatexControlChars(stripHtml(String(opt || '')).slice(0, 90).trim(), false)
    );
    if (cleanOptions.some((opt: string) => !opt)) continue;

    // Check distinct options
    const distinctSet = new Set(cleanOptions.map((o: string) => o.toLowerCase()));
    if (distinctSet.size !== 4) continue;

    // 3. Correct index: 0 to 3
    const rawIdx = typeof item.correct_index === 'number' ? item.correct_index : parseInt(item.correct_index, 10);
    if (isNaN(rawIdx) || rawIdx < 0 || rawIdx > 3) continue;

    // 4. Explanation (with LaTeX repair)
    const rawExpl = typeof item.explanation === 'string' ? item.explanation : '';
    const cleanExpl = repairLatexControlChars(stripHtml(rawExpl).slice(0, 200).trim(), false);

    // 5. Figure ID validation
    let validFig: string | undefined = undefined;
    if (typeof item.figure_id === 'string' && isFigureId(item.figure_id.trim())) {
      validFig = item.figure_id.trim();
    }

    // 6. Source units validation
    const rawUnits = Array.isArray(item.source_units)
      ? item.source_units
      : typeof item.source_units === 'string'
      ? [item.source_units]
      : [];

    rawUnitRefsCount += rawUnits.length;
    const validIndices = parseUnitRef(rawUnits, unitMap.size);
    validUnitRefsCount += validIndices.length;

    if (validIndices.length === 0) {
      // Invalid source units: drop question so its lines stay in server-built or revise list
      continue;
    }

    const parsedValidUnitIds = validIndices.map((idx) => `U${idx}`);
    const parsedOriginalLines: number[] = [];
    for (const uId of parsedValidUnitIds) {
      const u = unitMap.get(uId);
      if (u) {
        parsedOriginalLines.push(...u.line_numbers);
      }
    }

    // 7. Seeded shuffle of options to avoid correct answer position bias (P5-Q Item B3 & Q9)
    const seed = `quiz_q_${chunkIndex}_${i}_${cleanQ.slice(0, 30)}`;
    const shuffled = shuffleOptionsDeterministically(cleanOptions, rawIdx, seed);

    const sortedLines = Array.from(new Set(parsedOriginalLines)).sort((a, b) => a - b);

    seenQuestions.add(normQ);
    validQuestions.push({
      question: cleanQ,
      options: shuffled.options,
      correct_index: shuffled.correct_index,
      explanation: cleanExpl,
      figure_id: validFig,
      source_units: Array.from(new Set(parsedValidUnitIds)),
      source_lines: sortedLines,
      source_line: sortedLines[0] || 0,
      chunk_index: chunkIndex,
    });
  }

  const rawUnused = Array.isArray(rawJson?.unused_units) ? rawJson.unused_units : [];
  const unusedIndices = parseUnitRef(rawUnused, unitMap.size);
  const validUnused = unusedIndices.map((idx) => `U${idx}`);

  return {
    validQuestions,
    rawCount,
    rawUnitRefsCount,
    validUnitRefsCount,
    unusedUnits: validUnused,
  };
}

export interface GenerateQuizOptions {
  runId?: string;
  reserveCalls?: number;
  maxCalls?: number;
  timeoutMs?: number;
}

/**
 * Main quiz generation engine.
 * Full content guarantee, sticky re-ask, rate-limit backoff, server-built fill-in questions, revise list.
 */
export async function generateQuiz(
  rawLines: (ScopeLine | string)[],
  aiProvider: AIProvider,
  options: GenerateQuizOptions = {}
): Promise<QuizData> {
  const startTime = Date.now();
  const runId = options.runId || `run_${Date.now()}`;
  const reserveCalls = options.reserveCalls !== undefined ? options.reserveCalls : 3;
  const maxCalls = options.maxCalls !== undefined ? options.maxCalls : MAX_CALLS_HARD_CAP;
  const timeoutMs = options.timeoutMs || TIMEOUT_CHUNK_MS;

  // 1. Build cohesive line units (P4-I, server-side, 0 AI calls)
  const allUnits = buildNoteLineUnits(rawLines);
  const totalUnits = allUnits.length;

  // Count total original meaningful lines
  const meaningfulLinesSet = new Set<number>();
  for (const u of allUnits) {
    for (const l of u.line_numbers) {
      meaningfulLinesSet.add(l);
    }
  }
  const totalMeaningfulLines = meaningfulLinesSet.size;

  if (totalUnits === 0 || totalMeaningfulLines === 0) {
    return {
      title: 'Quiz',
      questions: [],
      server_questions: [],
      revise_units: [],
      covers_lines: 0,
      total_lines: 0,
      meaningful_total: 0,
      meaningful_covered: 0,
      calls: 0,
      total_gemini_calls: 0,
      total_duration_ms: Date.now() - startTime,
    };
  }

  // 2. Call Plan: ~40 units per chunk (grow to 60), reserve 3 calls, max 15 calls hard cap
  const callPlan = calculateAdaptiveCallPlan(totalUnits, reserveCalls, maxCalls);
  const { chunk_size: chunkSize, chunks_count: chunksCount, is_long_note: isLongNote } = callPlan;

  console.log(`[Quiz] plan units=${totalUnits} chunks=${chunksCount} chunk_size=${chunkSize} reserve=${reserveCalls}`);

  // Split units into chunks
  const chunks: NoteLineUnit[][] = [];
  for (let i = 0; i < totalUnits; i += chunkSize) {
    chunks.push(allUnits.slice(i, i + chunkSize));
  }
  // Cap at chunksCount
  const plannedChunks = chunks.slice(0, chunksCount);

  // Unit lookup map
  const unitMap = new Map<string, NoteLineUnit>();
  for (const u of allUnits) {
    unitMap.set(u.id, u);
  }

  let totalCallsMade = 0;
  let stickyReaskStyle = false;
  let chunksFailed = 0;
  let capHit = false;
  let promptTokensTotal = 0;
  let outputTokensTotal = 0;

  const aiQuestionsAccumulator: QuizQuestionItem[] = [];
  const coveredLinesSet = new Set<number>();
  const coveredUnitRefsSet = new Set<string>();

  // Process a single chunk (with retry / split logic if needed)
  async function processChunk(
    chunkUnits: NoteLineUnit[],
    chunkIdx: number
  ): Promise<QuizQuestionItem[]> {
    if (totalCallsMade >= maxCalls) {
      capHit = true;
      return [];
    }

    const unitsSent = chunkUnits.length;
    let style: 'primary' | 'reask' = stickyReaskStyle ? 'reask' : 'primary';
    let prompt = style === 'reask' ? buildQuizReaskPrompt(chunkUnits) : buildQuizPrompt(chunkUnits);

    let rawQuestionsCount = 0;
    let validQuestionsCount = 0;
    let rawUnitRefsCount = 0;
    let validUnitRefsCount = 0;
    let status: 'ok' | 'empty' | '429' | '503' | 'parse_error' = 'ok';
    let outTokens = 0;

    let res: any = null;
    totalCallsMade++;
    const currentCallIdx = totalCallsMade;

    try {
      res = await callAIWithBackoff(
        aiProvider,
        prompt,
        QUIZ_SCHEMA,
        timeoutMs,
        3,
        `chunk_${chunkIdx}_try1`
      );
    } catch (err: any) {
      if (err.status === 429 || err.code === 'AI_RATE_LIMIT') status = '429';
      else if (err.status === 503) status = '503';
      else status = 'parse_error';

      console.log(
        `[Quiz] chunk=${chunkIdx} style=${style} units_sent=${unitsSent} prompt_tokens=0 out_tokens=0 raw_questions=0 valid_questions=0 raw_unit_refs=0 valid_unit_refs=0 status=${status}`
      );
      chunksFailed++;
      return [];
    }

    // Save dev-only raw response
    const rawText = res?._rawText || JSON.stringify(res || {});
    saveRawQuizResponse(runId, `chunk_${chunkIdx}_try1`, currentCallIdx, rawText);

    const resTokensIn = res?._usage?.tokensIn ?? res?._usage?.prompt_tokens ?? (res as any)?.prompt_tokens ?? 0;
    const resTokensOut = res?._usage?.tokensOut ?? res?._usage?.output_tokens ?? res?._usage?.completionTokens ?? (res as any)?.output_tokens ?? 0;
    promptTokensTotal += resTokensIn;
    outputTokensTotal += resTokensOut;
    outTokens = resTokensOut;
    let chunkPromptTokens = resTokensIn;

    // Validate try 1
    let validated = validateAndSanitizeQuestions(res, unitMap, chunkIdx);
    rawQuestionsCount = validated.rawCount;
    validQuestionsCount = validated.validQuestions.length;
    rawUnitRefsCount = validated.rawUnitRefsCount;
    validUnitRefsCount = validated.validUnitRefsCount;

    // Sticky re-ask rescue if empty or no valid questions
    if (validQuestionsCount === 0 && totalCallsMade < maxCalls) {
      style = 'reask';
      stickyReaskStyle = true;
      prompt = buildQuizReaskPrompt(chunkUnits);
      totalCallsMade++;
      const reaskCallIdx = totalCallsMade;

      try {
        const reaskRes = await callAIWithBackoff(
          aiProvider,
          prompt,
          QUIZ_SCHEMA,
          timeoutMs,
          3,
          `chunk_${chunkIdx}_reask`
        );
        const reaskRaw = reaskRes?._rawText || JSON.stringify(reaskRes || {});
        saveRawQuizResponse(runId, `chunk_${chunkIdx}_reask`, reaskCallIdx, reaskRaw);

        const reTokensIn = reaskRes?._usage?.tokensIn ?? reaskRes?._usage?.prompt_tokens ?? (reaskRes as any)?.prompt_tokens ?? 0;
        const reTokensOut = reaskRes?._usage?.tokensOut ?? reaskRes?._usage?.output_tokens ?? reaskRes?._usage?.completionTokens ?? (reaskRes as any)?.output_tokens ?? 0;
        promptTokensTotal += reTokensIn;
        outputTokensTotal += reTokensOut;
        outTokens = reTokensOut;
        chunkPromptTokens = reTokensIn;

        validated = validateAndSanitizeQuestions(reaskRes, unitMap, chunkIdx);
        rawQuestionsCount = validated.rawCount;
        validQuestionsCount = validated.validQuestions.length;
        rawUnitRefsCount = validated.rawUnitRefsCount;
        validUnitRefsCount = validated.validUnitRefsCount;
        status = validQuestionsCount > 0 ? 'ok' : 'empty';
      } catch (err: any) {
        status = 'parse_error';
      }
    } else {
      status = validQuestionsCount > 0 ? 'ok' : 'empty';
    }

    console.log(
      `[Quiz] chunk=${chunkIdx} style=${style} units_sent=${unitsSent} prompt_tokens=${chunkPromptTokens} out_tokens=${outTokens} raw_questions=${rawQuestionsCount} valid_questions=${validQuestionsCount} raw_unit_refs=${rawUnitRefsCount} valid_unit_refs=${validUnitRefsCount} status=${status}`
    );

    if (validQuestionsCount === 0) {
      chunksFailed++;
      return [];
    }

    return validated.validQuestions;
  }

  // 3. Run chunks with AI_MAX_PARALLEL = 2
  const chunkResults = await runWithConcurrency(plannedChunks, AI_MAX_PARALLEL, (chunk, idx) =>
    processChunk(chunk, idx)
  );

  for (const qs of chunkResults) {
    for (const q of qs) {
      aiQuestionsAccumulator.push(q);
      for (const uId of q.source_units || []) {
        coveredUnitRefsSet.add(uId);
        const u = unitMap.get(uId);
        if (u) {
          for (const lineNo of u.line_numbers) {
            coveredLinesSet.add(lineNo);
          }
        }
      }
    }
  }

  // 4. CONTENT GUARANTEE: Server-built questions for uncovered units (Item B4)
  // Deterministic, 0 AI calls
  const { serverQuestions, reviseUnits } = buildServerQuizQuestionsAndReviseList(allUnits, coveredLinesSet);

  for (const sq of serverQuestions) {
    for (const l of sq.source_lines) {
      coveredLinesSet.add(l);
    }
    for (const uId of sq.source_units) {
      coveredUnitRefsSet.add(uId);
    }
  }

  const organisedLinesCount = Array.from(coveredLinesSet).filter((l) => meaningfulLinesSet.has(l)).length;

  console.log(
    `[Quiz] questions=${aiQuestionsAccumulator.length} server_questions=${serverQuestions.length} organised=${organisedLinesCount}/${totalMeaningfulLines} calls=${totalCallsMade} prompt_tokens=${promptTokensTotal} out_tokens=${outputTokensTotal} chunks_failed=${chunksFailed} cap_hit=${capHit ? 'yes' : 'no'}`
  );

  const longNoteMessage = isLongNote
    ? 'This is a long note. The first part became questions; the rest is under Revise these lines.'
    : undefined;

  return {
    title: 'Quiz',
    questions: aiQuestionsAccumulator,
    server_questions: serverQuestions,
    revise_units: reviseUnits,
    covers_lines: organisedLinesCount,
    total_lines: totalMeaningfulLines,
    meaningful_total: totalMeaningfulLines,
    meaningful_covered: organisedLinesCount,
    calls: totalCallsMade,
    total_gemini_calls: totalCallsMade,
    prompt_tokens: promptTokensTotal,
    output_tokens: outputTokensTotal,
    is_long_note: isLongNote,
    long_note_message: longNoteMessage,
    total_duration_ms: Date.now() - startTime,
  };
}

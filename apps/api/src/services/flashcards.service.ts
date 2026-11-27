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
  buildClozeFlashcard,
  FlashcardItem,
  FlashcardData,
  FlashcardType,
  repairLatexControlChars,
  parseJsonTolerant,
} from '@smaran/shared';
import { AIProvider } from './ai/geminiProvider.js';

/**
 * Saves raw model response to %TEMP%\smaran_raw\flash_<run>_<purpose>_<n>.txt (Dev only, Task P5-F)
 */
export function saveRawFlashcardResponse(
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
    const targetFile = path.join(targetDir, `flash_${cleanRunId}_${cleanPurpose}_${callIdx}.txt`);
    const slice = (raw || '').slice(0, 2000);
    fs.writeFileSync(targetFile, slice, 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export const AI_MAX_PARALLEL = 2;
export const FLASHCARD_MAX_OUTPUT_TOKENS = 8192;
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
  generationConfig: Record<string, any> = { maxOutputTokens: FLASHCARD_MAX_OUTPUT_TOKENS }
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
        console.warn(`[Flashcards AI Backoff] ${err.message || 'Transient error'}, retrying in ${waitMs}ms (attempt ${attempt}/${maxRetries})...`);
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
 * Flashcards structured output schema (P5-F Item A2)
 * Requires "cards" array FIRST and non-empty.
 */
export const FLASHCARDS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            enum: ['definition', 'formula', 'concept', 'example'],
          },
          front: { type: 'STRING' },
          back: { type: 'STRING' },
          explanation: { type: 'STRING' },
          formula: { type: 'STRING' },
          figure_id: { type: 'STRING' },
          source_units: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['front', 'back', 'type', 'source_units'],
      },
    },
    unused_units: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['cards'],
};

export function buildFlashcardsPrompt(
  units: NoteLineUnit[],
  noteTitle: string,
  isMultiChunk = false,
  chunkIndex = 0,
  totalChunks = 1
): string {
  const lineBlocks = units.map((u) => `${u.id}: ${u.text}`).join('\n');
  const maxUnused = Math.floor(units.length * 0.2);

  const chunkHeader = isMultiChunk
    ? `NOTE: You are processing Chunk ${chunkIndex + 1} of ${totalChunks} for topic "${noteTitle}". Focus on the provided units.`
    : `Topic: "${noteTitle}".`;

  return `You are creating revision flashcards from student study notes.
${chunkHeader}

IMPORTANT RULES:
1. OUTPUT STRUCTURE: The JSON root MUST have "cards" array FIRST and it MUST be non-empty.
2. EVERY CARD must have:
   - "type": "definition" | "formula" | "concept" | "example"
   - "front": Question, prompt, or term (max 160 characters). Direct, testable.
   - "back": Clear, accurate answer (max 300 characters).
   - "explanation": Optional extra context or intuition (max 200 characters).
   - "formula": Optional LaTeX equation string (e.g. "T = 2\\pi\\sqrt{\\frac{l}{g}}"). Typeset on the back.
   - "figure_id": Optional illustration ID if directly relevant (e.g. "atom", "pendulum", "circuit", "cell"). Do not invent IDs.
   - "source_units": Array of exact unit IDs cited (e.g. ["U1", "U2"]). Every card MUST cite at least one source unit.
3. OCR FRAGMENTS & FIDELITY: Notes may contain OCR typos or broken lines. Synthesize clean, accurate flashcards only from facts in the text.
4. UNUSED UNITS: If any units cannot be turned into a good card, list them in "unused_units". Optional, capped at at most 20% of units sent (max ${maxUnused} units). Do NOT finish by dumping all units into unused_units.
5. NO HTML: Output plain text only.

COMPLETE JSON EXAMPLE:
{
  "cards": [
    {
      "type": "definition",
      "front": "What is Dimensional Homogeneity?",
      "back": "Physical equations are valid only if dimensions of all terms on both sides are identical.",
      "explanation": "If A + B = C, then [A] = [B] = [C].",
      "source_units": ["U1", "U2"]
    },
    {
      "type": "formula",
      "front": "What is the time period formula of a simple pendulum?",
      "back": "T = 2 * pi * sqrt(l / g)",
      "formula": "T = 2\\pi\\sqrt{\\frac{l}{g}}",
      "source_units": ["U5"]
    },
    {
      "type": "concept",
      "front": "Why are trailing zeros without a decimal point not significant?",
      "back": "They only indicate scale or place value, not measurement precision.",
      "source_units": ["U8"]
    }
  ],
  "unused_units": []
}

NOTE UNITS TO CONVERT TO FLASHCARDS:
${lineBlocks}
`;
}

export function buildFlashcardsReaskPrompt(units: NoteLineUnit[], noteTitle: string): string {
  const lineBlocks = units.map((u) => `${u.id}: ${u.text}`).join('\n');
  return `You are creating revision flashcards from note units.
Topic: "${noteTitle}".

STRICT INSTRUCTION:
Generate at least 2 to 5 high-quality flashcards immediately from the note units below.
Do NOT return an empty "cards" array. "cards" MUST be non-empty.

EVERY CARD MUST HAVE:
- "type": "definition" | "formula" | "concept" | "example"
- "front": Prompt / Question (max 160 chars)
- "back": Answer (max 300 chars)
- "source_units": Array of cited unit IDs (e.g. ["U1"])
Optional: "explanation", "formula", "figure_id".

NOTE UNITS:
${lineBlocks}
`;
}

export interface ValidatedFlashcardsResult {
  validCards: FlashcardItem[];
  rawUnitRefsCount: number;
  validUnitRefsCount: number;
}

export function validateAndSanitizeCards(
  rawCards: any[],
  scopeLines: ScopeLine[],
  units: NoteLineUnit[]
): ValidatedFlashcardsResult {
  const validCards: FlashcardItem[] = [];
  let rawUnitRefsCount = 0;
  let validUnitRefsCount = 0;

  if (!Array.isArray(rawCards)) {
    return { validCards: [], rawUnitRefsCount: 0, validUnitRefsCount: 0 };
  }

  const seenCards = new Set<string>();

  for (const c of rawCards) {
    if (!c || typeof c !== 'object') continue;

    const rawFront = typeof c.front === 'string' ? stripHtml(c.front) : '';
    const rawBack = typeof c.back === 'string' ? stripHtml(c.back) : '';
    if (!rawFront || !rawBack) continue;

    // Length caps and LaTeX repair
    const front = repairLatexControlChars(rawFront.slice(0, 160).trim(), false);
    const back = repairLatexControlChars(rawBack.slice(0, 300).trim(), false);
    if (!front || !back) continue;

    // Duplicate detection
    const cardKey = `${front.toLowerCase()}:::${back.toLowerCase()}`;
    if (seenCards.has(cardKey)) continue;
    seenCards.add(cardKey);

    // Type validation
    const allowedTypes: FlashcardType[] = ['definition', 'formula', 'concept', 'example'];
    const type: FlashcardType = allowedTypes.includes(c.type) ? c.type : 'concept';

    // Optional fields with LaTeX repair
    const explanation = typeof c.explanation === 'string' && c.explanation.trim()
      ? repairLatexControlChars(stripHtml(c.explanation).slice(0, 200).trim(), false)
      : undefined;

    const formula = typeof c.formula === 'string' && c.formula.trim()
      ? repairLatexControlChars(stripHtml(c.formula).trim(), true)
      : undefined;

    const figure_id = typeof c.figure_id === 'string' && isFigureId(c.figure_id)
      ? c.figure_id
      : undefined;

    // Unit reference validation
    const rawRefs = c.source_units || c.source_lines || [];
    const refArr = Array.isArray(rawRefs) ? rawRefs : [rawRefs];
    rawUnitRefsCount += refArr.length;

    const validIndices = parseUnitRef(refArr, units.length);
    validUnitRefsCount += validIndices.length;

    // Cards without valid source units are dropped (their lines stay in remainder)
    if (validIndices.length === 0) {
      continue;
    }

    const sourceUnits = validIndices.map((idx) => `U${idx}`);
    const lineNumbers = mapUnitIdsToLineNumbers(validIndices, units);

    validCards.push({
      type,
      front,
      back,
      explanation: explanation || undefined,
      formula: formula || undefined,
      figure_id: figure_id || undefined,
      source_units: sourceUnits,
      source_lines: lineNumbers,
      source_line: lineNumbers[0],
      is_remainder: false,
    });
  }

  return {
    validCards,
    rawUnitRefsCount,
    validUnitRefsCount,
  };
}

export function buildRemainderCards(uncoveredUnits: NoteLineUnit[]): FlashcardItem[] {
  const remainderCards: FlashcardItem[] = [];

  for (const u of uncoveredUnits) {
    const cloze = buildClozeFlashcard(u.text);
    remainderCards.push({
      type: 'concept',
      front: cloze.front,
      back: cloze.back, // full verbatim unit text
      source_units: [u.id],
      source_lines: u.line_numbers,
      source_line: u.line_numbers[0],
      is_remainder: true,
      tag: 'From your notes',
    });
  }

  return remainderCards;
}

export interface FlashcardsGenerationResult {
  data: FlashcardData;
  status: 'draft' | 'partial' | 'failed';
  message?: string;
  covers_lines: number;
  total_lines: number;
  prompt_tokens?: number;
  output_tokens?: number;
  calls_used: number;
}

export interface GenerateFlashcardsOptions {
  runId?: string;
  testSimulateChunkFail?: boolean;
}

/**
 * Main flashcards generator with adaptive call plan,cards-first schema,
 * sticky re-ask style, Cloze remainder guarantee and never-fail fallback.
 */
export async function generateFlashcards(
  scopeLines: ScopeLine[],
  noteTitle: string,
  aiProvider: AIProvider,
  options?: GenerateFlashcardsOptions
): Promise<FlashcardsGenerationResult> {
  const startTime = Date.now();
  let geminiCallsCount = 0;
  let promptTokensTotal = 0;
  let outputTokensTotal = 0;

  const meaningfulScope = scopeLines.filter((l) => isMeaningfulLine(l.text));
  const meaningfulTotal = meaningfulScope.length;

  if (meaningfulTotal === 0) {
    return {
      data: {
        title: noteTitle,
        cards: [],
        remainder_cards: [],
        meaningful_total: 0,
        meaningful_covered: 0,
        total_gemini_calls: 0,
        total_duration_ms: Date.now() - startTime,
      },
      status: 'failed',
      message: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
      covers_lines: 0,
      total_lines: 0,
      calls_used: 0,
    };
  }

  // Build NoteLineUnits and calculate adaptive call plan
  const units = buildNoteLineUnits(scopeLines);
  const plan = calculateAdaptiveCallPlan(units.length, 3, MAX_CALLS_HARD_CAP);

  let isLongNote = plan.isLongNote;
  let longNoteMessage = isLongNote
    ? 'This is a long note. The first part became flashcards; the rest is under From your notes.'
    : undefined;

  console.log(`[Flashcards] plan units=${plan.nUnits} chunks=${plan.chunksToProcess} chunk_size=${plan.chunkSize} reserve=3`);

  // Build unit chunks
  const chunks: NoteLineUnit[][] = [];
  for (let i = 0; i < plan.chunksToProcess; i++) {
    const start = i * plan.chunkSize;
    const end = Math.min(units.length, start + plan.chunkSize);
    chunks.push(units.slice(start, end));
  }

  const runId = options?.runId || `flash_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let stickyStyle: 'primary' | 'reask' = 'primary';
  const failedChunkIndices: number[] = [];
  const allValidAiCards: FlashcardItem[] = [];

  async function executeChunkCall(
    chunkUnits: NoteLineUnit[],
    cIdx: number,
    totalChunks: number,
    style: 'primary' | 'reask' = stickyStyle
  ): Promise<{ failed: boolean; cards: FlashcardItem[]; rescued?: boolean; style: 'primary' | 'reask' }> {
    if (geminiCallsCount >= MAX_CALLS_HARD_CAP) {
      return { failed: true, cards: [], style };
    }
    if (options?.testSimulateChunkFail && cIdx === 1) {
      return { failed: true, cards: [], style };
    }

    geminiCallsCount++;
    let outTokens = 0;
    let currentStyle = style;

    try {
      const prompt =
        currentStyle === 'reask'
          ? buildFlashcardsReaskPrompt(chunkUnits, noteTitle)
          : buildFlashcardsPrompt(chunkUnits, noteTitle, totalChunks > 1, cIdx, totalChunks);
      const purpose = currentStyle === 'reask' ? 'flashcards_reask' : 'flashcards';

      let res = await callAIWithBackoff(aiProvider, prompt, FLASHCARDS_SCHEMA, TIMEOUT_CHUNK_MS, 4, purpose);

      const resTokensIn = (res as any)?._usage?.tokensIn ?? (res as any)?.prompt_tokens ?? 0;
      const resTokensOut = (res as any)?._usage?.tokensOut ?? (res as any)?.output_tokens ?? 0;
      promptTokensTotal += resTokensIn;
      outputTokensTotal += resTokensOut;
      outTokens = resTokensOut;

      const rawText = (res as any)?._rawText || JSON.stringify(res);
      saveRawFlashcardResponse(runId, currentStyle === 'reask' ? 'reask' : 'chunk', cIdx + 1, rawText);

      let rawCards: any[] = [];
      if (Array.isArray(res?.cards)) {
        rawCards = res.cards;
      } else if (Array.isArray(res?.items)) {
        rawCards = res.items;
      }

      let sanitized = validateAndSanitizeCards(rawCards, scopeLines, units);
      let validCardsCount = sanitized.validCards.length;
      let status: 'ok' | 'empty' | '429' | '503' | 'parse_error' = validCardsCount > 0 ? 'ok' : 'empty';

      console.log(
        `[Flashcards] chunk=${cIdx + 1} style=${currentStyle} units_sent=${chunkUnits.length} prompt_tokens=${resTokensIn} out_tokens=${outTokens} raw_cards=${rawCards.length} valid_cards=${validCardsCount} raw_unit_refs=${sanitized.rawUnitRefsCount} valid_unit_refs=${sanitized.validUnitRefsCount} status=${status}`
      );

      let rescued = false;
      // Re-ask logic: if primary call returned empty and under cap, trigger re-ask style
      if (validCardsCount === 0 && currentStyle === 'primary' && geminiCallsCount < MAX_CALLS_HARD_CAP) {
        geminiCallsCount++;
        currentStyle = 'reask';
        try {
          const reaskPrompt = buildFlashcardsReaskPrompt(chunkUnits, noteTitle);
          const reaskRes = await callAIWithBackoff(aiProvider, reaskPrompt, FLASHCARDS_SCHEMA, TIMEOUT_CHUNK_MS, 3, 'flashcards_reask');
          const reIn = (reaskRes as any)?._usage?.tokensIn ?? (reaskRes as any)?.prompt_tokens ?? 0;
          const reOut = (reaskRes as any)?._usage?.tokensOut ?? (reaskRes as any)?.output_tokens ?? 0;
          promptTokensTotal += reIn;
          outputTokensTotal += reOut;
          outTokens = reOut;

          const reaskRawText = (reaskRes as any)?._rawText || JSON.stringify(reaskRes);
          saveRawFlashcardResponse(runId, 'reask', cIdx + 1, reaskRawText);

          let reaskRawCards: any[] = [];
          if (Array.isArray(reaskRes?.cards)) {
            reaskRawCards = reaskRes.cards;
          } else if (Array.isArray(reaskRes?.items)) {
            reaskRawCards = reaskRes.items;
          }

          const reSanitized = validateAndSanitizeCards(reaskRawCards, scopeLines, units);
          const reValidCount = reSanitized.validCards.length;
          const reStatus: 'ok' | 'empty' = reValidCount > 0 ? 'ok' : 'empty';

          console.log(
            `[Flashcards] chunk=${cIdx + 1} style=reask units_sent=${chunkUnits.length} prompt_tokens=${reIn} out_tokens=${outTokens} raw_cards=${reaskRawCards.length} valid_cards=${reValidCount} raw_unit_refs=${reSanitized.rawUnitRefsCount} valid_unit_refs=${reSanitized.validUnitRefsCount} status=${reStatus}`
          );

          if (reValidCount > 0) {
            sanitized = reSanitized;
            rescued = true;
          }
        } catch (reErr: any) {
          console.warn(`[Flashcards] Chunk ${cIdx + 1} re-ask failed:`, reErr.message);
        }
      }

      return { failed: false, cards: sanitized.validCards, rescued, style: currentStyle };
    } catch (err: any) {
      if (isTruncatedError(err) && chunkUnits.length > 1) {
        console.log(`[Flashcards] Chunk ${cIdx + 1} output truncated. Splitting chunk in half and retrying once per half...`);
        const mid = Math.ceil(chunkUnits.length / 2);
        const half1 = chunkUnits.slice(0, mid);
        const half2 = chunkUnits.slice(mid);
        const splitCards: FlashcardItem[] = [];

        if (geminiCallsCount < MAX_CALLS_HARD_CAP) {
          geminiCallsCount++;
          try {
            const p1 = buildFlashcardsPrompt(half1, noteTitle, true, cIdx, totalChunks + 1);
            const r1 = await callAIWithBackoff(aiProvider, p1, FLASHCARDS_SCHEMA, TIMEOUT_CHUNK_MS, 4, 'flashcards_split1');
            const tIn1 = (r1 as any)?._usage?.tokensIn ?? (r1 as any)?.prompt_tokens ?? 0;
            const tOut1 = (r1 as any)?._usage?.tokensOut ?? (r1 as any)?.output_tokens ?? 0;
            promptTokensTotal += tIn1;
            outputTokensTotal += tOut1;
            const san1 = validateAndSanitizeCards(r1?.cards || r1?.items || [], scopeLines, units);
            splitCards.push(...san1.validCards);
          } catch (e1: any) {
            console.error(`[Flashcards] Chunk ${cIdx + 1} split 1 failed:`, e1.message);
          }
        }

        if (geminiCallsCount < MAX_CALLS_HARD_CAP) {
          geminiCallsCount++;
          try {
            const p2 = buildFlashcardsPrompt(half2, noteTitle, true, cIdx, totalChunks + 1);
            const r2 = await callAIWithBackoff(aiProvider, p2, FLASHCARDS_SCHEMA, TIMEOUT_CHUNK_MS, 4, 'flashcards_split2');
            const tIn2 = (r2 as any)?._usage?.tokensIn ?? (r2 as any)?.prompt_tokens ?? 0;
            const tOut2 = (r2 as any)?._usage?.tokensOut ?? (r2 as any)?.output_tokens ?? 0;
            promptTokensTotal += tIn2;
            outputTokensTotal += tOut2;
            const san2 = validateAndSanitizeCards(r2?.cards || r2?.items || [], scopeLines, units);
            splitCards.push(...san2.validCards);
          } catch (e2: any) {
            console.error(`[Flashcards] Chunk ${cIdx + 1} split 2 failed:`, e2.message);
          }
        }

        return { failed: splitCards.length === 0, cards: splitCards, style: currentStyle };
      }

      let errStatus: '429' | '503' | 'parse_error' | 'empty' = 'empty';
      if (err.status === 429 || err.code === 'AI_RATE_LIMIT') errStatus = '429';
      else if (err.status === 503 || err.code === 'AI_SERVICE_UNAVAILABLE') errStatus = '503';
      else if (err.code === 'INVALID_AI_OUTPUT') errStatus = 'parse_error';

      console.log(
        `[Flashcards] chunk=${cIdx + 1} style=${currentStyle} units_sent=${chunkUnits.length} prompt_tokens=0 out_tokens=0 raw_cards=0 valid_cards=0 raw_unit_refs=0 valid_unit_refs=0 status=${errStatus}`
      );

      if (err.rawText) {
        saveRawFlashcardResponse(runId, currentStyle === 'reask' ? 'reask' : 'chunk', cIdx + 1, err.rawText);
      }
      return { failed: true, cards: [], style: currentStyle };
    }
  }

  // Execution: Chunk 0 sequentially first to determine sticky style, then remaining chunks concurrently
  if (chunks.length === 1) {
    const res = await executeChunkCall(chunks[0], 0, 1, stickyStyle);
    if (res.failed) {
      failedChunkIndices.push(0);
    } else {
      allValidAiCards.push(...res.cards);
    }
  } else if (chunks.length > 1) {
    const firstRes = await executeChunkCall(chunks[0], 0, chunks.length, stickyStyle);
    if (firstRes.rescued) {
      stickyStyle = 'reask';
    }
    if (firstRes.failed) {
      failedChunkIndices.push(0);
    } else {
      allValidAiCards.push(...firstRes.cards);
    }

    const remainingChunks = chunks.slice(1);
    const remainingResults = await runWithConcurrency(
      remainingChunks,
      AI_MAX_PARALLEL,
      async (chunkUnits, relativeIdx) => {
        const cIdx = relativeIdx + 1;
        return await executeChunkCall(chunkUnits, cIdx, chunks.length, stickyStyle);
      }
    );

    for (let i = 0; i < remainingResults.length; i++) {
      const r = remainingResults[i];
      if (r.failed) {
        failedChunkIndices.push(i + 1);
      } else {
        allValidAiCards.push(...r.cards);
      }
    }
  }

  // Content guarantee: determine covered original lines from all valid AI cards
  const coveredLinesSet = new Set<number>();
  for (const c of allValidAiCards) {
    for (const l of c.source_lines || []) {
      coveredLinesSet.add(l);
    }
  }

  // Calculate uncovered units
  const uncoveredUnits = units.filter((u) => !u.line_numbers.some((l) => coveredLinesSet.has(l)));
  const remainderCards = buildRemainderCards(uncoveredUnits);

  const coveredCount = Array.from(coveredLinesSet).filter((n) =>
    scopeLines.some((l) => (((l as any).line_number ?? l.n ?? (l as any).line_no) === n) && isMeaningfulLine(l.text))
  ).length;

  const capHit = geminiCallsCount >= MAX_CALLS_HARD_CAP ? 'yes' : 'no';
  console.log(
    `[Flashcards] cards=${allValidAiCards.length} remainder_cards=${remainderCards.length} organised=${coveredCount}/${meaningfulTotal} calls=${geminiCallsCount} prompt_tokens=${promptTokensTotal} out_tokens=${outputTokensTotal} chunks_failed=${failedChunkIndices.length} cap_hit=${capHit}`
  );

  const hasAnyCard = allValidAiCards.length > 0;
  const hasContent = hasAnyCard || remainderCards.length > 0;

  const status: 'draft' | 'partial' | 'failed' = hasContent
    ? (failedChunkIndices.length > 0 ? 'partial' : 'draft')
    : 'failed';

  const message = status === 'partial'
    ? 'Made partial flashcards from some notes. Check the failed parts, then retry.'
    : undefined;

  const data: FlashcardData = {
    title: noteTitle,
    cards: allValidAiCards,
    remainder_cards: remainderCards,
    meaningful_total: meaningfulTotal,
    meaningful_covered: coveredCount,
    total_gemini_calls: geminiCallsCount,
    total_duration_ms: Date.now() - startTime,
    is_long_note: isLongNote || undefined,
    long_note_message: longNoteMessage,
    partial_reason: message,
  };

  return {
    data,
    status,
    message,
    covers_lines: coveredCount,
    total_lines: meaningfulTotal,
    prompt_tokens: promptTokensTotal,
    output_tokens: outputTokensTotal,
    calls_used: geminiCallsCount,
  };
}

import {
  ScopeLine,
  FormulaSheetData,
  FormulaGroup,
  FormulaItem,
  FormulaVariable,
  UncoveredLine,
  RemainderLine,
  calculateFormulaCoverage,
  isFormulaLine,
  formatSourceRange,
  isFigureId,
  FIGURE_IDS,
  repairLatexControlChars,
} from '@smaran/shared';
import { AIProvider } from './ai/geminiProvider.js';

export const AI_MAX_PARALLEL = 2;
export const CHUNK_MAX_OUTPUT_TOKENS = 8192;
const CHUNK_SIZE = 80;
const TIMEOUT_CHUNK_MS = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
const TIMEOUT_MERGE_MS = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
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

function getLineNumber(l: ScopeLine): number {
  return (l as any).n ?? (l as any).line_no ?? (l as any).line_number ?? 1;
}

export function stripHtml(str: string): string {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
}

export interface FormulaSheetGenerationResult {
  data: FormulaSheetData;
  status: 'draft' | 'partial' | 'failed';
  message?: string;
  covers_lines: number;
  total_lines: number;
  prompt_tokens?: number;
  output_tokens?: number;
  calls_used?: number;
}

export interface GenerateFormulaSheetOptions {
  testSimulateChunkFail?: boolean;
  retryGroups?: string[];
  existingData?: FormulaSheetData;
}

/**
 * Concurrency limiter that caps active promises to `limit` (max 2 parallel Gemini calls).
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Helper to call AI with retry and exponential backoff on 429/503.
 */
async function callAIWithBackoff(
  aiProvider: AIProvider,
  prompt: string,
  schema: any,
  timeoutMs: number,
  maxRetries = 4,
  purpose = 'main',
  generationConfig: Record<string, any> = { maxOutputTokens: CHUNK_MAX_OUTPUT_TOKENS }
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
        console.warn(`[FormulaSheet AI Backoff] ${err.message || 'Transient error'}, retrying in ${waitMs}ms (attempt ${attempt}/${maxRetries})...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
}

/**
 * JSON Schema for Formula Sheet Generation
 */
export const FORMULA_SHEET_SCHEMA = {
  type: 'OBJECT',
  properties: {
    groups: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          heading: { type: 'STRING' },
          figure_id: { type: 'STRING' },
          formulas: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                latex: { type: 'STRING' },
                name: { type: 'STRING' },
                meaning: { type: 'STRING' },
                variables: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      symbol: { type: 'STRING' },
                      meaning: { type: 'STRING' },
                      unit: { type: 'STRING' },
                    },
                    required: ['symbol', 'meaning'],
                  },
                },
                when_to_use: { type: 'STRING' },
                source_lines: {
                  type: 'ARRAY',
                  items: { type: 'INTEGER' },
                },
              },
              required: ['latex', 'name', 'meaning', 'source_lines'],
            },
          },
        },
        required: ['heading', 'formulas'],
      },
    },
  },
  required: ['groups'],
};

/**
 * Builds prompt for a chunk of lines
 */
function buildChunkPrompt(lines: ScopeLine[], title: string, isChunk = false, chunkIdx = 0, totalChunks = 1): string {
  const lineBlocks = lines
    .map((l) => `L${getLineNumber(l)}: ${l.text}`)
    .join('\n');

  return `You are Smaran's Formula Sheet Engine extracting mathematical and scientific formulas for: "${title}".
${isChunk ? `Chunk ${chunkIdx + 1} of ${totalChunks}` : 'Full Note Scope'}

Note lines:
${lineBlocks}

CRITICAL RULES:
1. Place every formula line exactly once as one formula item. Never skip a line. Keep chunks at 80 formula lines or fewer. Formulas MUST come from the student's notes only. NEVER invent or extrapolate a formula not present in these notes! Copy symbols exactly as written in the note line; never substitute or correct them.
2. If these note lines contain NO formulas, equations, or mathematical relationships, return an empty "groups" array: { "groups": [] }.
3. Groups follow the note's own headings (3 to 12 groups across the notes). When a group clearly matches one of the known illustration figure IDs, set "figure_id" to that ID, otherwise omit figure_id.
   Allowed figure IDs:
   - Physics: projectile, inclined_plane, pulley, spring_mass, wave_transverse, standing_wave, circuit_series, circuit_parallel, field_lines_positive, field_lines_negative, parallel_plates, magnetic_loop, convex_lens, concave_mirror, prism_refraction.
   - Maths: graph_linear, graph_parabola, graph_sine, right_triangle, circle_chord, number_line.
   - Chemistry/Biology: atom_bohr, molecule_water, test_tube, cell_simple, dna_helix.
4. For each formula:
   - "latex": LaTeX source equation WITHOUT dollar signs (e.g. "F = m a", "E = m c^2", "\\Delta U = Q - W", max 160 chars).
   - "name": Concise name of the formula/law/relation (e.g. "Newton's Second Law", max 60 chars).
   - "meaning": Physical meaning or what the formula expresses in 1 concise sentence (max 160 chars).
   - "variables": Array of symbols with meaning and optional unit (up to 8 items, e.g. [{"symbol": "F", "meaning": "force", "unit": "N"}]).
   - "when_to_use": Optional condition or scenario when to use (e.g. "Constant acceleration in 1D", max 120 chars).
   - "source_lines": Array of exact integer line numbers from the notes where this formula appears (e.g. [3, 4]). Cite only provided line numbers!
5. Return JSON matching the schema with "groups".`;
}

/**
 * Builds prompt to merge formula groups from multiple chunks
 */
function buildMergePrompt(rawGroups: FormulaGroup[], title: string): string {
  return `You are Smaran's Formula Sheet Engine merging formula groups from multiple chunks for: "${title}".

Raw groups:
${JSON.stringify(rawGroups, null, 2)}

INSTRUCTIONS:
1. Organize formulas into logical groups following the note's headings (3 to 12 groups total). Preserve or attach appropriate "figure_id" if a group clearly matches one of the known figures.
2. Deduplicate identical formulas while preserving all valid "source_lines".
3. Keep field limits: latex <= 160 chars, name <= 60 chars, meaning <= 160 chars, variables <= 8 items.
4. Ensure formulas are accurate to the student notes without inventing new ones. Copy symbols exactly as written in the note line; never substitute or correct them.
5. Return JSON with merged "groups".`;
}

/**
 * Builds prompt for gap-fill on uncovered formula lines
 */
function buildGapFillPrompt(uncoveredFormulaLines: ScopeLine[], title: string, round: number): string {
  const lineBlocks = uncoveredFormulaLines
    .map((l) => `L${getLineNumber(l)}: ${l.text}`)
    .join('\n');

  return `You are Smaran's Formula Sheet Engine performing GAP-FILL pass (Round ${round}) to achieve full formula coverage for: "${title}".

The following formula lines from the notes were NOT yet included in any formula:
${lineBlocks}

INSTRUCTIONS:
1. Extract the specific formulas present in these uncovered lines into appropriate groups.
2. Formulas MUST come from these lines only. Do NOT invent any formula. Copy symbols exactly as written in the note line; never substitute or correct them.
3. Provide latex, name, meaning, variables, and cite exact integer source_lines from the lines above.
4. Return JSON with "groups".`;
}

/**
 * Normalizes a LaTeX formula string for deduplication comparison.
 */
function normalizeLatexKey(raw: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^\$+/, '')
    .replace(/\$+$/, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

/**
 * Validates and sanitizes formula groups against real note scope lines.
 * Server validation:
 * - drop any formula with no valid source_lines (lines must exist in the ticked notes)
 * - strip HTML
 * - drop oversize fields: latex <= 160, name <= 60, meaning <= 160, when_to_use <= 120
 * - cap variables at 8 (symbol <= 20, meaning <= 80, unit <= 30)
 * - dedupe identical latex after merge
 */
export function validateAndSanitizeGroups(
  rawGroups: any[],
  lineMap: Map<number, ScopeLine>,
  options: { dedupeAcrossGroups?: boolean } = { dedupeAcrossGroups: true }
): {
  validGroups: FormulaGroup[];
  citedLineNumbers: Set<number>;
  droppedFormulaCount: number;
  dedupedFormulaCount: number;
} {
  const validGroups: FormulaGroup[] = [];
  const citedLineNumbers = new Set<number>();
  let droppedFormulaCount = 0;
  let dedupedFormulaCount = 0;
  const seenLatexKeys = new Set<string>();

  if (!Array.isArray(rawGroups)) {
    return { validGroups, citedLineNumbers, droppedFormulaCount, dedupedFormulaCount };
  }

  for (const rawGrp of rawGroups) {
    if (!rawGrp || typeof rawGrp !== 'object') continue;
    const rawHeading = stripHtml(String(rawGrp.heading || 'Key Formulas'));
    const heading = rawHeading.slice(0, 80) || 'Key Formulas';

    let figureId: string | undefined = undefined;
    if (rawGrp.figure_id && typeof rawGrp.figure_id === 'string' && isFigureId(rawGrp.figure_id.trim())) {
      figureId = rawGrp.figure_id.trim();
    }

    const validFormulas: FormulaItem[] = [];

    if (Array.isArray(rawGrp.formulas)) {
      for (const f of rawGrp.formulas) {
        if (!f || typeof f !== 'object') {
          droppedFormulaCount++;
          continue;
        }

        // Validate source_lines
        let rawSourceLines: any[] = [];
        if (Array.isArray(f.source_lines)) {
          rawSourceLines = f.source_lines;
        } else if (f.source_line) {
          rawSourceLines = [f.source_line];
        }

        const validLines = rawSourceLines
          .map((n) => (typeof n === 'string' ? parseInt(n.replace(/\D/g, ''), 10) : Number(n)))
          .filter((n) => Number.isInteger(n) && lineMap.has(n));

        if (validLines.length === 0) {
          // Drop formula with no valid source lines
          droppedFormulaCount++;
          continue;
        }

        // Clean & strip HTML from latex with LaTeX repair
        let rawLatex = repairLatexControlChars(
          stripHtml(String(f.latex || '')).replace(/^\$+/, '').replace(/\$+$/, '').trim(),
          true
        );
        if (!rawLatex) {
          droppedFormulaCount++;
          continue;
        }
        // Cap latex at 160 chars
        if (rawLatex.length > 160) {
          rawLatex = rawLatex.slice(0, 160).trim();
        }

        // Deduplicate identical latex if requested
        if (options.dedupeAcrossGroups) {
          const latexKey = normalizeLatexKey(rawLatex);
          if (seenLatexKeys.has(latexKey)) {
            dedupedFormulaCount++;
            // Still register its cited lines
            validLines.forEach((n) => citedLineNumbers.add(n));
            continue;
          }
          seenLatexKeys.add(latexKey);
        }

        // Sort and deduplicate valid line numbers
        const uniqueLines = Array.from(new Set(validLines)).sort((a, b) => a - b);
        uniqueLines.forEach((n) => citedLineNumbers.add(n));

        // Clean & cap name, meaning, when_to_use (with LaTeX repair)
        const name = repairLatexControlChars(stripHtml(String(f.name || 'Formula')).slice(0, 60).trim() || 'Formula', false);
        const meaning = repairLatexControlChars(stripHtml(String(f.meaning || '')).slice(0, 160).trim(), false);
        const whenToUse = f.when_to_use ? repairLatexControlChars(stripHtml(String(f.when_to_use)).slice(0, 120).trim(), false) : undefined;

        // Variables: cap at 8, strip HTML (with LaTeX repair)
        const variables: FormulaVariable[] = [];
        if (Array.isArray(f.variables)) {
          for (const v of f.variables.slice(0, 8)) {
            if (!v || typeof v !== 'object') continue;
            const sym = repairLatexControlChars(stripHtml(String(v.symbol || '')).slice(0, 20).trim(), false);
            const mean = repairLatexControlChars(stripHtml(String(v.meaning || '')).slice(0, 80).trim(), false);
            const unit = v.unit ? repairLatexControlChars(stripHtml(String(v.unit)).slice(0, 30).trim(), false) : undefined;
            if (sym && mean) {
              variables.push({ symbol: sym, meaning: mean, unit });
            }
          }
        }

        const firstLineObj = lineMap.get(uniqueLines[0]);

        validFormulas.push({
          latex: rawLatex,
          name,
          meaning,
          variables,
          when_to_use: whenToUse,
          source_lines: uniqueLines,
          source_line: formatSourceRange(uniqueLines),
          note_id: firstLineObj?.note_id || null,
          line_in_note: firstLineObj?.line_in_note !== undefined ? firstLineObj.line_in_note : uniqueLines[0],
          note_label: firstLineObj?.note_label || null,
        });
      }
    }

    const MAX_FORMULAS_PER_GROUP = 8;
    if (validFormulas.length > MAX_FORMULAS_PER_GROUP) {
      for (let i = 0; i < validFormulas.length; i += MAX_FORMULAS_PER_GROUP) {
        const chunkFormulas = validFormulas.slice(i, i + MAX_FORMULAS_PER_GROUP);
        const chunkHeading = i === 0 ? heading : `${heading} (contd.)`;
        validGroups.push({
          heading: chunkHeading,
          formulas: chunkFormulas,
          figure_id: i === 0 ? figureId : undefined,
        });
      }
    } else if (validFormulas.length > 0) {
      validGroups.push({
        heading,
        formulas: validFormulas,
        figure_id: figureId,
      });
    }
  }

  return { validGroups, citedLineNumbers, droppedFormulaCount, dedupedFormulaCount };
}

/**
 * Main generator for Formula Sheet with chunking, merge, and 2-round gap-fill.
 */
export async function generateFormulaSheet(
  allScopeLines: ScopeLine[],
  title: string,
  aiProvider: AIProvider,
  options: GenerateFormulaSheetOptions = {}
): Promise<FormulaSheetGenerationResult> {
  const startTime = Date.now();
  let callsUsed = 0;
  let promptTokensTotal = 0;
  let outputTokensTotal = 0;

  // 1. Build line map
  const lineMap = new Map<number, ScopeLine>();
  for (const l of allScopeLines) {
    const num = getLineNumber(l);
    lineMap.set(num, l);
  }

  // 2. Filter formula lines
  const formulaLines = allScopeLines.filter((l) => isFormulaLine(l.text));

  // HONESTY OF CONTENT FAST-PATH:
  // If notes contain zero formula lines, immediately return empty result with no AI call!
  if (formulaLines.length === 0) {
    return {
      data: {
        title,
        groups: [],
        uncovered_lines: [],
        formula_lines_total: 0,
        formula_lines_covered: 0,
        gap_fill_rounds: 0,
        gap_fill_added_lines: 0,
        total_gemini_calls: 0,
        total_duration_ms: Date.now() - startTime,
        empty_reason: 'No formulas found in your notes.',
      },
      status: 'draft',
      message: 'No formulas found in your notes.',
      covers_lines: 0,
      total_lines: 0,
      calls_used: 0,
    };
  }

  // Handle retry-failed-parts with existingData if provided
  if (options.existingData && Array.isArray(options.existingData.groups) && options.existingData.groups.length > 0) {
    const initialSanitize = validateAndSanitizeGroups(options.existingData.groups, lineMap, { dedupeAcrossGroups: true });
    let currentGroups = initialSanitize.validGroups;
    let currentCited = initialSanitize.citedLineNumbers;

    const initialCov = calculateFormulaCoverage(currentCited, allScopeLines);
    if (initialCov.coveragePercent >= 90) {
      return {
        data: {
          ...options.existingData,
          groups: currentGroups,
          uncovered_lines: initialCov.uncoveredLines,
          formula_lines_total: initialCov.meaningfulTotal,
          formula_lines_covered: initialCov.coveredCount,
        },
        status: 'draft',
        covers_lines: initialCov.coveredCount,
        total_lines: initialCov.meaningfulTotal,
        calls_used: 0,
      };
    }

    // Try gap fill to complete the remaining uncovered formula lines
    const uncoveredLines = allScopeLines.filter((l) => isFormulaLine(l.text) && !currentCited.has(getLineNumber(l)));
    if (uncoveredLines.length > 0 && callsUsed < MAX_CALLS_HARD_CAP) {
      try {
        callsUsed++;
        const gapPrompt = buildGapFillPrompt(uncoveredLines, title, 1);
        const gapRes = await callAIWithBackoff(aiProvider, gapPrompt, FORMULA_SHEET_SCHEMA, TIMEOUT_CHUNK_MS, 4, 'gap_fill_retry');
        const gapRaw = gapRes?.groups || [];
        const gapSanitize = validateAndSanitizeGroups(gapRaw, lineMap, { dedupeAcrossGroups: false });

        for (const g of gapSanitize.validGroups) {
          currentGroups.push(g);
        }
        gapSanitize.citedLineNumbers.forEach((n) => currentCited.add(n));
      } catch (err: any) {
        console.warn('[FormulaSheet] Retry gap-fill pass failed:', err.message);
      }
    }

    const mergedSanitize = validateAndSanitizeGroups(currentGroups, lineMap, { dedupeAcrossGroups: true });
    const finalCov = calculateFormulaCoverage(mergedSanitize.citedLineNumbers, allScopeLines);

    const retryRemainderLines: RemainderLine[] = [];
    for (const l of allScopeLines) {
      const lineNo = getLineNumber(l);
      if (isFormulaLine(l.text) && !mergedSanitize.citedLineNumbers.has(lineNo)) {
        retryRemainderLines.push({
          line_no: lineNo,
          text: l.text,
        });
      }
    }

    return {
      data: {
        title,
        groups: mergedSanitize.validGroups,
        uncovered_lines: finalCov.uncoveredLines,
        remainder_lines: retryRemainderLines,
        formula_lines_total: finalCov.meaningfulTotal,
        formula_lines_covered: finalCov.coveredCount,
        gap_fill_rounds: 1,
        total_gemini_calls: callsUsed,
        total_duration_ms: Date.now() - startTime,
      },
      status: finalCov.coveragePercent >= 90 ? 'draft' : 'partial',
      covers_lines: finalCov.coveredCount,
      total_lines: finalCov.meaningfulTotal,
      calls_used: callsUsed,
    };
  }

  // 3. Normal Generation: Single-call folding or Chunks
  const isSingleCall = allScopeLines.length <= 80;
  let collectedGroups: FormulaGroup[] = [];
  let hadChunkFailure = false;

  async function executeFormulaChunkCall(chunkLines: ScopeLine[], cIdx: number, totalChunks: number): Promise<{ failed: boolean; groups: any[] }> {
    if (callsUsed >= MAX_CALLS_HARD_CAP) {
      return { failed: true, groups: [] };
    }
    if (options.testSimulateChunkFail && cIdx === 1) {
      return { failed: true, groups: [] };
    }
    callsUsed++;
    try {
      const prompt = buildChunkPrompt(chunkLines, title, totalChunks > 1, cIdx, totalChunks);
      const res = await callAIWithBackoff(aiProvider, prompt, FORMULA_SHEET_SCHEMA, TIMEOUT_CHUNK_MS, 4, `chunk_${cIdx + 1}`);
      promptTokensTotal += res?._usage?.prompt_tokens || 0;
      outputTokensTotal += res?._usage?.output_tokens || 0;
      return { failed: false, groups: res?.groups || [] };
    } catch (err: any) {
      if (isTruncatedError(err) && chunkLines.length > 1) {
        console.log(`[FormulaSheet] Chunk ${cIdx + 1} output truncated. Splitting chunk in half and retrying once per half...`);
        const mid = Math.ceil(chunkLines.length / 2);
        const half1 = chunkLines.slice(0, mid);
        const half2 = chunkLines.slice(mid);
        const splitGroups: any[] = [];
        let splitFailed = false;

        // Half 1
        if (callsUsed < MAX_CALLS_HARD_CAP) {
          callsUsed++;
          try {
            const p1 = buildChunkPrompt(half1, title, true, cIdx, totalChunks + 1);
            const r1 = await callAIWithBackoff(aiProvider, p1, FORMULA_SHEET_SCHEMA, TIMEOUT_CHUNK_MS, 4, `chunk_${cIdx + 1}_split1`);
            promptTokensTotal += r1?._usage?.prompt_tokens || 0;
            outputTokensTotal += r1?._usage?.output_tokens || 0;
            if (Array.isArray(r1?.groups)) splitGroups.push(...r1.groups);
          } catch (e1: any) {
            console.error(`[FormulaSheet] Split half 1 failed:`, e1.message);
            splitFailed = true;
          }
        } else {
          splitFailed = true;
        }

        // Half 2
        if (callsUsed < MAX_CALLS_HARD_CAP) {
          callsUsed++;
          try {
            const p2 = buildChunkPrompt(half2, title, true, cIdx, totalChunks + 1);
            const r2 = await callAIWithBackoff(aiProvider, p2, FORMULA_SHEET_SCHEMA, TIMEOUT_CHUNK_MS, 4, `chunk_${cIdx + 1}_split2`);
            promptTokensTotal += r2?._usage?.prompt_tokens || 0;
            outputTokensTotal += r2?._usage?.output_tokens || 0;
            if (Array.isArray(r2?.groups)) splitGroups.push(...r2.groups);
          } catch (e2: any) {
            console.error(`[FormulaSheet] Split half 2 failed:`, e2.message);
            splitFailed = true;
          }
        } else {
          splitFailed = true;
        }

        return { failed: splitFailed && splitGroups.length === 0, groups: splitGroups };
      }
      console.error(`[FormulaSheet] Chunk ${cIdx + 1} failed:`, err.message);
      return { failed: true, groups: [] };
    }
  }

  if (isSingleCall) {
    const singleRes = await executeFormulaChunkCall(allScopeLines, 0, 1);
    if (singleRes.failed) {
      hadChunkFailure = true;
    } else {
      const sanitized = validateAndSanitizeGroups(singleRes.groups, lineMap, { dedupeAcrossGroups: true });
      collectedGroups = sanitized.validGroups;
    }
  } else {
    // Multi-chunk splitting
    const chunks: ScopeLine[][] = [];
    for (let i = 0; i < allScopeLines.length; i += CHUNK_SIZE) {
      chunks.push(allScopeLines.slice(i, i + CHUNK_SIZE));
    }

    const chunkResults = await runWithConcurrency(chunks, AI_MAX_PARALLEL, async (chunk, idx) => {
      const r = await executeFormulaChunkCall(chunk, idx, chunks.length);
      if (r.failed) {
        hadChunkFailure = true;
        return [];
      }
      return r.groups;
    });

    const unmergedGroups = chunkResults.flat();

    // Merge pass if multiple chunks succeeded and call budget allows
    if (unmergedGroups.length > 0 && callsUsed < MAX_CALLS_HARD_CAP) {
      callsUsed++;
      const mergePrompt = buildMergePrompt(unmergedGroups, title);
      try {
        const mergeRes = await callAIWithBackoff(aiProvider, mergePrompt, FORMULA_SHEET_SCHEMA, TIMEOUT_MERGE_MS, 4, 'merge');
        promptTokensTotal += mergeRes?._usage?.prompt_tokens || 0;
        outputTokensTotal += mergeRes?._usage?.output_tokens || 0;
        const mergedRaw = mergeRes?.groups || [];
        const sanitized = validateAndSanitizeGroups(mergedRaw, lineMap, { dedupeAcrossGroups: true });
        collectedGroups = sanitized.validGroups;
      } catch (err: any) {
        console.warn('[FormulaSheet] Merge call failed, using unmerged groups:', err.message);
        const fallbackSanitized = validateAndSanitizeGroups(unmergedGroups, lineMap, { dedupeAcrossGroups: true });
        collectedGroups = fallbackSanitized.validGroups;
      }
    } else {
      const fallbackSanitized = validateAndSanitizeGroups(unmergedGroups, lineMap, { dedupeAcrossGroups: true });
      collectedGroups = fallbackSanitized.validGroups;
    }
  }

  // Initial coverage calculation after chunks + merge
  let currentSanitized = validateAndSanitizeGroups(collectedGroups, lineMap, { dedupeAcrossGroups: true });
  let currentCited = currentSanitized.citedLineNumbers;
  let coverage = calculateFormulaCoverage(currentCited, allScopeLines);

  // 4. Gap-fill pass (max 2 rounds) if coverage < 90% and under hard call cap
  let gapFillRounds = 0;
  let gapFillAddedLines = 0;

  while (coverage.coveragePercent < 90 && gapFillRounds < 2 && callsUsed < MAX_CALLS_HARD_CAP && !hadChunkFailure) {
    gapFillRounds++;
    const uncoveredFormulaLines = allScopeLines.filter(
      (l) => isFormulaLine(l.text) && !currentCited.has(getLineNumber(l))
    );

    if (uncoveredFormulaLines.length === 0) break;

    callsUsed++;
    const gapPrompt = buildGapFillPrompt(uncoveredFormulaLines, title, gapFillRounds);
    try {
      const gapRes = await callAIWithBackoff(
        aiProvider,
        gapPrompt,
        FORMULA_SHEET_SCHEMA,
        TIMEOUT_CHUNK_MS,
        4,
        `gap_fill_r${gapFillRounds}`
      );
      promptTokensTotal += gapRes?._usage?.prompt_tokens || 0;
      outputTokensTotal += gapRes?._usage?.output_tokens || 0;

      const gapGroupsRaw = gapRes?.groups || [];
      const gapSanitized = validateAndSanitizeGroups(gapGroupsRaw, lineMap, { dedupeAcrossGroups: false });

      if (gapSanitized.validGroups.length > 0) {
        const citedBefore = currentCited.size;
        for (const g of gapSanitized.validGroups) {
          collectedGroups.push(g);
        }
        gapSanitized.citedLineNumbers.forEach((n) => currentCited.add(n));
        const citedAfter = currentCited.size;
        gapFillAddedLines += Math.max(0, citedAfter - citedBefore);
      }

      currentSanitized = validateAndSanitizeGroups(collectedGroups, lineMap, { dedupeAcrossGroups: true });
      currentCited = currentSanitized.citedLineNumbers;
      coverage = calculateFormulaCoverage(currentCited, allScopeLines);
    } catch (err: any) {
      console.warn(`[FormulaSheet] Gap-fill round ${gapFillRounds} failed:`, err.message);
      break;
    }
  }

  // 5. Final consolidation
  const finalGroups = currentSanitized.validGroups;
  const finalCoverage = calculateFormulaCoverage(currentSanitized.citedLineNumbers, allScopeLines);

  const totalDurationMs = Date.now() - startTime;

  let finalStatus: 'draft' | 'partial' | 'failed' = 'draft';
  let message: string | undefined = undefined;

  if (finalGroups.length === 0) {
    finalStatus = 'failed';
    message = 'Nothing could be made from these notes. Check that the notes have enough text, then retry.';
  } else if (hadChunkFailure || finalCoverage.coveragePercent < 90) {
    finalStatus = 'partial';
    message = 'Partial formula sheet generated. Some parts could not be completed.';
  }

  // 6. REMAINDER: after the gap-fill, take every formula line that is still not placed
  // and store it as remainder_lines [ { line_no, text } ] in the set data verbatim and in note order (no AI calls)
  const remainderLines: RemainderLine[] = [];
  for (const l of allScopeLines) {
    const lineNo = getLineNumber(l);
    if (isFormulaLine(l.text) && !currentSanitized.citedLineNumbers.has(lineNo)) {
      remainderLines.push({
        line_no: lineNo,
        text: l.text,
      });
    }
  }

  const resultData: FormulaSheetData = {
    title,
    groups: finalGroups,
    uncovered_lines: finalCoverage.uncoveredLines,
    remainder_lines: remainderLines,
    formula_lines_total: finalCoverage.meaningfulTotal,
    formula_lines_covered: finalCoverage.coveredCount,
    gap_fill_rounds: gapFillRounds,
    gap_fill_added_lines: gapFillAddedLines,
    total_gemini_calls: callsUsed,
    total_duration_ms: totalDurationMs,
    partial_reason: finalStatus === 'partial' ? message : undefined,
  };

  return {
    data: resultData,
    status: finalStatus,
    message,
    covers_lines: finalCoverage.coveredCount,
    total_lines: finalCoverage.meaningfulTotal,
    prompt_tokens: promptTokensTotal,
    output_tokens: outputTokensTotal,
    calls_used: callsUsed,
  };
}

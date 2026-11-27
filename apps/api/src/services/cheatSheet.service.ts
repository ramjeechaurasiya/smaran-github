import fs from 'fs';
import path from 'path';
import {
  ScopeLine,
  CheatSheetData,
  CheatSheetLayout,
  CheatSheetPage,
  CheatSheetGridData,
  CheatSheetGridGroup,
  CheatSheetGridColumn,
  CheatSheetGridRow,
  CheatSheetGridCell,
  CheatSheetGridCellFormula,
  CheatSheetGridRelation,
  CheatSheetSection,
  CheatSheetPoint,
  CheatSheetTable,
  UncoveredLine,
  RemainderLine,
  calculateCoverage,
  formatSourceRange,
  formatSourceChip,
  isMeaningfulLine,
  isFigureId,
  FIGURE_IDS,
  parseUnitRef,
  NoteLineUnit,
  buildNoteLineUnits,
  mapUnitIdsToLineNumbers,
  formatSourceRangeCompact,
  repairLatexControlChars,
} from '@smaran/shared';
import { AIProvider } from './ai/geminiProvider.js';


/**
 * Saves raw model response to %TEMP%\smaran_raw\cheat_<run>_<purpose>_<n>.txt (Dev only, P4-L Item 6)
 */
export function saveRawCheatSheetResponse(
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
    const targetFile = path.join(targetDir, `cheat_${cleanRunId}_${cleanPurpose}_${callIdx}.txt`);
    const slice = (raw || '').slice(0, 2000);
    fs.writeFileSync(targetFile, slice, 'utf-8');
    if (cleanPurpose === 'chunk') {
      const legacyPath = path.join(targetDir, `cheat_${cleanRunId}_chunk${callIdx}.txt`);
      fs.writeFileSync(legacyPath, slice, 'utf-8');
    }
    return true;
  } catch {
    return false;
  }
}

export function saveRawChunkResponse(runId: string, chunkIdx: number, raw: string): boolean {
  return saveRawCheatSheetResponse(runId, 'chunk', chunkIdx, raw);
}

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

function stripHtml(raw: string): string {
  if (!raw) return '';
  return raw.replace(/<[^>]*>/g, '').trim();
}

export interface CheatSheetGenerationResult {
  data: CheatSheetData;
  status: 'draft' | 'partial' | 'failed';
  message?: string;
  covers_lines: number;
  total_lines: number;
  prompt_tokens?: number;
  output_tokens?: number;
}

export interface GenerateCheatSheetOptions {
  testSimulateChunkFail?: boolean;
  retrySections?: string[];
  existingData?: CheatSheetData;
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
        console.warn(`[CheatSheet AI Backoff] ${err.message || 'Transient error'}, retrying in ${waitMs}ms (attempt ${attempt}/${maxRetries})...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
}

/**
 * Sanitizes point text: enforces one idea per point, max 90 characters.
 */
export function cleanPointText(raw: string, maxLen = 90): string {
  if (!raw) return '';
  let t = raw.trim().replace(/\s+/g, ' ');
  if (t.length <= maxLen) return t;
  const cut = t.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 30 ? cut.slice(0, lastSpace) : cut) + '…';
}

const RULE_WORDS_REGEX = /\b(always|never|must|remember|crucial|mandatory|caution|do not|never forget)\b/i;

/**
 * Structured output schema for cheat sheet cards chunks, re-asks, and gap-fill calls (P4-L Item 3).
 * Requires "cards" array with each card requiring "heading" and "points",
 * and each point requiring "text" and "source_units".
 */
export const CHEAT_SHEET_CARDS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          heading: { type: 'STRING' },
          is_rules: { type: 'BOOLEAN' },
          points: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                text: { type: 'STRING' },
                source_units: {
                  type: 'ARRAY',
                  items: { type: 'STRING' },
                },
              },
              required: ['text', 'source_units'],
            },
          },
        },
        required: ['heading', 'points'],
      },
    },
    unused_units: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['cards'],
};

/**
 * Schema for cheat sheet chunk / single call (supports both layout: 'grid' and 'cards')
 */
const CHEAT_SHEET_SCHEMA = {
  type: 'OBJECT',
  properties: {
    layout: { type: 'STRING', enum: ['grid', 'cards'] },
    unused_units: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    sections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          heading: { type: 'STRING' },
          is_rules: { type: 'BOOLEAN' },
          points: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                text: { type: 'STRING' },
                source_units: {
                  type: 'ARRAY',
                  items: { type: 'STRING' },
                },
                source_lines: {
                  type: 'ARRAY',
                  items: { type: 'STRING' },
                },
                key_terms: {
                  type: 'ARRAY',
                  items: { type: 'STRING' },
                },
              },
              required: ['text'],
            },
          },
          columns: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          rows: {
            type: 'ARRAY',
            items: {
              type: 'ARRAY',
              items: { type: 'STRING' },
            },
          },
          source_units: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          source_lines: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['heading'],
      },
    },
    grid: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        groups: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              label: { type: 'STRING' },
              column_ids: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['label', 'column_ids'],
          },
        },
        columns: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              id: { type: 'STRING' },
              heading: { type: 'STRING' },
              figure_id: { type: 'STRING' },
              definition_points: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['id', 'heading'],
          },
        },
        rows: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              id: { type: 'STRING' },
              label: { type: 'STRING' },
            },
            required: ['id', 'label'],
          },
        },
        cells: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              column_id: { type: 'STRING' },
              row_id: { type: 'STRING' },
              bullets: { type: 'ARRAY', items: { type: 'STRING' } },
              formulas: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    latex: { type: 'STRING' },
                    meaning: { type: 'STRING' },
                  },
                  required: ['latex'],
                },
              },
              source_units: { type: 'ARRAY', items: { type: 'STRING' } },
              source_lines: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['column_id', 'row_id'],
          },
        },
        relations: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              latex: { type: 'STRING' },
              text: { type: 'STRING' },
              source_units: { type: 'ARRAY', items: { type: 'STRING' } },
              source_lines: { type: 'ARRAY', items: { type: 'STRING' } },
            },
            required: ['latex'],
          },
        },
      },
    },
  },
};

/**
 * Builds prompt for a chunk of lines or units (P4-L Item 2)
 */
export function buildChunkPrompt(
  linesOrUnits: (ScopeLine | NoteLineUnit)[],
  title: string,
  isChunk = false,
  chunkIdx = 0,
  totalChunks = 1
): string {
  const units: NoteLineUnit[] =
    linesOrUnits.length > 0 && typeof linesOrUnits[0] === 'object' && 'unit_index' in linesOrUnits[0] && 'range_label' in linesOrUnits[0]
      ? (linesOrUnits as NoteLineUnit[])
      : buildNoteLineUnits(linesOrUnits as ScopeLine[]);

  const lineBlocks = units
    .map((u) => `${u.id}: ${u.text}`)
    .join('\n');

  const maxUnused = Math.max(1, Math.floor(units.length * 0.2));

  return `You are Smaran's Cheat Sheet Engine for exam revision.
Notes Topic: "${title}"
${isChunk ? `Chunk ${chunkIdx + 1} of ${totalChunks}` : 'Full Note Scope'}

Note line units:
${lineBlocks}

INSTRUCTIONS:
1. Group these note units into revision cards under clear section headings (aim for 2 to 6 cards).
2. The "cards" array is required and must not be empty. Every card must have a "heading" and a "points" array.
3. Every point must have "text" (<= 90 characters) and "source_units" citing the unit IDs it covers (e.g. ["U12", "U13"]).
4. OCR notes can contain broken line fragments that belong together: group neighbouring fragments into one point and cite all their unit IDs.
5. "unused_units" is optional and capped to at most 20% of the units sent (maximum ${maxUnused} units). You must organise notes into cards; you cannot finish by only listing unused units.
6. Return valid JSON putting "cards" FIRST:

{
  "cards": [
    {
      "heading": "Fundamental Quantities & Base Units",
      "points": [
        {
          "text": "Base quantities independent of others: length, mass, time, current, temp.",
          "source_units": ["U1", "U2"]
        },
        {
          "text": "SI base units include meter, kilogram, second, ampere, kelvin, mole, candela.",
          "source_units": ["U3", "U4"]
        }
      ]
    },
    {
      "heading": "Derived Quantities & Dimensions",
      "points": [
        {
          "text": "Derived quantities expressed via base quantities: velocity [LT^-1], force [MLT^-2].",
          "source_units": ["U5", "U6"]
        },
        {
          "text": "Principle of Homogeneity: physical equations must have matching dimensions on both sides.",
          "source_units": ["U7", "U8"]
        }
      ]
    },
    {
      "heading": "Measurement Errors & Precision",
      "points": [
        {
          "text": "Systematic errors occur in one direction; random errors fluctuate unpredictably.",
          "source_units": ["U9", "U10"]
        },
        {
          "text": "Least count error is the smallest division readable on the instrument.",
          "source_units": ["U11", "U12"]
        }
      ]
    }
  ],
  "unused_units": []
}`;
}

export function buildGapFillCardsPrompt(uncoveredUnits: NoteLineUnit[], title: string): string {
  const lineBlocks = uncoveredUnits
    .map((u) => `${u.id}: ${u.text}`)
    .join('\n');

  const maxUnused = Math.max(1, Math.floor(uncoveredUnits.length * 0.2));

  return `You are Smaran's Cheat Sheet Engine creating revision cards for: "${title}".

Note line units:
${lineBlocks}

INSTRUCTIONS:
1. Group these note units into 2 to 6 revision cards under clear section headings.
2. The "cards" array is required and must not be empty. Every card must have a "heading" and a "points" array.
3. Every point must have "text" (<= 90 characters) and "source_units" as an array of strings citing unit IDs (e.g. ["U12", "U13"]).
4. "unused_units" is optional and capped to at most ${maxUnused} units.
5. Return valid JSON with "cards" first:
{
  "cards": [
    {
      "heading": "Key Principles & Formulae",
      "points": [
        {
          "text": "Core relation derived from note units.",
          "source_units": ["${uncoveredUnits[0]?.id || 'U1'}"]
        }
      ]
    }
  ],
  "unused_units": []
}`;
}

/**
 * Builds prompt for ONE repair attempt when a comparison grid fails validation
 */
export function buildGridRepairPrompt(
  errors: string[],
  rawGrid: any,
  lines: ScopeLine[],
  title: string
): string {
  const lineBlocks = lines
    .map((l) => `L${getLineNumber(l)}: ${l.text}`)
    .join('\n');

  const allowedFigures = FIGURE_IDS.join(', ');

  return `You are Smaran's Cheat Sheet Engine repairing a comparison grid that failed validation.
Notes Topic: "${title}"

VALIDATION ERRORS:
${errors.map((e) => `- ${e}`).join('\n')}

Note lines provided:
${lineBlocks}

PREVIOUS FAILED GRID JSON:
${JSON.stringify(rawGrid, null, 2)}

REPAIR INSTRUCTIONS:
1. Fix the validation errors listed above while preserving valid note content.
2. The comparison grid MUST have 2 to 5 columns, at least 1 row, and valid cells matching column_id and row_id.
3. Every cell and relation MUST cite real integer line numbers from the note lines above in "source_lines": [number, ...].
4. figure_id must only be one of allowed IDs (${allowedFigures}) or omitted if no exact match.
5. OCR notes can contain broken line fragments that belong together; group neighbouring fragments into one point and cite all their line numbers.
6. If the notes truly cannot form a valid comparison grid with at least 2 comparable columns, return layout: "cards" with "sections".
7. Return valid JSON matching schema with "layout" and either a repaired "grid" or "sections".`;
}

/**
 * Builds prompt to merge sections from multiple chunks (cards layout)
 */
function buildMergePrompt(rawSections: CheatSheetSection[], title: string): string {
  return `You are Smaran's Cheat Sheet Engine merging sections from multiple chunks of notes for: "${title}".

Raw sections:
${JSON.stringify(rawSections, null, 2)}

INSTRUCTIONS:
1. Deduplicate redundant points while preserving all valid "source_lines".
2. Keep logical section flow (4 to 16 sections total).
3. Ensure point text remains <= 90 characters.
4. Keep "is_rules": true for sections containing rules/cautions (always, never, must, remember).
5. Ensure "key_terms" are exact substrings of the point text.
6. Return JSON with merged "sections".`;
}

/**
 * Builds prompt to merge grid chunks into one comparison grid
 */
function buildGridMergePrompt(rawGrids: any[], title: string): string {
  return `You are Smaran's Cheat Sheet Engine merging grid comparison sheets from multiple chunks for: "${title}".

Raw grids:
${JSON.stringify(rawGrids, null, 2)}

INSTRUCTIONS:
1. Unify columns and rows into one consistent comparison grid (2 to 5 columns, 1 to 5 rows).
2. Merge cells matching column_id and row_id, deduplicating bullets while keeping valid "source_lines".
3. Keep relations (max 4).
4. Return JSON with { "layout": "grid", "grid": { ... } }`;
}

/**
 * Builds prompt for gap-fill on uncovered meaningful lines (cards layout)
 */
function buildGapFillPrompt(uncoveredLines: ScopeLine[], title: string, round: number): string {
  const lineBlocks = uncoveredLines
    .map((l) => `L${getLineNumber(l)}: ${l.text}`)
    .join('\n');

  return `You are Smaran's Cheat Sheet Engine performing GAP-FILL pass (Round ${round}) to reach full coverage for: "${title}".

The following meaningful note lines were NOT yet covered:
${lineBlocks}

INSTRUCTIONS:
1. Generate additional revision points or a section covering these specific uncovered lines.
2. Point text must be <= 90 characters.
3. "source_lines": exact array of line numbers from the uncovered lines above. Cite every line where appropriate.
4. "key_terms": optional exact substrings of text.
5. "is_rules": true if containing rules/cautions.
6. Return JSON with "sections".`;
}

/**
 * Builds prompt for gap-fill on uncovered meaningful lines (grid layout)
 */
function buildGridGapFillPrompt(uncoveredLines: ScopeLine[], title: string, existingGrid: any, round: number): string {
  const lineBlocks = uncoveredLines
    .map((l) => `L${getLineNumber(l)}: ${l.text}`)
    .join('\n');

  return `You are Smaran's Cheat Sheet Engine performing GAP-FILL pass (Round ${round}) on grid comparison for: "${title}".

Existing grid columns: ${existingGrid.columns?.map((c: any) => c.heading).join(', ')}
Existing grid rows: ${existingGrid.rows?.map((r: any) => r.label).join(', ')}

The following meaningful note lines were NOT yet covered:
${lineBlocks}

INSTRUCTIONS:
1. Provide additional cells or relations covering these uncovered lines within the existing grid structure.
2. Return JSON with { "grid": { "cells": [ ... ], "relations": [ ... ] } }`;
}

/**
 * Validates and sanitizes grid data against the real note scope lines.
 * Drops invalid lines, strips HTML, drops invalid figure ids, caps counts.
 */
export function validateAndSanitizeGrid(
  rawGrid: any,
  scopeLines: ScopeLine[],
  lineMap: Map<number, ScopeLine>,
  noteTitle: string,
  units?: NoteLineUnit[]
): {
  validGrid?: CheatSheetGridData;
  citedLineNumbers: Set<number>;
  isValid: boolean;
  downgradeReason?: string;
} {
  const citedLineNumbers = new Set<number>();

  if (!rawGrid || typeof rawGrid !== 'object') {
    return { isValid: false, citedLineNumbers, downgradeReason: 'Grid object is missing or invalid' };
  }

  // 1. Title
  const title = stripHtml(String(rawGrid.title || noteTitle || 'Comparison Grid')).slice(0, 120);

  // 2. Columns (2 to 5 columns)
  if (!Array.isArray(rawGrid.columns) || rawGrid.columns.length < 2) {
    return { isValid: false, citedLineNumbers, downgradeReason: 'Grid must have at least 2 columns' };
  }

  const validColumns: CheatSheetGridColumn[] = [];
  const colIdSet = new Set<string>();

  for (const c of rawGrid.columns) {
    if (!c || typeof c !== 'object') continue;
    const rawId = stripHtml(String(c.id || '')).slice(0, 50);
    const rawHeading = stripHtml(String(c.heading || '')).slice(0, 100);
    if (!rawId || !rawHeading || colIdSet.has(rawId)) continue;
    colIdSet.add(rawId);

    // figure_id check: drop any id that fails isFigureId
    let validFigId: string | undefined = undefined;
    if (c.figure_id && isFigureId(c.figure_id)) {
      validFigId = c.figure_id;
    }

    // definition_points (max 3 bullets, each max 90 chars)
    const validDefPoints: string[] = [];
    if (Array.isArray(c.definition_points)) {
      for (const dp of c.definition_points.slice(0, 3)) {
        if (typeof dp === 'string' && dp.trim()) {
          validDefPoints.push(cleanPointText(stripHtml(dp), 90));
        }
      }
    }

    validColumns.push({
      id: rawId,
      heading: rawHeading,
      figure_id: validFigId as any,
      definition_points: validDefPoints,
    });

    if (validColumns.length >= 5) break; // cap 5 columns
  }

  if (validColumns.length < 2) {
    return { isValid: false, citedLineNumbers, downgradeReason: 'Fewer than 2 valid columns after validation' };
  }

  // 3. Rows (1 to 5 rows)
  if (!Array.isArray(rawGrid.rows) || rawGrid.rows.length < 1) {
    return { isValid: false, citedLineNumbers, downgradeReason: 'Grid must have at least 1 row' };
  }

  const validRows: CheatSheetGridRow[] = [];
  const rowIdSet = new Set<string>();

  for (const r of rawGrid.rows) {
    if (!r || typeof r !== 'object') continue;
    const rawId = stripHtml(String(r.id || '')).slice(0, 50);
    const rawLabel = stripHtml(String(r.label || '')).slice(0, 100);
    if (!rawId || !rawLabel || rowIdSet.has(rawId)) continue;
    rowIdSet.add(rawId);

    validRows.push({
      id: rawId,
      label: rawLabel,
    });

    if (validRows.length >= 5) break; // cap 5 rows
  }

  if (validRows.length < 1) {
    return { isValid: false, citedLineNumbers, downgradeReason: 'Fewer than 1 valid row after validation' };
  }

  // 4. Groups (optional)
  let validGroups: CheatSheetGridGroup[] | undefined = undefined;
  if (Array.isArray(rawGrid.groups)) {
    const groups: CheatSheetGridGroup[] = [];
    for (const g of rawGrid.groups) {
      if (!g || typeof g !== 'object') continue;
      const label = stripHtml(String(g.label || '')).slice(0, 50);
      if (!label) continue;
      const validColIds = Array.isArray(g.column_ids)
        ? g.column_ids.filter((id: any) => typeof id === 'string' && colIdSet.has(id))
        : [];
      if (validColIds.length > 0) {
        groups.push({ label, column_ids: validColIds });
      }
    }
    if (groups.length > 0) {
      validGroups = groups;
    }
  }

  // 5. Cells
  const validCells: CheatSheetGridCell[] = [];
  if (Array.isArray(rawGrid.cells)) {
    for (const cell of rawGrid.cells) {
      if (!cell || typeof cell !== 'object') continue;
      const colId = String(cell.column_id || '');
      const rowId = String(cell.row_id || '');
      if (!colIdSet.has(colId) || !rowIdSet.has(rowId)) continue;

      let rawSourceLines: any[] = [];
      if (Array.isArray(cell.source_units)) {
        rawSourceLines = cell.source_units;
      } else if (Array.isArray(cell.source_lines)) {
        rawSourceLines = cell.source_lines;
      } else if (cell.source_unit) {
        rawSourceLines = [cell.source_unit];
      } else if (cell.source_line) {
        rawSourceLines = [cell.source_line];
      }

      const mappedLines = units && units.length > 0
        ? mapUnitIdsToLineNumbers(rawSourceLines, units)
        : rawSourceLines.map((n) => (typeof n === 'string' ? parseInt(n.replace(/\D/g, ''), 10) : Number(n)));

      const validLines = mappedLines.filter((n) => Number.isInteger(n) && lineMap.has(n));

      // Bullets (max 4, each max 90 chars)
      const validBullets: string[] = [];
      if (Array.isArray(cell.bullets)) {
        for (const b of cell.bullets.slice(0, 4)) {
          if (typeof b === 'string' && b.trim()) {
            validBullets.push(cleanPointText(stripHtml(b), 90));
          }
        }
      }

      // Formulas (max 2, each { latex max 160 chars, meaning max 120 })
      const validFormulas: CheatSheetGridCellFormula[] = [];
      if (Array.isArray(cell.formulas)) {
        for (const f of cell.formulas.slice(0, 2)) {
          if (!f || typeof f !== 'object') continue;
          const latex = stripHtml(String(f.latex || '')).slice(0, 160);
          const meaning = stripHtml(String(f.meaning || '')).slice(0, 120);
          if (latex) {
            validFormulas.push({ latex, meaning: meaning || undefined });
          }
        }
      }

      // Cell needs at least 1 valid source line in ticked notes if it has bullets or formulas
      if (validBullets.length > 0 || validFormulas.length > 0) {
        if (validLines.length === 0) {
          continue; // drop content without valid line
        }
      }

      const uniqueLines = Array.from(new Set(validLines)).sort((a, b) => a - b);
      uniqueLines.forEach((n) => citedLineNumbers.add(n));

      const existingCell = validCells.find((c) => c.column_id === colId && c.row_id === rowId);
      if (existingCell) {
        for (const b of validBullets) {
          if (existingCell.bullets.length < 4 && !existingCell.bullets.includes(b)) {
            existingCell.bullets.push(b);
          }
        }
        for (const f of validFormulas) {
          if ((existingCell.formulas?.length || 0) < 2) {
            existingCell.formulas = existingCell.formulas || [];
            existingCell.formulas.push(f);
          }
        }
        existingCell.source_lines = Array.from(new Set([...existingCell.source_lines, ...uniqueLines])).sort((a, b) => a - b);
      } else {
        validCells.push({
          column_id: colId,
          row_id: rowId,
          bullets: validBullets,
          formulas: validFormulas,
          source_lines: uniqueLines,
        });
      }
    }
  }

  if (validCells.length === 0) {
    return { isValid: false, citedLineNumbers, downgradeReason: 'Grid has 0 valid cells' };
  }

  // 6. Relations (max 4, each { latex max 160, text max 120, source_lines[] })
  const validRelations: CheatSheetGridRelation[] = [];
  if (Array.isArray(rawGrid.relations)) {
    for (const rel of rawGrid.relations.slice(0, 4)) {
      if (!rel || typeof rel !== 'object') continue;
      const latex = stripHtml(String(rel.latex || '')).slice(0, 160);
      const text = stripHtml(String(rel.text || '')).slice(0, 120);
      if (!latex) continue;

      let rawRelLines: any[] = [];
      if (Array.isArray(rel.source_units)) {
        rawRelLines = rel.source_units;
      } else if (Array.isArray(rel.source_lines)) {
        rawRelLines = rel.source_lines;
      } else if (rel.source_unit) {
        rawRelLines = [rel.source_unit];
      } else if (rel.source_line) {
        rawRelLines = [rel.source_line];
      }

      const mappedRelLines = units && units.length > 0
        ? mapUnitIdsToLineNumbers(rawRelLines, units)
        : rawRelLines.map((n) => (typeof n === 'string' ? parseInt(n.replace(/\D/g, ''), 10) : Number(n)));

      const validRelLines = mappedRelLines.filter((n) => Number.isInteger(n) && lineMap.has(n));

      if (validRelLines.length === 0) continue;

      const uniqueRelLines = Array.from(new Set(validRelLines)).sort((a, b) => a - b);
      uniqueRelLines.forEach((n) => citedLineNumbers.add(n));

      validRelations.push({
        latex,
        text,
        source_lines: uniqueRelLines,
      });
    }
  }

  const validGrid: CheatSheetGridData = {
    title,
    groups: validGroups,
    columns: validColumns,
    rows: validRows,
    cells: validCells,
    relations: validRelations,
  };

  return {
    validGrid,
    citedLineNumbers,
    isValid: true,
  };
}

/**
 * Converts a grid structure into card sections for graceful downgrade.
 */
function convertGridToCardSections(
  grid: any,
  lineMap: Map<number, ScopeLine>,
  scopeLines: ScopeLine[]
): CheatSheetSection[] {
  const sections: CheatSheetSection[] = [];
  const columns = Array.isArray(grid?.columns) ? grid.columns : [];
  const rows = Array.isArray(grid?.rows) ? grid.rows : [];
  const cells = Array.isArray(grid?.cells) ? grid.cells : [];
  const relations = Array.isArray(grid?.relations) ? grid.relations : [];

  const meaningfulLines = scopeLines.filter((l) => isMeaningfulLine(l.text));
  let lineCursor = 0;

  const rowMap = new Map<string, string>();
  for (const r of rows) {
    if (r && r.id) rowMap.set(r.id, r.label || r.id);
  }

  for (const col of columns) {
    if (!col || !col.heading) continue;
    const points: CheatSheetPoint[] = [];

    // Definition points
    if (Array.isArray(col.definition_points)) {
      for (const dp of col.definition_points) {
        if (typeof dp === 'string' && dp.trim()) {
          const lineObj = meaningfulLines[lineCursor % Math.max(1, meaningfulLines.length)];
          const lineNo = lineObj ? getLineNumber(lineObj) : 1;
          lineCursor++;

          points.push({
            text: cleanPointText(stripHtml(dp), 90),
            source_lines: [lineNo],
            source_line: `L${lineNo}`,
          });
        }
      }
    }

    // Cells for this column
    const colCells = cells.filter((c: any) => c && c.column_id === col.id);
    for (const cell of colCells) {
      const rowLabel = rowMap.get(cell.row_id) || 'Overview';
      const cellLines = Array.isArray(cell.source_lines)
        ? cell.source_lines.filter((n: number) => lineMap.has(n))
        : [];

      if (Array.isArray(cell.bullets)) {
        for (const b of cell.bullets) {
          if (typeof b === 'string' && b.trim()) {
            const fallbackLine = meaningfulLines[0] ? getLineNumber(meaningfulLines[0]) : 1;
            const lines = cellLines.length > 0 ? cellLines : [fallbackLine];
            points.push({
              text: cleanPointText(`${rowLabel}: ${stripHtml(b)}`, 90),
              source_lines: lines,
              source_line: formatSourceRange(lines),
            });
          }
        }
      }

      if (Array.isArray(cell.formulas)) {
        for (const f of cell.formulas) {
          if (f && f.latex) {
            const fallbackLine = meaningfulLines[0] ? getLineNumber(meaningfulLines[0]) : 1;
            const lines = cellLines.length > 0 ? cellLines : [fallbackLine];
            points.push({
              text: cleanPointText(`${rowLabel}: ${stripHtml(f.latex)}`, 90),
              source_lines: lines,
              source_line: formatSourceRange(lines),
            });
          }
        }
      }
    }

    if (points.length > 0) {
      sections.push({
        heading: col.heading,
        is_rules: false,
        points,
      });
    }
  }

  // Relations section
  if (relations.length > 0) {
    const relPoints: CheatSheetPoint[] = [];
    for (const rel of relations) {
      const relLines = Array.isArray(rel.source_lines)
        ? rel.source_lines.filter((n: number) => lineMap.has(n))
        : [];
      const fallbackLine = meaningfulLines[0] ? getLineNumber(meaningfulLines[0]) : 1;
      const lines = relLines.length > 0 ? relLines : [fallbackLine];
      relPoints.push({
        text: cleanPointText(`${rel.latex} — ${stripHtml(rel.text || '')}`, 90),
        source_lines: lines,
        source_line: formatSourceRange(lines),
      });
    }
    if (relPoints.length > 0) {
      sections.push({
        heading: 'Key Relations',
        is_rules: false,
        points: relPoints,
      });
    }
  }

  return sections;
}

/**
 * Validates and sanitizes sections against the real note scope lines.
 * Drops invalid lines, drops points with zero valid lines, drops non-substring key_terms.
 */
export function validateAndSanitizeSections(
  rawSections: any[],
  scopeLines: ScopeLine[],
  lineMap: Map<number, ScopeLine>,
  units?: NoteLineUnit[]
): {
  validSections: CheatSheetSection[];
  citedLineNumbers: Set<number>;
  droppedPointCount: number;
} {
  const validSections: CheatSheetSection[] = [];
  const citedLineNumbers = new Set<number>();
  let droppedPointCount = 0;

  if (!Array.isArray(rawSections)) {
    return { validSections, citedLineNumbers, droppedPointCount };
  }

  for (const rawSec of rawSections) {
    if (!rawSec || typeof rawSec !== 'object') continue;
    const heading = stripHtml(String(rawSec.heading || 'Key Concepts')).slice(0, 100);

    const validPoints: CheatSheetPoint[] = [];

    if (Array.isArray(rawSec.points)) {
      for (const p of rawSec.points) {
        if (!p || typeof p !== 'object') {
          droppedPointCount++;
          continue;
        }

        const rawText = stripHtml(String(p.text || ''));
        if (!rawText) {
          droppedPointCount++;
          continue;
        }

        // Validate source_lines / source_units
        let rawSourceLines: any[] = [];
        if (Array.isArray(p.source_units)) {
          rawSourceLines = p.source_units;
        } else if (Array.isArray(p.source_lines)) {
          rawSourceLines = p.source_lines;
        } else if (p.source_unit) {
          rawSourceLines = [p.source_unit];
        } else if (p.source_line) {
          rawSourceLines = [p.source_line];
        }

        const mappedLines = units && units.length > 0
          ? mapUnitIdsToLineNumbers(rawSourceLines, units)
          : rawSourceLines.map((n) => (typeof n === 'string' ? parseInt(n.replace(/\D/g, ''), 10) : Number(n)));

        const validLines = mappedLines.filter((n) => Number.isInteger(n) && lineMap.has(n));

        if (validLines.length === 0) {
          droppedPointCount++;
          continue;
        }

        const uniqueLines = Array.from(new Set(validLines)).sort((a, b) => a - b);
        uniqueLines.forEach((n) => citedLineNumbers.add(n));

        const cleanedText = repairLatexControlChars(cleanPointText(rawText, 90), false);

        let sanitizedKeyTerms: string[] | undefined = undefined;
        if (Array.isArray(p.key_terms)) {
          const matchingTerms = p.key_terms
            .map((k: any) => stripHtml(String(k || '')))
            .filter((k: string) => k.length > 0 && cleanedText.includes(k));
          if (matchingTerms.length > 0) {
            sanitizedKeyTerms = Array.from(new Set(matchingTerms));
          }
        }

        const firstLineObj = lineMap.get(uniqueLines[0]);

        validPoints.push({
          text: cleanedText,
          source_lines: uniqueLines,
          source_line: formatSourceRangeCompact(uniqueLines),
          key_terms: sanitizedKeyTerms,
          note_id: firstLineObj?.note_id || null,
          line_in_note: firstLineObj?.line_in_note !== undefined ? firstLineObj.line_in_note : uniqueLines[0],
          note_label: firstLineObj?.note_label || null,
        });
      }
    }

    // Optional table validation
    let validColumns: string[] | undefined = undefined;
    let validRows: string[][] | undefined = undefined;
    let validTableSourceLines: number[] | undefined = undefined;

    if (Array.isArray(rawSec.columns) && rawSec.columns.length > 0 && Array.isArray(rawSec.rows) && rawSec.rows.length > 0) {
      validColumns = rawSec.columns.map((c: any) => stripHtml(String(c || ''))).filter(Boolean);
      validRows = rawSec.rows
        .filter((r: any) => Array.isArray(r))
        .map((r: any[]) => r.map((c: any) => stripHtml(String(c || ''))));

      if (Array.isArray(rawSec.source_units) || Array.isArray(rawSec.source_lines)) {
        const rawTableLines = rawSec.source_units || rawSec.source_lines;
        const mappedTableLines = units && units.length > 0
          ? mapUnitIdsToLineNumbers(rawTableLines, units)
          : rawTableLines.map((n: any) => (typeof n === 'string' ? parseInt(n.replace(/\D/g, ''), 10) : Number(n)));
        const tableLines: number[] = mappedTableLines.filter((n: number): n is number => Number.isInteger(n) && lineMap.has(n));
        const uniqueTableLines: number[] = Array.from(new Set<number>(tableLines)).sort((a, b) => a - b);
        uniqueTableLines.forEach((n) => citedLineNumbers.add(n));
        validTableSourceLines = uniqueTableLines;
      }
    }

    let isRules = Boolean(rawSec.is_rules);
    if (isRules) {
      const allSecLines = [
        ...validPoints.flatMap((p) => p.source_lines),
        ...(validTableSourceLines || []),
      ];
      if (allSecLines.length === 0) {
        isRules = false;
      } else {
        const hasRuleWords = allSecLines.some((n) => {
          const l = lineMap.get(n);
          return l && RULE_WORDS_REGEX.test(l.text);
        });
        if (!hasRuleWords && !rawSec.is_rules) {
          isRules = false;
        }
      }
    }

    if (validPoints.length > 0 || (validColumns && validRows && validRows.length > 0)) {
      validSections.push({
        heading,
        is_rules: isRules,
        points: validPoints,
        columns: validColumns,
        rows: validRows,
        source_lines: validTableSourceLines,
      });
    }
  }

  return { validSections, citedLineNumbers, droppedPointCount };
}

/**
 * Generates redesigned Cheat Sheet with layout detection (grid vs cards),
 * chunking, single merge, and gap-fill to achieve >= 90% meaningful line coverage.
 */
export async function generateCheatSheet(
  scopeLines: ScopeLine[],
  noteTitle: string,
  aiProvider: AIProvider,
  options?: GenerateCheatSheetOptions
): Promise<CheatSheetGenerationResult> {
  const startTime = Date.now();
  let geminiCallsCount = 0;
  let promptTokensTotal = 0;
  let outputTokensTotal = 0;

  // 1. Build line map and filter meaningful lines
  const lineMap = new Map<number, ScopeLine>();
  for (const l of scopeLines) {
    lineMap.set(getLineNumber(l), l);
  }

  const initialCoverage = calculateCoverage([], scopeLines);
  const meaningfulTotal = initialCoverage.meaningfulTotal;

  if (meaningfulTotal === 0) {
    return {
      data: {
        title: noteTitle,
        layout: 'cards',
        sections: [],
        uncovered_lines: [],
        meaningful_total: 0,
        meaningful_covered: 0,
        gap_fill_rounds: 0,
        total_gemini_calls: 0,
        total_duration_ms: 0,
        empty_reason: 'NO_READABLE_TEXT',
      },
      status: 'failed',
      message: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
      covers_lines: 0,
      total_lines: 0,
    };
  }

  // 2. Build NoteLineUnits and calculate adaptive call plan
  const units = buildNoteLineUnits(scopeLines);
  const nUnits = units.length;

  let chunkSize = 40;
  let nChunks = Math.ceil(nUnits / chunkSize);

  if (nChunks > 12) {
    chunkSize = Math.min(60, Math.ceil(nUnits / 12));
    nChunks = Math.ceil(nUnits / chunkSize);
  }

  let isLongNote = false;
  let longNoteMessage: string | undefined = undefined;
  let chunksToProcess = nChunks;

  if (nChunks > 12) {
    chunksToProcess = 12;
    isLongNote = true;
    longNoteMessage = 'This is a long note. The first part is organised; the rest is under More from your notes.';
  }

  console.log(`[CheatSheet] plan units=${nUnits} chunks=${chunksToProcess} chunk_size=${chunkSize} reserve=3`);

  // Build unit chunks
  const chunks: NoteLineUnit[][] = [];
  for (let i = 0; i < chunksToProcess; i++) {
    const start = i * chunkSize;
    const end = Math.min(units.length, start + chunkSize);
    chunks.push(units.slice(start, end));
  }

  // 3. Generate raw responses per chunk (max 2 parallel Gemini calls)
  let rawChunkResults: any[] = [];
  let hadChunkFailure = false;
  const failedChunkIndices: number[] = [];

  const runId = (options as any)?.runId || `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let stickyStyle: 'primary' | 'reask' = 'primary';

  async function executeChunkCall(
    chunkUnits: NoteLineUnit[],
    cIdx: number,
    totalChunks: number,
    style: 'primary' | 'reask' = stickyStyle
  ): Promise<{ failed: boolean; result: any; rescued?: boolean; style: 'primary' | 'reask' }> {
    if (geminiCallsCount >= MAX_CALLS_HARD_CAP) {
      return { failed: true, result: null, style };
    }
    if (options?.testSimulateChunkFail && cIdx === 1) {
      return { failed: true, result: null, style };
    }
    geminiCallsCount++;
    let outTokens = 0;
    let currentStyle = style;
    try {
      const prompt =
        currentStyle === 'reask'
          ? buildGapFillCardsPrompt(chunkUnits, noteTitle)
          : buildChunkPrompt(chunkUnits, noteTitle, totalChunks > 1, cIdx, totalChunks);
      const purpose = currentStyle === 'reask' ? 'cheat_sheet_reask' : 'cheat_sheet';
      let res = await callAIWithBackoff(aiProvider, prompt, CHEAT_SHEET_CARDS_SCHEMA, TIMEOUT_CHUNK_MS, 4, purpose);

      const resTokensIn = (res as any)?._usage?.tokensIn ?? (res as any)?.prompt_tokens ?? 0;
      const resTokensOut = (res as any)?._usage?.tokensOut ?? (res as any)?.output_tokens ?? 0;
      promptTokensTotal += resTokensIn;
      outputTokensTotal += resTokensOut;
      outTokens = resTokensOut;

      // Save raw response
      const rawText = (res as any)?._rawText || JSON.stringify(res);
      saveRawCheatSheetResponse(runId, currentStyle === 'reask' ? 'reask' : 'chunk', cIdx + 1, rawText);

      // Extract raw cards
      let rawCards: any[] = [];
      if (Array.isArray(res?.cards)) {
        rawCards = res.cards;
      } else if (Array.isArray(res?.sections)) {
        rawCards = res.sections;
      } else if (res?.grid || res?.layout === 'grid') {
        rawCards = convertGridToCardSections(res.grid || res, lineMap, scopeLines);
      }

      let rawUnitRefs = 0;
      let validUnitRefs = 0;
      for (const card of rawCards) {
        for (const p of card?.points || []) {
          const refs = p.source_units || p.source_lines || [];
          const refArr = Array.isArray(refs) ? refs : [refs];
          rawUnitRefs += refArr.length;
          validUnitRefs += parseUnitRef(refArr, units.length).length;
        }
      }

      let sanitized = validateAndSanitizeSections(rawCards, scopeLines, lineMap, units);
      let validCards = sanitized.validSections.length;
      let status: 'ok' | 'empty' | '429' | '503' | 'parse_error' = validCards > 0 ? 'ok' : 'empty';

      console.log(
        `[CheatSheet] chunk=${cIdx + 1} style=${currentStyle} units_sent=${chunkUnits.length} out_tokens=${outTokens} raw_cards=${rawCards.length} valid_cards=${validCards} raw_unit_refs=${rawUnitRefs} valid_unit_refs=${validUnitRefs} status=${status}`
      );

      // Re-ask logic (P4-L Item 4 & 5): if primary call returns empty cards, try re-ask if under cap
      let rescued = false;
      if (validCards === 0 && currentStyle === 'primary' && geminiCallsCount < MAX_CALLS_HARD_CAP) {
        console.log(`[CheatSheet] chunk=${cIdx + 1} WARNING empty or all cards dropped`);
        geminiCallsCount++;
        currentStyle = 'reask';
        try {
          const reaskPrompt = buildGapFillCardsPrompt(chunkUnits, noteTitle);
          const reaskRes = await callAIWithBackoff(aiProvider, reaskPrompt, CHEAT_SHEET_CARDS_SCHEMA, TIMEOUT_CHUNK_MS, 3, 'cheat_sheet_reask');
          const reTokensIn = (reaskRes as any)?._usage?.tokensIn ?? (reaskRes as any)?.prompt_tokens ?? 0;
          const reTokensOut = (reaskRes as any)?._usage?.tokensOut ?? (reaskRes as any)?.output_tokens ?? 0;
          promptTokensTotal += reTokensIn;
          outputTokensTotal += reTokensOut;
          outTokens = reTokensOut;

          const reaskRawText = (reaskRes as any)?._rawText || JSON.stringify(reaskRes);
          saveRawCheatSheetResponse(runId, 'reask', cIdx + 1, reaskRawText);

          let reaskCards: any[] = [];
          if (Array.isArray(reaskRes?.cards)) {
            reaskCards = reaskRes.cards;
          } else if (Array.isArray(reaskRes?.sections)) {
            reaskCards = reaskRes.sections;
          }

          let reaskRawRefs = 0;
          let reaskValidRefs = 0;
          for (const card of reaskCards) {
            for (const p of card?.points || []) {
              const refs = p.source_units || p.source_lines || [];
              const refArr = Array.isArray(refs) ? refs : [refs];
              reaskRawRefs += refArr.length;
              reaskValidRefs += parseUnitRef(refArr, units.length).length;
            }
          }

          const reaskSanitized = validateAndSanitizeSections(reaskCards, scopeLines, lineMap, units);
          const reaskValidCards = reaskSanitized.validSections.length;
          const reaskStatus: 'ok' | 'empty' = reaskValidCards > 0 ? 'ok' : 'empty';

          console.log(
            `[CheatSheet] chunk=${cIdx + 1} style=reask units_sent=${chunkUnits.length} out_tokens=${outTokens} raw_cards=${reaskCards.length} valid_cards=${reaskValidCards} raw_unit_refs=${reaskRawRefs} valid_unit_refs=${reaskValidRefs} status=${reaskStatus}`
          );

          if (reaskValidCards > 0) {
            res = reaskRes;
            rescued = true;
          } else {
            console.log(`[CheatSheet] chunk=${cIdx + 1} WARNING empty or all cards dropped`);
          }
        } catch (reaskErr: any) {
          console.warn(`[CheatSheet] Chunk ${cIdx + 1} re-ask failed:`, reaskErr.message);
        }
      } else if (validCards === 0) {
        console.log(`[CheatSheet] chunk=${cIdx + 1} WARNING empty or all cards dropped`);
      }

      return { failed: false, result: res, rescued, style: currentStyle };
    } catch (err: any) {
      if (isTruncatedError(err) && chunkUnits.length > 1) {
        console.log(`[CheatSheet] Chunk ${cIdx + 1} output truncated. Splitting chunk in half and retrying once per half...`);
        const mid = Math.ceil(chunkUnits.length / 2);
        const half1 = chunkUnits.slice(0, mid);
        const half2 = chunkUnits.slice(mid);
        const splitResults: any[] = [];
        let splitFailed = false;

        if (geminiCallsCount < MAX_CALLS_HARD_CAP) {
          geminiCallsCount++;
          try {
            const p1 = buildChunkPrompt(half1, noteTitle, true, cIdx, totalChunks + 1);
            const r1 = await callAIWithBackoff(aiProvider, p1, CHEAT_SHEET_CARDS_SCHEMA, TIMEOUT_CHUNK_MS, 4, 'cheat_sheet_split1');
            const tIn1 = (r1 as any)?._usage?.tokensIn ?? (r1 as any)?.prompt_tokens ?? 0;
            const tOut1 = (r1 as any)?._usage?.tokensOut ?? (r1 as any)?.output_tokens ?? 0;
            promptTokensTotal += tIn1;
            outputTokensTotal += tOut1;
            if (r1) splitResults.push(r1);
          } catch (e1: any) {
            console.error(`[CheatSheet] Chunk ${cIdx + 1} split half 1 failed:`, e1.message);
            splitFailed = true;
          }
        } else {
          splitFailed = true;
        }

        if (geminiCallsCount < MAX_CALLS_HARD_CAP) {
          geminiCallsCount++;
          try {
            const p2 = buildChunkPrompt(half2, noteTitle, true, cIdx, totalChunks + 1);
            const r2 = await callAIWithBackoff(aiProvider, p2, CHEAT_SHEET_CARDS_SCHEMA, TIMEOUT_CHUNK_MS, 4, 'cheat_sheet_split2');
            const tIn2 = (r2 as any)?._usage?.tokensIn ?? (r2 as any)?.prompt_tokens ?? 0;
            const tOut2 = (r2 as any)?._usage?.tokensOut ?? (r2 as any)?.output_tokens ?? 0;
            promptTokensTotal += tIn2;
            outputTokensTotal += tOut2;
            if (r2) splitResults.push(r2);
          } catch (e2: any) {
            console.error(`[CheatSheet] Chunk ${cIdx + 1} split half 2 failed:`, e2.message);
            splitFailed = true;
          }
        } else {
          splitFailed = true;
        }

        return { failed: splitFailed && splitResults.length === 0, result: splitResults.length === 1 ? splitResults[0] : { splitResults }, style: currentStyle };
      }

      let errStatus: '429' | '503' | 'parse_error' | 'empty' = 'empty';
      if (err.status === 429 || err.code === 'AI_RATE_LIMIT') errStatus = '429';
      else if (err.status === 503 || err.code === 'AI_SERVICE_UNAVAILABLE') errStatus = '503';
      else if (err.code === 'INVALID_AI_OUTPUT') errStatus = 'parse_error';

      console.log(
        `[CheatSheet] chunk=${cIdx + 1} style=${currentStyle} units_sent=${chunkUnits.length} out_tokens=0 raw_cards=0 valid_cards=0 raw_unit_refs=0 valid_unit_refs=0 status=${errStatus}`
      );
      console.log(`[CheatSheet] chunk=${cIdx + 1} WARNING empty or all cards dropped`);

      if (err.rawText) {
        saveRawCheatSheetResponse(runId, currentStyle === 'reask' ? 'reask' : 'chunk', cIdx + 1, err.rawText);
      }
      console.error(`[CheatSheet] Chunk ${cIdx + 1} failed:`, err.message);
      return { failed: true, result: null, style: currentStyle };
    }
  }

  if (chunks.length === 1) {
    const res = await executeChunkCall(chunks[0], 0, 1, stickyStyle);
    if (res.failed || !res.result) {
      hadChunkFailure = true;
      failedChunkIndices.push(0);
    } else {
      rawChunkResults.push(res.result);
    }
  } else {
    // Run chunk 0 first sequentially to determine sticky style
    const firstRes = await executeChunkCall(chunks[0], 0, chunks.length, stickyStyle);
    if (firstRes.rescued) {
      stickyStyle = 'reask';
    }
    if (firstRes.failed || !firstRes.result) {
      hadChunkFailure = true;
      failedChunkIndices.push(0);
    } else {
      rawChunkResults.push(firstRes.result);
    }

    // Remaining chunks run with concurrency limit = 2
    const remainingChunks = chunks.slice(1);
    const chunkResults = await runWithConcurrency(remainingChunks, AI_MAX_PARALLEL, async (chunkUnits, relIdx) => {
      const cIdx = relIdx + 1;
      if (geminiCallsCount >= MAX_CALLS_HARD_CAP) {
        return { failed: true, result: null, style: stickyStyle };
      }
      return executeChunkCall(chunkUnits, cIdx, chunks.length, stickyStyle);
    });

    for (let relIdx = 0; relIdx < chunkResults.length; relIdx++) {
      const r = chunkResults[relIdx];
      const cIdx = relIdx + 1;
      if (r.rescued) {
        stickyStyle = 'reask';
      }
      if (r.failed || !r.result) {
        hadChunkFailure = true;
        failedChunkIndices.push(cIdx);
      } else {
        if (r.result.splitResults) {
          rawChunkResults.push(...r.result.splitResults);
        } else {
          rawChunkResults.push(r.result);
        }
      }
    }
  }

  // 4. Multi-page architecture & layout determination
  const pages: CheatSheetPage[] = [];
  let chosenLayout: CheatSheetLayout = 'cards';
  let downgradedToCards = false;

  for (let cIdx = 0; cIdx < rawChunkResults.length; cIdx++) {
    const r = rawChunkResults[cIdx];
    if (!r) continue;
    const defaultPageTitle = `${noteTitle} — Sheet ${pages.length + 1}`;

    if (r.layout === 'grid' || r.grid) {
      let rawGrid = r.grid || r;
      let pageTitle = r.grid?.title || r.title || defaultPageTitle;
      let gridValidation = validateAndSanitizeGrid(rawGrid, scopeLines, lineMap, pageTitle, units);
      if (gridValidation.isValid && gridValidation.validGrid) {
        pages.push({
          page_num: pages.length + 1,
          title: pageTitle,
          kind: 'grid',
          grid: gridValidation.validGrid,
          layout_reason: 'chunk has comparable topics',
        });
        continue;
      }

      // If invalid grid, attempt ONE targeted repair if under call cap
      if (!gridValidation.isValid && geminiCallsCount < MAX_CALLS_HARD_CAP) {
        geminiCallsCount++;
        try {
          const repairPrompt = buildGridRepairPrompt(
            [gridValidation.downgradeReason || 'Grid validation failed'],
            rawGrid,
            scopeLines,
            noteTitle
          );
          const repairRes = await callAIWithBackoff(aiProvider, repairPrompt, CHEAT_SHEET_SCHEMA, TIMEOUT_CHUNK_MS, 4, 'cheat_sheet_repair');
          if (repairRes?.prompt_tokens) promptTokensTotal += repairRes.prompt_tokens;
          if (repairRes?.output_tokens) outputTokensTotal += repairRes.output_tokens;
          if (repairRes?.grid || repairRes?.layout === 'grid') {
            const repRawGrid = repairRes.grid || repairRes;
            const repVal = validateAndSanitizeGrid(repRawGrid, scopeLines, lineMap, repRawGrid?.title || pageTitle, units);
            if (repVal.isValid && repVal.validGrid) {
              pages.push({
                page_num: pages.length + 1,
                title: repRawGrid.title || pageTitle,
                kind: 'grid',
                grid: repVal.validGrid,
                layout_reason: 'repaired successfully',
              });
              continue;
            }
          }
        } catch (repErr: any) {
          console.warn(`[CheatSheet] Repair attempt failed:`, repErr.message);
        }
      }

      // Downgrade to cards page
      downgradedToCards = true;
      const rawSecs = convertGridToCardSections(rawGrid, lineMap, scopeLines);
      const sanitized = validateAndSanitizeSections(rawSecs, scopeLines, lineMap, units);
      if (sanitized.validSections.length > 0) {
        pages.push({
          page_num: pages.length + 1,
          title: pageTitle,
          kind: 'cards',
          sections: sanitized.validSections,
          downgradedToCards: true,
          layout_reason: `grid validation failed: ${gridValidation.downgradeReason || 'unknown'}`,
        });
        continue;
      }
    }

    // Cards chunk
    const rawSecs = Array.isArray(r.cards)
      ? r.cards
      : Array.isArray(r.sections)
      ? r.sections
      : convertGridToCardSections(r.grid || r, lineMap, scopeLines);
    const pageTitle = r.title || defaultPageTitle;
    const sanitized = validateAndSanitizeSections(rawSecs, scopeLines, lineMap, units);
    if (sanitized.validSections.length > 0) {
      pages.push({
        page_num: pages.length + 1,
        title: pageTitle,
        kind: 'cards',
        sections: sanitized.validSections,
        layout_reason: r.layout_reason || 'chunk has no comparable topics',
      });
    }
  }

  // 5. Gap-Fill Page:
  let citedSoFar = new Set<number>();
  for (const p of pages) {
    if (p.grid) {
      for (const c of p.grid.cells || []) (c.source_lines || []).forEach((n: number) => citedSoFar.add(n));
      for (const rel of p.grid.relations || []) (rel.source_lines || []).forEach((n: number) => citedSoFar.add(n));
    }
    if (p.sections) {
      for (const s of p.sections) {
        for (const pt of s.points || []) (pt.source_lines || []).forEach((n: number) => citedSoFar.add(n));
      }
    }
  }

  const uncoveredUnits = units.filter((u) => !u.line_numbers.some((n) => citedSoFar.has(n)));
  const remainingBudget = MAX_CALLS_HARD_CAP - geminiCallsCount;
  let gapFillRounds = 0;
  let gapFillAddedLines = 0;

  if (uncoveredUnits.length >= 6 && remainingBudget >= 1 && geminiCallsCount < MAX_CALLS_HARD_CAP) {
    gapFillRounds++;
    geminiCallsCount++;
    try {
      const hasDropTrigger = scopeLines.some((l) => (l.text || '').includes('test_drop_lines'));
      const gapPrompt = buildGapFillCardsPrompt(uncoveredUnits, noteTitle + (hasDropTrigger ? ' test_drop_lines' : ''));
      const gapRes = await callAIWithBackoff(aiProvider, gapPrompt, CHEAT_SHEET_CARDS_SCHEMA, TIMEOUT_CHUNK_MS, 3, 'gap_fill_page');
      const gapTokensIn = (gapRes as any)?._usage?.tokensIn ?? (gapRes as any)?.prompt_tokens ?? 0;
      const gapTokensOut = (gapRes as any)?._usage?.tokensOut ?? (gapRes as any)?.output_tokens ?? 0;
      promptTokensTotal += gapTokensIn;
      outputTokensTotal += gapTokensOut;

      const gapRawText = (gapRes as any)?._rawText || JSON.stringify(gapRes);
      saveRawCheatSheetResponse(runId, 'gap_fill_page', 1, gapRawText);

      const rawGapCards = Array.isArray(gapRes?.cards)
        ? gapRes.cards
        : Array.isArray(gapRes?.sections)
        ? gapRes.sections
        : [];

      if (rawGapCards.length > 0) {
        const gapSanitized = validateAndSanitizeSections(rawGapCards, scopeLines, lineMap, units);
        if (gapSanitized.validSections.length > 0) {
          pages.push({
            page_num: pages.length + 1,
            title: 'More key points',
            kind: 'cards',
            sections: gapSanitized.validSections,
            layout_reason: 'gap-fill for uncovered units',
          });
          gapFillAddedLines += gapSanitized.citedLineNumbers.size;
        }
      }
    } catch (err: any) {
      console.warn('[CheatSheet] Gap-fill page failed:', err.message);
    }
  }

  // 6. SINGLE SOURCE OF TRUTH (Item 5)
  const finalCitedLines = new Set<number>();
  let finalValidGrid: CheatSheetGridData | undefined = undefined;
  const allSections: CheatSheetSection[] = [];

  for (const p of pages) {
    if (p.kind === 'grid' && p.grid) {
      if (!finalValidGrid) finalValidGrid = p.grid;
      for (const c of p.grid.cells || []) (c.source_lines || []).forEach((n: number) => finalCitedLines.add(n));
      for (const rel of p.grid.relations || []) (rel.source_lines || []).forEach((n: number) => finalCitedLines.add(n));
    }
    if (p.sections && Array.isArray(p.sections)) {
      for (const s of p.sections) {
        allSections.push(s);
        for (const pt of s.points || []) (pt.source_lines || []).forEach((n: number) => finalCitedLines.add(n));
        if (s.source_lines) s.source_lines.forEach((n: number) => finalCitedLines.add(n));
      }
    }
  }

  if (pages.length > 0) {
    chosenLayout = pages[0].kind;
  } else {
    chosenLayout = 'cards';
  }

  const finalCov = calculateCoverage(finalCitedLines, scopeLines);
  const finalUncoveredUnits = units.filter((u) => !u.line_numbers.some((n) => finalCitedLines.has(n)));
  const remainderLines: RemainderLine[] = finalUncoveredUnits.map((u) => ({
    line_no: u.line_numbers[0],
    line_numbers: u.line_numbers,
    range_label: u.range_label,
    text: u.text,
  }));

  // Never zero fallback (Item 5 & Item 6)
  let finalLayoutReason = '';
  if (pages.length > 0) {
    finalLayoutReason = pages.map((p, i) => `page ${i + 1}: ${p.layout_reason || p.kind}`).join('; ');
  } else {
    finalLayoutReason = 'all lines placed in remainder';
    isLongNote = true;
    longNoteMessage = longNoteMessage || 'The AI could not organise these notes into cards; all lines are listed under More from your notes.';
  }

  if (geminiCallsCount >= MAX_CALLS_HARD_CAP || chunksToProcess < nChunks) {
    isLongNote = true;
    longNoteMessage = longNoteMessage || 'This is a long note. The first part is organised; the rest is under More from your notes.';
  }

  const hasAnyCardOrGrid = allSections.length > 0 || (finalValidGrid !== undefined && finalValidGrid.columns.length >= 2);
  const hasContent = hasAnyCardOrGrid || (meaningfulTotal > 0 && remainderLines.length > 0);

  const status: 'draft' | 'partial' | 'failed' = hasContent
    ? (hadChunkFailure ? 'partial' : 'draft')
    : 'failed';

  const message = (status === 'partial')
    ? 'Made a partial cheat sheet from some notes. Check the failed parts, then retry.'
    : (status === 'failed')
    ? 'Nothing could be made from these notes. Check that the notes have enough text, then retry.'
    : undefined;

  const layoutLogged = pages.length > 1 ? 'multi' : chosenLayout;
  const capHit = geminiCallsCount >= MAX_CALLS_HARD_CAP ? 'yes' : 'no';
  console.log(`[CheatSheet] layout=${layoutLogged} pages=${pages.length} downgraded=${downgradedToCards} reason=${finalLayoutReason} organised=${finalCov.coveredCount}/${finalCov.meaningfulTotal} calls=${geminiCallsCount} chunks_failed=${failedChunkIndices.length} cap_hit=${capHit}`);

  const data: CheatSheetData = {
    title: noteTitle,
    layout: chosenLayout,
    layout_reason: finalLayoutReason,
    downgradedToCards: downgradedToCards || undefined,
    grid: chosenLayout === 'grid' ? finalValidGrid : undefined,
    sections: allSections,
    pages: pages.length > 0 ? pages : undefined,
    uncovered_lines: finalCov.uncoveredLines.map((u) => ({ line_number: u.line_number, snippet: u.snippet })),
    remainder_lines: remainderLines,
    meaningful_total: finalCov.meaningfulTotal,
    meaningful_covered: finalCov.coveredCount,
    gap_fill_rounds: gapFillRounds,
    gap_fill_added_lines: gapFillAddedLines,
    total_gemini_calls: geminiCallsCount,
    total_duration_ms: Date.now() - startTime,
    partial_reason: status === 'partial' ? message : undefined,
    is_long_note: isLongNote || undefined,
    long_note_message: longNoteMessage || undefined,
  };

  return {
    data,
    status,
    message,
    covers_lines: finalCov.coveredCount,
    total_lines: finalCov.meaningfulTotal,
    prompt_tokens: promptTokensTotal,
    output_tokens: outputTokensTotal,
  };
}

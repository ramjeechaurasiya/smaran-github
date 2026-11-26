import { ScopeLine, getLineNumber } from './noteUtils.js';
import { isMeaningfulLine, isFormulaLine } from './coverage.js';

export interface NoteLineUnit {
  id: string; // e.g. "U1"
  unit_index: number; // 1, 2, ...
  text: string; // joined with single spaces
  line_numbers: number[]; // original line numbers in order
  range_label: string; // e.g. "L168-171"
}

/**
 * Checks if a line starts with a bullet point or numbered list item.
 */
export function isBulletLine(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  // Bullets like -, *, +, •, ●, ○, ▪, ▫, or 1., 1), 1.1, a., a), (i), (1), (a)
  return /^(?:[-*+•●○▪▫]|\d+(?:\.\d+)*[\.\)]|[a-zA-Z][\.\)]|\([a-zA-Z\divxLCDM]+\))\s+/i.test(t);
}

/**
 * Checks if a line starts a question or answer block.
 */
export function isQuestionLine(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  return /^(?:Q\s*[\.:\d]|Question\b|Ans\s*[\.:\d]|Answer\b)/i.test(t);
}

/**
 * Checks if a line is a title or heading.
 */
export function isHeadingLine(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  if (/^#{1,6}\s+/.test(t)) return true;
  // Patterns like "CHAPTER 1:", "SECTION 2", "TOPIC 3:"
  if (/^(?:chapter|section|unit|topic|part)\s+\d+/i.test(t)) return true;
  // All-caps short headings without terminal punctuation
  if (t.length >= 3 && t.length <= 40 && t === t.toUpperCase() && !/[.?!:;]$/.test(t) && !/=/.test(t)) {
    return true;
  }
  return false;
}

/**
 * Checks if text ends with terminal punctuation (. ? ! : ;)
 * Distinguishes true sentence-ending periods from common abbreviations like S.F., e.g., i.e., etc.
 */
export function endsWithTerminalPunctuation(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  if (!t) return false;
  if (/[?!:;]$/.test(t)) return true;
  if (/\.$/.test(t)) {
    // Multi-letter abbreviations with dots like S.F., e.g., i.e., etc.
    if (/\b(?:[A-Za-z]\.[A-Za-z]\.|e\.g\.|i\.e\.|etc\.|vs\.|fig\.|no\.|dr\.|mr\.|mrs\.|prof\.|approx\.)$/i.test(t)) {
      return false;
    }
    // Single initial or dotted acronym at end like "least S.F."
    if (/\b[a-zA-Z]\.[a-zA-Z]\.$/i.test(t)) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Formats a contiguous or discontiguous list of line numbers into a compact range chip
 * e.g. [168, 169, 170, 171] -> "L168-171"
 * e.g. [14] -> "L14"
 * e.g. [1, 2, 5] -> "L1-2, L5"
 */
export function formatSourceRangeCompact(lineNumbers: number[]): string {
  if (!lineNumbers || lineNumbers.length === 0) return '';
  const sorted = Array.from(new Set(lineNumbers.filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b);
  if (sorted.length === 0) return '';

  const groups: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      if (start === prev) {
        groups.push(`L${start}`);
      } else {
        groups.push(`L${start}-${prev}`);
      }
      start = cur;
      prev = cur;
    }
  }

  if (start === prev) {
    groups.push(`L${start}`);
  } else {
    groups.push(`L${start}-${prev}`);
  }

  return groups.join(', ');
}

/**
 * Word count helper
 */
export function wordCount(s: string): number {
  if (!s || !s.trim()) return 0;
  return s.trim().split(/\s+/).length;
}

/**
 * Merges consecutive broken note line fragments into cohesive units.
 * Deterministic, server-side, 0 AI calls.
 *
 * Rules:
 * - A unit is 1 to 6 consecutive original meaningful lines, in order, joined with single spaces.
 * - Max ~60 words per unit.
 * - Merge into previous unit when:
 *     1. Previous unit does NOT end with . ? ! : or ;
 *     2. AND (next line starts lowercase OR previous unit is shorter than ~12 words and does not look like a heading/bullet/Q)
 * - NEVER merge across:
 *     - a blank/non-meaningful line (line numbers must be strictly consecutive)
 *     - a heading (isHeadingLine)
 *     - a formula line (isFormulaLine)
 *     - a "Q." start (isQuestionLine)
 *     - two bullet items (if prev unit already has a bullet and cur is a bullet)
 */
export function buildNoteLineUnits(rawLines: (ScopeLine | string)[]): NoteLineUnit[] {
  if (!rawLines || rawLines.length === 0) return [];

  // Normalize input into { line_number, text }
  const normalizedLines: { line_number: number; text: string }[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const item = rawLines[i];
    if (typeof item === 'string') {
      normalizedLines.push({ line_number: i + 1, text: item });
    } else if (item && typeof item === 'object') {
      const lineNo = getLineNumber(item);
      normalizedLines.push({ line_number: lineNo > 0 ? lineNo : i + 1, text: item.text || '' });
    }
  }

  const units: NoteLineUnit[] = [];
  let currentUnitLines: { line_number: number; text: string }[] = [];

  const flushCurrentUnit = () => {
    if (currentUnitLines.length === 0) return;
    const lineNums = currentUnitLines.map((l) => l.line_number);
    const joinedText = currentUnitLines.map((l) => l.text.trim()).filter(Boolean).join(' ');
    const unitIndex = units.length + 1;
    units.push({
      id: `U${unitIndex}`,
      unit_index: unitIndex,
      text: joinedText,
      line_numbers: lineNums,
      range_label: formatSourceRangeCompact(lineNums),
    });
    currentUnitLines = [];
  };

  for (let i = 0; i < normalizedLines.length; i++) {
    const cur = normalizedLines[i];
    const curText = (cur.text || '').trim();

    // Check if meaningful
    if (!isMeaningfulLine(curText)) {
      // Non-meaningful/blank line breaks continuity
      flushCurrentUnit();
      continue;
    }

    if (currentUnitLines.length === 0) {
      currentUnitLines.push(cur);
      // If single line is heading or formula, it stands alone
      if (isHeadingLine(curText) || isFormulaLine(curText) || isQuestionLine(curText)) {
        flushCurrentUnit();
      }
      continue;
    }

    // We have an existing unit candidate
    const prevLine = currentUnitLines[currentUnitLines.length - 1];
    const prevUnitText = currentUnitLines.map((l) => l.text.trim()).join(' ');

    const isConsecutive = cur.line_number === prevLine.line_number + 1;
    const underLineLimit = currentUnitLines.length < 6;
    const combinedWords = wordCount(prevUnitText + ' ' + curText);
    const underWordLimit = combinedWords <= 60;

    const prevEndsWithPunct = endsWithTerminalPunctuation(prevUnitText);
    const curStartsLowercase = /^[a-z]/.test(curText);

    const prevLooksLikeHeading =
      isHeadingLine(prevUnitText) ||
      isBulletLine(prevUnitText) ||
      isQuestionLine(prevUnitText);

    const prevIsShort = wordCount(prevUnitText) < 12 && !prevLooksLikeHeading;

    const isHardBoundary =
      isHeadingLine(curText) ||
      isFormulaLine(curText) ||
      isQuestionLine(curText) ||
      (isBulletLine(curText) && isBulletLine(prevUnitText)); // don't merge two distinct bullet items

    const canMerge =
      isConsecutive &&
      underLineLimit &&
      underWordLimit &&
      !isHardBoundary &&
      !prevEndsWithPunct &&
      (curStartsLowercase || prevIsShort);

    if (canMerge) {
      currentUnitLines.push(cur);
    } else {
      flushCurrentUnit();
      currentUnitLines.push(cur);
      if (isHeadingLine(curText) || isFormulaLine(curText) || isQuestionLine(curText)) {
        flushCurrentUnit();
      }
    }
  }

  flushCurrentUnit();
  return units;
}

/**
 * Tolerant unit reference parser.
 * Accepts: "U12", "u12", "U 12", "12", 12, "U3-U5", "U3-5", "3-5", "U3 to U5", "U3,U4", ["U3", "U4"]
 * Ignores line labels like "L168-171" or "L14".
 * Drops out-of-range numbers (> maxUnit or <= 0).
 * Safely returns [] on garbage (null, undefined, {}, "abc", -1, 0, 9999).
 * Returns unique sorted array of unit index numbers.
 */
export function parseUnitRef(value: any, maxUnit?: number): number[] {
  if (value === null || value === undefined) return [];

  const results = new Set<number>();

  function addValid(n: number) {
    if (Number.isInteger(n) && n > 0) {
      if (maxUnit === undefined || maxUnit <= 0 || n <= maxUnit) {
        results.add(n);
      }
    }
  }

  function processItem(item: any): void {
    if (item === null || item === undefined) return;

    if (Array.isArray(item)) {
      for (const sub of item) {
        processItem(sub);
      }
      return;
    }

    if (typeof item === 'number') {
      addValid(item);
      return;
    }

    if (typeof item !== 'string') {
      return; // ignore objects, booleans, functions, etc.
    }

    const str = item.trim();
    if (!str) return;

    // Split by comma or semicolon or newline if multiple units are in one string
    if (str.includes(',') || str.includes(';') || str.includes('\n')) {
      const parts = str.split(/[,;\n]+/);
      for (const p of parts) {
        processItem(p.trim());
      }
      return;
    }

    // Ignore line labels: strings starting with 'L' or 'l' followed immediately by digits or range (e.g. "L168-171", "L14", "l5")
    if (/^l\s*\d/i.test(str)) {
      return;
    }

    // Range patterns: "U3-U5", "U3-5", "3-5", "U3 to U5", "u3 to u5"
    const rangeMatch = str.match(/^u?\s*(\d+)\s*(?:-|to)\s*u?\s*(\d+)$/i);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const [min, max] = start <= end ? [start, end] : [end, start];
      for (let i = min; i <= max; i++) {
        addValid(i);
      }
      return;
    }

    // Single unit patterns: "U12", "u12", "U 12", "12"
    const singleMatch = str.match(/^u?\s*(\d+)$/i);
    if (singleMatch) {
      addValid(parseInt(singleMatch[1], 10));
      return;
    }

    // Garbage text (e.g. "abc", "random") - do nothing
  }

  processItem(value);

  return Array.from(results).sort((a, b) => a - b);
}

/**
 * Maps an array of unit IDs (e.g. ["U1", "U2"]) back to unique original line numbers in order.
 */
export function mapUnitIdsToLineNumbers(unitIds: (string | number)[], units: NoteLineUnit[]): number[] {
  if (!unitIds || unitIds.length === 0) return [];
  const maxUnit = units.length;
  const parsedIndices = parseUnitRef(unitIds, maxUnit);

  const lineNumbers = new Set<number>();
  for (const idx of parsedIndices) {
    const u = units[idx - 1];
    if (u) {
      u.line_numbers.forEach((n) => lineNumbers.add(n));
    }
  }

  // Fallback: If parsedIndices was empty because unitIds contains direct line numbers (e.g. [168, 169]),
  // check if any of the items are valid line numbers directly
  if (lineNumbers.size === 0) {
    for (const item of unitIds) {
      if (typeof item === 'number' && Number.isInteger(item) && item > 0) {
        lineNumbers.add(item);
      } else if (typeof item === 'string') {
        const lMatch = item.trim().match(/^L?(\d+)$/i);
        if (lMatch) {
          const num = parseInt(lMatch[1], 10);
          if (Number.isInteger(num) && num > 0) {
            lineNumbers.add(num);
          }
        }
      }
    }
  }

  return Array.from(lineNumbers).sort((a, b) => a - b);
}

export interface AdaptiveCallPlan {
  nUnits: number;
  chunkSize: number;
  chunk_size: number;
  nChunks: number;
  chunks_count: number;
  chunksToProcess: number;
  isLongNote: boolean;
  is_long_note: boolean;
  reserve: number;
  maxCalls: number;
}

/**
 * Adaptive call plan calculation shared by cheat sheet, flashcards and quiz.
 * Plan: about 40 units per chunk (grow to 60), reserve 3 calls, cap 12 chunk calls, long-note flag.
 * Total calls never exceed 15; when budget ends remaining units go to server-built remainder.
 */
export function calculateAdaptiveCallPlan(nUnits: number, reserve = 3, maxCalls = 15): AdaptiveCallPlan {
  let chunkSize = 40;
  let nChunks = Math.ceil(nUnits / chunkSize);
  const maxChunkCalls = Math.max(1, maxCalls - reserve); // 12

  if (nChunks > maxChunkCalls) {
    chunkSize = Math.min(60, Math.ceil(nUnits / maxChunkCalls));
    nChunks = Math.min(maxChunkCalls, Math.ceil(nUnits / chunkSize));
  }

  const chunksToProcess = Math.min(nChunks, maxChunkCalls);
  const isLongNote = nUnits > chunksToProcess * chunkSize || Math.ceil(nUnits / 40) > maxChunkCalls;

  return {
    nUnits,
    chunkSize,
    chunk_size: chunkSize,
    nChunks: chunksToProcess,
    chunks_count: chunksToProcess,
    chunksToProcess,
    isLongNote,
    is_long_note: isLongNote,
    reserve,
    maxCalls,
  };
}

const COMMON_STOPWORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'all', 'and', 'any', 'are', 'aren',
  'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'cannot',
  'could', 'couldn', 'did', 'didn', 'does', 'doesn', 'doing', 'don', 'down', 'during',
  'each', 'few', 'for', 'from', 'further', 'had', 'hadn', 'has', 'hasn', 'have', 'haven',
  'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how',
  'into', 'is', 'isn', 'it', 'its', 'itself', 'let', 'me', 'more', 'most', 'mustn',
  'my', 'myself', 'no', 'nor', 'not', 'off', 'on', 'once', 'only', 'or', 'other',
  'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'shan', 'she',
  'should', 'shouldn', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs',
  'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through',
  'to', 'too', 'under', 'until', 'up', 'very', 'was', 'wasn', 'we', 'were', 'weren',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'with', 'won',
  'would', 'wouldn', 'you', 'your', 'yours', 'yourself', 'yourselves', 'also', 'note',
  'notes', 'chapter', 'section', 'topic', 'page', 'pages', 'example', 'examples'
]);

export interface ClozeTokenResult {
  token: string;
  kind: 'number_unit' | 'formula' | 'capitalized' | 'word';
  index: number;
}

/**
 * Cloze rule: blanks ONE key token in the unit text:
 * 1) number with unit (or power/percentage)
 * 2) formula symbol / bracketed dimension
 * 3) capitalised term
 * 4) longest non-stopword of 5 or more letters
 * Deterministic.
 */
export function extractClozeToken(unitText: string): ClozeTokenResult | null {
  if (!unitText || !unitText.trim()) return null;
  const text = unitText.trim();

  // 1. Number with unit: e.g. "0.1 mm", "0.01 cm", "1.66 * 10^-27 kg", "100%", "5 kg", "10 m", "10^b", "10 V"
  const numUnitRegex = /\b(\d+(?:\.\d+)?(?:\s*(?:\*|x)\s*10\^[-+]?\d+)?\s*(?:mm|cm|m|km|g|kg|u|rad|sr|s|ms|ns|A|mA|K|mol|cd|AU|ly|pc|Hz|kHz|MHz|GHz|N|J|kJ|W|kW|MW|Pa|kPa|V|mV|kV|Ω|ohm|pF|uF|μF|F|H|mH|T|eV|keV|MeV|%|°C|°))\b/i;
  const numUnitMatch = text.match(numUnitRegex);
  if (numUnitMatch && numUnitMatch.index !== undefined) {
    return {
      token: numUnitMatch[1],
      kind: 'number_unit',
      index: numUnitMatch.index + numUnitMatch[0].indexOf(numUnitMatch[1]),
    };
  }

  // Standalone numbers with powers or percentages: e.g. "10^-15", "10^3", "10^(b+1)"
  const powerMatch = text.match(/\b(10\^[-+]?\([a-zA-Z0-9_+-]+\)|10\^[-+]?[a-zA-Z0-9_]+)\b/);
  if (powerMatch && powerMatch.index !== undefined) {
    return {
      token: powerMatch[1],
      kind: 'number_unit',
      index: powerMatch.index,
    };
  }

  // 2. Formula symbol / dimension: e.g. "[M^0 L^1 T^-1]", "dtheta", "dOmega", "Delta Z", "pi"
  const dimMatch = text.match(/(\[[MLTI\d\s\^\-\+\*\/]+\])/);
  if (dimMatch && dimMatch.index !== undefined) {
    return {
      token: dimMatch[1],
      kind: 'formula',
      index: dimMatch.index,
    };
  }

  const symMatch = text.match(/\b(dtheta|dOmega|Delta\s+[A-Za-z]|Delta|theta|Omega|lambda|pi)\b/);
  if (symMatch && symMatch.index !== undefined) {
    return {
      token: symMatch[1],
      kind: 'formula',
      index: symMatch.index,
    };
  }

  // 3. Capitalised term (word starting with capital letter >= 3 chars, not in stopword list)
  const capRegex = /\b([A-Z][a-zA-Z0-9_-]{2,})\b/g;
  let capMatch: RegExpExecArray | null;
  while ((capMatch = capRegex.exec(text)) !== null) {
    const word = capMatch[1];
    if (!COMMON_STOPWORDS.has(word.toLowerCase())) {
      return {
        token: word,
        kind: 'capitalized',
        index: capMatch.index,
      };
    }
  }

  // 4. Longest non-stopword of 5 or more letters
  const wordRegex = /\b([a-zA-Z]{5,})\b/g;
  let bestWord = '';
  let bestIdx = -1;
  let wMatch: RegExpExecArray | null;
  while ((wMatch = wordRegex.exec(text)) !== null) {
    const w = wMatch[1];
    if (!COMMON_STOPWORDS.has(w.toLowerCase())) {
      if (w.length > bestWord.length) {
        bestWord = w;
        bestIdx = wMatch.index;
      }
    }
  }
  if (bestWord) {
    return {
      token: bestWord,
      kind: 'word',
      index: bestIdx,
    };
  }

  return null;
}

/**
 * Builds cloze flashcard front and back deterministically.
 * Front blanks ONE key token with "____".
 * Back shows the full verbatim unit text.
 * If no token qualifies: front = first half of text + "...", back = full text.
 */
export function buildClozeFlashcard(unitText: string): { front: string; back: string } {
  const cloze = extractClozeToken(unitText);
  if (cloze && cloze.token) {
    const idx = unitText.indexOf(cloze.token);
    if (idx !== -1) {
      const front = unitText.slice(0, idx) + '____' + unitText.slice(idx + cloze.token.length);
      return { front, back: unitText };
    }
  }
  const halfLen = Math.ceil(unitText.length / 2);
  const front = unitText.slice(0, halfLen).trim() + '...';
  return { front, back: unitText };
}

/**
 * Deterministic PRNG using Mulberry32 algorithm.
 * Generates float in [0, 1) deterministically from seed string or number.
 */
export function createDeterministicRng(seedInput: string | number): () => number {
  let h = 0;
  if (typeof seedInput === 'number') {
    h = seedInput | 0;
  } else {
    const str = String(seedInput);
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(31, h) + str.charCodeAt(i) | 0;
    }
  }
  let a = h >>> 0;
  return function() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Fisher-Yates shuffle of options.
 * Recomputes correct_index to point to the new location of the correct option.
 */
export function shuffleOptionsDeterministically(
  options: string[],
  correctIndex: number,
  seed: string | number
): { options: string[]; correct_index: number } {
  if (!options || options.length <= 1) {
    return { options: [...(options || [])], correct_index: Math.max(0, correctIndex) };
  }

  const rng = createDeterministicRng(seed);
  const items = [...options];
  const originalIndices = items.map((_, i) => i);

  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
    [originalIndices[i], originalIndices[j]] = [originalIndices[j], originalIndices[i]];
  }

  const newCorrectIndex = originalIndices.indexOf(correctIndex);
  return {
    options: items,
    correct_index: newCorrectIndex >= 0 ? newCorrectIndex : 0,
  };
}

export interface ServerQuizQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  source_units: string[];
  source_lines: number[];
  source_line: number;
  is_server_built: true;
}

export interface ReviseUnitItem {
  unit_index: number;
  ref: string;
  text: string;
  range_label: string;
  line_numbers: number[];
}

/**
 * Content guarantee for quiz:
 * After AI questions, units not covered get server-built fill-in-the-blank questions
 * with no AI call:
 * - Blank ONE key token (cloze rule)
 * - 4 options: correct token + 3 distractor tokens of the SAME kind from OTHER units of the note
 * - Seeded shuffle of the 4 options
 * - If fewer than 3 valid distractors exist, unit goes to revise list instead.
 */
export function buildServerQuizQuestionsAndReviseList(
  allUnits: NoteLineUnit[],
  coveredUnitRefsOrLines: Set<string | number>
): { serverQuestions: ServerQuizQuestion[]; reviseUnits: ReviseUnitItem[] } {
  if (!allUnits || allUnits.length === 0) {
    return { serverQuestions: [], reviseUnits: [] };
  }

  // 1. Extract cloze tokens for all units in note
  const clozeMap = new Map<string, ClozeTokenResult>();
  const tokensByKind = new Map<ClozeTokenResult['kind'], Array<{ token: string; unit_id: string; unit_index: number }>>();

  for (const unit of allUnits) {
    const cloze = extractClozeToken(unit.text);
    if (cloze && cloze.token) {
      clozeMap.set(unit.id, cloze);
      const list = tokensByKind.get(cloze.kind) || [];
      list.push({ token: cloze.token, unit_id: unit.id, unit_index: unit.unit_index });
      tokensByKind.set(cloze.kind, list);
    }
  }

  const serverQuestions: ServerQuizQuestion[] = [];
  const reviseUnits: ReviseUnitItem[] = [];

  // 2. Identify uncovered units
  for (const unit of allUnits) {
    const isCovered =
      coveredUnitRefsOrLines.has(unit.id) ||
      unit.line_numbers.some((l) => coveredUnitRefsOrLines.has(l));

    if (isCovered) continue;

    const cloze = clozeMap.get(unit.id);
    let questionBuilt = false;

    if (cloze && cloze.token) {
      const candidates = tokensByKind.get(cloze.kind) || [];
      const distinctDistractors: string[] = [];
      const seenTokens = new Set<string>([cloze.token.toLowerCase()]);

      for (const cand of candidates) {
        if (cand.unit_id === unit.id) continue;
        const lower = cand.token.toLowerCase();
        if (!seenTokens.has(lower)) {
          seenTokens.add(lower);
          distinctDistractors.push(cand.token);
          if (distinctDistractors.length === 3) break;
        }
      }

      // If fewer than 3 distractors of same kind, mine from all other units across note
      if (distinctDistractors.length < 3) {
        for (const otherUnit of allUnits) {
          if (otherUnit.id === unit.id) continue;
          const otherCloze = clozeMap.get(otherUnit.id);
          if (otherCloze && otherCloze.token) {
            const lower = otherCloze.token.toLowerCase();
            if (!seenTokens.has(lower)) {
              seenTokens.add(lower);
              distinctDistractors.push(otherCloze.token);
              if (distinctDistractors.length === 3) break;
            }
          }
        }
      }

      if (distinctDistractors.length >= 3) {
        // Blank ONE key token with "______"
        const idx = unit.text.indexOf(cloze.token);
        const qText =
          idx !== -1
            ? unit.text.slice(0, idx) + '______' + unit.text.slice(idx + cloze.token.length)
            : unit.text + ' (Blank: ______)';

        const rawOptions = [cloze.token, distinctDistractors[0], distinctDistractors[1], distinctDistractors[2]];
        const shuffled = shuffleOptionsDeterministically(
          rawOptions,
          0,
          `server_quiz_${unit.id}_${cloze.token}_${unit.unit_index}`
        );

        serverQuestions.push({
          question: qText.trim(),
          options: shuffled.options,
          correct_index: shuffled.correct_index,
          explanation: `From your notes: ${unit.text}`,
          source_units: [unit.id],
          source_lines: unit.line_numbers,
          source_line: unit.line_numbers[0] || unit.unit_index,
          is_server_built: true,
        });
        questionBuilt = true;
      }
    }

    if (!questionBuilt) {
      reviseUnits.push({
        unit_index: unit.unit_index,
        ref: unit.id,
        text: unit.text,
        range_label: unit.range_label,
        line_numbers: unit.line_numbers,
      });
    }
  }

  return { serverQuestions, reviseUnits };
}

/**
 * Session question selector:
 * Draws questions round-robin across chunks / source ranges.
 * AI questions first, server-built after.
 * Deterministic seeded by date string so reopen same day shows identical questions.
 */
export function selectSessionQuestions<T extends { source_units?: string[]; is_server_built?: boolean }>(
  allQuestions: T[],
  lengthSetting: '5' | '10' | '20' | 'All' | number = 5,
  dateSeed: string = '2026-01-01'
): T[] {
  if (!allQuestions || allQuestions.length === 0) return [];
  if (lengthSetting === 'All') return [...allQuestions];

  const targetCount = typeof lengthSetting === 'number' ? lengthSetting : parseInt(lengthSetting, 10) || 5;
  if (targetCount >= allQuestions.length) return [...allQuestions];

  const aiQuestions = allQuestions.filter((q) => !q.is_server_built);
  const serverQuestions = allQuestions.filter((q) => q.is_server_built);

  // Group questions by chunk / first source unit
  const groupByChunk = (qs: T[]): T[][] => {
    const buckets: Map<number, T[]> = new Map();
    for (const q of qs) {
      let bucketId = 0;
      const ref = q.source_units?.[0];
      if (ref && /^U(\d+)$/i.test(ref)) {
        const uNum = parseInt(ref.slice(1), 10);
        bucketId = Math.floor((uNum - 1) / 40);
      }
      const list = buckets.get(bucketId) || [];
      list.push(q);
      buckets.set(bucketId, list);
    }
    const sortedBucketKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
    return sortedBucketKeys.map((k) => buckets.get(k)!);
  };

  const aiBuckets = groupByChunk(aiQuestions);
  const serverBuckets = groupByChunk(serverQuestions);

  const drawRoundRobin = (buckets: T[][], needed: number): T[] => {
    const selected: T[] = [];
    let bucketIdx = 0;
    const bucketPointers = buckets.map(() => 0);
    let itemsLeft = buckets.reduce((sum, b) => sum + b.length, 0);

    while (selected.length < needed && itemsLeft > 0) {
      const b = buckets[bucketIdx];
      const ptr = bucketPointers[bucketIdx];
      if (b && ptr < b.length) {
        selected.push(b[ptr]);
        bucketPointers[bucketIdx]++;
        itemsLeft--;
      }
      bucketIdx = (bucketIdx + 1) % buckets.length;
    }
    return selected;
  };

  const selectedAi = drawRoundRobin(aiBuckets, targetCount);
  const neededServer = targetCount - selectedAi.length;
  const selectedServer = neededServer > 0 ? drawRoundRobin(serverBuckets, neededServer) : [];

  return [...selectedAi, ...selectedServer];
}



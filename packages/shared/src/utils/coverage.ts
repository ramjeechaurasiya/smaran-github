import { ScopeLine, parseSourceLines } from './noteUtils.js';

/**
 * Determines whether a line of note text contains meaningful study content
 * for coverage calculation.
 *
 * Excludes:
 * - Empty / whitespace-only lines
 * - Pure decorative lines (e.g. "---", "===", "***", "_____", "- - -", "......")
 * - Page numbers (e.g. "1", "12", "Page 1", "Page 1 of 10", "1/15", "- 1 -", "[1]", "p. 3", "pg 4")
 * - Running headers, chapter metadata, and author banners (e.g. "Chapter 1", "Class 11th Physics", "By: Sharma", "Subject: Chemistry")
 */
export function isMeaningfulLine(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  if (t.length === 0) return false;

  // Pure decorative lines: 3 or more repeated symbols, with optional spacing
  if (/^[-=_*~.#]{3,}$/.test(t) || /^([-_*~.]\s*){3,}$/.test(t)) {
    return false;
  }

  // Page numbers: e.g. "1", "12", "Page 1", "Page 1 of 10", "1/15", "- 1 -", "[1]", "p. 1", "pg. 5"
  if (/^(page|pg\.?|p\.)\s+\d+(\s+of\s+\d+)?$/i.test(t)) {
    return false;
  }
  if (/^\d+\s*[\/\-]\s*\d+$/i.test(t)) {
    return false;
  }
  if (/^[-–—\[\(\s]*\d+[-–—\]\)\s]*$/.test(t)) {
    return false;
  }

  // Obvious non-content metadata / running headers / author banners
  if (/^(chapter\s+\d+.*|unit\s+\d+.*|section\s+\d+.*|handwritten\s+notes|by:\s+.*|class\s+\d+th.*|subject:\s+.*|author:\s+.*|date:\s+.*)$/i.test(t)) {
    return false;
  }

  return true;
}

/**
 * Pure helper to determine whether a line contains an equation or formula.
 *
 * True for:
 * - Lines with mathematical equality / inequality (e.g. "=", "\approx", "\le", "\ge", "\propto")
 * - LaTeX math macros (e.g. "\frac", "\sqrt", "\times", "\sum", "\int", Greek letters)
 * - Greek symbols or Unicode math characters (e.g. α, β, θ, π, λ, μ, ∑, ∫, √)
 * - Powers, exponents, or subscripts (e.g. "^2", "_{net}")
 * - Multi-variable arithmetic formulas (e.g. "F = m * a", "E = mc^2", "s = ut + (1/2)at^2")
 *
 * False for:
 * - Blank lines, whitespace, null/undefined
 * - Page numbers and decorative dividers
 * - Headings, titles, running headers without formulas
 * - Plain English prose and textual definitions
 */
export function isFormulaLine(text: string | null | undefined): boolean {
  if (!isMeaningfulLine(text)) return false;
  const t = text!.trim();

  // If line is purely a markdown heading (e.g. "# Heading", "## Section 2", "### Formulas")
  if (/^#{1,6}\s+[^=]+$/.test(t)) {
    if (!/(\\frac|\\sqrt|\\alpha|\\beta|\\gamma|\\theta|\\pi|\\lambda|\\mu|\\sigma|\\omega|\\Delta|\^|_|\+|-|\*|\/)/.test(t)) {
      return false;
    }
  }

  // Heading without math, e.g. "1. Introduction", "Section 2: Dynamics", "Chapter 3"
  if (/^(?:\d+[\.\)]\s+|section\s+\d+:?\s+|chapter\s+\d+:?\s+|unit\s+\d+:?\s+|topic\s+\d+:?\s+)[a-zA-Z\s]+$/i.test(t)) {
    return false;
  }

  // 1. LaTeX mathematical commands / functions / Greek letter macros
  if (/\\(?:frac|sqrt|times|cdot|pm|sum|int|prod|partial|nabla|alpha|beta|gamma|delta|epsilon|theta|lambda|mu|pi|sigma|tau|phi|omega|Delta|Omega|vec|approx|equiv|le|ge|neq|propto|left|right)\b/.test(t)) {
    return true;
  }

  // 2. Unicode Greek letters or common math operators
  if (/[α-ωΑ-Ω√∑∫∂∆πθλμστφ±×÷∝≈≠≤≥]/.test(t)) {
    return true;
  }

  // 3. Superscript/subscript math notation (e.g. ^2, ^{...}, _0, _{net})
  if (/\b[a-zA-Z0-9]\s*[\^_]\s*(?:\{[^\}]+\}|\d+|[a-zA-Z]+)\b/.test(t) || /\b[a-zA-Z]\^[0-9a-zA-Z]/.test(t)) {
    return true;
  }

  // 4. Equals sign with variable/expression on at least one side
  // e.g. "F = ma", "E = mc^2", "v = u + at", "pV = nRT", "KE = 1/2 mv^2"
  if (/=/.test(t)) {
    if (/(?:[a-zA-Z\d_\^\{\}\\\(\)]+)\s*=\s*(?:[a-zA-Z\d_\^\{\}\\\(\)]+)/.test(t)) {
      return true;
    }
  }

  // 5. Fractions or arithmetic with math operators and variables/digits
  // e.g. "(1/2) * m * v^2", "d / dt", "m / s^2", "a * t", "F * d * cos(theta)"
  if (/\(\s*\d+\s*\/\s*\d+\s*\)/.test(t) || /\b[a-zA-Z0-9]+\s*\/\s*[a-zA-Z0-9]+\^?\d*\b/.test(t)) {
    if (/(\*|\+|\-|\b(sin|cos|tan|log|ln|exp|cot|sec|csc)\b)/i.test(t)) {
      return true;
    }
  }

  // 6. Mathematical expressions with operators between variables/digits
  if (/\b[a-zA-Z]\s*[\*]\s*[a-zA-Z0-9]/.test(t) || /\b[a-zA-Z]\^2\s*[\+\-]\s*[a-zA-Z]\^2/.test(t)) {
    return true;
  }

  return false;
}

/**
 * Filter an array of items with a `text` property to only those where `isMeaningfulLine(item.text)` is true.
 */
export function filterMeaningfulLines<T extends { text: string }>(lines: T[]): T[] {
  if (!lines || !Array.isArray(lines)) return [];
  return lines.filter((l) => isMeaningfulLine(l.text));
}

/**
 * Filter an array of items with a `text` property to only those where `isFormulaLine(item.text)` is true.
 */
export function filterFormulaLines<T extends { text: string }>(lines: T[]): T[] {
  if (!lines || !Array.isArray(lines)) return [];
  return lines.filter((l) => isFormulaLine(l.text));
}

export interface UncoveredLineItem {
  line_number: number;
  snippet: string;
  note_label?: string;
  text?: string;
}

export interface CoverageCalculationResult {
  meaningfulTotal: number;
  coveredCount: number;
  coverageRatio: number; // 0.0 to 1.0 (1.0 if empty)
  coveragePercent: number; // 0 to 100
  meaningfulLineNumbers: number[];
  coveredLineNumbers: number[];
  uncoveredLineNumbers: number[];
  uncoveredLines: UncoveredLineItem[];
}

/**
 * Calculates coverage metrics for a set of cited line numbers against note scope lines.
 *
 * @param citedLineNumbers Array, Set, or raw source string/numbers of cited line numbers
 * @param allLines Array of ScopeLine objects representing the notes
 */
export function calculateCoverage(
  citedLineNumbers: number[] | Set<number> | string | any,
  allLines: ScopeLine[]
): CoverageCalculationResult {
  if (!allLines || allLines.length === 0) {
    return {
      meaningfulTotal: 0,
      coveredCount: 0,
      coverageRatio: 1,
      coveragePercent: 100,
      meaningfulLineNumbers: [],
      coveredLineNumbers: [],
      uncoveredLineNumbers: [],
      uncoveredLines: [],
    };
  }

  // Normalize cited lines into a Set<number>
  let citedSet: Set<number>;
  if (citedLineNumbers instanceof Set) {
    citedSet = citedLineNumbers;
  } else if (Array.isArray(citedLineNumbers)) {
    citedSet = new Set(citedLineNumbers.filter((n) => typeof n === 'number' && Number.isInteger(n) && n > 0));
  } else if (typeof citedLineNumbers === 'string' || typeof citedLineNumbers === 'number') {
    citedSet = new Set(parseSourceLines(citedLineNumbers));
  } else {
    citedSet = new Set();
  }

  const meaningfulLines: ScopeLine[] = [];
  const meaningfulLineNumbers: number[] = [];
  const coveredLineNumbers: number[] = [];
  const uncoveredLineNumbers: number[] = [];
  const uncoveredLines: UncoveredLineItem[] = [];

  for (const line of allLines) {
    const lineNum = (line as any).n ?? (line as any).line_no ?? (line as any).line_number ?? 1;
    if (isMeaningfulLine(line.text)) {
      meaningfulLines.push(line);
      meaningfulLineNumbers.push(lineNum);

      if (citedSet.has(lineNum)) {
        coveredLineNumbers.push(lineNum);
      } else {
        uncoveredLineNumbers.push(lineNum);
        uncoveredLines.push({
          line_number: lineNum,
          snippet: line.text.trim().slice(0, 100),
          note_label: line.note_label,
          text: line.text,
        });
      }
    }
  }

  const meaningfulTotal = meaningfulLines.length;
  const coveredCount = coveredLineNumbers.length;
  const coverageRatio = meaningfulTotal > 0 ? coveredCount / meaningfulTotal : 1;
  const coveragePercent = meaningfulTotal > 0 ? Math.round((coveredCount / meaningfulTotal) * 100) : 100;

  return {
    meaningfulTotal,
    coveredCount,
    coverageRatio,
    coveragePercent,
    meaningfulLineNumbers,
    coveredLineNumbers,
    uncoveredLineNumbers,
    uncoveredLines,
  };
}

/**
 * Returns user-facing coverage string, e.g. "Covers 45 of 50 lines".
 */
export function formatCoverageText(covered: number, total: number): string {
  return `Covers ${covered} of ${total} lines`;
}

/**
 * Calculates formula-specific coverage metrics for a set of cited line numbers against note scope lines.
 *
 * @param citedLineNumbers Array, Set, or raw source string/numbers of cited line numbers
 * @param allLines Array of ScopeLine objects representing the notes
 */
export function calculateFormulaCoverage(
  citedLineNumbers: number[] | Set<number> | string | any,
  allLines: ScopeLine[]
): CoverageCalculationResult {
  if (!allLines || allLines.length === 0) {
    return {
      meaningfulTotal: 0,
      coveredCount: 0,
      coverageRatio: 1,
      coveragePercent: 100,
      meaningfulLineNumbers: [],
      coveredLineNumbers: [],
      uncoveredLineNumbers: [],
      uncoveredLines: [],
    };
  }

  let citedSet: Set<number>;
  if (citedLineNumbers instanceof Set) {
    citedSet = citedLineNumbers;
  } else if (Array.isArray(citedLineNumbers)) {
    citedSet = new Set(citedLineNumbers.filter((n) => typeof n === 'number' && Number.isInteger(n) && n > 0));
  } else if (typeof citedLineNumbers === 'string' || typeof citedLineNumbers === 'number') {
    citedSet = new Set(parseSourceLines(citedLineNumbers));
  } else {
    citedSet = new Set();
  }

  const formulaLines: ScopeLine[] = [];
  const formulaLineNumbers: number[] = [];
  const coveredLineNumbers: number[] = [];
  const uncoveredLineNumbers: number[] = [];
  const uncoveredLines: UncoveredLineItem[] = [];

  for (const line of allLines) {
    const lineNum = (line as any).n ?? (line as any).line_no ?? (line as any).line_number ?? 1;
    if (isFormulaLine(line.text)) {
      formulaLines.push(line);
      formulaLineNumbers.push(lineNum);

      if (citedSet.has(lineNum)) {
        coveredLineNumbers.push(lineNum);
      } else {
        uncoveredLineNumbers.push(lineNum);
        uncoveredLines.push({
          line_number: lineNum,
          snippet: line.text.trim().slice(0, 100),
          note_label: line.note_label,
          text: line.text,
        });
      }
    }
  }

  const meaningfulTotal = formulaLines.length;
  const coveredCount = coveredLineNumbers.length;
  const coverageRatio = meaningfulTotal > 0 ? coveredCount / meaningfulTotal : 1;
  const coveragePercent = meaningfulTotal > 0 ? Math.round((coveredCount / meaningfulTotal) * 100) : 100;

  return {
    meaningfulTotal,
    coveredCount,
    coverageRatio,
    coveragePercent,
    meaningfulLineNumbers: formulaLineNumbers,
    coveredLineNumbers,
    uncoveredLineNumbers,
    uncoveredLines,
  };
}

/**
 * Returns user-facing formula coverage string, e.g. "Covers 18 of 20 formula lines".
 */
export function formatFormulaCoverageText(covered: number, total: number): string {
  return `Covers ${covered} of ${total} formula lines`;
}



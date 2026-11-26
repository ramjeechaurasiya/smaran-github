/**
 * packages/shared/src/utils/latex.ts
 * TASK P5-G: LaTeX control-character repair and tolerant JSON parser.
 *
 * Real Gemini runs revealed single-backslash LaTeX inside JSON strings (e.g. "\theta = \frac{l}{r}").
 * Valid JSON escape sequences silently corrupt LaTeX commands:
 *   \t -> TAB (U+0009)
 *   \f -> FORM FEED (U+000C)
 *   \b -> BACKSPACE (U+0008)
 *   \r -> CARRIAGE RETURN (U+000D)
 *   \n -> LINE FEED (U+000A)
 * Invalid JSON escapes (e.g. \Omega, \alpha, \times) cause JSON.parse to throw SyntaxError.
 */

/**
 * Restores control characters corrupted by JSON.parse in LaTeX / maths text.
 * (i)  TAB (U+0009) -> \t
 *      FORM FEED (U+000C) -> \f
 *      BACKSPACE (U+0008) -> \b
 *      CARRIAGE RETURN (U+000D) -> \r
 *      LINE FEED (U+000A) -> \n ONLY if isFormula is true (a formula never holds a real newline; real newlines in normal text stay).
 * (iii) Never touches strings that are already valid LaTeX with double backslashes.
 * After repair, a formula must not contain any control character.
 */
export function repairLatexControlChars(value: unknown, isFormula = false): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return typeof value === 'number' ? String(value) : '';

  let str = value;

  // Restore control characters corrupted by JSON escape interpretation
  str = str
    .replace(/\u0009/g, '\\t')
    .replace(/\u000c/g, '\\f')
    .replace(/\u0008/g, '\\b')
    .replace(/\u000d/g, '\\r');

  if (isFormula) {
    str = str.replace(/\u000a/g, '\\n');
    // Ensure after repair a formula must not contain any control character (0x00-0x1F, 0x7F)
    str = str.replace(/[\x00-\x1F\x7F]/g, '');
  }

  return str;
}

/**
 * Doubles lone backslashes that are not followed by a valid JSON escape character.
 * Valid JSON escapes: \", \\, \/, \b, \f, \n, \r, \t, \uXXXX
 */
export function escapeInvalidJsonBackslashes(raw: string): string {
  let result = '';
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      if (
        next === '"' ||
        next === '\\' ||
        next === '/' ||
        next === 'b' ||
        next === 'f' ||
        next === 'n' ||
        next === 'r' ||
        next === 't'
      ) {
        result += ch + next;
        i += 2;
        continue;
      }
      if (next === 'u') {
        const hex = raw.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          result += ch + next + hex;
          i += 6;
          continue;
        }
      }
      // Lone backslash not followed by a valid JSON escape! Double it:
      result += '\\\\';
      i++;
      continue;
    }
    result += ch;
    i++;
  }
  return result;
}

/**
 * Tolerant JSON parse:
 * Attempts JSON.parse(rawText).
 * If it fails, retries once after doubling every lone backslash not followed by a valid JSON escape character.
 */
export function parseJsonTolerant<T = any>(rawText: string): T {
  try {
    return JSON.parse(rawText);
  } catch {
    const sanitized = escapeInvalidJsonBackslashes(rawText);
    return JSON.parse(sanitized);
  }
}


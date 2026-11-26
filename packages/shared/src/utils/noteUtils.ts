export interface ParsedNoteLine {
  line_number: number;
  label: string; // e.g. "L1", "L2"
  text: string;
}

export function getLineNumber(line: any): number {
  if (!line) return 1;
  if (typeof line === 'number') return line;
  return line.n ?? line.line_no ?? line.line_number ?? 1;
}

/**
 * Splits raw note body into numbered lines.
 * Line numbers are 1-indexed.
 */
export function getNoteLines(body?: string | null): ParsedNoteLine[] {
  if (!body || !body.trim()) return [];
  const rawLines = body.split(/\r?\n/);
  return rawLines.map((line, idx) => ({
    line_number: idx + 1,
    label: `L${idx + 1}`,
    text: line,
  }));
}

/**
 * Parses source_line representations (e.g. "L1", "L1, L2", "L1-L3", [1, 2], 1)
 * into a sorted array of unique 1-indexed line numbers.
 */
export function parseSourceLines(sourceLine: any): number[] {
  if (sourceLine === null || sourceLine === undefined) return [];

  const found = new Set<number>();

  const processToken = (tok: string | number) => {
    if (typeof tok === 'number' && Number.isInteger(tok) && tok > 0) {
      found.add(tok);
      return;
    }
    const str = String(tok).trim();
    // Match ranges like "L1-L3" or "1-3"
    const rangeMatch = str.match(/^L?(\d+)\s*-\s*L?(\d+)$/i);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const [min, max] = start <= end ? [start, end] : [end, start];
      for (let i = min; i <= max; i++) {
        if (i > 0) found.add(i);
      }
      return;
    }

    // Match individual numbers like "L1", "1", or comma-separated "L1, L2"
    const parts = str.split(/[,;\s]+/);
    for (const p of parts) {
      const numMatch = p.match(/L?(\d+)/i);
      if (numMatch) {
        const val = parseInt(numMatch[1], 10);
        if (val > 0) found.add(val);
      }
    }
  };

  if (Array.isArray(sourceLine)) {
    for (const item of sourceLine) {
      processToken(item);
    }
  } else {
    processToken(sourceLine);
  }

  return Array.from(found).sort((a, b) => a - b);
}

/**
 * Formats a list of line numbers into a display string (e.g. [1, 2] -> "L1, L2").
 */
export function formatSourceLines(lineNumbers: number[]): string {
  if (!lineNumbers || lineNumbers.length === 0) return '';
  return lineNumbers.map((n) => `L${n}`).join(', ');
}

/**
 * Formats line numbers into a concise display string using ranges where contiguous:
 * e.g. [227] -> "L227"
 * e.g. [227, 228, 229, 230] -> "L227-L230"
 * e.g. [1, 2, 5] -> "L1-L2, L5"
 */
export function formatSourceRange(lineNumbers: number[]): string {
  if (!lineNumbers || lineNumbers.length === 0) return '';
  const sorted = Array.from(new Set(lineNumbers.filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b);
  if (sorted.length === 0) return '';

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `L${start}` : `L${start}-L${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `L${start}` : `L${start}-L${prev}`);
  return ranges.join(', ');
}

/**
 * Formats line numbers into a compact chip string:
 * Shows at most the first contiguous range plus "+N" if more ranges exist.
 * e.g. [139..146, 148, 150, 152, 154, 156] -> "L139-L146 +5"
 * e.g. [227] -> "L227"
 * e.g. [227, 228, 229] -> "L227-L229"
 * e.g. [1, 5, 8] -> "L1 +2"
 */
export function formatSourceChip(sourceInput: number[] | string | undefined | null): string {
  if (!sourceInput) return '';
  const lineNumbers = typeof sourceInput === 'string' ? parseSourceLines(sourceInput) : sourceInput;
  if (!Array.isArray(lineNumbers) || lineNumbers.length === 0) {
    return typeof sourceInput === 'string' ? sourceInput.slice(0, 14) : '';
  }

  const sorted = Array.from(new Set(lineNumbers.filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b);
  if (sorted.length === 0) return '';

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `L${start}` : `L${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `L${start}` : `L${start}-${prev}`);

  if (ranges.length <= 1) {
    return ranges[0];
  }
  return `${ranges[0]} +${ranges.length - 1}`;
}

// isMeaningfulLine has moved to coverage.ts (re-exported from @smaran/shared)

export interface ScopeNoteInput {
  id: string;
  label: string; // chapter name or subtopic name
  body?: string | null;
  version?: number;
}

export interface ScopeLine {
  n: number;
  note_id: string;
  note_label: string;
  line_in_note: number;
  text: string;
}

/**
 * Returns lines numbered continuously L1..LN from an array of scope notes,
 * skipping empty lines. Each line carries {n, note_id, note_label, line_in_note, text}.
 * Builds on getNoteLines (no duplicate parsing).
 */
export function getScopeLines(notes: ScopeNoteInput[]): ScopeLine[] {
  if (!notes || !Array.isArray(notes)) return [];
  const lines: ScopeLine[] = [];
  let continuousN = 1;

  for (const note of notes) {
    const parsed = getNoteLines(note.body);
    for (const p of parsed) {
      if (!p.text.trim()) continue; // skip empty lines
      lines.push({
        n: continuousN++,
        note_id: note.id,
        note_label: note.label,
        line_in_note: p.line_number,
        text: p.text,
      });
    }
  }

  return lines;
}


import {
  StudyPackKind,
  ParsedNoteLine,
  ScopeLine,
  parseSourceLines,
  formatSourceLines,
  AI_COPY,
} from '@smaran/shared';

export interface ValidatedStudyPackResult {
  status: 'draft' | 'NO_PROCESS' | 'failed';
  message?: string;
  items: any[];
  covers_lines: number;
  total_lines: number;
  dropped_count: number;
}

/**
 * Validates generated study pack items server-side.
 * Drops items that fail citation or content integrity constraints.
 * Attaches { note_id, line_in_note, note_label } to items for source reveal.
 */
export function validateStudyPackItems(
  kind: StudyPackKind,
  rawItems: any[],
  lines: Array<ScopeLine | ParsedNoteLine>
): ValidatedStudyPackResult {
  const total_lines = lines.length;
  const lineMap = new Map<number, string>();
  for (const l of lines) {
    const num = (l as any).n !== undefined ? (l as any).n : (l as any).line_number;
    lineMap.set(num, l.text);
  }

  if (!Array.isArray(rawItems)) {
    rawItems = [];
  }

  const validItems: any[] = [];
  const citedLinesSet = new Set<number>();
  let dropped_count = 0;

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') {
      dropped_count++;
      continue;
    }

    // 1. Source Line validation
    const citedNumbers = parseSourceLines(item.source_line);
    if (citedNumbers.length === 0) {
      dropped_count++;
      continue;
    }

    // Every cited line must really exist in the note lines
    const allExist = citedNumbers.every((n) => n >= 1 && n <= total_lines);
    if (!allExist) {
      dropped_count++;
      continue;
    }

    const normalizedSourceLine = formatSourceLines(citedNumbers);

    // Find the real origin note and line in note from the first cited line
    const primaryLine = lines.find(
      (l: any) => ((l as any).n ?? (l as any).line_number) === citedNumbers[0]
    ) as any;
    const note_id = primaryLine?.note_id || null;
    const line_in_note = primaryLine?.line_in_note !== undefined ? primaryLine.line_in_note : citedNumbers[0];
    const note_label = primaryLine?.note_label || null;

    // Kind-specific validation
    switch (kind) {
      case 'mind_map': {
        if (!item.text || typeof item.text !== 'string' || !item.text.trim()) {
          dropped_count++;
          continue;
        }
        validItems.push({
          text: item.text.trim(),
          parent: typeof item.parent === 'string' && item.parent.trim() ? item.parent.trim() : null,
          source_line: normalizedSourceLine,
          note_id,
          line_in_note,
          note_label,
        });
        citedNumbers.forEach((n) => citedLinesSet.add(n));
        break;
      }

      case 'flowchart': {
        const stepNo = typeof item.step_no === 'number' ? item.step_no : parseInt(item.step_no, 10);
        if (isNaN(stepNo) || stepNo < 1 || !item.text || typeof item.text !== 'string' || !item.text.trim()) {
          dropped_count++;
          continue;
        }
        validItems.push({
          step_no: stepNo,
          text: item.text.trim(),
          source_line: normalizedSourceLine,
          note_id,
          line_in_note,
          note_label,
        });
        citedNumbers.forEach((n) => citedLinesSet.add(n));
        break;
      }

      case 'formula_sheet': {
        if (!item.formula_text || typeof item.formula_text !== 'string' || !item.formula_text.trim()) {
          dropped_count++;
          continue;
        }
        const formulaText = item.formula_text.trim();
        // Verbatim check: formula_text must appear verbatim in the cited note line(s)
        const combinedCitedText = citedNumbers.map((n) => lineMap.get(n) || '').join('\n');
        if (!combinedCitedText.includes(formulaText)) {
          dropped_count++;
          continue;
        }

        validItems.push({
          formula_text: formulaText,
          meaning: typeof item.meaning === 'string' ? item.meaning.trim() : '',
          source_line: normalizedSourceLine,
          note_id,
          line_in_note,
          note_label,
        });
        citedNumbers.forEach((n) => citedLinesSet.add(n));
        break;
      }

      case 'cheat_sheet': {
        if (!item.text || typeof item.text !== 'string' || !item.text.trim()) {
          dropped_count++;
          continue;
        }
        validItems.push({
          text: item.text.trim(),
          source_line: normalizedSourceLine,
          note_id,
          line_in_note,
          note_label,
        });
        citedNumbers.forEach((n) => citedLinesSet.add(n));
        break;
      }

      case 'flashcards': {
        if (
          !item.front ||
          typeof item.front !== 'string' ||
          !item.front.trim() ||
          !item.back ||
          typeof item.back !== 'string' ||
          !item.back.trim()
        ) {
          dropped_count++;
          continue;
        }
        validItems.push({
          front: item.front.trim(),
          back: item.back.trim(),
          source_line: normalizedSourceLine,
          note_id,
          line_in_note,
          note_label,
        });
        citedNumbers.forEach((n) => citedLinesSet.add(n));
        break;
      }

      case 'daily_quiz': {
        if (!item.question || typeof item.question !== 'string' || !item.question.trim()) {
          dropped_count++;
          continue;
        }
        if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 4) {
          dropped_count++;
          continue;
        }
        const correctIdx =
          typeof item.correct_index === 'number'
            ? item.correct_index
            : parseInt(item.correct_index, 10);
        if (isNaN(correctIdx) || correctIdx < 0 || correctIdx >= item.options.length) {
          dropped_count++;
          continue;
        }

        validItems.push({
          question: item.question.trim(),
          options: item.options.map((opt: any) => String(opt).trim()),
          correct_index: correctIdx,
          explanation: typeof item.explanation === 'string' ? item.explanation.trim() : '',
          source_line: normalizedSourceLine,
          note_id,
          line_in_note,
          note_label,
        });
        citedNumbers.forEach((n) => citedLinesSet.add(n));
        break;
      }

      default:
        dropped_count++;
    }
  }

  // Flowchart specific check: must have ordered steps
  if (kind === 'flowchart') {
    if (validItems.length === 0) {
      return {
        status: 'NO_PROCESS',
        message: 'No step-by-step process found in these notes',
        items: [],
        covers_lines: 0,
        total_lines,
        dropped_count,
      };
    }
    // Sort steps sequentially
    validItems.sort((a, b) => a.step_no - b.step_no);
  }

  if (validItems.length === 0 && kind !== 'flowchart') {
    return {
      status: 'failed',
      message: 'Nothing could be made from these notes. Check that the notes have enough text, then retry.',
      items: [],
      covers_lines: 0,
      total_lines,
      dropped_count,
    };
  }

  return {
    status: 'draft',
    items: validItems,
    covers_lines: citedLinesSet.size,
    total_lines,
    dropped_count,
  };
}

/**
 * Builds the AI prompt and JSON schema containing ONLY numbered note lines.
 */
export function buildStudyPackPrompt(
  kind: StudyPackKind,
  lines: Array<ScopeLine | ParsedNoteLine>
): { prompt: string; schema: any } {
  const numberedLines = lines
    .map((l: any) => {
      const label = l.n !== undefined ? `L${l.n}` : l.label;
      return `${label}: ${l.text}`;
    })
    .join('\n');


  const prompt = `You are the Smaran Study Pack Engine.
Below are the EXACT numbered lines of a student's saved study note:
=== NOTE CONTENT START ===
${numberedLines}
=== NOTE CONTENT END ===

TASK: Generate a study pack of type "${kind}".
CRITICAL CONSTRAINTS:
1. You must use ONLY facts and statements directly present in the note lines above. Do NOT introduce external facts.
2. Every item MUST have a "source_line" field containing the note line label (e.g. "L1" or "L2, L3") it comes from.
3. For "formula_sheet", the "formula_text" MUST be copied exactly verbatim as it appears in the cited note line.
4. For "flowchart", generate sequential steps with "step_no" (1, 2, 3...). If the note does not contain an ordered process or procedure, return an empty "items" array.
5. For "daily_quiz", generate multiple-choice questions with 2 to 4 options, "correct_index" (0-indexed integer), and an "explanation".

Return a valid JSON object matching the requested schema.`;

  let itemSchema: any;
  switch (kind) {
    case 'mind_map':
      itemSchema = {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          parent: { type: 'STRING' },
          source_line: { type: 'STRING' },
        },
        required: ['text', 'source_line'],
      };
      break;

    case 'flowchart':
      itemSchema = {
        type: 'OBJECT',
        properties: {
          step_no: { type: 'INTEGER' },
          text: { type: 'STRING' },
          source_line: { type: 'STRING' },
        },
        required: ['step_no', 'text', 'source_line'],
      };
      break;

    case 'formula_sheet':
      itemSchema = {
        type: 'OBJECT',
        properties: {
          formula_text: { type: 'STRING' },
          meaning: { type: 'STRING' },
          source_line: { type: 'STRING' },
        },
        required: ['formula_text', 'source_line'],
      };
      break;

    case 'cheat_sheet':
      itemSchema = {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          source_line: { type: 'STRING' },
        },
        required: ['text', 'source_line'],
      };
      break;

    case 'flashcards':
      itemSchema = {
        type: 'OBJECT',
        properties: {
          front: { type: 'STRING' },
          back: { type: 'STRING' },
          source_line: { type: 'STRING' },
        },
        required: ['front', 'back', 'source_line'],
      };
      break;

    case 'daily_quiz':
      itemSchema = {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          options: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          correct_index: { type: 'INTEGER' },
          explanation: { type: 'STRING' },
          source_line: { type: 'STRING' },
        },
        required: ['question', 'options', 'correct_index', 'source_line'],
      };
      break;
  }

  const schema = {
    type: 'OBJECT',
    properties: {
      items: {
        type: 'ARRAY',
        items: itemSchema,
      },
    },
    required: ['items'],
  };

  return { prompt, schema };
}

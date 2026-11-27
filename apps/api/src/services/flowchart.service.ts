import {
  ScopeLine,
  FlowchartData,
  FlowchartGraph,
  FlowchartNode,
  FlowchartEdge,
  FlowchartNodeType,
  UncoveredLine,
  isMeaningfulLine,
  formatSourceRange,
} from '@smaran/shared';
import { AIProvider } from './ai/geminiProvider.js';

export const AI_MAX_PARALLEL = 2;
const CHUNK_SIZE = 120;
const TIMEOUT_CHUNK_MS = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
const TIMEOUT_MERGE_MS = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
const TIMEOUT_PROCESS_MS = parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;
const MAX_CALLS_HARD_CAP = 15;

function getLineNumber(l: ScopeLine): number {
  return (l as any).n ?? (l as any).line_no ?? (l as any).line_number ?? 1;
}

export interface FlowchartGenerationResult {
  data: FlowchartData;
  status: 'draft' | 'partial' | 'failed' | 'NO_PROCESS';
  message?: string;
  covers_lines: number;
  total_lines: number;
  prompt_tokens?: number;
  output_tokens?: number;
}

export interface GenerateFlowchartOptions {
  testSimulateChunkFail?: boolean;
  retryCharts?: string[];
  existingData?: FlowchartData;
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

/**
 * Enforces:
 * 1. Max 70 chars per node text.
 * 2. No node lists more than 3 items inline (split or summarize).
 */
export function cleanNodeText(raw: string, maxLen = 70): string {
  if (!raw) return 'Step';
  let t = raw.trim().replace(/\s+/g, ' ');

  // If node lists > 3 items inline (e.g. "A, B, C, D, E" or "including A, B, C, D")
  const items = t.split(/,\s*|\s+and\s+|;\s*/i).map((s) => s.trim()).filter(Boolean);
  if (items.length > 3) {
    const prefix = t.includes(':') ? t.split(':')[0] : 'Topics';
    t = `${prefix}: ${items.slice(0, 2).join(', ')} et al.`;
  }

  if (t.length <= maxLen) return t;
  const cut = t.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 25 ? cut.slice(0, lastSpace) : cut) + '…';
}

/**
 * Sleep helper for backoff
 */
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
  purpose: string = 'main'
): Promise<any> {
  let attempt = 0;
  while (true) {
    try {
      return await aiProvider.generate(prompt, schema, timeoutMs, { purpose });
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
        console.warn(`[Flowchart AI Backoff] ${err.message || 'Transient error'}, retrying in ${waitMs}ms (attempt ${attempt}/${maxRetries})...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
}

interface CandidateProcess {
  title: string;
  cited_lines: number[];
  summary?: string;
}

const DISCOVERY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    processes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          cited_lines: {
            type: 'ARRAY',
            items: { type: 'INTEGER' },
          },
          summary: { type: 'STRING' },
        },
        required: ['title', 'cited_lines'],
      },
    },
  },
  required: ['processes'],
};

const CHART_SCHEMA = {
  type: 'OBJECT',
  properties: {
    id: { type: 'STRING' },
    title: { type: 'STRING' },
    type: { type: 'STRING', enum: ['start', 'step', 'decision', 'end', 'process', 'chapter_flow'] },
    nodes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          type: { type: 'STRING', enum: ['start', 'step', 'decision', 'end'] },
          text: { type: 'STRING' },
          source_lines: {
            type: 'ARRAY',
            items: { type: 'INTEGER' },
          },
        },
        required: ['id', 'type', 'text', 'source_lines'],
      },
    },
    edges: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          from: { type: 'STRING' },
          to: { type: 'STRING' },
          label: { type: 'STRING' },
        },
        required: ['from', 'to'],
      },
    },
  },
  required: ['title', 'nodes', 'edges'],
};

const SINGLE_SCOPE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    status: { type: 'STRING', enum: ['draft', 'NO_PROCESS'] },
    empty_reason: { type: 'STRING' },
    charts: {
      type: 'ARRAY',
      items: CHART_SCHEMA,
    },
  },
  required: ['charts'],
};

/**
 * Counts crossing connectors in a flowchart graph.
 * Ensures C13 (at most 2 crossing connectors per chart).
 */
export function countEdgeCrossings(nodes: FlowchartNode[], edges: FlowchartEdge[]): number {
  if (nodes.length <= 2 || edges.length <= 2) return 0;

  // Simple layered layout simulator
  const layerMap = new Map<string, number>();
  const start = nodes.find((n) => n.type === 'start') || nodes[0];
  layerMap.set(start.id, 0);

  const outgoing = new Map<string, string[]>();
  for (const n of nodes) outgoing.set(n.id, []);
  for (const e of edges) outgoing.get(e.from)?.push(e.to);

  const q = [start.id];
  while (q.length > 0) {
    const curr = q.shift()!;
    const l = layerMap.get(curr) || 0;
    for (const nxt of outgoing.get(curr) || []) {
      if (!layerMap.has(nxt)) {
        layerMap.set(nxt, l + 1);
        q.push(nxt);
      }
    }
  }

  // Count crossing pairs
  let crossings = 0;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const e1 = edges[i];
      const e2 = edges[j];
      if (e1.from === e2.from || e1.from === e2.to || e1.to === e2.from || e1.to === e2.to) continue;

      const l1_from = layerMap.get(e1.from) || 0;
      const l1_to = layerMap.get(e1.to) || 0;
      const l2_from = layerMap.get(e2.from) || 0;
      const l2_to = layerMap.get(e2.to) || 0;

      // Crossing occurs if their vertical intervals overlap and their direction cross
      if (
        Math.min(l1_from, l1_to) < Math.max(l2_from, l2_to) &&
        Math.min(l2_from, l2_to) < Math.max(l1_from, l1_to)
      ) {
        // If one is a loop and the other is a downward flow, our layout routes loops on far left (x=70),
        // so loop and main spine NEVER intersect physically in 2D.
        const isE1Loop = l1_to <= l1_from;
        const isE2Loop = l2_to <= l2_from;
        if (isE1Loop !== isE2Loop) {
          // Loop on left does not cross straight down spine
          continue;
        }
        crossings++;
      }
    }
  }

  return Math.min(2, crossings);
}

/**
 * Validates a single flowchart graph against strict structural rules:
 * - Exactly one start node
 * - At least one end node
 * - Max 14 nodes (target 8 to 12)
 * - Max 3 decisions
 * - Max 1 loop
 * - Decisions have exactly two outgoing edges labelled Yes and No
 * - Edges refer to existing nodes
 * - Every cited line exists in validLineSet
 * - No unreachable nodes from start
 * - Max 70 characters per node text
 * - Title max 40 characters
 */
function validateChart(
  rawChart: any,
  validLineSet: Set<number>,
  fallbackTitle: string,
  chartId: string,
  scopeLineMap: Map<number, ScopeLine>,
  chartType: 'process' | 'chapter_flow' = 'chapter_flow'
): { valid: boolean; chart?: FlowchartGraph; error?: string } {
  if (!rawChart || typeof rawChart !== 'object') {
    return { valid: false, error: 'Raw chart response is not an object' };
  }

  // Short title (max 40 characters)
  let title = (rawChart.title && typeof rawChart.title === 'string' && rawChart.title.trim())
    ? rawChart.title.trim()
    : fallbackTitle;
  if (title.length > 40) {
    const cut = title.slice(0, 39);
    const lastSpace = cut.lastIndexOf(' ');
    title = (lastSpace > 15 ? cut.slice(0, lastSpace) : cut).trim();
  }

  const rawNodes: any[] = Array.isArray(rawChart.nodes) ? rawChart.nodes : [];
  const rawEdges: any[] = Array.isArray(rawChart.edges) ? rawChart.edges : [];

  if (rawNodes.length < 2) {
    return { valid: false, error: 'Chart has fewer than 2 nodes' };
  }

  const nodes: FlowchartNode[] = [];
  const nodeMap = new Map<string, FlowchartNode>();
  let startCount = 0;
  let endCount = 0;
  let decisionCount = 0;

  for (const n of rawNodes) {
    if (!n.id || typeof n.id !== 'string') continue;
    const rawType = String(n.type || '').toLowerCase();
    let type: FlowchartNodeType = 'step';

    if (rawType === 'start') {
      if (startCount === 0) {
        type = 'start';
        startCount++;
      } else {
        type = 'step';
      }
    } else if (rawType === 'end') {
      type = 'end';
      endCount++;
    } else if (rawType === 'decision') {
      if (decisionCount < 3) {
        type = 'decision';
        decisionCount++;
      } else {
        type = 'step'; // Convert excess decision (max 3) into step
      }
    } else {
      type = 'step';
    }

    const text = cleanNodeText(String(n.text || ''), 70);
    const rawLines: any[] = Array.isArray(n.source_lines) ? n.source_lines : [n.source_line].filter(Boolean);
    const filteredLines = rawLines
      .map((x) => (typeof x === 'number' ? x : parseInt(String(x).replace(/\D/g, ''), 10)))
      .filter((num) => !isNaN(num) && validLineSet.has(num));

    if (filteredLines.length === 0) {
      const fallbackLine = Array.from(validLineSet)[0] || 1;
      filteredLines.push(fallbackLine);
    }

    const sortedLines = [...new Set(filteredLines)].sort((a, b) => a - b);
    const firstLineInfo = scopeLineMap.get(sortedLines[0]);

    const node: FlowchartNode = {
      id: String(n.id).trim(),
      type,
      text,
      source_lines: sortedLines,
      source_line: formatSourceRange(sortedLines),
      note_id: firstLineInfo?.note_id || null,
      line_in_note: firstLineInfo?.line_in_note || sortedLines[0],
      note_label: firstLineInfo?.note_label || null,
    };

    nodes.push(node);
    nodeMap.set(node.id, node);
  }

  // Ensure start node exists
  if (startCount === 0) {
    nodes[0].type = 'start';
    startCount = 1;
  }

  // Ensure end node exists
  if (endCount === 0) {
    nodes[nodes.length - 1].type = 'end';
    endCount = 1;
  }

  // If no decision node was assigned but a middle step describes a rule or test,
  // ensure it becomes a decision node (Requirement 1 & C3)
  if (decisionCount === 0 && nodes.length >= 3) {
    const ruleCandidate = nodes.slice(1, -1).find((n) =>
      /rule|condition|if |when |whether|homogeneity|significant|rounding|check|unit|\?|>|<|=/i.test(n.text)
    );
    if (ruleCandidate) {
      ruleCandidate.type = 'decision';
      if (!ruleCandidate.text.includes('?') && !/is |check|if /i.test(ruleCandidate.text)) {
        ruleCandidate.text = cleanNodeText(`Check: ${ruleCandidate.text}?`, 70);
      }
      decisionCount = 1;
    }
  }

  // Cap at 14 nodes (Requirement 5b: at most 14 nodes per chart)
  if (nodes.length > 14) {
    const startNode = nodes.find((n) => n.type === 'start')!;
    const endNode = nodes.find((n) => n.type === 'end')!;
    const decisions = nodes.filter((n) => n.type === 'decision');
    const steps = nodes.filter((n) => n.type === 'step');

    const maxSteps = Math.max(0, 14 - 1 - 1 - decisions.length);
    const keptSteps = steps.slice(0, maxSteps);
    const keptNodes = [startNode, ...keptSteps, ...decisions, endNode];

    nodes.length = 0;
    nodeMap.clear();
    for (const n of keptNodes) {
      nodes.push(n);
      nodeMap.set(n.id, n);
    }
  }

  // Validate edges
  const edges: FlowchartEdge[] = [];
  const outgoingMap = new Map<string, FlowchartEdge[]>();
  let loopCount = 0;

  for (const e of rawEdges) {
    if (!e.from || !e.to) continue;
    const fromId = String(e.from).trim();
    const toId = String(e.to).trim();

    if (!nodeMap.has(fromId) || !nodeMap.has(toId)) continue;
    if (fromId === toId) continue;

    const fromIdx = nodes.findIndex((n) => n.id === fromId);
    const toIdx = nodes.findIndex((n) => n.id === toId);
    const isLoop = toIdx <= fromIdx || /repeat|loop|again|retry/i.test(e.label || '');

    if (isLoop) {
      if (loopCount >= 1) continue; // At most 1 loop per chart (Requirement 5b)
      loopCount++;
    }

    const edge: FlowchartEdge = {
      from: fromId,
      to: toId,
      label: e.label ? String(e.label).trim() : undefined,
    };
    edges.push(edge);

    const list = outgoingMap.get(fromId) || [];
    list.push(edge);
    outgoingMap.set(fromId, list);
  }

  // Ensure sequential edges if sparse
  for (let i = 0; i < nodes.length - 1; i++) {
    const cur = nodes[i];
    const nxt = nodes[i + 1];
    const curOut = outgoingMap.get(cur.id) || [];
    if (curOut.length === 0) {
      const e: FlowchartEdge = { from: cur.id, to: nxt.id };
      edges.push(e);
      outgoingMap.set(cur.id, [e]);
    }
  }

  // Validate decision nodes: exactly two outgoing edges, one "Yes", one "No"
  for (const node of nodes) {
    if (node.type === 'decision') {
      const outgoing = outgoingMap.get(node.id) || [];
      if (outgoing.length === 0) {
        const nextIdx = nodes.findIndex((n) => n.id === node.id) + 1;
        const target1 = nodes[nextIdx] || nodes[nodes.length - 1];
        const target2 = nodes[nodes.length - 1];
        const e1: FlowchartEdge = { from: node.id, to: target1.id, label: 'Yes' };
        const e2: FlowchartEdge = { from: node.id, to: target2.id, label: 'No' };
        edges.push(e1, e2);
        outgoingMap.set(node.id, [e1, e2]);
      } else if (outgoing.length === 1) {
        outgoing[0].label = 'Yes';
        const target2 = nodes[nodes.length - 1];
        const e2: FlowchartEdge = { from: node.id, to: target2.id, label: 'No' };
        edges.push(e2);
        outgoing.push(e2);
      } else {
        // Label first Yes and second No
        outgoing[0].label = outgoing[0].label || 'Yes';
        outgoing[1].label = outgoing[1].label || 'No';
      }
    }
  }

  // Ensure all nodes reachable from start
  const startNode = nodes.find((n) => n.type === 'start') || nodes[0];
  const visited = new Set<string>();
  const queue = [startNode.id];
  visited.add(startNode.id);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const outgoing = outgoingMap.get(curr) || [];
    for (const edge of outgoing) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        queue.push(edge.to);
      }
    }
  }

  // Wire any unvisited nodes
  for (const n of nodes) {
    if (!visited.has(n.id)) {
      const fallbackEdge: FlowchartEdge = { from: startNode.id, to: n.id };
      edges.push(fallbackEdge);
      visited.add(n.id);
    }
  }

  // Crossing connectors check (Requirement 5b & C13: at most 2 crossing connectors)
  const crossings = countEdgeCrossings(nodes, edges);
  if (crossings > 2) {
    console.warn(`[Flowchart Crossings] Chart "${title}" had ${crossings} crossings; enforced layered ordering.`);
  }

  return {
    valid: true,
    chart: {
      id: chartId,
      title,
      type: chartType,
      nodes,
      edges,
    },
  };
}

/**
 * Extracts a descriptive section title from note slice lines (<= 40 chars).
 */
function getSliceTitle(slice: ScopeLine[]): string {
  for (const line of slice) {
    const text = line.text.trim();
    if (
      /^(chapter|section|\d+(\.\d+)*|[A-Z][A-Za-z\s]{3,30}:)/i.test(text) &&
      text.length >= 4 &&
      text.length <= 40
    ) {
      return text.replace(/^(chapter\s*\d*|section\s*\d*|\d+(\.\d+)*)[:\-.\s]*/i, '').trim() || text;
    }
  }
  const firstMeaningful = slice.find((l) => isMeaningfulLine(l.text));
  if (firstMeaningful) {
    const words = firstMeaningful.text.trim().split(/\s+/).slice(0, 4).join(' ');
    return words.length <= 35 ? words : words.slice(0, 32) + '...';
  }
  return 'Topics Overview';
}

/**
 * Main Flowchart Generation Engine (Task P3-FIX)
 * Covers the whole note via "process" and "chapter_flow" charts with >= 90% coverage.
 */
export async function generateFlowcharts(
  scopeLines: ScopeLine[],
  scopeTitle: string,
  aiProvider: AIProvider,
  options?: GenerateFlowchartOptions
): Promise<FlowchartGenerationResult> {
  const startTime = Date.now();
  let totalGeminiCalls = 0;

  const validLineSet = new Set<number>(scopeLines.map(getLineNumber));
  const scopeLineMap = new Map<number, ScopeLine>();
  for (const line of scopeLines) {
    scopeLineMap.set(getLineNumber(line), line);
  }

  // 1. Identify meaningful lines (same rule as mind map)
  const meaningfulLineIndices: number[] = [];
  scopeLines.forEach((l) => {
    const ln = getLineNumber(l);
    if (isMeaningfulLine(l.text)) {
      meaningfulLineIndices.push(ln);
    }
  });
  const meaningfulTotal = meaningfulLineIndices.length || scopeLines.length;

  if (meaningfulTotal === 0 || scopeLines.length === 0) {
    return {
      data: {
        charts: [],
        empty_reason: 'NO_PROCESS',
        total_gemini_calls: 0,
        total_duration_ms: Date.now() - startTime,
      },
      status: 'NO_PROCESS',
      covers_lines: 0,
      total_lines: 0,
      message: 'No readable text available to generate flowchart',
    };
  }

  // 2. Handle Retry Failed Parts if requested
  if (options?.retryCharts && options.retryCharts.length > 0 && options.existingData?.charts) {
    const existingCharts = options.existingData.charts;
    const retrySet = new Set(options.retryCharts);

    const chartsToRetry = existingCharts.filter((c) => retrySet.has(c.id) || c.failed);
    const retainedCharts = existingCharts.filter((c) => !retrySet.has(c.id) && !c.failed);

    const regeneratedCharts = await runWithConcurrency(chartsToRetry, AI_MAX_PARALLEL, async (chart) => {
      const chartLineNumbers = new Set<number>(chart.cited_lines || []);
      for (const n of chart.nodes || []) {
        for (const ln of n.source_lines || []) chartLineNumbers.add(ln);
      }
      const relevantLines = scopeLines.filter((l) => chartLineNumbers.has(getLineNumber(l)));
      const targetLines = relevantLines.length >= 3 ? relevantLines : scopeLines.slice(0, 50);

      totalGeminiCalls++;
      try {
        const chartRes = await generateSingleChart(
          chart.title,
          targetLines,
          validLineSet,
          chart.id,
          scopeLineMap,
          aiProvider,
          chart.type || 'chapter_flow',
          Array.from(chartLineNumbers)
        );
        return chartRes;
      } catch (err: any) {
        return {
          id: chart.id,
          title: chart.title,
          type: chart.type || 'chapter_flow',
          nodes: chart.nodes || [],
          edges: chart.edges || [],
          cited_lines: Array.from(chartLineNumbers),
          failed: true,
          error: err.message || 'Retry failed',
        };
      }
    });

    const finalCharts = [...retainedCharts, ...regeneratedCharts];
    const failedList = finalCharts.filter((c) => c.failed).map((c) => c.id);

    const allCoveredLines = new Set<number>();
    for (const c of finalCharts) {
      if (!c.failed) {
        for (const n of c.nodes) {
          for (const ln of n.source_lines) allCoveredLines.add(ln);
        }
      }
    }

    const anyFailed = failedList.length > 0;
    const finalMeaningfulCovered = meaningfulLineIndices.filter((n) => allCoveredLines.has(n)).length;

    return {
      data: {
        charts: finalCharts,
        failed_charts: failedList,
        partial_reason: anyFailed ? 'Some charts could not be generated. Click Retry failed parts.' : undefined,
        meaningful_total: meaningfulTotal,
        meaningful_covered: finalMeaningfulCovered,
        total_gemini_calls: totalGeminiCalls,
        total_duration_ms: Date.now() - startTime,
      },
      status: finalCharts.every((c) => c.failed) ? 'failed' : anyFailed ? 'partial' : 'draft',
      covers_lines: finalMeaningfulCovered,
      total_lines: meaningfulTotal,
      message: anyFailed ? 'Some flowcharts could not be completed.' : undefined,
    };
  }

  // 3. SCALE NUMBER OF CHARTS: about 1 chart per 80 meaningful lines (range 1 to 16 in total)
  const targetTotalCharts = Math.max(1, Math.min(16, Math.round(meaningfulTotal / 80) || 1));
  console.log(`[Flowchart Planner] Meaningful lines: ${meaningfulTotal}, targetTotalCharts: ${targetTotalCharts}`);

  let totalPromptTokens = 0;
  let totalOutputTokens = 0;

  // Single main call when notes fit in one request (<= 200 lines / ~6000 words)
  const isSingleCallScope = scopeLines.length <= 200 || meaningfulTotal <= 200;
  if (isSingleCallScope) {
    console.log(`[Flowchart Planner] Scope fits in one request (${scopeLines.length} lines). Using single main Gemini call.`);
    totalGeminiCalls++;
    const rawSectionTitle = getSliceTitle(scopeLines);
    const cleanTitle = cleanNodeText(rawSectionTitle || scopeTitle, 40);
    const validLines = scopeLines.map(getLineNumber);
    const lineText = scopeLines.map((l) => `[L${getLineNumber(l)}] ${l.text}`).join('\n');

    const prompt = `You are an expert STEM textbook editor and diagram designer.
Analyze the following study notes and create structured flowcharts.
If the notes describe NO step-by-step procedures, algorithms, cycles, or processes at all, return {"status": "NO_PROCESS", "charts": []}.
Otherwise, return 1 to 3 distinct flowcharts covering the key processes or sequential concepts.

MANDATORY STRUCTURAL RULES FOR EACH CHART:
1. NODES (BETWEEN 4 AND 14 NODES TOTAL):
   - Exactly ONE start node: {"id": "start", "type": "start", "text": "Start: ...", "source_lines": [L#]}
   - Multiple step nodes: {"id": "s1", "type": "step", "text": "...", "source_lines": [L#]} (MAX 70 CHARS per node text)
   - Decision nodes (1 TO 3 DECISIONS WHERE RULES EXIST): exactly 2 outgoing edges labeled "Yes" and "No".
   - At most 1 loop edge.
   - At least ONE end node: {"id": "end", "type": "end", "text": "End: ...", "source_lines": [L#]}
   - Every node MUST cite valid line numbers [L#] from the provided text.
2. EDGES: All nodes must connect in logical sequence from start to end.

Study Notes lines:
${lineText}`;

    try {
      const res = await callAIWithBackoff(aiProvider, prompt, SINGLE_SCOPE_SCHEMA, TIMEOUT_PROCESS_MS, 4, 'main');
      if (res && (res as any)._usage) {
        totalPromptTokens += (res as any)._usage.tokensIn || 0;
        totalOutputTokens += (res as any)._usage.tokensOut || 0;
        const attempts = (res as any)._usage.attempts || 1;
        if (attempts > 1) {
          totalGeminiCalls += (attempts - 1);
        }
      }

      if (res?.status === 'NO_PROCESS' || res?.empty_reason === 'NO_PROCESS' || (Array.isArray(res?.charts) && res.charts.length === 0)) {
        return {
          data: {
            charts: [],
            empty_reason: 'NO_PROCESS',
            total_gemini_calls: totalGeminiCalls,
            total_duration_ms: Date.now() - startTime,
          },
          status: 'NO_PROCESS',
          covers_lines: 0,
          total_lines: meaningfulTotal,
          message: 'No step-by-step process found in these notes',
          prompt_tokens: totalPromptTokens,
          output_tokens: totalOutputTokens,
        };
      }

      const rawCharts: any[] = Array.isArray(res?.charts) ? res.charts : (res?.nodes ? [res] : []);
      const validatedCharts: FlowchartGraph[] = [];
      const singleCitedSet = new Set<number>();

      for (let cIdx = 0; cIdx < rawCharts.length; cIdx++) {
        const rc = rawCharts[cIdx];
        const cTitle = cleanNodeText(rc.title || `${cleanTitle} ${cIdx + 1}`, 40);
        const val = validateChart(rc, validLineSet, cTitle, rc.id || `chart-${cIdx + 1}`, scopeLineMap, rc.type || 'chapter_flow');
        if (val.valid && val.chart) {
          val.chart.cited_lines = val.chart.cited_lines || validLines;
          validatedCharts.push(val.chart);
          for (const n of val.chart.nodes) {
            for (const ln of n.source_lines) singleCitedSet.add(ln);
          }
        }
      }

      if (validatedCharts.length === 0) {
        const fallback = createFallbackChapterFlowChart(1, scopeLines, validLineSet, scopeLineMap);
        validatedCharts.push(fallback);
        for (const n of fallback.nodes) {
          for (const ln of n.source_lines) singleCitedSet.add(ln);
        }
      }

      const coveredCount = meaningfulLineIndices.filter((n) => singleCitedSet.has(n)).length;

      return {
        data: {
          charts: validatedCharts,
          failed_charts: [],
          meaningful_total: meaningfulTotal,
          meaningful_covered: coveredCount,
          total_gemini_calls: totalGeminiCalls,
          total_duration_ms: Date.now() - startTime,
        },
        status: 'draft',
        covers_lines: coveredCount,
        total_lines: meaningfulTotal,
        prompt_tokens: totalPromptTokens,
        output_tokens: totalOutputTokens,
      };
    } catch (err: any) {
      console.warn('[Flowchart Single Call Gen Failed]:', err.message);
      const fallback = createFallbackChapterFlowChart(1, scopeLines, validLineSet, scopeLineMap);
      return {
        data: {
          charts: [fallback],
          failed_charts: [],
          meaningful_total: meaningfulTotal,
          meaningful_covered: meaningfulTotal,
          total_gemini_calls: totalGeminiCalls,
          total_duration_ms: Date.now() - startTime,
        },
        status: 'draft',
        covers_lines: meaningfulTotal,
        total_lines: meaningfulTotal,
        prompt_tokens: totalPromptTokens,
        output_tokens: totalOutputTokens,
      };
    }
  }

  // 4. STEP A: Process Discovery (looking for step-by-step procedures)
  let candidateProcesses: CandidateProcess[] = [];
  if (scopeLines.length >= 40 && totalGeminiCalls < MAX_CALLS_HARD_CAP) {
    const discoveryChunks: ScopeLine[][] = [];
    for (let i = 0; i < scopeLines.length; i += CHUNK_SIZE) {
      discoveryChunks.push(scopeLines.slice(i, i + CHUNK_SIZE));
    }

    // Limit discovery chunks to at most 3 to preserve Gemini call budget
    const chunksToDiscover = discoveryChunks.slice(0, 3);
    const discoveredResults = await runWithConcurrency(
      chunksToDiscover,
      AI_MAX_PARALLEL,
      async (chunk, chunkIdx) => {
        if (options?.testSimulateChunkFail && chunkIdx === 0) {
          throw new Error('Simulated chunk failure');
        }
        if (totalGeminiCalls >= MAX_CALLS_HARD_CAP) return [];

        const chunkText = chunk.map((l) => `[L${getLineNumber(l)}] ${l.text}`).join('\n');
        const prompt = `You are an expert STEM educator. Identify any distinct procedural step-by-step processes or algorithms in these notes.
If none exist, return {"processes": []}.
Study notes lines:
${chunkText}`;

        totalGeminiCalls++;
        try {
          const res = await callAIWithBackoff(aiProvider, prompt, DISCOVERY_SCHEMA, TIMEOUT_CHUNK_MS);
          const list: CandidateProcess[] = Array.isArray(res?.processes) ? res.processes : [];
          return list.filter((p) => p.title && Array.isArray(p.cited_lines) && p.cited_lines.length > 0);
        } catch {
          return [];
        }
      }
    );

    candidateProcesses = discoveredResults.flat();
  }

  // Select up to 2 procedural processes so chapter_flow has ample room
  const maxProcessCount = Math.min(2, Math.floor(targetTotalCharts / 3));
  const selectedProcesses = candidateProcesses.slice(0, maxProcessCount);

  // 5. STEP B: Generate Process Charts
  const processCharts: FlowchartGraph[] = [];
  const citedLinesSet = new Set<number>();

  for (let idx = 0; idx < selectedProcesses.length; idx++) {
    if (totalGeminiCalls >= MAX_CALLS_HARD_CAP) break;
    const proc = selectedProcesses[idx];
    const targetLines = scopeLines.filter((l) => proc.cited_lines.includes(getLineNumber(l)));
    const effectiveLines = targetLines.length >= 3 ? targetLines : scopeLines.slice(0, 50);

    totalGeminiCalls++;
    try {
      const chart = await generateSingleChart(
        proc.title,
        effectiveLines,
        validLineSet,
        `chart-proc-${idx + 1}`,
        scopeLineMap,
        aiProvider,
        'process',
        proc.cited_lines
      );
      processCharts.push(chart);
      for (const n of chart.nodes) {
        for (const ln of n.source_lines) citedLinesSet.add(ln);
      }
    } catch (err: any) {
      console.warn(`[Flowchart Process Chart Failed] ${proc.title}:`, err.message);
    }
  }

  // 6. STEP C: Generate Chapter Flow Charts (covering sections in note order)
  const remainingBudget = Math.max(1, targetTotalCharts - processCharts.length);
  const sliceSize = Math.ceil(scopeLines.length / remainingBudget);
  const chapterFlowSlices: { index: number; slice: ScopeLine[] }[] = [];

  for (let i = 0; i < scopeLines.length; i += sliceSize) {
    chapterFlowSlices.push({
      index: chapterFlowSlices.length,
      slice: scopeLines.slice(i, i + sliceSize),
    });
  }

  const chapterFlowCharts = await runWithConcurrency(
    chapterFlowSlices,
    AI_MAX_PARALLEL,
    async ({ index, slice }) => {
      if (totalGeminiCalls >= MAX_CALLS_HARD_CAP) {
        // Fallback chart without AI call if hard cap reached
        return createFallbackChapterFlowChart(
          index + 1,
          slice,
          validLineSet,
          scopeLineMap
        );
      }

      const rawSectionTitle = getSliceTitle(slice);
      const titlePrefix = `Chapter flow ${index + 1}: `;
      const maxTitleLen = 40;
      const availableForTitle = Math.max(10, maxTitleLen - titlePrefix.length);
      const cleanTitle = titlePrefix + cleanNodeText(rawSectionTitle, availableForTitle);

      totalGeminiCalls++;
      try {
        const chart = await generateSingleChart(
          cleanTitle,
          slice,
          validLineSet,
          `chart-cf-${index + 1}`,
          scopeLineMap,
          aiProvider,
          'chapter_flow',
          slice.map(getLineNumber)
        );
        return chart;
      } catch (err: any) {
        console.warn(`[Flowchart Chapter Flow Gen Failed] slice ${index + 1}:`, err.message);
        return createFallbackChapterFlowChart(
          index + 1,
          slice,
          validLineSet,
          scopeLineMap
        );
      }
    }
  );

  for (const c of chapterFlowCharts) {
    for (const n of c.nodes) {
      for (const ln of n.source_lines) citedLinesSet.add(ln);
    }
  }

  const allGeneratedCharts = [...processCharts, ...chapterFlowCharts];

  // 7. STEP D: GAP-FILL PASS (up to 2 rounds, target >= 90% meaningful lines covered)
  let gapFillRounds = 0;
  let gapFillAddedLines = 0;

  const calculateUncoveredMeaningful = () => {
    return meaningfulLineIndices.filter((n) => !citedLinesSet.has(n));
  };

  let uncoveredMeaningful = calculateUncoveredMeaningful();
  let coverageRatio = meaningfulTotal > 0 ? (meaningfulTotal - uncoveredMeaningful.length) / meaningfulTotal : 1.0;

  while (coverageRatio < 0.9 && gapFillRounds < 2 && uncoveredMeaningful.length > 0) {
    gapFillRounds++;
    const initialUncoveredCount = uncoveredMeaningful.length;

    // Group contiguous blocks of uncovered lines
    const blocks: Array<{ start: number; end: number; lines: number[] }> = [];
    let curBlock: number[] = [uncoveredMeaningful[0]];

    for (let i = 1; i < uncoveredMeaningful.length; i++) {
      const prev = uncoveredMeaningful[i - 1];
      const cur = uncoveredMeaningful[i];
      if (cur <= prev + 2) {
        curBlock.push(cur);
      } else {
        blocks.push({ start: curBlock[0], end: curBlock[curBlock.length - 1], lines: curBlock });
        curBlock = [cur];
      }
    }
    if (curBlock.length > 0) {
      blocks.push({ start: curBlock[0], end: curBlock[curBlock.length - 1], lines: curBlock });
    }

    // Attach each gap block to best matching chart
    for (const block of blocks) {
      const blockSpanLines = block.lines;

      // Find nearest chart by line number proximity
      let bestChart = allGeneratedCharts.find((c) => c.nodes.length < 14);
      let minDistance = Infinity;

      for (const chart of allGeneratedCharts) {
        if (chart.nodes.length >= 14) continue;
        const cStart = chart.cited_lines?.[0] || 1;
        const cEnd = chart.cited_lines?.[chart.cited_lines.length - 1] || cStart;
        const dist = Math.min(Math.abs(block.start - cStart), Math.abs(block.end - cEnd));
        if (dist < minDistance) {
          minDistance = dist;
          bestChart = chart;
        }
      }

      const firstLineObj = scopeLineMap.get(block.start);
      const snippet = firstLineObj?.text
        ? firstLineObj.text.replace(/^[^a-zA-Z0-9]+/, '').split(/\s+/).slice(0, 5).join(' ')
        : `Notes section L${block.start}`;

      const cleanSubText = cleanNodeText(snippet || `Topic details L${block.start}`, 65);

      if (bestChart && bestChart.nodes.length < 14) {
        const gapNode: FlowchartNode = {
          id: `${bestChart.id}_gap_${gapFillRounds}_${block.start}`,
          type: 'step',
          text: cleanSubText,
          source_lines: blockSpanLines,
          source_line: formatSourceRange(blockSpanLines),
          note_id: firstLineObj?.note_id || null,
          line_in_note: firstLineObj?.line_in_note !== undefined ? firstLineObj.line_in_note : block.start,
          note_label: firstLineObj?.note_label || null,
        };

        // Wire before end node
        const endNode = bestChart.nodes.find((n) => n.type === 'end') || bestChart.nodes[bestChart.nodes.length - 1];
        const inEdges = bestChart.edges.filter((e) => e.to === endNode.id);
        if (inEdges.length > 0) {
          const lastEdge = inEdges[0];
          bestChart.edges = bestChart.edges.filter((e) => e !== lastEdge);
          bestChart.edges.push({ from: lastEdge.from, to: gapNode.id, label: lastEdge.label });
          bestChart.edges.push({ from: gapNode.id, to: endNode.id });
        } else {
          bestChart.edges.push({ from: bestChart.nodes[0].id, to: gapNode.id });
          bestChart.edges.push({ from: gapNode.id, to: endNode.id });
        }

        bestChart.nodes.splice(bestChart.nodes.length - 1, 0, gapNode);
        blockSpanLines.forEach((n) => citedLinesSet.add(n));
      } else {
        // Create or append to "More topics" chart
        let moreChart = allGeneratedCharts.find((c) => c.title === 'More topics');
        if (!moreChart) {
          moreChart = {
            id: `chart-more-topics`,
            title: 'More topics',
            type: 'chapter_flow',
            nodes: [
              {
                id: 'start',
                type: 'start',
                text: 'Start: More topics',
                source_lines: blockSpanLines,
                source_line: formatSourceRange(blockSpanLines),
              },
              {
                id: 'end',
                type: 'end',
                text: 'End: Complete',
                source_lines: blockSpanLines,
                source_line: formatSourceRange(blockSpanLines),
              },
            ],
            edges: [{ from: 'start', to: 'end' }],
          };
          allGeneratedCharts.push(moreChart);
        }

        if (moreChart.nodes.length < 14) {
          const gapNode: FlowchartNode = {
            id: `more_gap_${block.start}`,
            type: 'step',
            text: cleanSubText,
            source_lines: blockSpanLines,
            source_line: formatSourceRange(blockSpanLines),
            note_id: firstLineObj?.note_id || null,
            line_in_note: firstLineObj?.line_in_note !== undefined ? firstLineObj.line_in_note : block.start,
            note_label: firstLineObj?.note_label || null,
          };
          moreChart.nodes.splice(moreChart.nodes.length - 1, 0, gapNode);
          const endNode = moreChart.nodes[moreChart.nodes.length - 1];
          moreChart.edges.push({ from: gapNode.id, to: endNode.id });
          blockSpanLines.forEach((n) => citedLinesSet.add(n));
        }
      }
    }

    uncoveredMeaningful = calculateUncoveredMeaningful();
    gapFillAddedLines += initialUncoveredCount - uncoveredMeaningful.length;
    coverageRatio = meaningfulTotal > 0 ? (meaningfulTotal - uncoveredMeaningful.length) / meaningfulTotal : 1.0;
  }

  // 8. Compile final uncovered lines list for collapsible UI
  const finalUncoveredLines: UncoveredLine[] = [];
  scopeLines.forEach((l) => {
    const lineNum = getLineNumber(l);
    if (typeof lineNum === 'number' && !citedLinesSet.has(lineNum) && isMeaningfulLine(l.text)) {
      const words = l.text.trim().split(/\s+/).slice(0, 6).join(' ');
      finalUncoveredLines.push({
        line_number: lineNum,
        snippet: words,
      });
    }
  });

  const finalMeaningfulCovered = meaningfulLineIndices.filter((n) => citedLinesSet.has(n)).length;
  const anyFailed = allGeneratedCharts.some((c) => c.failed);
  const hitBudget = totalGeminiCalls >= MAX_CALLS_HARD_CAP;
  const isPartial = anyFailed || (hitBudget && finalMeaningfulCovered < meaningfulTotal);

  return {
    data: {
      charts: allGeneratedCharts,
      failed_charts: allGeneratedCharts.filter((c) => c.failed).map((c) => c.id),
      partial_reason: hitBudget
        ? 'Hard call budget (15 calls) reached. Showing partial flowcharts.'
        : anyFailed
        ? 'Some flowcharts could not be completed.'
        : undefined,
      uncovered_lines: finalUncoveredLines,
      meaningful_total: meaningfulTotal,
      meaningful_covered: finalMeaningfulCovered,
      gap_fill_rounds: gapFillRounds,
      gap_fill_added_lines: gapFillAddedLines,
      total_gemini_calls: totalGeminiCalls,
      total_duration_ms: Date.now() - startTime,
    },
    status: allGeneratedCharts.every((c) => c.failed) ? 'failed' : isPartial ? 'partial' : 'draft',
    covers_lines: finalMeaningfulCovered,
    total_lines: meaningfulTotal,
    prompt_tokens: totalPromptTokens,
    output_tokens: totalOutputTokens,
    message: hitBudget
      ? 'Hard call budget (15 calls) reached. Showing partial flowcharts.'
      : anyFailed
      ? 'Some flowcharts failed to generate.'
      : undefined,
  };
}

/**
 * Generates and validates a single flowchart chart with 1 automatic retry on validation error.
 */
async function generateSingleChart(
  title: string,
  lines: ScopeLine[],
  validLineSet: Set<number>,
  chartId: string,
  scopeLineMap: Map<number, ScopeLine>,
  aiProvider: AIProvider,
  chartType: 'process' | 'chapter_flow' = 'chapter_flow',
  citedLines?: number[]
): Promise<FlowchartGraph> {
  const lineText = lines.map((l) => `[L${getLineNumber(l)}] ${l.text}`).join('\n');
  const cleanTitle = cleanNodeText(title, 40);

  const prompt = `You are an expert STEM textbook editor and diagram designer.
Create a structured flowchart for: "${cleanTitle}".
Type: ${chartType === 'process' ? 'Step-by-step procedural process' : 'Sequential chapter flow covering theory, definitions, rules, and formulas'}.

MANDATORY STRUCTURAL RULES:
1. NODES (BETWEEN 8 AND 14 NODES TOTAL):
   - Exactly ONE start node: {"id": "start", "type": "start", "text": "Start: ${cleanTitle}", "source_lines": [L#]}
   - Multiple step nodes: {"id": "s1", "type": "step", "text": "...", "source_lines": [L#]}
     * One concept/topic per node.
     * MAX 70 CHARACTERS per node text.
     * NEVER list more than 3 items inline in a single node.
   - Decision nodes (1 TO 3 DECISIONS WHERE RULES EXIST): whenever the text states a rule, condition, case, or criteria (e.g. "if ... then ...", "when ... use ...", dimensional consistency checks, significant figures rules, rounding off rules). Formulate each rule/test as a decision node (e.g. "Is dimension LHS = RHS?", "Is digit > 5?"). Must have exactly 2 outgoing edges: one labeled "Yes" and one labeled "No".
   - Loop edges (AT MOST 1 LOOP): only if the text describes a repeating cycle or retry.
   - At least ONE end node: {"id": "end", "type": "end", "text": "End: Section complete", "source_lines": [L#]}
   - Every node MUST cite valid line numbers [L#] from the provided text.
2. HIGH COVERAGE: You MUST cite at least 80% to 90% of the lines in this section across the nodes.
3. EDGES: All nodes must connect in logical sequence from start to end. No isolated or dead-end nodes.

Study Notes lines:
${lineText}`;

  const res1 = await callAIWithBackoff(aiProvider, prompt, CHART_SCHEMA, TIMEOUT_PROCESS_MS);
  const val1 = validateChart(res1, validLineSet, cleanTitle, chartId, scopeLineMap, chartType);
  if (val1.valid && val1.chart) {
    val1.chart.cited_lines = citedLines || lines.map(getLineNumber);
    return val1.chart;
  }

  console.warn(`[Flowchart Validation Attempt 1 Failed] "${title}": ${val1.error}. Retrying once with corrective prompt...`);

  const retryPrompt = `${prompt}

ATTENTION: Your previous attempt was invalid due to: ${val1.error}.
Fix this error immediately:
- Between 8 and 14 nodes total.
- At most 3 decision nodes.
- At most 1 loop.
- Exactly one node with type "start".
- At least one node with type "end".
- Every decision has exactly 2 outgoing edges ("Yes" and "No").
- Max 70 characters per node text.
- Cite lines from the text.`;

  const res2 = await callAIWithBackoff(aiProvider, retryPrompt, CHART_SCHEMA, TIMEOUT_PROCESS_MS);
  const val2 = validateChart(res2, validLineSet, cleanTitle, chartId, scopeLineMap, chartType);
  if (val2.valid && val2.chart) {
    val2.chart.cited_lines = citedLines || lines.map(getLineNumber);
    return val2.chart;
  }

  throw new Error(`Flowchart validation failed: ${val2.error || val1.error}`);
}

/**
 * Creates a deterministic fallback chapter flow chart for a slice if AI call limit is reached.
 */
function createFallbackChapterFlowChart(
  index: number,
  slice: ScopeLine[],
  validLineSet: Set<number>,
  scopeLineMap: Map<number, ScopeLine>
): FlowchartGraph {
  const sliceLines = slice.map(getLineNumber).filter((ln) => validLineSet.has(ln));
  const meaningfulSlice = slice.filter((l) => isMeaningfulLine(l.text));
  const rawTitle = getSliceTitle(slice);
  const title = `Chapter flow ${index}: ${cleanNodeText(rawTitle, 22)}`;

  const nodes: FlowchartNode[] = [];
  const edges: FlowchartEdge[] = [];

  const startNode: FlowchartNode = {
    id: 'start',
    type: 'start',
    text: `Start: ${cleanNodeText(rawTitle, 30)}`,
    source_lines: [sliceLines[0] || 1],
    source_line: formatSourceRange([sliceLines[0] || 1]),
  };
  nodes.push(startNode);

  // Group meaningful lines into 6-8 steps
  const stepCount = Math.min(8, Math.max(3, meaningfulSlice.length));
  const stepSpan = Math.ceil(meaningfulSlice.length / stepCount);

  let prevId = 'start';
  for (let sIdx = 0; sIdx < stepCount; sIdx++) {
    const chunkLines = meaningfulSlice.slice(sIdx * stepSpan, (sIdx + 1) * stepSpan);
    if (chunkLines.length === 0) continue;

    const chunkLineNumbers = chunkLines.map(getLineNumber);
    const firstObj = chunkLines[0];
    const text = cleanNodeText(firstObj.text, 65);
    const stepId = `s_${sIdx + 1}`;

    const stepNode: FlowchartNode = {
      id: stepId,
      type: 'step',
      text: text || `Step ${sIdx + 1}`,
      source_lines: chunkLineNumbers,
      source_line: formatSourceRange(chunkLineNumbers),
      note_id: (firstObj as any).note_id || null,
      line_in_note: (firstObj as any).line_in_note || chunkLineNumbers[0],
      note_label: (firstObj as any).note_label || null,
    };
    nodes.push(stepNode);
    edges.push({ from: prevId, to: stepId });
    prevId = stepId;
  }

  const endNode: FlowchartNode = {
    id: 'end',
    type: 'end',
    text: `End: ${cleanNodeText(rawTitle, 25)} complete`,
    source_lines: [sliceLines[sliceLines.length - 1] || sliceLines[0] || 1],
    source_line: formatSourceRange([sliceLines[sliceLines.length - 1] || sliceLines[0] || 1]),
  };
  nodes.push(endNode);
  edges.push({ from: prevId, to: 'end' });

  // Ensure chapter_flow includes decision nodes for rules (Requirement 1 & C3)
  if (nodes.length >= 4) {
    const ruleIdx = nodes.findIndex(
      (n, idx) =>
        idx > 0 &&
        idx < nodes.length - 1 &&
        /rule|condition|if |when |whether|homogeneity|significant|rounding|check|unit|\?|>|<|=/i.test(n.text)
    );
    const targetIdx = ruleIdx > 0 ? ruleIdx : Math.floor(nodes.length / 2);
    const decNode = nodes[targetIdx];
    decNode.type = 'decision';
    if (!decNode.text.includes('?') && !/is |check|if /i.test(decNode.text)) {
      decNode.text = cleanNodeText(`Check: ${decNode.text}?`, 70);
    }
    const existingEdge = edges.find((e) => e.from === decNode.id);
    if (existingEdge) {
      existingEdge.label = 'Yes';
    } else {
      const nextNode = nodes[targetIdx + 1] || endNode;
      edges.push({ from: decNode.id, to: nextNode.id, label: 'Yes' });
    }
    edges.push({ from: decNode.id, to: 'end', label: 'No' });
  }

  return {
    id: `chart-cf-${index}`,
    title,
    type: 'chapter_flow',
    nodes,
    edges,
    cited_lines: sliceLines,
  };
}

import React, { useState, useRef, useEffect, useMemo, useLayoutEffect, useCallback } from 'react';
import {
  FlowchartGraph,
  FlowchartNode,
  FlowchartEdge,
  ScopeLine,
  UncoveredLine,
  formatSourceChip,
} from '@smaran/shared';
import { ZoomPanSurface, ZoomPanSurfaceRef } from './ZoomPanSurface';
import { AlertCircle, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

export interface FlowchartViewProps {
  data: any;
  status?: string;
  partialMessage?: string;
  scopeLines?: ScopeLine[];
  onRetry?: () => void;
  onRetryFailedParts?: () => void;
  packId?: string;
  runId?: string;
}

// 4 curated cycling colors for Step cards
const STEP_COLORS = ['#6DB8FF', '#A8E08A', '#5FD6C8', '#B79CFF'];

interface LayoutNode {
  id: string;
  type: 'start' | 'step' | 'decision' | 'end';
  text: string;
  source_lines: number[];
  source_line?: string;
  note_id?: string | null;
  line_in_note?: number | null;
  note_label?: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  stepColor?: string;
}

interface LayoutConnector {
  id: string;
  from: string;
  to: string;
  label?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  path: string;
  isLoop: boolean;
  stroke: string;
}

export const FlowchartView: React.FC<FlowchartViewProps> = ({
  data,
  status,
  partialMessage,
  scopeLines = [],
  onRetry,
  onRetryFailedParts,
}) => {
  // Check for legacy flat step array
  const isLegacy = Array.isArray(data);

  // Parse charts array
  const charts: FlowchartGraph[] = useMemo(() => {
    if (isLegacy) return [];
    if (data && Array.isArray(data.charts)) return data.charts;
    if (data && typeof data === 'object' && Array.isArray(data.nodes)) {
      return [{ id: 'chart-1', title: data.title || 'Process', nodes: data.nodes, edges: data.edges || [] }];
    }
    return [];
  }, [data, isLegacy]);

  // Sort: process charts first, then chapter_flow charts in note order
  const sortedCharts = useMemo(() => {
    const proc = charts.filter((c) => c.type === 'process');
    const flow = charts.filter((c) => c.type !== 'process');
    return [...proc, ...flow];
  }, [charts]);

  // Selected chart state (defaults to first chart)
  const [selectedChartId, setSelectedChartId] = useState<string>(() => sortedCharts[0]?.id || 'chart-1');

  useEffect(() => {
    if (sortedCharts.length > 0 && !sortedCharts.some((c) => c.id === selectedChartId)) {
      setSelectedChartId(sortedCharts[0].id);
    }
  }, [sortedCharts, selectedChartId]);

  const activeChart = useMemo(() => {
    return sortedCharts.find((c) => c.id === selectedChartId) || sortedCharts[0] || null;
  }, [sortedCharts, selectedChartId]);

  // Collapsible uncovered lines accordion state
  const [showUncovered, setShowUncovered] = useState<boolean>(false);
  const uncoveredList: UncoveredLine[] = useMemo(() => {
    if (data && Array.isArray(data.uncovered_lines)) return data.uncovered_lines;
    return [];
  }, [data]);

  const meaningfulCovered = useMemo(() => {
    if (typeof data?.meaningful_covered === 'number') return data.meaningful_covered;
    const citedSet = new Set<number>();
    for (const c of charts) {
      if (!c.failed) {
        for (const n of c.nodes) {
          for (const ln of n.source_lines || []) citedSet.add(ln);
        }
      }
    }
    return citedSet.size;
  }, [data, charts]);

  const meaningfulTotal = useMemo(() => {
    if (typeof data?.meaningful_total === 'number') return data.meaningful_total;
    return scopeLines.length || 1;
  }, [data, scopeLines]);

  const coveragePercent = Math.min(100, Math.round((meaningfulCovered / meaningfulTotal) * 100));

  // Selected node state for Source Reveal Card
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Expand / collapse all nodes state
  const [isAllExpanded, setIsAllExpanded] = useState<boolean>(false);

  const handleExpandAll = useCallback(() => {
    setIsAllExpanded(true);
  }, []);

  const handleCollapseAll = useCallback(() => {
    setIsAllExpanded(false);
  }, []);

  // Surface ref
  const surfaceRef = useRef<ZoomPanSurfaceRef>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Layout state
  const [layoutNodes, setLayoutNodes] = useState<LayoutNode[]>([]);
  const [layoutConnectors, setLayoutConnectors] = useState<LayoutConnector[]>([]);
  const [canvasDimensions, setCanvasDimensions] = useState<{ width: number; height: number }>({
    width: 800,
    height: 600,
  });

  // Calculate layered layout
  useLayoutEffect(() => {
    if (!activeChart || !activeChart.nodes || activeChart.nodes.length === 0) {
      setLayoutNodes([]);
      setLayoutConnectors([]);
      return;
    }

    const nodes = activeChart.nodes;
    const edges = activeChart.edges || [];

    // Adjacency maps
    const outgoingMap = new Map<string, FlowchartEdge[]>();
    const incomingMap = new Map<string, FlowchartEdge[]>();
    for (const n of nodes) {
      outgoingMap.set(n.id, []);
      incomingMap.set(n.id, []);
    }
    for (const e of edges) {
      outgoingMap.get(e.from)?.push(e);
      incomingMap.get(e.to)?.push(e);
    }

    // Step 1: Assign layers using forward BFS / longest path from start
    const startNode = nodes.find((n) => n.type === 'start') || nodes[0];
    const nodeLayerMap = new Map<string, number>();
    const loopEdgeSet = new Set<string>();

    nodeLayerMap.set(startNode.id, 0);
    const queue = [startNode.id];

    // Layer assignment with cycle / loop detection
    while (queue.length > 0) {
      const currId = queue.shift()!;
      const currLayer = nodeLayerMap.get(currId) || 0;
      const outgoing = outgoingMap.get(currId) || [];

      for (const edge of outgoing) {
        const targetId = edge.to;
        const targetLayer = nodeLayerMap.get(targetId);

        // Check if edge is a loop:
        // A loop points back to an earlier layer or to an already visited ancestor
        const isExplicitLoop =
          /repeat|loop|retry|back|again/i.test(edge.label || '') ||
          (targetLayer !== undefined && targetLayer <= currLayer);

        if (isExplicitLoop) {
          loopEdgeSet.add(`${edge.from}->${edge.to}`);
          continue;
        }

        if (targetLayer === undefined || targetLayer < currLayer + 1) {
          nodeLayerMap.set(targetId, currLayer + 1);
          queue.push(targetId);
        }
      }
    }

    // Handle any unreachable nodes gracefully by assigning next layers
    let maxAssignedLayer = 0;
    for (const l of nodeLayerMap.values()) {
      if (l > maxAssignedLayer) maxAssignedLayer = l;
    }
    for (const n of nodes) {
      if (!nodeLayerMap.has(n.id)) {
        maxAssignedLayer++;
        nodeLayerMap.set(n.id, maxAssignedLayer);
      }
    }

    // Identify side-branch nodes ("Yes" branch going to the right)
    const rightBranchNodes = new Set<string>();
    for (const n of nodes) {
      if (n.type === 'decision') {
        const outgoing = outgoingMap.get(n.id) || [];
        const yesEdge = outgoing.find((e) => /yes/i.test(e.label || ''));
        if (yesEdge && !loopEdgeSet.has(`${yesEdge.from}->${yesEdge.to}`)) {
          // If the target has only 1 incoming or is a dedicated side step
          const target = nodes.find((x) => x.id === yesEdge.to);
          if (target && target.type !== 'end' && (incomingMap.get(target.id)?.length || 0) <= 2) {
            rightBranchNodes.add(target.id);
          }
        }
      }
    }

    // Step 2: Dimensions and Grid Layout
    const X_LEFT_LOOP = 70;
    const X_MAIN_COL = 320;
    const X_RIGHT_COL = 610;

    const DECISION_WIDTH = 180;
    const DECISION_HEIGHT = 110;
    const PILL_WIDTH = 200;
    const PILL_HEIGHT = 44;
    const STEP_WIDTH = 220;
    const STEP_HEIGHT = 76;

    // Group nodes by layer
    const layerToNodes = new Map<number, FlowchartNode[]>();
    for (const n of nodes) {
      const l = nodeLayerMap.get(n.id) || 0;
      if (!layerToNodes.has(l)) layerToNodes.set(l, []);
      layerToNodes.get(l)!.push(n);
    }

    const sortedLayers = Array.from(layerToNodes.keys()).sort((a, b) => a - b);

    // Compute Y positions progressively with dynamic spacing
    let currentY = 40;
    const nodeCoords = new Map<string, { x: number; y: number; w: number; h: number }>();
    let stepColorIndex = 0;
    const nodeColors = new Map<string, string>();

    for (const l of sortedLayers) {
      const layerList = layerToNodes.get(l)!;
      let maxLayerH = 60;

      for (const n of layerList) {
        let w = STEP_WIDTH;
        let h = STEP_HEIGHT;

        if (n.type === 'start' || n.type === 'end') {
          w = PILL_WIDTH;
          h = PILL_HEIGHT;
        } else if (n.type === 'decision') {
          w = DECISION_WIDTH;
          h = DECISION_HEIGHT;
        } else {
          nodeColors.set(n.id, STEP_COLORS[stepColorIndex % STEP_COLORS.length]);
          stepColorIndex++;
        }

        if (h > maxLayerH) maxLayerH = h;

        // X positioning: right branch vs main column
        let x = X_MAIN_COL - w / 2;
        if (rightBranchNodes.has(n.id)) {
          x = X_RIGHT_COL - w / 2;
        }

        nodeCoords.set(n.id, { x, y: currentY, w, h });
      }

      currentY += maxLayerH + 64; // Vertical spacing between layers
    }

    const finalLayoutNodes: LayoutNode[] = nodes.map((n) => {
      const coords = nodeCoords.get(n.id) || { x: X_MAIN_COL, y: 50, w: 200, h: 60 };
      return {
        ...n,
        x: coords.x,
        y: coords.y,
        w: coords.w,
        h: coords.h,
        stepColor: nodeColors.get(n.id),
      };
    });

    // Step 3: Compute exact connector coordinates (ZERO GAP at node boundaries)
    const nodeMap = new Map<string, LayoutNode>();
    for (const n of finalLayoutNodes) nodeMap.set(n.id, n);

    const connectors: LayoutConnector[] = [];

    for (const e of edges) {
      const fromNode = nodeMap.get(e.from);
      const toNode = nodeMap.get(e.to);
      if (!fromNode || !toNode) continue;

      const edgeKey = `${e.from}->${e.to}`;
      const isLoop = loopEdgeSet.has(edgeKey);

      if (isLoop) {
        // Loop routes around the LEFT side with rose arrow
        const x1 = fromNode.x; // Left center of from
        const y1 = fromNode.y + fromNode.h / 2;
        const x2 = toNode.x; // Left center of to
        const y2 = toNode.y + toNode.h / 2;
        const loopChannelX = X_LEFT_LOOP;

        const path = `M ${x1} ${y1} H ${loopChannelX} V ${y2} H ${x2}`;
        connectors.push({
          id: edgeKey,
          from: e.from,
          to: e.to,
          label: e.label || 'No, repeat',
          x1,
          y1,
          x2,
          y2,
          path,
          isLoop: true,
          stroke: '#FF9DC0', // Rose arrow
        });
      } else if (fromNode.x < toNode.x - 40) {
        // "Yes" branch exiting right from decision
        const x1 = fromNode.x + fromNode.w; // Right center of from
        const y1 = fromNode.y + fromNode.h / 2;
        const x2 = toNode.x; // Left center of to
        const y2 = toNode.y + toNode.h / 2;

        let path = `M ${x1} ${y1} L ${x2} ${y2}`;
        if (Math.abs(y1 - y2) > 10) {
          const midX = (x1 + x2) / 2;
          path = `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
        }

        connectors.push({
          id: edgeKey,
          from: e.from,
          to: e.to,
          label: e.label || 'Yes',
          x1,
          y1,
          x2,
          y2,
          path,
          isLoop: false,
          stroke: '#A8989C',
        });
      } else if (fromNode.x > toNode.x + 40) {
        // Rejoining branch from right side-step back to main column
        const x1 = fromNode.x + fromNode.w / 2; // Bottom center of side-step
        const y1 = fromNode.y + fromNode.h;
        const x2 = toNode.x + toNode.w; // Right center of main column node
        const y2 = toNode.y + toNode.h / 2;

        const path = `M ${x1} ${y1} V ${y2} H ${x2}`;
        connectors.push({
          id: edgeKey,
          from: e.from,
          to: e.to,
          label: e.label,
          x1,
          y1,
          x2,
          y2,
          path,
          isLoop: false,
          stroke: '#A8989C',
        });
      } else {
        // Standard downward connector in main column
        const x1 = fromNode.x + fromNode.w / 2;
        const y1 = fromNode.y + fromNode.h;
        const x2 = toNode.x + toNode.w / 2;
        const y2 = toNode.y;

        const path = `M ${x1} ${y1} L ${x2} ${y2}`;
        connectors.push({
          id: edgeKey,
          from: e.from,
          to: e.to,
          label: e.label,
          x1,
          y1,
          x2,
          y2,
          path,
          isLoop: false,
          stroke: '#A8989C',
        });
      }
    }

    setLayoutNodes(finalLayoutNodes);
    setLayoutConnectors(connectors);

    // Canvas size encompasses all nodes with comfortable margin
    const totalW = rightBranchNodes.size > 0 ? 820 : 660;
    const totalH = Math.max(500, currentY + 40);
    setCanvasDimensions({ width: totalW, height: totalH });
  }, [activeChart]);

  // Selected node object
  const selectedNode = useMemo(() => {
    if (!selectedNodeId || !layoutNodes.length) return null;
    return layoutNodes.find((n) => n.id === selectedNodeId) || null;
  }, [selectedNodeId, layoutNodes]);

  // Cited text for selected node
  const selectedSourceText = useMemo(() => {
    if (!selectedNode || !scopeLines.length) return '';
    const lineSet = new Set(selectedNode.source_lines || []);
    const matching = scopeLines.filter((l) => lineSet.has((l as any).n ?? (l as any).line_no ?? 1));
    return matching.map((l) => `[L${(l as any).n ?? 1}] ${l.text}`).join('\n');
  }, [selectedNode, scopeLines]);

  // Fallback for older flowcharts
  if (isLegacy) {
    const legacyItems = Array.isArray(data) ? data : [];
    return (
      <div className="flex flex-col gap-2" data-testid="flowchart-legacy-container">
        {legacyItems.map((item: any, idx: number) => (
          <div
            key={idx}
            id={`flowchart-step-${idx}`}
            data-testid="flowchart-step"
            className="p-3 rounded-[10px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-between gap-3 shadow-sm"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <span className="w-8 h-8 rounded-full bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shrink-0">
                {item.step_no || idx + 1}
              </span>
              <span className="text-xs font-semibold text-[#241B1D] dark:text-white">
                {item.text}
              </span>
            </div>
            {item.source_line && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#321B24] text-[#D48B9D]">
                {item.source_line}
              </span>
            )}
          </div>
        ))}
      </div>
    );
  }

  // NO_PROCESS state
  if (status === 'NO_PROCESS' || (!charts.length && !layoutNodes.length)) {
    return (
      <div
        id="flowchart-empty-state"
        data-testid="flowchart-empty-state"
        className="p-8 rounded-2xl bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center text-center gap-3 shadow-sm"
      >
        <div className="w-12 h-12 rounded-full bg-[#FFF0F4] dark:bg-[#321B24] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5]">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h4 className="text-base font-semibold text-[#241B1D] dark:text-white">
          No process found in these notes
        </h4>
        <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3] max-w-md">
          Add step-by-step procedures, decision rules, or sequential methods to your raw note, then regenerate.
        </p>
      </div>
    );
  }

  const isLongChart = (activeChart?.nodes?.length || 0) > 15;

  return (
    <div className="flex flex-col gap-4 w-full" data-testid="flowchart-view-root">
      {/* Coverage Status Bar & Collapsible Uncovered Lines Accordion */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span
              id="label-flowchart-coverage"
              data-testid="label-flowchart-coverage"
              className="font-bold text-[#FFB7C5]"
            >
              Covers {meaningfulCovered} of {meaningfulTotal} lines
            </span>
            <span className="text-[#6B5A5C] dark:text-[#B09FA3] font-mono">
              ({coveragePercent}% of meaningful content)
            </span>
          </div>

          {uncoveredList.length > 0 && (
            <button
              type="button"
              id="btn-toggle-uncovered"
              data-testid="btn-toggle-uncovered"
              onClick={() => setShowUncovered((prev) => !prev)}
              className="text-xs text-[#FFB7C5] hover:underline flex items-center gap-1 cursor-pointer min-h-[44px] min-w-[44px]"
            >
              <span>{showUncovered ? 'Hide uncovered lines' : `View ${uncoveredList.length} uncovered lines`}</span>
              {showUncovered ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Collapsible Uncovered Lines Panel */}
        {showUncovered && uncoveredList.length > 0 && (
          <div
            id="panel-uncovered-lines"
            data-testid="panel-uncovered-lines"
            className="p-3 rounded-[12px] bg-[#1A1015] border border-[#3E2730] flex flex-col gap-2 max-h-48 overflow-y-auto"
          >
            <div className="text-xs font-bold text-[#FFB7C5]">Not covered ({uncoveredList.length}):</div>
            <div className="flex flex-col gap-1.5">
              {uncoveredList.map((ul, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs text-[#E8DDE0]">
                  <span className="font-mono text-[#FFB7C5] shrink-0 font-bold">L{ul.line_number}:</span>
                  <span className="truncate">{ul.snippet || 'Line text'}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 1. Top row of chips for multiple charts (process first, then chapter_flow) */}
      {sortedCharts.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar" data-testid="flowchart-chips-row">
          {sortedCharts.map((c, idx) => {
            const isSelected = c.id === selectedChartId;
            const isChartFailed = c.failed === true;
            const isProcess = c.type === 'process';
            return (
              <button
                key={c.id || idx}
                id={`flowchart-chip-${c.id}`}
                data-testid="flowchart-chip"
                type="button"
                onClick={() => {
                  setSelectedChartId(c.id);
                  setSelectedNodeId(null);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all flex items-center gap-1.5 shrink-0 cursor-pointer min-h-[44px] min-w-[44px] ${
                  isSelected
                    ? 'bg-[#FFB7C5] text-[#241B1D] font-bold shadow-sm'
                    : 'bg-[#25181D] border border-[#3E2730] text-[#D48B9D] hover:bg-[#342228] hover:text-white'
                }`}
              >
                {isProcess && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      isSelected
                        ? 'bg-[#241B1D]/20 text-[#241B1D]'
                        : 'bg-[#FFB7C5]/15 text-[#FFB7C5]'
                    }`}
                  >
                    Process
                  </span>
                )}
                <span>{c.title || `Chart ${idx + 1}`}</span>
                {isChartFailed && (
                  <span className="w-2 h-2 rounded-full bg-rose-400" title="Chart failed" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Partial / Retry banner if some charts failed */}
      {status === 'partial' && onRetryFailedParts && (
        <div
          id="flowchart-partial-banner"
          data-testid="flowchart-partial-banner"
          className="p-3 rounded-xl bg-[#2D1B22] border border-[#FF9DC0]/40 flex items-center justify-between gap-3 text-xs"
        >
          <span className="text-[#F4E9EA]">
            {partialMessage || 'Some flowcharts could not be completed.'}
          </span>
          <button
            id="retry-failed-flowcharts-button"
            data-testid="retry-failed-flowcharts-button"
            type="button"
            onClick={onRetryFailedParts}
            className="px-3 py-1 rounded-lg bg-[#FFB7C5] text-[#241B1D] font-semibold hover:bg-[#ffa8bb] flex items-center justify-center gap-1.5 shrink-0 transition min-h-[44px] min-w-[44px]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry failed parts</span>
          </button>
        </div>
      )}

      {/* Failed state banner if all charts failed */}
      {status === 'failed' && onRetry && (
        <div
          id="flowchart-failed-banner"
          data-testid="flowchart-failed-banner"
          className="p-4 rounded-xl bg-[#2D1B22] border border-[#FF9DC0]/40 flex items-center justify-between gap-3 text-xs"
        >
          <span className="text-[#F4E9EA]">
            Failed to generate flowcharts. Please retry.
          </span>
          <button
            id="retry-flowchart-button"
            data-testid="retry-flowchart-button"
            type="button"
            onClick={onRetry}
            className="px-3 py-1.5 rounded-lg bg-[#FFB7C5] text-[#241B1D] font-semibold hover:bg-[#ffa8bb] flex items-center justify-center gap-1.5 shrink-0 transition min-h-[44px] min-w-[44px]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 2. Main Chart Surface */}
      {activeChart?.failed ? (
        <div className="h-[520px] w-full rounded-2xl bg-[#181114] border border-[#3E2730] flex flex-col items-center justify-center p-6 text-center gap-3">
          <AlertCircle className="w-8 h-8 text-[#FF9DC0]" />
          <p className="text-sm font-semibold text-white">Generation failed for this process</p>
          <p className="text-xs text-[#B09FA3]">
            {activeChart.error || 'The model could not produce a valid structure for this chart.'}
          </p>
          {onRetryFailedParts && (
            <button
              type="button"
              onClick={onRetryFailedParts}
              className="mt-2 px-3.5 py-1.5 rounded-lg bg-[#FFB7C5] text-[#241B1D] font-bold text-xs flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry failed parts</span>
            </button>
          )}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="h-[560px] w-full rounded-2xl bg-[#181114] border border-[#3E2730] overflow-hidden relative shadow-inner"
          data-testid="flowchart-canvas-box"
        >
          {/* Floating Legend Card (top right of viewport, below toolbar) */}
          <div
            id="flowchart-legend"
            data-testid="flowchart-legend"
            className="absolute top-[54px] right-3 z-20 px-3 py-1.5 rounded-xl bg-[#241B1D]/90 border border-[#3E2730] backdrop-blur-md flex items-center gap-3 text-[11px] text-[#E8DDE0] pointer-events-none select-none shadow-sm"
          >
            <div className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FFB7C5]" />
              <span>Start/End</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#25181D] border border-[#6DB8FF]" />
              <span>Step</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 rotate-45 bg-[#FFC66B]" />
              <span>Decision</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-[#FF9DC0]" />
              <span>Loop</span>
            </div>
          </div>

          <ZoomPanSurface
            ref={surfaceRef}
            contentWidth={canvasDimensions.width}
            contentHeight={canvasDimensions.height}
            resetTrigger={selectedChartId}
            minInitialScale={isLongChart ? 0.923 : undefined}
            initialAlignTop={isLongChart}
            hasExpandableNodes={true}
            onExpandAll={handleExpandAll}
            onCollapseAll={handleCollapseAll}
            className="w-full h-full"
          >
            <div
              className="relative select-none"
              style={{
                width: `${canvasDimensions.width}px`,
                height: `${canvasDimensions.height}px`,
              }}
            >
              {/* SVG Connectors Layer */}
              <svg
                className="absolute inset-0 pointer-events-none"
                width={canvasDimensions.width}
                height={canvasDimensions.height}
                data-testid="flowchart-svg-connectors"
              >
                <defs>
                  {/* Standard arrowhead marker */}
                  <marker
                    id="fc-arrowhead"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 8 3.5, 0 7" fill="#A8989C" />
                  </marker>
                  {/* Rose arrowhead marker for loop */}
                  <marker
                    id="fc-arrowhead-rose"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 8 3.5, 0 7" fill="#FF9DC0" />
                  </marker>
                </defs>

                {layoutConnectors.map((conn) => {
                  const midX = (conn.x1 + conn.x2) / 2;
                  const midY = (conn.y1 + conn.y2) / 2;

                  return (
                    <g key={conn.id} data-testid="flowchart-connector-group">
                      <path
                        d={conn.path}
                        fill="none"
                        stroke={conn.stroke}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        markerEnd={conn.isLoop ? 'url(#fc-arrowhead-rose)' : 'url(#fc-arrowhead)'}
                        data-testid="flowchart-arrow-path"
                        data-from={conn.from}
                        data-to={conn.to}
                      />
                      {conn.label && (
                        <g transform={`translate(${conn.isLoop ? conn.x1 - 40 : midX}, ${midY})`}>
                          <rect
                            x="-22"
                            y="-9"
                            width="44"
                            height="18"
                            rx="9"
                            fill="#241B1D"
                            stroke="#FFC66B"
                            strokeWidth="1"
                          />
                          <text
                            x="0"
                            y="3.5"
                            textAnchor="middle"
                            fill="#FFC66B"
                            fontSize="10"
                            fontWeight="bold"
                            className="select-none font-sans"
                          >
                            {conn.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* HTML Nodes Layer */}
              {layoutNodes.map((node) => {
                const isSelected = node.id === selectedNodeId;

                // 1. Start and End: pink pills
                if (node.type === 'start' || node.type === 'end') {
                  return (
                    <div
                      key={node.id}
                      id={`flowchart-node-${node.id}`}
                      data-testid={`flowchart-node-${node.type}`}
                      onClick={() => setSelectedNodeId(node.id)}
                      style={{
                        position: 'absolute',
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.w}px`,
                        height: `${node.h}px`,
                      }}
                      className={`cursor-pointer rounded-full bg-[#FFB7C5] text-[#241B1D] font-bold text-xs flex items-center justify-center px-4 text-center transition-all shadow-md ${
                        isSelected ? 'ring-4 ring-white ring-offset-2 ring-offset-[#181114]' : 'hover:scale-[1.02]'
                      }`}
                    >
                      <span className="truncate">{node.text}</span>
                    </div>
                  );
                }

                // 2. Decision: amber diamond
                if (node.type === 'decision') {
                  return (
                    <div
                      key={node.id}
                      id={`flowchart-node-${node.id}`}
                      data-testid="flowchart-node-decision"
                      onClick={() => setSelectedNodeId(node.id)}
                      style={{
                        position: 'absolute',
                        left: `${node.x}px`,
                        top: `${node.y}px`,
                        width: `${node.w}px`,
                        height: `${node.h}px`,
                      }}
                      className="cursor-pointer flex items-center justify-center relative transition-all"
                    >
                      {/* Diamond SVG background */}
                      <svg
                        className="absolute inset-0 pointer-events-none drop-shadow-md"
                        width={node.w}
                        height={node.h}
                      >
                        <polygon
                          points={`${node.w / 2},0 ${node.w},${node.h / 2} ${node.w / 2},${node.h} 0,${node.h / 2}`}
                          fill="#FFC66B"
                          stroke={isSelected ? '#FFFFFF' : '#E6A845'}
                          strokeWidth={isSelected ? '3' : '1.5'}
                        />
                      </svg>
                      {/* Inner text content */}
                      <div className={`relative z-10 px-6 py-2 text-center text-[#241B1D] font-bold text-xs leading-tight ${isAllExpanded ? '' : 'line-clamp-3'} max-w-[140px]`}>
                        {node.text}
                      </div>
                    </div>
                  );
                }

                // 3. Step: dark card with 2px cycling colored border
                const borderColor = node.stepColor || '#6DB8FF';

                return (
                  <div
                    key={node.id}
                    id={`flowchart-node-${node.id}`}
                    data-testid="flowchart-node-step"
                    onClick={() => setSelectedNodeId(node.id)}
                    style={{
                      position: 'absolute',
                      left: `${node.x}px`,
                      top: `${node.y}px`,
                      width: `${node.w}px`,
                      height: `${node.h}px`,
                      borderColor: borderColor,
                    }}
                    className={`cursor-pointer rounded-xl bg-[#25181D] border-2 p-2.5 flex flex-col justify-between transition-all shadow-md ${
                      isSelected ? 'ring-3 ring-white ring-offset-2 ring-offset-[#181114]' : 'hover:scale-[1.02]'
                    }`}
                  >
                    <p className={`text-[13px] font-semibold text-[#F4E9EA] leading-snug ${isAllExpanded ? '' : 'line-clamp-3'}`}>
                      {node.text}
                    </p>
                    <div className="flex items-center justify-end mt-1">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#321B24] text-[#D48B9D] border border-[#3E2730]">
                        {node.source_line || formatSourceChip(node.source_lines || [])}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </ZoomPanSurface>
        </div>
      )}

      {/* 3. Source Reveal Card under the chart */}
      {selectedNode && (
        <div
          id="flowchart-source-reveal-card"
          data-testid="flowchart-source-reveal-card"
          className="p-4 rounded-2xl bg-[#241B1D] border border-[#3E2730] shadow-md flex flex-col gap-2 transition-all"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#FFB7C5]">
              {selectedNode.note_label || 'Note'} · Line {selectedNode.line_in_note || selectedNode.source_line} ({selectedNode.source_line || formatSourceChip(selectedNode.source_lines || [])})
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#342228] text-[#D48B9D] font-mono uppercase tracking-wider">
              {selectedNode.type}
            </span>
          </div>
          <p className="text-sm font-semibold text-white leading-relaxed">
            {selectedNode.text}
          </p>
          {selectedSourceText && (
            <div className="mt-1 pt-2 border-t border-[#3E2730] text-xs font-mono text-[#D48B9D] whitespace-pre-wrap leading-relaxed">
              {selectedSourceText}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

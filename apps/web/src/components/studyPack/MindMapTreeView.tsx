import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  MindMapTree,
  MindMapBranch,
  MindMapSubPoint,
  ScopeLine,
  formatSourceChip,
} from '@smaran/shared';
import { ZoomPanSurface, ZoomPanSurfaceRef } from './ZoomPanSurface';
import { AlertCircle, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

export interface MindMapTreeViewProps {
  treeData: any;
  status?: string;
  partialMessage?: string;
  scopeLines?: ScopeLine[];
  onRetry?: () => void;
  onRetryFailedParts?: () => void;
  packId?: string;
  runId?: string;
}

// 6 curated colors cycling for Level 1 branch nodes
const BRANCH_COLORS = [
  '#6DB8FF', // Soft Sky Blue
  '#A8E08A', // Sage Lime
  '#FFC66B', // Soft Amber
  '#B79CFF', // Lavender Purple
  '#FF9DC0', // Pastel Rose
  '#5FD6C8', // Bright Teal
];

interface ConnectorLine {
  id: string;
  sourceId: string;
  targetId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth: number;
}

export const MindMapTreeView: React.FC<MindMapTreeViewProps> = ({
  treeData,
  status,
  partialMessage,
  scopeLines = [],
  onRetry,
  onRetryFailedParts,
  packId,
  runId,
}) => {
  // Check for legacy flat mind map shape
  const isLegacyFlat =
    Array.isArray(treeData) &&
    treeData.length > 0 &&
    !('branches' in treeData) &&
    !treeData[0]?.items;

  // Selected node state for "Selected item · source_line" card
  const [selectedNode, setSelectedNode] = useState<{
    id: string;
    text: string;
    source_line: string;
    source_lines?: number[];
    branchColor?: string;
    note_id?: string | null;
    note_label?: string | null;
  } | null>(null);

  // SVG connector lines state
  const [connectors, setConnectors] = useState<ConnectorLine[]>([]);
  const [canvasDimensions, setCanvasDimensions] = useState<{ width: number; height: number }>({
    width: 1000,
    height: 600,
  });

  const [currentZoomScale, setCurrentZoomScale] = useState<number>(1.0);
  const [showUncovered, setShowUncovered] = useState<boolean>(false);
  const [isLayoutReady, setIsLayoutReady] = useState<boolean>(false);
  const [rootCenterCoords, setRootCenterCoords] = useState<{ x: number; y: number } | null>(null);

  // Level-1 branches start EXPANDED by default so all branches and Level-2 sub-points are rendered
  const [expandedLevel1Ids, setExpandedLevel1Ids] = useState<Set<string>>(new Set());
  const [expandedLevel2Ids, setExpandedLevel2Ids] = useState<Set<string>>(new Set());

  const canvasRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLElement>>(new Map());
  const surfaceRef = useRef<ZoomPanSurfaceRef>(null);

  // Toggled node stabilization ref
  const pendingStabilization = useRef<{
    id: string;
    targetRect: DOMRect;
    expireAt: number;
    isExpanding: boolean;
  } | null>(null);

  // Normalize tree data
  const tree: MindMapTree = useMemo(() => {
    if (isLegacyFlat) {
      return { title: 'Legacy Mind Map', branches: [] };
    }
    if (treeData && typeof treeData === 'object' && Array.isArray(treeData.branches)) {
      return treeData as MindMapTree;
    }
    if (treeData && typeof treeData === 'object' && treeData.root && Array.isArray(treeData.root.branches)) {
      return {
        title: treeData.root.title || 'Mind Map',
        branches: treeData.root.branches,
        uncovered_lines: treeData.root.uncovered_lines,
        meaningful_total: treeData.root.meaningful_total,
        meaningful_covered: treeData.root.meaningful_covered,
      };
    }
    return { title: 'Mind Map', branches: [] };
  }, [treeData, isLegacyFlat]);

  // Synchronize expanded branches whenever tree.branches changes so all Level-1 branches are open
  useEffect(() => {
    if (tree.branches && tree.branches.length > 0) {
      setExpandedLevel1Ids(new Set(tree.branches.map((b) => b.id)));
    }
  }, [tree.branches]);

  // Balance left and right halves by number of children
  const { leftBranches, rightBranches, branchColorMap } = useMemo(() => {
    const branches = tree.branches || [];
    const left: MindMapBranch[] = [];
    const right: MindMapBranch[] = [];
    const colorMap = new Map<string, string>();

    let leftChildCount = 0;
    let rightChildCount = 0;

    branches.forEach((b: MindMapBranch, idx: number) => {
      const color = BRANCH_COLORS[idx % BRANCH_COLORS.length];
      colorMap.set(b.id, color);

      const count = Math.max(1, (b.items || []).length);
      if (rightChildCount <= leftChildCount) {
        right.push(b);
        rightChildCount += count;
      } else {
        left.push(b);
        leftChildCount += count;
      }
    });

    return { leftBranches: left, rightBranches: right, branchColorMap: colorMap };
  }, [tree.branches]);

  const hasExpandableNodes = useMemo(() => {
    return (tree.branches || []).some((b) => (b.items || []).length > 0);
  }, [tree.branches]);

  // Expand all / Collapse all handlers
  const handleExpandAll = useCallback(() => {
    const allL1 = new Set<string>();
    const allL2 = new Set<string>();
    (tree.branches || []).forEach((b) => {
      allL1.add(b.id);
      (b.items || []).forEach((item) => {
        if (item.items && item.items.length > 0) {
          allL2.add(item.id);
        }
      });
    });
    setExpandedLevel1Ids(allL1);
    setExpandedLevel2Ids(allL2);
  }, [tree.branches]);

  const handleCollapseAll = useCallback(() => {
    setExpandedLevel1Ids(new Set());
    setExpandedLevel2Ids(new Set());
  }, []);

  // Toggle single Level-1 branch expansion with stabilization & reveal pan
  const toggleExpandBranch = useCallback(
    (branchId: string) => {
      const el = nodeRefs.current.get(branchId);
      if (el) {
        pendingStabilization.current = {
          id: branchId,
          targetRect: el.getBoundingClientRect(),
          expireAt: Date.now() + 400,
          isExpanding: !expandedLevel1Ids.has(branchId),
        };
      }
      setExpandedLevel1Ids((prev) => {
        const next = new Set(prev);
        if (next.has(branchId)) {
          next.delete(branchId);
        } else {
          next.add(branchId);
        }
        return next;
      });
    },
    [expandedLevel1Ids]
  );

  // Toggle single Level-2 node expansion with stabilization
  const toggleExpandLevel2 = useCallback(
    (itemId: string) => {
      const el = nodeRefs.current.get(itemId);
      if (el) {
        pendingStabilization.current = {
          id: itemId,
          targetRect: el.getBoundingClientRect(),
          expireAt: Date.now() + 400,
          isExpanding: !expandedLevel2Ids.has(itemId),
        };
      }
      setExpandedLevel2Ids((prev) => {
        const next = new Set(prev);
        if (next.has(itemId)) {
          next.delete(itemId);
        } else {
          next.add(itemId);
        }
        return next;
      });
    },
    [expandedLevel2Ids]
  );

  // Single batch measurement: read all sizes in one pass, never read in an iterative loop
  const updateLayoutAndConnectors = useCallback(() => {
    if (!canvasRef.current || !rootRef.current) return;

    const canvas = canvasRef.current;
    const rootEl = rootRef.current;
    const canvasRect = canvas.getBoundingClientRect();
    const currentScale = surfaceRef.current?.getScale() || currentZoomScale || 1;

    // Single synchronous batch read
    const rectMap = new Map<string, DOMRect>();
    rectMap.set('root', rootEl.getBoundingClientRect());
    for (const [id, el] of nodeRefs.current.entries()) {
      if (document.body.contains(el)) {
        rectMap.set(id, el.getBoundingClientRect());
      }
    }

    const getNodeBox = (rect: DOMRect) => {
      const left = (rect.left - canvasRect.left) / currentScale;
      const top = (rect.top - canvasRect.top) / currentScale;
      const width = rect.width / currentScale;
      const height = rect.height / currentScale;
      return {
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        centerX: left + width / 2,
        centerY: top + height / 2,
      };
    };

    const rootRect = rectMap.get('root')!;
    const rootBox = getNodeBox(rootRect);
    setRootCenterCoords({ x: rootBox.centerX, y: rootBox.centerY });

    const newConnectors: ConnectorLine[] = [];
    let minX = rootBox.left;
    let maxX = rootBox.right;
    let minY = rootBox.top;
    let maxY = rootBox.bottom;

    const trackBounds = (box: { left: number; right: number; top: number; bottom: number }) => {
      if (box.left < minX) minX = box.left;
      if (box.right > maxX) maxX = box.right;
      if (box.top < minY) minY = box.top;
      if (box.bottom > maxY) maxY = box.bottom;
    };

    // Right side branches
    rightBranches.forEach((b) => {
      const bRect = rectMap.get(b.id);
      const branchColor = branchColorMap.get(b.id) || '#6DB8FF';

      if (bRect) {
        const bBox = getNodeBox(bRect);
        trackBounds(bBox);

        // Root right midpoint -> Level 1 left midpoint
        newConnectors.push({
          id: `root-to-${b.id}`,
          sourceId: 'root',
          targetId: b.id,
          x1: rootBox.right,
          y1: rootBox.centerY,
          x2: bBox.left,
          y2: bBox.centerY,
          stroke: branchColor,
          strokeWidth: 7,
        });

        // Level 1 -> Level 2 (only if Level 1 branch is expanded!)
        if (expandedLevel1Ids.has(b.id)) {
          (b.items || []).forEach((item: MindMapSubPoint) => {
            const itemRect = rectMap.get(item.id);
            if (itemRect) {
              const itemBox = getNodeBox(itemRect);
              trackBounds(itemBox);

              newConnectors.push({
                id: `${b.id}-to-${item.id}`,
                sourceId: b.id,
                targetId: item.id,
                x1: bBox.right,
                y1: bBox.centerY,
                x2: itemBox.left,
                y2: itemBox.centerY,
                stroke: branchColor,
                strokeWidth: 3.5,
              });

              // Level 2 -> Level 3 (only if Level 2 is expanded!)
              if (expandedLevel2Ids.has(item.id) && Array.isArray(item.items)) {
                item.items.forEach((l3: MindMapSubPoint) => {
                  const l3Rect = rectMap.get(l3.id);
                  if (l3Rect) {
                    const l3Box = getNodeBox(l3Rect);
                    trackBounds(l3Box);

                    newConnectors.push({
                      id: `${item.id}-to-${l3.id}`,
                      sourceId: item.id,
                      targetId: l3.id,
                      x1: itemBox.right,
                      y1: itemBox.centerY,
                      x2: l3Box.left,
                      y2: l3Box.centerY,
                      stroke: branchColor,
                      strokeWidth: 2,
                    });
                  }
                });
              }
            }
          });
        }
      }
    });

    // Left side branches
    leftBranches.forEach((b) => {
      const bRect = rectMap.get(b.id);
      const branchColor = branchColorMap.get(b.id) || '#6DB8FF';

      if (bRect) {
        const bBox = getNodeBox(bRect);
        trackBounds(bBox);

        // Root left midpoint -> Level 1 right midpoint
        newConnectors.push({
          id: `root-to-${b.id}`,
          sourceId: 'root',
          targetId: b.id,
          x1: rootBox.left,
          y1: rootBox.centerY,
          x2: bBox.right,
          y2: bBox.centerY,
          stroke: branchColor,
          strokeWidth: 7,
        });

        // Level 1 -> Level 2 (only if Level 1 branch is expanded!)
        if (expandedLevel1Ids.has(b.id)) {
          (b.items || []).forEach((item: MindMapSubPoint) => {
            const itemRect = rectMap.get(item.id);
            if (itemRect) {
              const itemBox = getNodeBox(itemRect);
              trackBounds(itemBox);

              newConnectors.push({
                id: `${b.id}-to-${item.id}`,
                sourceId: b.id,
                targetId: item.id,
                x1: bBox.left,
                y1: bBox.centerY,
                x2: itemBox.right,
                y2: itemBox.centerY,
                stroke: branchColor,
                strokeWidth: 3.5,
              });

              // Level 2 -> Level 3 (only if Level 2 is expanded!)
              if (expandedLevel2Ids.has(item.id) && Array.isArray(item.items)) {
                item.items.forEach((l3: MindMapSubPoint) => {
                  const l3Rect = rectMap.get(l3.id);
                  if (l3Rect) {
                    const l3Box = getNodeBox(l3Rect);
                    trackBounds(l3Box);

                    newConnectors.push({
                      id: `${item.id}-to-${l3.id}`,
                      sourceId: item.id,
                      targetId: l3.id,
                      x1: itemBox.left,
                      y1: itemBox.centerY,
                      x2: l3Box.right,
                      y2: l3Box.centerY,
                      stroke: branchColor,
                      strokeWidth: 2,
                    });
                  }
                });
              }
            }
          });
        }
      }
    });

    setConnectors(newConnectors);

    // Compute bounding box dimensions (padding 48px)
    const padding = 48;
    const computedW = Math.max(750, Math.ceil(maxX - minX + padding * 2));
    const computedH = Math.max(480, Math.ceil(maxY - minY + padding * 2));

    setCanvasDimensions((prev) => {
      if (Math.abs(prev.width - computedW) > 10 || Math.abs(prev.height - computedH) > 10) {
        return { width: computedW, height: computedH };
      }
      return prev;
    });

    setIsLayoutReady(true);

    // Toggled node stabilization & reveal pan (never alters scale)
    if (pendingStabilization.current && Date.now() < pendingStabilization.current.expireAt) {
      const { id, targetRect, isExpanding } = pendingStabilization.current;
      pendingStabilization.current = null;
      const el = nodeRefs.current.get(id);
      if (el && surfaceRef.current) {
        const curRect = el.getBoundingClientRect();
        const dx = targetRect.left - curRect.left;
        const dy = targetRect.top - curRect.top;

        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          surfaceRef.current.adjustPan(dx, dy);
        }

        // If expanding, reveal newly opened children if partly outside viewport
        if (isExpanding) {
          const container = surfaceRef.current.getContainerRect();
          if (container) {
            const b = (tree.branches || []).find((br) => br.id === id);
            if (b && b.items) {
              let minChildX = Infinity;
              let maxChildX = -Infinity;
              let minChildY = Infinity;
              let maxChildY = -Infinity;

              b.items.forEach((it) => {
                const childEl = nodeRefs.current.get(it.id);
                if (childEl) {
                  const r = childEl.getBoundingClientRect();
                  if (r.left < minChildX) minChildX = r.left;
                  if (r.right > maxChildX) maxChildX = r.right;
                  if (r.top < minChildY) minChildY = r.top;
                  if (r.bottom > maxChildY) maxChildY = r.bottom;
                }
              });

              let panAdjustX = 0;
              let panAdjustY = 0;
              const pad = 24;
              if (minChildX < container.left + pad) {
                panAdjustX = container.left + pad - minChildX;
              } else if (maxChildX > container.right - pad) {
                panAdjustX = container.right - pad - maxChildX;
              }
              if (minChildY < container.top + pad) {
                panAdjustY = container.top + pad - minChildY;
              } else if (maxChildY > container.bottom - pad) {
                panAdjustY = container.bottom - pad - maxChildY;
              }

              if (Math.abs(panAdjustX) > 1 || Math.abs(panAdjustY) > 1) {
                surfaceRef.current.adjustPan(panAdjustX, panAdjustY);
              }
            }
          }
        }
      }
    }
  }, [leftBranches, rightBranches, branchColorMap, expandedLevel1Ids, expandedLevel2Ids, tree.branches, currentZoomScale]);

  // Recalculate connectors when expanded sets or tree changes
  useEffect(() => {
    const timer = setTimeout(() => {
      updateLayoutAndConnectors();
    }, 40);
    return () => clearTimeout(timer);
  }, [expandedLevel1Ids, expandedLevel2Ids, tree, updateLayoutAndConnectors]);

  // Coverage statistics
  const meaningfulTotal = tree.meaningful_total || 0;
  const meaningfulCovered = tree.meaningful_covered || 0;
  const coveragePercent =
    meaningfulTotal > 0 ? Math.round((meaningfulCovered / meaningfulTotal) * 100) : 0;
  const uncoveredList = tree.uncovered_lines || [];

  // Selected note line snippet
  const selectedLineSnippet = useMemo(() => {
    if (!selectedNode) return null;
    let targetNum: number | null = null;
    if (selectedNode.source_lines && selectedNode.source_lines.length > 0) {
      targetNum = selectedNode.source_lines[0];
    } else if (selectedNode.source_line) {
      const match = selectedNode.source_line.match(/\d+/);
      if (match) targetNum = parseInt(match[0], 10);
    }
    if (!targetNum || !scopeLines.length) return null;
    const match = scopeLines.find(
      (l) => (l as any).n === targetNum || l.line_in_note === targetNum || (l as any).line_number === targetNum
    );
    return match ? match.text : null;
  }, [selectedNode, scopeLines]);

  // Check if Gemini was busy (429/503)
  const isGeminiBusy = useMemo(() => {
    const reason = (tree as any).partial_reason || partialMessage || '';
    const errors = (tree as any).failed_chunk_errors || [];
    return (
      reason.includes('AI is busy') ||
      errors.some((e: any) => e.code === 429 || e.code === 503 || e.message?.includes('AI is busy'))
    );
  }, [tree, partialMessage]);

  // Fallback for legacy flat mind map shape
  if (isLegacyFlat) {
    const flatItems = treeData as Array<{ text?: string; parent?: string; source_line?: number }>;
    return (
      <div id="mindmap-legacy-view" data-testid="mindmap-legacy-view" className="flex flex-col gap-3 p-4 bg-[#140C10] rounded-[14px] border border-[#3E2730]">
        <div className="flex items-center gap-2 text-[#FFB7C5] font-bold text-sm">
          <span>Legacy Mind Map</span>
          <span className="text-xs px-2 py-0.5 rounded bg-[#321B24] border border-[#FFB7C5]/30">Compatibility Mode</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {flatItems.map((item, idx) => (
            <div key={idx} className="p-3 rounded-[10px] bg-[#1E1418] border border-[#3E2730] flex flex-col gap-1">
              <span className="text-sm font-semibold text-white">{item.text || 'Node'}</span>
              {item.source_line && (
                <span className="text-xs font-mono text-[#FFB7C5] self-start px-1.5 py-0.5 rounded bg-[#321B24]">
                  L{item.source_line}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      {/* Coverage Banner */}
      <div
        id="banner-coverage-mindmap"
        data-testid="banner-coverage-mindmap"
        className="flex items-center justify-between flex-wrap gap-2 px-3.5 py-2 rounded-[12px] bg-[#1E1418] border border-[#3E2730]"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#E8DDE0]">Coverage:</span>
          <span
            id="text-coverage-percent"
            data-testid="text-coverage-percent"
            className="text-xs font-bold text-[#A8E08A]"
          >
            {coveragePercent}% of meaningful content
          </span>
          <span className="text-xs text-white/50 font-mono">
            ({meaningfulCovered} of {meaningfulTotal} lines)
          </span>
        </div>

        {uncoveredList.length > 0 && (
          <button
            type="button"
            id="btn-toggle-uncovered"
            data-testid="btn-toggle-uncovered"
            onClick={() => setShowUncovered((prev) => !prev)}
            className="text-xs text-[#FFB7C5] hover:underline inline-flex items-center gap-1 cursor-pointer min-h-[44px] min-w-[44px]"
          >
            <span>{showUncovered ? 'Hide uncovered lines' : `View ${uncoveredList.length} uncovered lines`}</span>
            {showUncovered ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Uncovered Lines Accordion */}
      {showUncovered && uncoveredList.length > 0 && (
        <div
          id="panel-uncovered-lines"
          data-testid="panel-uncovered-lines"
          className="p-3 rounded-[12px] bg-[#1A1015] border border-[#3E2730] flex flex-col gap-2 max-h-48 overflow-y-auto"
        >
          <div className="text-xs font-bold text-[#FFB7C5]">Uncovered Lines ({uncoveredList.length}):</div>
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

      {/* Partial Generation Honest Banner */}
      {status === 'partial' && (
        <div
          id="banner-partial-mindmap"
          data-testid="banner-partial-mindmap"
          className="flex items-center justify-between flex-wrap gap-2.5 px-3.5 py-2.5 rounded-[12px] bg-[#3B1720] border border-[#FF6B6B]/60 text-white shadow-sm"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#FF6B6B] shrink-0" />
            <span id="text-partial-reason" data-testid="text-partial-reason" className="text-[#FFB3B3] text-[12px] font-medium">
              {isGeminiBusy
                ? 'AI is busy, retry in a minute'
                : partialMessage || 'Partial mind map: Some sections of your notes could not be processed. Showing available branches.'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onRetryFailedParts && (
              <button
                type="button"
                id="btn-retry-failed-chunks"
                data-testid="btn-retry-failed-chunks"
                onClick={onRetryFailedParts}
                className="px-3 py-1 rounded-[8px] bg-[#FF6B6B] text-black font-bold text-xs hover:bg-[#FF8585] transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-sm min-h-[44px] min-w-[44px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry failed parts</span>
              </button>
            )}
            {onRetry && (
              <button
                type="button"
                id="btn-retry-mindmap-chunk"
                data-testid="btn-retry-mindmap-chunk"
                onClick={onRetry}
                className="px-2.5 py-1 rounded-[8px] bg-white/10 hover:bg-white/20 text-[#FFB7C5] font-medium text-xs transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer min-h-[44px] min-w-[44px]"
              >
                <span>Retry all</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ZoomPanSurface wrapping the Two-Sided Mind Map */}
      <ZoomPanSurface
        ref={surfaceRef}
        contentWidth={canvasDimensions.width}
        contentHeight={canvasDimensions.height}
        resetTrigger={packId || runId || tree.branches?.length}
        onScaleChange={(s) => setCurrentZoomScale(s)}
        onExpandAll={handleExpandAll}
        onCollapseAll={handleCollapseAll}
        hasExpandableNodes={hasExpandableNodes}
        isLayoutReady={isLayoutReady}
        rootCenterCoords={rootCenterCoords}
      >
        <div
          ref={canvasRef}
          id="container-mindmap-canvas"
          data-testid="container-mindmap-canvas"
          className="relative flex items-center justify-center p-8"
          style={{
            minWidth: `${canvasDimensions.width}px`,
            minHeight: `${canvasDimensions.height}px`,
          }}
        >
          {/* Dynamic SVG Connectors Layer */}
          <svg
            id="svg-mindmap-connectors"
            data-testid="svg-mindmap-connectors"
            className="absolute inset-0 w-full h-full pointer-events-none z-0"
            style={{ overflow: 'visible' }}
          >
            {connectors.map((c) => {
              const dx = Math.abs(c.x2 - c.x1) * 0.5;
              const pathD = `M ${c.x1} ${c.y1} C ${c.x1 + (c.x2 > c.x1 ? dx : -dx)} ${c.y1}, ${
                c.x2 - (c.x2 > c.x1 ? dx : -dx)
              } ${c.y2}, ${c.x2} ${c.y2}`;

              return (
                <path
                  key={c.id}
                  id={`connector-${c.id}`}
                  data-testid="connector-path"
                  data-source-id={c.sourceId}
                  data-target-id={c.targetId}
                  data-x1={c.x1}
                  data-y1={c.y1}
                  data-x2={c.x2}
                  data-y2={c.y2}
                  d={pathD}
                  fill="none"
                  stroke={c.stroke}
                  strokeWidth={c.strokeWidth}
                  strokeLinecap="round"
                  opacity={0.9}
                />
              );
            })}
          </svg>

          {/* 3-Column Balanced Two-Sided Tree Layout */}
          <div className="relative z-10 flex items-center justify-center gap-12 sm:gap-16 w-full">
            {/* LEFT HALF BRANCHES */}
            <div className="flex-1 flex flex-col gap-6 sm:gap-8 items-end justify-center">
              {leftBranches.map((b) => {
                const color = branchColorMap.get(b.id) || '#6DB8FF';
                const isBranchSelected = selectedNode?.id === b.id;
                const isBranchExpanded = expandedLevel1Ids.has(b.id);
                const branchChip = formatSourceChip(b.source_lines || b.source_line);
                const hasChildren = (b.items || []).length > 0;
                const isTwoColumnBranch = (b.items || []).length > 3;

                return (
                  <div key={b.id} className="flex items-center gap-6 sm:gap-8">
                    {/* Level 2 Cards: ONLY rendered when branch is expanded! */}
                    {isBranchExpanded && hasChildren && (
                      <div
                        className={
                          isTwoColumnBranch
                            ? 'grid grid-cols-[repeat(2,max-content)] gap-2.5 items-start w-max'
                            : 'flex flex-col gap-2.5 items-end'
                        }
                      >
                        {(b.items || []).map((item: MindMapSubPoint) => {
                          const isItemSelected = selectedNode?.id === item.id;
                          const itemChip = formatSourceChip(item.source_lines || item.source_line);
                          const isL2Expanded = expandedLevel2Ids.has(item.id);
                          const hasL3 = Array.isArray(item.items) && item.items.length > 0;

                          return (
                            <div key={item.id} className="flex items-center gap-3">
                              {/* Level 3 Cards (only if Level 2 card expanded) */}
                              {isL2Expanded && hasL3 && (
                                <div className="flex flex-col gap-2 items-end">
                                  {item.items!.map((l3: MindMapSubPoint) => {
                                    const isL3Selected = selectedNode?.id === l3.id;
                                    const l3Chip = formatSourceChip(l3.source_lines || l3.source_line);

                                    return (
                                      <div
                                        key={l3.id}
                                        ref={(el) => {
                                          if (el) nodeRefs.current.set(l3.id, el);
                                        }}
                                        id={`node-level3-${l3.id}`}
                                        data-testid="node-level3"
                                        data-interactive="true"
                                        onClick={() =>
                                          setSelectedNode({
                                            id: l3.id,
                                            text: l3.text,
                                            source_line: l3.source_line,
                                            source_lines: l3.source_lines,
                                            branchColor: color,
                                            note_id: l3.note_id,
                                            note_label: l3.note_label,
                                          })
                                        }
                                        className={`p-2 rounded-[8px] bg-[#1A1015] text-white shadow-sm transition-all cursor-pointer flex items-center justify-between gap-1.5 w-[190px] min-w-[190px] max-w-[190px] text-[12px] border overflow-hidden ${
                                          isL3Selected
                                            ? 'ring-2 ring-[#FFB7C5] shadow-[0_0_15px_rgba(255,183,197,0.85)]'
                                            : 'hover:brightness-110'
                                        }`}
                                        style={{ borderColor: `${color}99` }}
                                      >
                                        <span className="line-clamp-2 leading-relaxed text-[12px] flex-1">
                                          {l3.text}
                                        </span>
                                        <span
                                          id={`chip-source-${l3.id}`}
                                          className="px-1.5 py-0.5 rounded-[4px] bg-[#321B24] border border-[#FFB7C5]/30 text-[11px] font-mono text-[#FFB7C5] shrink-0 font-bold max-w-[80px] truncate"
                                        >
                                          {l3Chip}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Level 2 Card: Fixed width 210px, overflow hidden, chip never overflows */}
                              <div
                                ref={(el) => {
                                  if (el) nodeRefs.current.set(item.id, el);
                                }}
                                id={`node-level2-${item.id}`}
                                data-testid="node-level2"
                                data-interactive="true"
                                onClick={() =>
                                  setSelectedNode({
                                    id: item.id,
                                    text: item.text,
                                    source_line: item.source_line,
                                    source_lines: item.source_lines,
                                    branchColor: color,
                                    note_id: item.note_id,
                                    note_label: item.note_label,
                                  })
                                }
                                className={`p-2.5 rounded-[10px] bg-[#1E1418] text-white shadow-sm transition-all cursor-pointer flex items-center justify-between gap-2 w-[210px] min-w-[210px] max-w-[210px] text-xs overflow-hidden ${
                                  isItemSelected
                                    ? 'ring-2 ring-[#FFB7C5] shadow-[0_0_15px_rgba(255,183,197,0.85)]'
                                    : 'hover:brightness-110'
                                }`}
                                style={{ border: `2px solid ${color}` }}
                              >
                                <span className="line-clamp-3 leading-relaxed text-[12px] flex-1">
                                  {item.text}
                                </span>

                                <div className="flex items-center gap-1 shrink-0 overflow-hidden">
                                  {hasL3 && (
                                    <button
                                      type="button"
                                      id={`badge-toggle-${item.id}`}
                                      data-testid="badge-toggle-level3"
                                      aria-label={
                                        isL2Expanded
                                          ? `Collapse ${item.items!.length} sub-points`
                                          : `Expand ${item.items!.length} sub-points`
                                      }
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleExpandLevel2(item.id);
                                      }}
                                      className="px-1 py-0.5 rounded-[4px] bg-[#321B24] border border-[#FFB7C5]/40 text-[#FFB7C5] text-[10px] font-mono font-bold hover:bg-[#FFB7C5]/20 transition-colors cursor-pointer"
                                    >
                                      {isL2Expanded ? '−' : `+${item.items!.length}`}
                                    </button>
                                  )}

                                  <span
                                    id={`chip-source-${item.id}`}
                                    className="px-1.5 py-0.5 rounded-[4px] bg-[#321B24] border border-[#FFB7C5]/30 text-[11px] font-mono text-[#FFB7C5] font-bold max-w-[80px] truncate"
                                  >
                                    {itemChip}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Level 1 Pill Node: font size text-[14px], chevron/badge toggle */}
                    <div
                      ref={(el) => {
                        if (el) nodeRefs.current.set(b.id, el);
                      }}
                      id={`node-level1-${b.id}`}
                      data-testid="node-level1"
                      data-interactive="true"
                      onClick={() => {
                        setSelectedNode({
                          id: b.id,
                          text: b.text,
                          source_line: b.source_line,
                          source_lines: b.source_lines,
                          branchColor: color,
                          note_id: b.note_id,
                          note_label: b.note_label,
                        });
                        if (hasChildren) {
                          toggleExpandBranch(b.id);
                        }
                      }}
                      className={`px-3.5 py-2 rounded-full font-bold text-[14px] text-[#241B1D] shadow-md transition-all cursor-pointer max-w-[220px] text-center flex items-center justify-between gap-1.5 overflow-hidden ${
                        isBranchSelected
                          ? 'ring-2 ring-[#FFB7C5] shadow-[0_0_15px_rgba(255,183,197,0.85)]'
                          : 'hover:scale-[1.02]'
                      }`}
                      style={{ backgroundColor: color }}
                    >
                      <span className="line-clamp-2 leading-tight flex-1 text-left">{b.text}</span>

                      <div className="flex items-center gap-1 shrink-0">
                        {hasChildren && (
                          <button
                            type="button"
                            id={`btn-toggle-branch-${b.id}`}
                            data-testid="btn-toggle-branch"
                            aria-label={isBranchExpanded ? `Collapse ${b.text}` : `Expand ${b.text}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpandBranch(b.id);
                            }}
                            className="px-1.5 py-0.5 rounded-full bg-[#241B1D]/20 hover:bg-[#241B1D]/35 text-[#241B1D] text-[10px] font-mono font-bold flex items-center gap-0.5 transition-colors cursor-pointer"
                          >
                            <span>{isBranchExpanded ? '▾' : '▸'}</span>
                            <span>{b.items.length}</span>
                          </button>
                        )}

                        <span
                          id={`chip-source-${b.id}`}
                          className="px-1.5 py-0.5 rounded-[4px] bg-[#241B1D]/20 text-[11px] font-mono text-[#241B1D] shrink-0 font-bold max-w-[75px] truncate"
                        >
                          {branchChip}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ROOT NODE (Center) */}
            <div className="shrink-0 flex items-center justify-center z-20">
              <div
                ref={rootRef}
                id="node-mindmap-root"
                data-testid="node-mindmap-root"
                className="px-5 py-3 rounded-[14px] bg-[#FFB7C5] text-[#241B1D] font-bold text-sm shadow-[0_4px_16px_rgba(255,183,197,0.3)] text-center max-w-[210px] break-words whitespace-normal border border-white/20"
              >
                {tree.title || 'Mind Map'}
              </div>
            </div>

            {/* RIGHT HALF BRANCHES */}
            <div className="flex-1 flex flex-col gap-6 sm:gap-8 items-start justify-center">
              {rightBranches.map((b) => {
                const color = branchColorMap.get(b.id) || '#6DB8FF';
                const isBranchSelected = selectedNode?.id === b.id;
                const isBranchExpanded = expandedLevel1Ids.has(b.id);
                const branchChip = formatSourceChip(b.source_lines || b.source_line);
                const hasChildren = (b.items || []).length > 0;
                const isTwoColumnBranch = (b.items || []).length > 3;

                return (
                  <div key={b.id} className="flex items-center gap-6 sm:gap-8">
                    {/* Level 1 Pill Node */}
                    <div
                      ref={(el) => {
                        if (el) nodeRefs.current.set(b.id, el);
                      }}
                      id={`node-level1-${b.id}`}
                      data-testid="node-level1"
                      data-interactive="true"
                      onClick={() => {
                        setSelectedNode({
                          id: b.id,
                          text: b.text,
                          source_line: b.source_line,
                          source_lines: b.source_lines,
                          branchColor: color,
                          note_id: b.note_id,
                          note_label: b.note_label,
                        });
                        if (hasChildren) {
                          toggleExpandBranch(b.id);
                        }
                      }}
                      className={`px-3.5 py-2 rounded-full font-bold text-[14px] text-[#241B1D] shadow-md transition-all cursor-pointer max-w-[220px] text-center flex items-center justify-between gap-1.5 overflow-hidden ${
                        isBranchSelected
                          ? 'ring-2 ring-[#FFB7C5] shadow-[0_0_15px_rgba(255,183,197,0.85)]'
                          : 'hover:scale-[1.02]'
                      }`}
                      style={{ backgroundColor: color }}
                    >
                      <span className="line-clamp-2 leading-tight flex-1 text-left">{b.text}</span>

                      <div className="flex items-center gap-1 shrink-0">
                        {hasChildren && (
                          <button
                            type="button"
                            id={`btn-toggle-branch-${b.id}`}
                            data-testid="btn-toggle-branch"
                            aria-label={isBranchExpanded ? `Collapse ${b.text}` : `Expand ${b.text}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpandBranch(b.id);
                            }}
                            className="px-1.5 py-0.5 rounded-full bg-[#241B1D]/20 hover:bg-[#241B1D]/35 text-[#241B1D] text-[10px] font-mono font-bold flex items-center gap-0.5 transition-colors cursor-pointer"
                          >
                            <span>{isBranchExpanded ? '▾' : '▸'}</span>
                            <span>{b.items.length}</span>
                          </button>
                        )}

                        <span
                          id={`chip-source-${b.id}`}
                          className="px-1.5 py-0.5 rounded-[4px] bg-[#241B1D]/20 text-[11px] font-mono text-[#241B1D] shrink-0 font-bold max-w-[75px] truncate"
                        >
                          {branchChip}
                        </span>
                      </div>
                    </div>

                    {/* Level 2 Cards: ONLY rendered when branch is expanded! */}
                    {isBranchExpanded && hasChildren && (
                      <div
                        className={
                          isTwoColumnBranch
                            ? 'grid grid-cols-[repeat(2,max-content)] gap-2.5 items-start w-max'
                            : 'flex flex-col gap-2.5 items-start'
                        }
                      >
                        {(b.items || []).map((item: MindMapSubPoint) => {
                          const isItemSelected = selectedNode?.id === item.id;
                          const itemChip = formatSourceChip(item.source_lines || item.source_line);
                          const isL2Expanded = expandedLevel2Ids.has(item.id);
                          const hasL3 = Array.isArray(item.items) && item.items.length > 0;

                          return (
                            <div key={item.id} className="flex items-center gap-3">
                              {/* Level 2 Card */}
                              <div
                                ref={(el) => {
                                  if (el) nodeRefs.current.set(item.id, el);
                                }}
                                id={`node-level2-${item.id}`}
                                data-testid="node-level2"
                                data-interactive="true"
                                onClick={() =>
                                  setSelectedNode({
                                    id: item.id,
                                    text: item.text,
                                    source_line: item.source_line,
                                    source_lines: item.source_lines,
                                    branchColor: color,
                                    note_id: item.note_id,
                                    note_label: item.note_label,
                                  })
                                }
                                className={`p-2.5 rounded-[10px] bg-[#1E1418] text-white shadow-sm transition-all cursor-pointer flex items-center justify-between gap-2 w-[210px] min-w-[210px] max-w-[210px] text-xs overflow-hidden ${
                                  isItemSelected
                                    ? 'ring-2 ring-[#FFB7C5] shadow-[0_0_15px_rgba(255,183,197,0.85)]'
                                    : 'hover:brightness-110'
                                }`}
                                style={{ border: `2px solid ${color}` }}
                              >
                                <span className="line-clamp-3 leading-relaxed text-[12px] flex-1">
                                  {item.text}
                                </span>

                                <div className="flex items-center gap-1 shrink-0 overflow-hidden">
                                  {hasL3 && (
                                    <button
                                      type="button"
                                      id={`badge-toggle-${item.id}`}
                                      data-testid="badge-toggle-level3"
                                      aria-label={
                                        isL2Expanded
                                          ? `Collapse ${item.items!.length} sub-points`
                                          : `Expand ${item.items!.length} sub-points`
                                      }
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleExpandLevel2(item.id);
                                      }}
                                      className="px-1 py-0.5 rounded-[4px] bg-[#321B24] border border-[#FFB7C5]/40 text-[#FFB7C5] text-[10px] font-mono font-bold hover:bg-[#FFB7C5]/20 transition-colors cursor-pointer"
                                    >
                                      {isL2Expanded ? '−' : `+${item.items!.length}`}
                                    </button>
                                  )}

                                  <span
                                    id={`chip-source-${item.id}`}
                                    className="px-1.5 py-0.5 rounded-[4px] bg-[#321B24] border border-[#FFB7C5]/30 text-[11px] font-mono text-[#FFB7C5] font-bold max-w-[80px] truncate"
                                  >
                                    {itemChip}
                                  </span>
                                </div>
                              </div>

                              {/* Level 3 Cards */}
                              {isL2Expanded && hasL3 && (
                                <div className="flex flex-col gap-2 items-start">
                                  {item.items!.map((l3: MindMapSubPoint) => {
                                    const isL3Selected = selectedNode?.id === l3.id;
                                    const l3Chip = formatSourceChip(l3.source_lines || l3.source_line);

                                    return (
                                      <div
                                        key={l3.id}
                                        ref={(el) => {
                                          if (el) nodeRefs.current.set(l3.id, el);
                                        }}
                                        id={`node-level3-${l3.id}`}
                                        data-testid="node-level3"
                                        data-interactive="true"
                                        onClick={() =>
                                          setSelectedNode({
                                            id: l3.id,
                                            text: l3.text,
                                            source_line: l3.source_line,
                                            source_lines: l3.source_lines,
                                            branchColor: color,
                                            note_id: l3.note_id,
                                            note_label: l3.note_label,
                                          })
                                        }
                                        className={`p-2 rounded-[8px] bg-[#1A1015] text-white shadow-sm transition-all cursor-pointer flex items-center justify-between gap-1.5 w-[190px] min-w-[190px] max-w-[190px] text-[12px] border overflow-hidden ${
                                          isL3Selected
                                            ? 'ring-2 ring-[#FFB7C5] shadow-[0_0_15px_rgba(255,183,197,0.85)]'
                                            : 'hover:brightness-110'
                                        }`}
                                        style={{ borderColor: `${color}99` }}
                                      >
                                        <span className="line-clamp-2 leading-relaxed text-[12px] flex-1">
                                          {l3.text}
                                        </span>
                                        <span
                                          id={`chip-source-${l3.id}`}
                                          className="px-1.5 py-0.5 rounded-[4px] bg-[#321B24] border border-[#FFB7C5]/30 text-[11px] font-mono text-[#FFB7C5] shrink-0 font-bold max-w-[80px] truncate"
                                        >
                                          {l3Chip}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </ZoomPanSurface>

      {/* Selected Item Card */}
      {selectedNode && (
        <div
          id="card-selected-mindmap-item"
          data-testid="card-selected-mindmap-item"
          className="p-4 rounded-[14px] bg-[#1E1418] border border-[#FFB7C5]/40 text-white flex flex-col gap-2 shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          <div className="flex items-center justify-between">
            <span
              id="text-selected-source-line"
              data-testid="text-selected-source-line"
              className="text-xs font-bold text-[#FFB7C5] tracking-wide"
            >
              Selected item · source_line {selectedNode.source_line}
            </span>
            <button
              type="button"
              id="btn-close-selected-item"
              data-testid="btn-close-selected-item"
              onClick={() => setSelectedNode(null)}
              className="text-xs text-white/60 hover:text-white cursor-pointer px-2 py-1 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
            >
              Close
            </button>
          </div>

          <div id="text-selected-item-full" data-testid="text-selected-item-full" className="text-sm font-semibold text-white/95">{selectedNode.text}</div>

          <div
            id="box-original-note-line"
            data-testid="box-original-note-line"
            className="p-2.5 rounded-[8px] bg-[#140C10] border border-[#3E2730] text-xs text-[#E8DDE0] font-mono leading-relaxed"
          >
            <span className="text-[#FFB7C5] font-bold mr-1.5">Original note line:</span>
            <span>"{selectedLineSnippet || `Excerpt corresponding to ${selectedNode.source_line} from your study notes`}"</span>
          </div>

          {selectedNode.note_label && (
            <div className="text-[11px] text-white/50">Note source: {selectedNode.note_label}</div>
          )}
        </div>
      )}
    </div>
  );
};

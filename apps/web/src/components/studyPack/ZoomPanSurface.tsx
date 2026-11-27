import React, { useState, useRef, useEffect, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Plus, Minus, Maximize2, Maximize, Minimize, ChevronsDown, ChevronsUp } from 'lucide-react';

export interface ZoomPanSurfaceProps {
  children: React.ReactNode;
  contentWidth?: number;
  contentHeight?: number;
  resetTrigger?: any;
  className?: string;
  onScaleChange?: (scale: number) => void;
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
  hasExpandableNodes?: boolean;
  isLayoutReady?: boolean;
  rootCenterCoords?: { x: number; y: number } | null;
  minInitialScale?: number;
  initialAlignTop?: boolean;
  fitMode?: 'contain' | 'width';
}

export interface ZoomPanSurfaceRef {
  adjustPan: (dx: number, dy: number) => void;
  fitToScreen: () => void;
  getContainerRect: () => DOMRect | null;
  getScale: () => number;
}

export const ZoomPanSurface = forwardRef<ZoomPanSurfaceRef, ZoomPanSurfaceProps>(({
  children,
  contentWidth = 1000,
  contentHeight = 600,
  resetTrigger,
  className = '',
  onScaleChange,
  onExpandAll,
  onCollapseAll,
  hasExpandableNodes = false,
  isLayoutReady = true,
  rootCenterCoords: _rootCenterCoords,
  minInitialScale,
  initialAlignTop = false,
  fitMode = 'contain',
}, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Sacred zoom state refs
  const scaleRef = useRef<number>(1.0);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const userAdjustedRef = useRef<boolean>(false);
  const initialFittedKeyRef = useRef<any>(null);
  const prevFullscreenRef = useRef<boolean>(false);
  const prevContainerSize = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const rafIdRef = useRef<number | null>(null);

  // Content dimensions refs (avoids fitToScreen re-running on dimension changes)
  const contentWidthRef = useRef<number>(contentWidth);
  contentWidthRef.current = contentWidth;
  const contentHeightRef = useRef<number>(contentHeight);
  contentHeightRef.current = contentHeight;
  const fitModeRef = useRef<'contain' | 'width'>(fitMode);
  fitModeRef.current = fitMode;
  const initialAlignTopRef = useRef<boolean>(initialAlignTop);
  initialAlignTopRef.current = initialAlignTop;

  // Clamp scale between 0.10 (10%) and 3.00 (300%)
  const clampScale = (s: number) => Math.min(3.0, Math.max(0.1, Math.round(s * 1000) / 1000));

  // Direct transform update
  const commitTransform = useCallback((newScale: number, newPan: { x: number; y: number }) => {
    scaleRef.current = newScale;
    panRef.current = newPan;
    setScale(newScale);
    setPan({ ...newPan });
    onScaleChange?.(newScale);
  }, [onScaleChange]);

  // Center-anchored or pointer-anchored zoom
  const applyScale = useCallback(
    (targetScale: number, anchorScreenX?: number, anchorScreenY?: number) => {
      userAdjustedRef.current = true;
      const clamped = clampScale(targetScale);
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();

      // Pointer anchor or container center anchor
      const ax = anchorScreenX !== undefined ? anchorScreenX - rect.left : rect.width / 2;
      const ay = anchorScreenY !== undefined ? anchorScreenY - rect.top : rect.height / 2;

      const currentScale = scaleRef.current;
      if (currentScale === clamped) return;

      const currentPan = panRef.current;
      const nextPanX = ax - (ax - currentPan.x) * (clamped / currentScale);
      const nextPanY = ay - (ay - currentPan.y) * (clamped / currentScale);

      commitTransform(clamped, { x: nextPanX, y: nextPanY });
    },
    [commitTransform]
  );

  // Fit to screen: ONLY on first mount, set change, Fit button, or Fullscreen toggle
  const fitToScreen = useCallback((isInitialMount = false) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const padding = 32;
    const availableW = Math.max(100, rect.width - padding * 2);
    const availableH = Math.max(100, rect.height - padding * 2);

    const targetW = Math.max(100, contentWidthRef.current);
    const targetH = Math.max(100, contentHeightRef.current);

    const currentFitMode = fitModeRef.current;
    const currentAlignTop = initialAlignTopRef.current;

    const rawFitScale = currentFitMode === 'width'
      ? Math.min(3.0, availableW / targetW)
      : Math.min(availableW / targetW, availableH / targetH);
    let fitScale = clampScale(rawFitScale);

    if (isInitialMount && minInitialScale && fitScale < minInitialScale) {
      fitScale = clampScale(minInitialScale);
      const centerX = (rect.width - targetW * fitScale) / 2;
      const centerY = (currentAlignTop || currentFitMode === 'width') ? 24 : (rect.height - targetH * fitScale) / 2;
      commitTransform(fitScale, { x: centerX, y: centerY });
      return;
    }

    // Center content horizontally; align near top when fitting to width or initialAlignTop
    const centerX = (rect.width - targetW * fitScale) / 2;
    const centerY = (currentAlignTop || currentFitMode === 'width') ? 24 : (rect.height - targetH * fitScale) / 2;

    if (!isInitialMount) {
      userAdjustedRef.current = false;
    }
    commitTransform(fitScale, { x: centerX, y: centerY });
  }, [commitTransform]);

  // Clamp pan without changing scale (used on window resize when userAdjusted = true)
  const clampPanOnResize = useCallback((newWidth: number, newHeight: number) => {
    const curPan = panRef.current;
    const curScale = scaleRef.current;
    const targetW = contentWidthRef.current * curScale;
    const targetH = contentHeightRef.current * curScale;

    // Keep at least 60px of content visible inside viewport
    const minPanX = 60 - targetW;
    const maxPanX = newWidth - 60;
    const minPanY = 60 - targetH;
    const maxPanY = newHeight - 60;

    const clampedX = Math.min(maxPanX, Math.max(minPanX, curPan.x));
    const clampedY = Math.min(maxPanY, Math.max(minPanY, curPan.y));

    if (clampedX !== curPan.x || clampedY !== curPan.y) {
      commitTransform(curScale, { x: clampedX, y: clampedY });
    }
  }, [commitTransform]);

  useImperativeHandle(ref, () => ({
    adjustPan: (dx: number, dy: number) => {
      userAdjustedRef.current = true;
      const next = { x: panRef.current.x + dx, y: panRef.current.y + dy };
      commitTransform(scaleRef.current, next);
    },
    fitToScreen: () => {
      userAdjustedRef.current = false;
      fitToScreen(false);
    },
    getContainerRect: () => containerRef.current?.getBoundingClientRect() || null,
    getScale: () => scaleRef.current,
  }));

  // Rule 1: Fit ONLY on first mount of a set or when resetTrigger changes to a new set
  useEffect(() => {
    if (initialFittedKeyRef.current !== resetTrigger) {
      initialFittedKeyRef.current = resetTrigger;
      userAdjustedRef.current = false;
      const timer = setTimeout(() => {
        fitToScreen(true);
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [resetTrigger, fitToScreen]);

  // Rule 1: Fit ONCE when Fullscreen opens or closes
  useEffect(() => {
    if (prevFullscreenRef.current !== isFullscreen) {
      prevFullscreenRef.current = isFullscreen;
      userAdjustedRef.current = false;
      const timer = setTimeout(() => {
        fitToScreen(false);
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isFullscreen, fitToScreen]);

  // Window resize: never change scale if user has adjusted; clamp pan; ignore < 2px
  useEffect(() => {
    const handleResize = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const dw = Math.abs(rect.width - prevContainerSize.current.w);
      const dh = Math.abs(rect.height - prevContainerSize.current.h);
      if (dw < 2 && dh < 2) return;
      prevContainerSize.current = { w: rect.width, h: rect.height };

      if (userAdjustedRef.current) {
        clampPanOnResize(rect.width, rect.height);
      } else {
        fitToScreen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [clampPanOnResize, fitToScreen]);

  // Rule 4: WHEEL RULES
  // Inline: plain wheel scrolls page; Ctrl/Cmd+wheel zooms map around pointer
  // Fullscreen: plain wheel pans map; Ctrl/Cmd+wheel zooms map around pointer
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleNativeWheel = (e: WheelEvent) => {
      if (isFullscreen) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          e.stopPropagation();
          userAdjustedRef.current = true;
          const zoomFactor = Math.pow(1.2, -e.deltaY / 100);
          applyScale(scaleRef.current * zoomFactor, e.clientX, e.clientY);
        } else {
          e.preventDefault();
          e.stopPropagation();
          userAdjustedRef.current = true;
          const nextPan = {
            x: panRef.current.x - e.deltaX,
            y: panRef.current.y - e.deltaY,
          };
          commitTransform(scaleRef.current, nextPan);
        }
      } else {
        // Inline mode: plain wheel scrolls PAGE naturally (DO NOT PREVENT DEFAULT)
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          e.stopPropagation();
          userAdjustedRef.current = true;
          const zoomFactor = Math.pow(1.2, -e.deltaY / 100);
          applyScale(scaleRef.current * zoomFactor, e.clientX, e.clientY);
        }
      }
    };

    container.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleNativeWheel);
    };
  }, [isFullscreen, applyScale, commitTransform]);

  // Escape key closes fullscreen
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isFullscreen]);

  // Mouse drag panning (works in both inline and fullscreen)
  const dragStartRef = useRef<{ startX: number; startY: number; initialPanX: number; initialPanY: number }>({
    startX: 0,
    startY: 0,
    initialPanX: 0,
    initialPanY: 0,
  });

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, [data-interactive="true"]')) return;

    setIsDragging(true);
    userAdjustedRef.current = true;
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialPanX: panRef.current.x,
      initialPanY: panRef.current.y,
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartRef.current.startX;
      const dy = e.clientY - dragStartRef.current.startY;
      const nextPan = {
        x: dragStartRef.current.initialPanX + dx,
        y: dragStartRef.current.initialPanY + dy,
      };

      panRef.current = nextPan;
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(() => {
          rafIdRef.current = null;
          setPan({ ...panRef.current });
        });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Touch tracking for pinch-zoom and pan
  const touchStateRef = useRef<{
    initialDistance: number;
    initialScale: number;
    initialPan: { x: number; y: number };
    startTouch: { x: number; y: number };
    midpoint: { x: number; y: number };
  }>({
    initialDistance: 0,
    initialScale: 1.0,
    initialPan: { x: 0, y: 0 },
    startTouch: { x: 0, y: 0 },
    midpoint: { x: 0, y: 0 },
  });

  const handleTouchStart = (e: React.TouchEvent) => {
    userAdjustedRef.current = true;
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      touchStateRef.current.startTouch = { x: touch.clientX, y: touch.clientY };
      touchStateRef.current.initialPan = { ...panRef.current };
    } else if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      touchStateRef.current.initialDistance = dist;
      touchStateRef.current.initialScale = scaleRef.current;
      touchStateRef.current.initialPan = { ...panRef.current };
      touchStateRef.current.midpoint = {
        x: (t1.clientX + t2.clientX) / 2,
        y: (t1.clientY + t2.clientY) / 2,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const dx = touch.clientX - touchStateRef.current.startTouch.x;
      const dy = touch.clientY - touchStateRef.current.startTouch.y;
      commitTransform(scaleRef.current, {
        x: touchStateRef.current.initialPan.x + dx,
        y: touchStateRef.current.initialPan.y + dy,
      });
    } else if (e.touches.length === 2) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      if (touchStateRef.current.initialDistance > 0) {
        const factor = dist / touchStateRef.current.initialDistance;
        const newScale = clampScale(touchStateRef.current.initialScale * factor);
        applyScale(newScale, touchStateRef.current.midpoint.x, touchStateRef.current.midpoint.y);
      }
    }
  };

  // Rule 3: ZOOM STEPS (each '+' multiplies by 1.2, each '-' divides by 1.2)
  const zoomIn = () => {
    applyScale(scaleRef.current * 1.2);
  };

  const zoomOut = () => {
    applyScale(scaleRef.current / 1.2);
  };

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => !prev);
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#140C10] flex flex-col p-4 w-screen h-screen'
          : 'relative flex flex-col w-full'
      }
    >
      {/* 2. CONTROLS BAR ABOVE THE MAP (Always visible, outside scaled area) */}
      <div
        id="toolbar-zoom-pan"
        data-testid="toolbar-zoom-pan"
        className="flex items-center justify-between gap-2 p-2 mb-2 rounded-[12px] bg-[#1E1418] border border-[#3E2730] text-white shadow-sm shrink-0"
      >
        {/* Left side: Zoom controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            id="btn-zoom-out"
            data-testid="btn-zoom-out"
            aria-label="Zoom out"
            onClick={zoomOut}
            disabled={scale <= 0.1}
            className="min-w-[44px] min-h-[44px] rounded-[8px] bg-white/5 hover:bg-white/10 active:bg-white/15 text-[#FFB7C5] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer"
          >
            <Minus className="w-4 h-4 stroke-[2.2]" />
          </button>

          <span
            id="indicator-zoom-percent"
            data-testid="indicator-zoom-percent"
            className="min-w-[48px] text-center text-[12px] font-mono font-bold text-white px-1"
          >
            {Math.round(scale * 100)}%
          </span>

          <button
            type="button"
            id="btn-zoom-in"
            data-testid="btn-zoom-in"
            aria-label="Zoom in"
            onClick={zoomIn}
            disabled={scale >= 3.0}
            className="min-w-[44px] min-h-[44px] rounded-[8px] bg-white/5 hover:bg-white/10 active:bg-white/15 text-[#FFB7C5] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.2]" />
          </button>

          <div className="w-[1px] h-4 bg-white/20 mx-1" />

          <button
            type="button"
            id="btn-zoom-fit"
            data-testid="btn-zoom-fit"
            aria-label="Fit to screen"
            onClick={() => {
              userAdjustedRef.current = false;
              fitToScreen(false);
            }}
            className="px-2.5 min-h-[44px] min-w-[44px] rounded-[8px] bg-white/5 hover:bg-white/10 active:bg-white/15 text-[#FFB7C5] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 stroke-[2]" />
            <span>Fit</span>
          </button>

          {/* Rule 4: Small hint on inline toolbar */}
          {!isFullscreen && (
            <span
              id="hint-ctrl-scroll"
              data-testid="hint-ctrl-scroll"
              className="text-[11px] text-[#FFB7C5]/60 font-normal hidden sm:inline ml-1"
            >
              Ctrl + scroll to zoom
            </span>
          )}
        </div>

        {/* Right side: Expand/Collapse All and Fullscreen */}
        <div className="flex items-center gap-1.5">
          {hasExpandableNodes && (
            <>
              <button
                type="button"
                id="btn-expand-all"
                data-testid="btn-expand-all"
                aria-label="Expand all"
                onClick={onExpandAll}
                className="px-2.5 min-h-[44px] min-w-[44px] rounded-[8px] bg-white/5 hover:bg-white/10 active:bg-white/15 text-[#FFB7C5] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ChevronsDown className="w-3.5 h-3.5 stroke-[2]" />
                <span className="hidden sm:inline">Expand all</span>
              </button>

              <button
                type="button"
                id="btn-collapse-all"
                data-testid="btn-collapse-all"
                aria-label="Collapse all"
                onClick={onCollapseAll}
                className="px-2.5 min-h-[44px] min-w-[44px] rounded-[8px] bg-white/5 hover:bg-white/10 active:bg-white/15 text-[#FFB7C5] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ChevronsUp className="w-3.5 h-3.5 stroke-[2]" />
                <span className="hidden sm:inline">Collapse all</span>
              </button>

              <div className="w-[1px] h-4 bg-white/20 mx-1" />
            </>
          )}

          <button
            type="button"
            id="btn-toggle-fullscreen"
            data-testid="btn-toggle-fullscreen"
            aria-label="Toggle fullscreen"
            onClick={toggleFullscreen}
            className="px-2.5 min-h-[44px] min-w-[44px] rounded-[8px] bg-white/5 hover:bg-white/10 active:bg-white/15 text-[#FFB7C5] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {isFullscreen ? (
              <>
                <Minimize className="w-3.5 h-3.5 stroke-[2]" />
                <span className="hidden sm:inline">Exit</span>
              </>
            ) : (
              <>
                <Maximize className="w-3.5 h-3.5 stroke-[2]" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 1. FIXED VIEWPORT BOX (Fixed height, overflow hidden) */}
      <div
        ref={containerRef}
        id="container-zoom-pan-surface"
        data-testid="container-zoom-pan-surface"
        tabIndex={0}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        className={`relative w-full overflow-hidden bg-[#140C10] border border-[#3E2730] rounded-[16px] select-none outline-none ${
          isFullscreen ? 'flex-1 h-full' : 'h-[640px] max-h-[85vh]'
        } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'} ${className}`}
        style={{
          touchAction: 'none',
          overscrollBehavior: 'contain',
        }}
      >
        {/* Loading skeleton while initial layout is measuring */}
        {!isLayoutReady && (
          <div
            id="skeleton-mindmap-loading"
            data-testid="skeleton-mindmap-loading"
            className="absolute inset-0 z-20 flex items-center justify-center bg-[#140C10]/80 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center gap-3">
              <div className="w-36 h-10 rounded-[12px] bg-[#FFB7C5]/30 animate-pulse" />
              <div className="flex items-center gap-8">
                <div className="w-24 h-8 rounded-full bg-white/10 animate-pulse" />
                <div className="w-24 h-8 rounded-full bg-white/10 animate-pulse" />
              </div>
            </div>
          </div>
        )}

        {/* Transform Layer for vector sharpness */}
        <div
          id="content-zoom-pan-transform"
          data-testid="content-zoom-pan-transform"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0px) scale(${scale})`,
            transformOrigin: '0 0',
            transition: 'none',
            willChange: 'transform',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
});

ZoomPanSurface.displayName = 'ZoomPanSurface';

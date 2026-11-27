import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  CheatSheetData,
  CheatSheetPage,
  CheatSheetPoint,
  ScopeLine,
  formatSourceChip,
  formatSourceRangeCompact,
} from '@smaran/shared';
import { ZoomPanSurface, ZoomPanSurfaceRef } from './ZoomPanSurface';
import { ChatFormula, renderTextWithLatex } from '../ui/FormulaBlock';
import { Figure } from '../figures';
import {
  AlertCircle,
  RefreshCw,
  Image as ImageIcon,
  FileText,
  Loader2,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { PDFDocument } from 'pdf-lib';

export interface CheatSheetViewProps {
  data: any;
  status?: string;
  partialMessage?: string;
  scopeLines?: ScopeLine[];
  onRetry?: () => void;
  onRetryFailedParts?: () => void;
  packId?: string;
  runId?: string;
}

// 6 curated colors cycling for Card Header Bands matching the Mind Map family
export const CHEAT_SHEET_COLORS = [
  '#6DB8FF', // Soft Sky Blue
  '#A8E08A', // Sage Lime
  '#FFC66B', // Soft Amber
  '#B79CFF', // Lavender Purple
  '#FF9DC0', // Pastel Rose
  '#5FD6C8', // Bright Teal
];

export const CheatSheetView: React.FC<CheatSheetViewProps> = ({
  data,
  status,
  partialMessage,
  scopeLines: _scopeLines = [],
  onRetry,
  onRetryFailedParts,
  packId: _packId,
  runId: _runId,
}) => {
  // Check for legacy flat items array
  const isLegacyFlat =
    Array.isArray(data) ||
    (data && typeof data === 'object' && Array.isArray((data as any).items) && !('sections' in data) && !('grid' in data));

  const legacyItems: any[] = useMemo(() => {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object' && Array.isArray((data as any).items)) return (data as any).items;
    return [];
  }, [data]);

  // Normalized CheatSheetData
  const sheetData: CheatSheetData = useMemo(() => {
    if (isLegacyFlat) {
      return {
        title: (data && typeof data === 'object' && (data as any).title) || 'Cheat Sheet',
        layout: 'cards',
        sections: [],
        uncovered_lines: (data && typeof data === 'object' && Array.isArray((data as any).uncovered_lines)) ? (data as any).uncovered_lines : [],
        remainder_lines: (data && typeof data === 'object' && Array.isArray((data as any).remainder_lines)) ? (data as any).remainder_lines : undefined,
        meaningful_total: (data && typeof data === 'object' && typeof (data as any).meaningful_total === 'number') ? (data as any).meaningful_total : undefined,
        meaningful_covered: (data && typeof data === 'object' && typeof (data as any).meaningful_covered === 'number') ? (data as any).meaningful_covered : undefined,
      };
    }
    if (data && typeof data === 'object') {
      return {
        ...data,
        layout: data.layout || 'cards',
        sections: Array.isArray(data.sections) ? data.sections : [],
        uncovered_lines: Array.isArray(data.uncovered_lines) ? data.uncovered_lines : [],
      } as CheatSheetData;
    }
    return {
      title: 'Cheat Sheet',
      layout: 'cards',
      sections: [],
      uncovered_lines: [],
    };
  }, [data, isLegacyFlat]);

  // Multi-page state
  const pages: CheatSheetPage[] | null = useMemo(() => {
    if (sheetData.pages && Array.isArray(sheetData.pages) && sheetData.pages.length > 0) {
      return sheetData.pages;
    }
    return null;
  }, [sheetData.pages]);

  const [activePageIdx, setActivePageIdx] = useState<number>(0);

  // Active page derivation
  const activePage = pages ? pages[Math.min(activePageIdx, pages.length - 1)] : null;
  const activeKind = activePage ? activePage.kind : sheetData.layout || 'cards';
  const grid = activePage?.grid || sheetData.grid;
  const sections = activePage?.sections || sheetData.sections || [];
  const isGrid = activeKind === 'grid' && grid && Array.isArray(grid.columns) && grid.columns.length >= 2;

  // Top Bar & Coverage states
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportType, setExportType] = useState<'image' | 'pdf' | null>(null);

  // Dimensions & ZoomPanSurface refs
  const surfaceRef = useRef<ZoomPanSurfaceRef>(null);
  const sheetContentRef = useRef<HTMLDivElement>(null);

  const remainderLines = sheetData.remainder_lines;
  const hasRemainderField = Array.isArray(remainderLines);
  const remainderCount = remainderLines?.length || 0;
  const coversCount = sheetData.meaningful_covered ?? 0;
  const totalCount = sheetData.meaningful_total ?? 0;
  const shownCount = hasRemainderField ? coversCount + remainderCount : coversCount;

  // Fit to screen on initial mount and set/data changes
  useEffect(() => {
    const timer = setTimeout(() => {
      surfaceRef.current?.fitToScreen();
    }, 80);
    return () => clearTimeout(timer);
  }, [data]);

  // Helper to highlight key terms in point text
  const renderHighlightedPoint = (text: string, keyTerms?: string[], color = '#7B3F57') => {
    if (!keyTerms || keyTerms.length === 0) {
      return <span>{renderTextWithLatex(text)}</span>;
    }

    const sortedTerms = [...keyTerms]
      .filter((k) => k && k.trim().length > 0 && text.includes(k))
      .sort((a, b) => b.length - a.length);

    if (sortedTerms.length === 0) {
      return <span>{renderTextWithLatex(text)}</span>;
    }

    const escaped = sortedTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const regex = new RegExp(`(${escaped})`, 'gi');
    const parts = text.split(regex);

    return (
      <span>
        {parts.map((part, idx) => {
          const isMatch = sortedTerms.some((t) => t.toLowerCase() === part.toLowerCase());
          if (isMatch) {
            return (
              <strong
                key={idx}
                className="font-bold underline decoration-2 decoration-current"
                style={{ color }}
              >
                {part}
              </strong>
            );
          }
          return <React.Fragment key={idx}>{renderTextWithLatex(part)}</React.Fragment>;
        })}
      </span>
    );
  };

  // Export as Image (100% unzoomed canvas)
  const handleExportImage = useCallback(async () => {
    if (!sheetContentRef.current || isExporting) return;
    setIsExporting(true);
    setExportType('image');

    try {
      await new Promise((r) => setTimeout(r, 60));
      const isDark = document.documentElement.classList.contains('dark');
      const dataUrl = await toPng(sheetContentRef.current, {
        pixelRatio: 2,
        backgroundColor: isDark ? '#1E1418' : '#FAF7F8',
        style: {
          transform: 'none',
          transformOrigin: 'top left',
          margin: '0',
          padding: '24px',
          width: '1100px',
        },
      });

      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${sheetData.title || 'cheat_sheet'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error('[CheatSheet] Image export failed:', err);
    } finally {
      setIsExporting(false);
      setExportType(null);
    }
  }, [isExporting, sheetData.title]);

  // Export as PDF (1 page from 100% unzoomed canvas)
  const handleExportPdf = useCallback(async () => {
    if (!sheetContentRef.current || isExporting) return;
    setIsExporting(true);
    setExportType('pdf');

    try {
      await new Promise((r) => setTimeout(r, 60));
      const isDark = document.documentElement.classList.contains('dark');
      const dataUrl = await toPng(sheetContentRef.current, {
        pixelRatio: 2,
        backgroundColor: isDark ? '#1E1418' : '#FAF7F8',
        style: {
          transform: 'none',
          transformOrigin: 'top left',
          margin: '0',
          padding: '24px',
          width: '1100px',
        },
      });

      const base64Data = dataUrl.split(',')[1];
      const imageBytes = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));

      const pdfDoc = await PDFDocument.create();
      const pngImage = await pdfDoc.embedPng(imageBytes);
      const { width, height } = pngImage.scale(0.5);

      const page = pdfDoc.addPage([width, height]);
      page.drawImage(pngImage, {
        x: 0,
        y: 0,
        width,
        height,
      });

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = `${sheetData.title || 'cheat_sheet'}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[CheatSheet] PDF export failed:', err);
    } finally {
      setIsExporting(false);
      setExportType(null);
    }
  }, [isExporting, sheetData.title]);

  return (
    <div
      id="container-cheat-sheet-view"
      data-testid="container-cheat-sheet-view"
      className="flex flex-col gap-3 w-full animate-fadeIn"
    >
      {/* Top Bar: Coverage on left, Export buttons on right */}
      <div
        id="bar-cheat-sheet-header"
        data-testid="bar-cheat-sheet-header"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-[14px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span
            id="text-coverage-summary"
            data-testid="text-coverage-summary"
            className="text-xs font-bold text-[#241B1D] dark:text-white"
          >
            {hasRemainderField
              ? `Shown ${shownCount} of ${totalCount} lines · Organised by AI: ${coversCount} of ${totalCount}`
              : totalCount > 0
              ? `Covers ${coversCount} of ${totalCount} lines`
              : 'Cheat Sheet Overview'}
          </span>
        </div>

        {/* Client-side Export actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            id="btn-export-image"
            data-testid="btn-export-image"
            disabled={isExporting}
            onClick={handleExportImage}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] text-xs font-bold text-[#241B1D] dark:text-white hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors gap-1.5 cursor-pointer disabled:opacity-50"
            title="Download cheat sheet as PNG"
          >
            {isExporting && exportType === 'image' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7B3F57] dark:text-[#FFB7C5]" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            )}
            <span>Save as image</span>
          </button>

          <button
            type="button"
            id="btn-export-pdf"
            data-testid="btn-export-pdf"
            disabled={isExporting}
            onClick={handleExportPdf}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-[8px] bg-[#7B3F57] text-white hover:bg-[#683348] text-xs font-bold transition-colors gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
            title="Download cheat sheet as PDF"
          >
            {isExporting && exportType === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            <span>Save as PDF</span>
          </button>
        </div>
      </div>

      {/* Partial / Retry Banner */}
      {status === 'partial' && (
        <div
          id="banner-partial-cheatsheet"
          data-testid="banner-partial-cheatsheet"
          className="p-3.5 rounded-[12px] bg-[#FFF8E6] dark:bg-[#34271A] border border-[#F59E0B] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[#92400E] dark:text-[#FCD34D]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{partialMessage || 'Some note sections failed to generate in this cheat sheet.'}</span>
          </div>
          {onRetryFailedParts && (
            <button
              type="button"
              id="btn-retry-failed-parts"
              data-testid="btn-retry-failed-parts"
              onClick={onRetryFailedParts}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-[8px] bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold transition-colors gap-1.5 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry failed parts</span>
            </button>
          )}
        </div>
      )}

      {/* Failed Banner */}
      {status === 'failed' && (
        <div
          id="banner-failed-cheatsheet"
          data-testid="banner-failed-cheatsheet"
          className="p-4 rounded-[12px] bg-[#FDE8E6] dark:bg-[#3A1E20] border border-[#F87171] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[#B3261E] dark:text-[#FCA5A5]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Could not make cheat sheet from these notes. Please retry.</span>
          </div>
          {onRetry && (
            <button
              type="button"
              id="btn-retry-cheatsheet"
              data-testid="btn-retry-cheatsheet"
              onClick={onRetry}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-[8px] bg-[#B3261E] hover:bg-[#8B1E17] text-white font-bold transition-colors shrink-0 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Long Note Banner */}
      {sheetData.is_long_note && (
        <div
          id="banner-long-note"
          data-testid="banner-long-note"
          className="p-3.5 rounded-[12px] bg-[#FFF8E6] dark:bg-[#34271A] border border-[#F59E0B] text-xs flex items-center gap-2 text-[#92400E] dark:text-[#FCD34D]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-[#D97706]" />
          <span>{sheetData.long_note_message || 'This is a long note. The first part is organised; the rest is under More from your notes.'}</span>
        </div>
      )}

      {/* Page Switcher for Multi-Page Cheat Sheets */}
      {pages && pages.length > 1 && (
        <div
          id="cheat-sheet-page-switcher"
          data-testid="cheat-sheet-page-switcher"
          className="flex items-center justify-between px-4 py-2 rounded-[12px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm select-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              id="label-page-switcher"
              data-testid="page-switcher-label"
              className="text-xs font-bold text-[#241B1D] dark:text-white shrink-0"
            >
              Sheet {activePageIdx + 1} of {pages.length}
            </span>
            {activePage?.title && (
              <span className="text-xs text-[#7B3F57] dark:text-[#FFB7C5] font-medium truncate">
                · {activePage.title}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={activePageIdx === 0}
              onClick={() => setActivePageIdx((p) => Math.max(0, p - 1))}
              data-testid="btn-prev-page"
              className="px-2 py-1 rounded-[6px] text-xs font-bold bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] disabled:opacity-40 hover:bg-[#F2EAEC] dark:hover:bg-[#2E1F24] transition-colors"
            >
              &lt;
            </button>

            {pages.map((_, pIdx) => (
              <button
                key={pIdx}
                type="button"
                onClick={() => setActivePageIdx(pIdx)}
                data-testid={`btn-page-${pIdx + 1}`}
                className={`w-7 h-7 rounded-[6px] text-xs font-bold transition-colors flex items-center justify-center ${
                  activePageIdx === pIdx
                    ? 'bg-[#7B3F57] text-white shadow-sm'
                    : 'bg-[#FAF7F8] dark:bg-[#1E1418] text-[#241B1D] dark:text-white border border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#F2EAEC] dark:hover:bg-[#2E1F24]'
                }`}
              >
                {pIdx + 1}
              </button>
            ))}

            <button
              type="button"
              disabled={activePageIdx === pages.length - 1}
              onClick={() => setActivePageIdx((p) => Math.min(pages.length - 1, p + 1))}
              data-testid="btn-next-page"
              className="px-2 py-1 rounded-[6px] text-xs font-bold bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] disabled:opacity-40 hover:bg-[#F2EAEC] dark:hover:bg-[#2E1F24] transition-colors"
            >
              &gt;
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. DESKTOP VIEW: ZoomPanSurface wrapping 1100px Canvas (Hidden on Phone)  */}
      {/* ========================================================================= */}
      <div className="hidden md:block w-full" data-testid="desktop-view-container">
        <ZoomPanSurface
          ref={surfaceRef}
          contentWidth={1100}
          contentHeight={750}
          fitMode="width"
          initialAlignTop={true}
          className="min-h-[580px] h-[650px] w-full rounded-[16px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] overflow-hidden"
        >
          <div
            ref={sheetContentRef}
            id="sheet-content-canvas"
            data-testid="sheet-content-canvas"
            className="w-[1100px] p-6 flex flex-col gap-6"
          >
            {/* Legacy Flat Items Fallback */}
            {isLegacyFlat && legacyItems.length > 0 && (
              <div
                id="grid-legacy-cheatsheet"
                data-testid="grid-legacy-cheatsheet"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                {legacyItems.map((item, idx) => (
                  <div
                    key={idx}
                    id={`cheat-point-${idx}`}
                    data-testid="cheat-point"
                    className="p-4 rounded-[12px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col justify-between gap-3"
                  >
                    <span className="text-xs text-[#241B1D] dark:text-white leading-relaxed font-medium">
                      {item.text}
                    </span>
                    <div className="flex justify-end pt-2 border-t border-[#F2EAEC] dark:border-[#342228]">
                      <span className="px-2 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none">
                        {item.source_line}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Empty State */}
            {!isLegacyFlat && !isGrid && sections.length === 0 && (!remainderLines || remainderLines.length === 0) && (
              <div
                id="text-empty-cheatsheet"
                data-testid="text-empty-cheatsheet"
                className="p-12 text-center text-xs text-[#6B5A5C] dark:text-[#B09FA3]"
              >
                No cheat sheet sections available. Select notes and generate to view revision cards.
              </div>
            )}

            {/* =============================================================== */}
            {/* GRID LAYOUT (P4-C Desktop True Grid Comparison Sheet)           */}
            {/* =============================================================== */}
            {isGrid && grid && (
              <div className="flex flex-col gap-6 w-full">
                {/* Main Grid Sheet */}
                <div
                  id="grid-comparison-sheet"
                  data-testid="grid-comparison-sheet"
                  className="rounded-[16px] border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] overflow-hidden shadow-sm flex flex-col"
                >
                  {/* Title Box with chapter name and accent coloured pill */}
                  <div
                    id="grid-title-box"
                    data-testid="grid-title-box"
                    className="p-4 bg-[#FAF7F8] dark:bg-[#1E1418] border-b border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-2.5 h-6 rounded-full bg-[#7B3F57] dark:bg-[#FFB7C5]" />
                      <h2 className="text-base font-extrabold text-[#241B1D] dark:text-white tracking-tight">
                        {grid.title || sheetData.title}
                      </h2>
                    </div>
                    <span
                      data-testid="grid-accent-pill"
                      className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#FFF0F4] dark:bg-[#341F28] text-[#7B3F57] dark:text-[#FFB7C5] border border-[#E8DDE0] dark:border-[#4A353D]"
                    >
                      Comparison Sheet
                    </span>
                  </div>

                  {/* Group Labels Thin Band (when groups exist) */}
                  {grid.groups && grid.groups.length > 0 && (
                    <div
                      id="grid-group-labels"
                      data-testid="grid-group-labels"
                      className="flex border-b border-[#E8DDE0] dark:border-[#3E2730]"
                    >
                      <div className="w-[160px] shrink-0 bg-[#FAF7F8] dark:bg-[#1E1418] border-r border-[#E8DDE0] dark:border-[#3E2730]" />
                      {grid.groups.map((grp, gIdx) => (
                        <div
                          key={gIdx}
                          data-testid="grid-group-label"
                          className="py-1 px-3 text-center text-xs font-black tracking-widest uppercase border-r last:border-r-0 border-[#E8DDE0] dark:border-[#3E2730] bg-[#F2EAEC] dark:bg-[#2C1C23] text-[#7B3F57] dark:text-[#FFB7C5]"
                          style={{ flex: grp.column_ids.length }}
                        >
                          {grp.label}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Column Headers Row */}
                  <div
                    id="grid-column-headers"
                    data-testid="grid-column-headers"
                    className="flex border-b border-[#E8DDE0] dark:border-[#3E2730]"
                  >
                    <div className="w-[160px] shrink-0 p-3.5 flex items-center justify-center font-bold text-xs uppercase tracking-wider text-[#6B5A5C] dark:text-[#B09FA3] border-r border-[#E8DDE0] dark:border-[#3E2730] bg-[#FAF7F8] dark:bg-[#1E1418]">
                      Aspects
                    </div>
                    {grid.columns.map((col, colIdx) => {
                      const colColor = CHEAT_SHEET_COLORS[colIdx % CHEAT_SHEET_COLORS.length];
                      return (
                        <div
                          key={col.id}
                          id={`col-header-${col.id}`}
                          data-testid="grid-column-header"
                          className="flex-1 flex flex-col border-r last:border-r-0 border-[#E8DDE0] dark:border-[#3E2730]"
                        >
                          {/* Col Header Band with 6 cycling colours + dark text #1A1A1A */}
                          <div
                            className="p-3 flex flex-col gap-2 select-none"
                            style={{ backgroundColor: colColor, color: '#1A1A1A' }}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                data-testid="column-number-badge"
                                className="w-5 h-5 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center text-xs font-black shrink-0"
                              >
                                {colIdx + 1}
                              </span>
                              <span className="font-extrabold text-sm tracking-wide truncate">
                                {col.heading}
                              </span>
                            </div>

                            {/* Illustration Figure */}
                            {col.figure_id && (
                              <div
                                className="flex flex-col items-center justify-center my-1"
                                title="Illustration"
                              >
                                <Figure
                                  id={col.figure_id}
                                  size={56}
                                  accent="#1A1A1A"
                                  data-testid="column-figure"
                                />
                                <span className="text-[9px] uppercase font-bold text-[#1A1A1A]/70 tracking-wider">
                                  Illustration
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Definition points block below header (max 3 bullets) */}
                          {col.definition_points && col.definition_points.length > 0 && (
                            <div
                              data-testid="column-definition-points"
                              className="p-3 bg-white/80 dark:bg-[#1E1418]/80 border-t border-b border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-1.5 flex-1"
                            >
                              {col.definition_points.map((dp, dpIdx) => (
                                <div
                                  key={dpIdx}
                                  className="flex items-start gap-1.5 text-xs text-[#241B1D] dark:text-[#E8DDE0]"
                                >
                                  <span className="text-[10px] mt-0.5" style={{ color: colColor }}>
                                    ●
                                  </span>
                                  <span className="leading-snug">{renderTextWithLatex(dp)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Rows and Cells */}
                  {grid.rows.map((row) => (
                    <div
                      key={row.id}
                      id={`grid-row-${row.id}`}
                      data-testid="grid-row"
                      className="flex border-b border-[#E8DDE0] dark:border-[#3E2730] last:border-b-0"
                    >
                      {/* Row Label: Soft tinted band with underlined small-caps text */}
                      <div
                        data-testid="grid-row-label"
                        className="w-[160px] shrink-0 p-4 bg-[#FAF7F8] dark:bg-[#201519] border-r border-[#E8DDE0] dark:border-[#3E2730] flex flex-col justify-center"
                      >
                        <span className="uppercase tracking-wider text-xs font-bold underline underline-offset-4 decoration-2 decoration-[#7B3F57] dark:decoration-[#FFB7C5] text-[#241B1D] dark:text-white font-mono leading-relaxed">
                          {row.label}
                        </span>
                      </div>

                      {/* Cells for each column */}
                      {grid.columns.map((col, colIdx) => {
                        const colColor = CHEAT_SHEET_COLORS[colIdx % CHEAT_SHEET_COLORS.length];
                        const cell = grid.cells.find(
                          (c) => c.column_id === col.id && c.row_id === row.id
                        );
                        const hasBullets = cell && cell.bullets && cell.bullets.length > 0;
                        const hasFormulas = cell && cell.formulas && cell.formulas.length > 0;
                        const isEmpty = !cell || (!hasBullets && !hasFormulas);

                        return (
                          <div
                            key={col.id}
                            id={`cell-${col.id}-${row.id}`}
                            data-testid="grid-cell"
                            className="flex-1 p-3.5 border-r last:border-r-0 border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] flex flex-col justify-between gap-3 min-h-[100px]"
                          >
                            {isEmpty ? (
                              <div
                                data-testid="cell-empty-dash"
                                className="flex-1 flex items-center justify-center text-[#8C7A7E] font-bold text-lg select-none"
                              >
                                —
                              </div>
                            ) : (
                              <div className="flex flex-col gap-2.5">
                                {/* Bullets with coloured marker dots */}
                                {hasBullets &&
                                  cell!.bullets.map((b, bIdx) => (
                                    <div
                                      key={bIdx}
                                      data-testid="grid-cell-bullet"
                                      className="flex items-start gap-2 p-1 rounded"
                                    >
                                      <span
                                        className="text-xs font-black mt-0.5 shrink-0"
                                        style={{ color: colColor }}
                                      >
                                        ●
                                      </span>
                                      <span className="text-xs text-[#241B1D] dark:text-[#E8DDE0] leading-snug">
                                        {renderTextWithLatex(b)}
                                      </span>
                                    </div>
                                  ))}

                                {/* Formulas in soft tinted rounded box via ChatFormula */}
                                {hasFormulas &&
                                  cell?.formulas?.map((f, fIdx) => (
                                    <div
                                      key={fIdx}
                                      data-testid="grid-cell-formula"
                                      className="p-2.5 rounded-[10px] bg-[#FAF7F8] dark:bg-[#181014] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-1"
                                    >
                                      <ChatFormula formula={f.latex} />
                                      {f.meaning && (
                                        <span className="text-[11px] font-medium text-[#6B5A5C] dark:text-[#B09FA3] italic leading-tight">
                                          {f.meaning}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                              </div>
                            )}

                            {/* Source chip at bottom of cell */}
                            {!isEmpty && cell && cell.source_lines && cell.source_lines.length > 0 && (
                              <div className="flex justify-end pt-1.5 border-t border-[#F2EAEC] dark:border-[#342228]">
                                <span
                                  data-testid="chip-source-line"
                                  className="px-2 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none"
                                >
                                  {formatSourceRangeCompact(cell.source_lines)}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Bottom Relations Strip running full width */}
                {grid.relations && grid.relations.length > 0 && (
                  <div
                    id="grid-relations-strip"
                    data-testid="grid-relations-strip"
                    className="rounded-[16px] p-4 bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col gap-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5] font-mono">
                        Key Relationships Between Columns
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {grid.relations.map((rel, relIdx) => (
                        <div
                          key={relIdx}
                          data-testid="grid-relation-item"
                          className="p-3 rounded-[10px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#F0E6E8] dark:border-[#342228] flex flex-col justify-between gap-2"
                        >
                          <ChatFormula formula={rel.latex} />
                          <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#F0E6E8] dark:border-[#342228]">
                            <span className="text-[11px] text-[#241B1D] dark:text-[#E8DDE0] font-medium leading-tight">
                              {rel.text}
                            </span>
                            {rel.source_lines && rel.source_lines.length > 0 && (
                              <span
                                data-testid="chip-source-line"
                                className="px-1.5 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[9px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 select-none"
                              >
                                {formatSourceChip(rel.source_lines)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* =============================================================== */}
            {/* CARDS MASONRY LAYOUT (P4-A and Downgraded Fallback)             */}
            {/* =============================================================== */}
            {!isGrid && sections.length > 0 && (
              <div
                id="masonry-cheat-sheet"
                data-testid="masonry-cheat-sheet"
                className={
                  sections.length <= 1
                    ? 'columns-1 w-full space-y-5'
                    : sections.length === 2
                    ? 'columns-1 md:columns-2 gap-5 space-y-5 w-full'
                    : 'columns-1 md:columns-2 lg:columns-3 gap-5 space-y-5 w-full'
                }
              >
                {sections.map((sec, secIdx) => {
                  const isRules = Boolean(sec.is_rules);
                  const color = CHEAT_SHEET_COLORS[secIdx % CHEAT_SHEET_COLORS.length];

                  return (
                    <div
                      key={secIdx}
                      id={`card-section-${secIdx}`}
                      data-testid={isRules ? 'card-quick-rules' : 'card-cheat-section'}
                      className={`break-inside-avoid rounded-[12px] overflow-hidden shadow-sm transition-all ${
                        isRules
                          ? 'border-2 border-dashed border-[#FF9DC0] bg-[#FFF5F8] dark:bg-[#2C1820]'
                          : 'bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730]'
                      }`}
                    >
                      <div
                        id={`header-band-${secIdx}`}
                        data-testid="header-band"
                        className="px-4 py-2.5 font-bold text-xs tracking-wide flex items-center justify-between gap-2 select-none"
                        style={{
                          backgroundColor: isRules ? '#FF9DC0' : color,
                          color: '#1A1A1A',
                        }}
                      >
                        <span className="truncate">{sec.heading}</span>
                        {isRules && (
                          <span className="px-1.5 py-0.5 rounded-[4px] bg-[#1A1A1A]/15 text-[10px] font-extrabold uppercase tracking-wider">
                            Rules
                          </span>
                        )}
                      </div>

                      <div className="p-3.5 flex flex-col gap-2.5">
                        {Array.isArray(sec.points) &&
                          sec.points.map((pt: CheatSheetPoint, ptIdx: number) => {
                            const chipText = formatSourceChip(pt.source_lines || pt.source_line);

                            return (
                              <div
                                key={ptIdx}
                                id={`point-${secIdx}-${ptIdx}`}
                                data-testid="cheat-point-item"
                                className="p-2.5 rounded-[9px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#F0E6E8] dark:border-[#342228] flex flex-col gap-2"
                              >
                                <div className="text-xs text-[#241B1D] dark:text-[#F4E9EA] leading-relaxed">
                                  {renderHighlightedPoint(pt.text, pt.key_terms, isRules ? '#C026D3' : color)}
                                </div>

                                {chipText && (
                                  <div className="flex justify-end pt-1 border-t border-[#F2EAEC] dark:border-[#2C1B22]">
                                    <span
                                      id={`chip-source-${secIdx}-${ptIdx}`}
                                      data-testid="chip-source-line"
                                      className="px-2 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none"
                                    >
                                      {chipText}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                        {/* Optional Table Section */}
                        {Array.isArray(sec.columns) && Array.isArray(sec.rows) && sec.rows.length > 0 && (
                          <div
                            id={`table-section-${secIdx}`}
                            data-testid="table-cheat-section"
                            className="mt-1 rounded-[8px] overflow-x-auto border border-[#E8DDE0] dark:border-[#3E2730]"
                          >
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr
                                  className="font-bold border-b border-[#E8DDE0] dark:border-[#3E2730]"
                                  style={{ backgroundColor: `${color}25` }}
                                >
                                  {sec.columns.map((col, cIdx) => (
                                    <th key={cIdx} className="p-2 text-[#241B1D] dark:text-white font-semibold">
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {sec.rows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className="border-b border-[#F0E6E8] dark:border-[#342228] last:border-b-0 even:bg-[#FAF7F8] dark:even:bg-[#1E1418]"
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td key={cIdx} className="p-2 text-[#241B1D] dark:text-[#E8DDE0]">
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {sec.source_lines && sec.source_lines.length > 0 && (
                              <div className="p-1.5 flex justify-end bg-[#FAF7F8] dark:bg-[#1E1418] border-t border-[#E8DDE0] dark:border-[#3E2730]">
                                <span
                                  data-testid="chip-source-line"
                                  className="px-2 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none"
                                >
                                  {formatSourceChip(sec.source_lines)}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* =============================================================== */}
            {/* ONE REMAINDER BAND (Bottom of Canvas, Full Width, CSS Columns)  */}
            {/* =============================================================== */}
            {remainderLines && remainderLines.length > 0 && (
              <div
                id="card-more-from-notes"
                data-testid="card-more-from-notes"
                className="w-full mt-2 rounded-[14px] overflow-hidden shadow-sm bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col"
              >
                <div
                  id="header-band-more-from-notes"
                  data-testid="header-band"
                  className="px-4 py-2.5 font-bold text-xs tracking-wide flex items-center justify-between gap-2 select-none border-b border-black/10"
                  style={{
                    backgroundColor: CHEAT_SHEET_COLORS[
                      ((isGrid && grid ? grid.columns.length : sections.length) || 0) % CHEAT_SHEET_COLORS.length
                    ],
                    color: '#1A1A1A',
                  }}
                >
                  <span className="truncate font-bold">More from your notes</span>
                  <span className="px-1.5 py-0.5 rounded-[4px] bg-[#1A1A1A]/15 text-[10px] font-extrabold uppercase tracking-wider">
                    {remainderLines.length}
                  </span>
                </div>

                <div
                  id="remainder-columns-container"
                  data-testid="remainder-columns"
                  className="p-4 columns-1 sm:columns-2 lg:columns-4 gap-4 space-y-1.5"
                >
                  {remainderLines.map((rl, rlIdx) => {
                    const lineNumbers = rl.line_numbers && rl.line_numbers.length > 0 ? rl.line_numbers : [rl.line_no];
                    const rangeLabel = rl.range_label || (lineNumbers.length > 1 ? formatSourceRangeCompact(lineNumbers) : `L${rl.line_no}`);
                    return (
                      <div
                        key={rlIdx}
                        id={`remainder-point-${rlIdx}`}
                        data-testid="remainder-line-item"
                        className="break-inside-avoid flex items-start gap-2 py-1 px-2 rounded-[6px]"
                      >
                        <span
                          id={`chip-source-remainder-${rlIdx}`}
                          data-testid="chip-source-line"
                          className="px-1.5 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[9px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 mt-0.5 select-none"
                        >
                          {rangeLabel}
                        </span>
                        <span className="text-xs text-[#241B1D] dark:text-[#F4E9EA] font-normal leading-snug break-words">
                          {rl.text}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </ZoomPanSurface>
      </div>

      {/* ========================================================================= */}
      {/* 2. MOBILE VIEW (390px phone): One Card Per Column (Zero horizontal scroll)*/}
      {/* ========================================================================= */}
      {isGrid && grid && (
        <div
          id="mobile-grid-view"
          data-testid="mobile-grid-view"
          className="flex md:hidden flex-col gap-4 w-full max-w-full overflow-hidden"
        >
          <div className="flex flex-col gap-4 w-full">
            {/* Title Box */}
            <div
              id="mobile-title-box"
              data-testid="mobile-grid-title-box"
              className="p-3.5 rounded-[12px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-between"
            >
              <h2 className="text-sm font-extrabold text-[#241B1D] dark:text-white">
                {grid.title || sheetData.title}
              </h2>
              <span
                data-testid="mobile-grid-accent-pill"
                className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FFF0F4] dark:bg-[#341F28] text-[#7B3F57] dark:text-[#FFB7C5]"
              >
                Comparison
              </span>
            </div>

            {/* One Card Per Column */}
            {grid.columns.map((col, colIdx) => {
              const colColor = CHEAT_SHEET_COLORS[colIdx % CHEAT_SHEET_COLORS.length];
              return (
                <div
                  key={col.id}
                  id={`mobile-col-card-${col.id}`}
                  data-testid="grid-column-card"
                  className="rounded-[12px] overflow-hidden bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col"
                >
                  {/* Header band with number badge and figure */}
                  <div
                    className="p-3 flex items-center justify-between gap-2"
                    style={{ backgroundColor: colColor, color: '#1A1A1A' }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        data-testid="column-number-badge"
                        className="w-5 h-5 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center text-xs font-black shrink-0"
                      >
                        {colIdx + 1}
                      </span>
                      <span className="font-extrabold text-sm tracking-wide">
                        {col.heading}
                      </span>
                    </div>

                    {col.figure_id && (
                      <div className="flex flex-col items-center" title="Illustration">
                        <Figure
                          id={col.figure_id}
                          size={44}
                          accent="#1A1A1A"
                          data-testid="column-figure"
                        />
                      </div>
                    )}
                  </div>

                  {/* Definition points */}
                  {col.definition_points && col.definition_points.length > 0 && (
                    <div
                      data-testid="column-definition-points"
                      className="p-3 bg-[#FAF7F8]/80 dark:bg-[#1E1418]/80 border-b border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-1.5"
                    >
                      {col.definition_points.map((dp, dpIdx) => (
                        <div key={dpIdx} className="flex items-start gap-1.5 text-xs text-[#241B1D] dark:text-[#E8DDE0]">
                          <span className="text-[10px] mt-0.5" style={{ color: colColor }}>
                            ●
                          </span>
                          <span className="leading-snug">{dp}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Each row label with its cell */}
                  <div className="flex flex-col divide-y divide-[#E8DDE0] dark:divide-[#3E2730]">
                    {grid.rows.map((row) => {
                      const cell = grid.cells.find(
                        (c) => c.column_id === col.id && c.row_id === row.id
                      );
                      const hasBullets = cell && cell.bullets && cell.bullets.length > 0;
                      const hasFormulas = cell && cell.formulas && cell.formulas.length > 0;
                      const isEmpty = !cell || (!hasBullets && !hasFormulas);

                      return (
                        <div key={row.id} className="flex flex-col">
                          {/* Row label band */}
                          <div
                            data-testid="grid-row-label"
                            className="px-3 py-1.5 bg-[#FAF7F8] dark:bg-[#201519] text-[11px] font-bold uppercase tracking-wider underline underline-offset-4 decoration-2 decoration-[#7B3F57] dark:decoration-[#FFB7C5] text-[#241B1D] dark:text-white font-mono"
                          >
                            {row.label}
                          </div>

                          {/* Cell content */}
                          <div
                            data-testid="grid-cell"
                            className="p-3 flex flex-col gap-2 bg-white dark:bg-[#25181D]"
                          >
                            {isEmpty ? (
                              <div
                                data-testid="cell-empty-dash"
                                className="text-center text-[#8C7A7E] font-bold text-base py-1"
                              >
                                —
                              </div>
                            ) : (
                              <>
                                {hasBullets &&
                                  cell!.bullets.map((b, bIdx) => (
                                    <div
                                      key={bIdx}
                                      data-testid="grid-cell-bullet"
                                      className="flex items-start gap-2 p-1 rounded"
                                    >
                                      <span className="text-xs font-bold mt-0.5 shrink-0" style={{ color: colColor }}>
                                        ●
                                      </span>
                                      <span className="text-xs text-[#241B1D] dark:text-[#E8DDE0] leading-snug">
                                        {renderTextWithLatex(b)}
                                      </span>
                                    </div>
                                  ))}

                                {hasFormulas &&
                                  cell?.formulas?.map((f, fIdx) => (
                                    <div
                                      key={fIdx}
                                      data-testid="grid-cell-formula"
                                      className="p-2 rounded-[8px] bg-[#FAF7F8] dark:bg-[#181014] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-1"
                                    >
                                      <ChatFormula formula={f.latex} />
                                      {f.meaning && (
                                        <span className="text-[10px] font-medium text-[#6B5A5C] dark:text-[#B09FA3] italic">
                                          {f.meaning}
                                        </span>
                                      )}
                                    </div>
                                  ))}

                                {cell!.source_lines && cell!.source_lines.length > 0 && (
                                  <div className="flex justify-end pt-1">
                                    <span
                                      data-testid="chip-source-line"
                                      className="px-2 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[9px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none"
                                    >
                                      {formatSourceChip(cell!.source_lines)}
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Relations strip sits last */}
            {grid.relations && grid.relations.length > 0 && (
              <div
                id="mobile-relations-strip"
                data-testid="grid-relations-strip"
                className="rounded-[12px] p-3.5 bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col gap-2.5"
              >
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5] font-mono">
                  Key Relationships
                </span>
                <div className="flex flex-col gap-2.5">
                  {grid.relations.map((rel, relIdx) => (
                    <div
                      key={relIdx}
                      data-testid="grid-relation-item"
                      className="p-2.5 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#F0E6E8] dark:border-[#342228] flex flex-col gap-1.5"
                    >
                      <ChatFormula formula={rel.latex} />
                      <div className="flex items-center justify-between gap-1 text-[11px] text-[#241B1D] dark:text-[#E8DDE0]">
                        <span>{rel.text}</span>
                        {rel.source_lines && rel.source_lines.length > 0 && (
                          <span
                            data-testid="chip-source-line"
                            className="px-1.5 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] text-[9px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none"
                          >
                            {formatSourceChip(rel.source_lines)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Remainder card at the end */}
            {remainderLines && remainderLines.length > 0 && (
              <div
                id="mobile-card-more-from-notes"
                data-testid="mobile-card-more-from-notes"
                className="rounded-[12px] overflow-hidden shadow-sm bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730]"
              >
                <div
                  className="px-3.5 py-2 font-bold text-xs flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: CHEAT_SHEET_COLORS[grid.columns.length % CHEAT_SHEET_COLORS.length],
                    color: '#1A1A1A',
                  }}
                >
                  <span className="truncate font-bold">More from your notes</span>
                  <span className="px-1.5 py-0.5 rounded-[4px] bg-[#1A1A1A]/15 text-[10px] font-extrabold uppercase">
                    {remainderLines.length}
                  </span>
                </div>
                <div
                  data-testid="remainder-columns"
                  className="p-3 columns-1 gap-4 space-y-1.5"
                >
                  {remainderLines.map((rl, rlIdx) => {
                    const lineNumbers = rl.line_numbers && rl.line_numbers.length > 0 ? rl.line_numbers : [rl.line_no];
                    const rangeLabel = rl.range_label || (lineNumbers.length > 1 ? formatSourceRangeCompact(lineNumbers) : `L${rl.line_no}`);
                    return (
                      <div
                        key={rlIdx}
                        data-testid="remainder-line-item"
                        className="break-inside-avoid flex items-start gap-2 py-1 px-2 rounded-[6px]"
                      >
                        <span
                          data-testid="chip-source-line"
                          className="px-1.5 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[9px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 mt-0.5 select-none"
                        >
                          {rangeLabel}
                        </span>
                        <span className="text-xs text-[#241B1D] dark:text-[#F4E9EA] font-normal leading-snug break-words">
                          {rl.text}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2b. MOBILE VIEW (390px phone): Cards / Legacy fallback                    */}
      {/* ========================================================================= */}
      {!isGrid && (sections.length > 0 || isLegacyFlat || (remainderLines && remainderLines.length > 0)) && (
        <div
          id="mobile-cards-view"
          data-testid="mobile-cards-view"
          className="flex md:hidden flex-col gap-4 w-full max-w-full overflow-hidden"
        >
          {/* Legacy flat items */}
          {isLegacyFlat && legacyItems.length > 0 && (
            <div className="flex flex-col gap-3">
              {legacyItems.map((item, idx) => (
                <div
                  key={idx}
                  data-testid="cheat-point"
                  className="p-3.5 rounded-[12px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col justify-between gap-2.5"
                >
                  <span className="text-xs text-[#241B1D] dark:text-white leading-relaxed font-medium">
                    {item.text}
                  </span>
                  <div className="flex justify-end pt-1.5 border-t border-[#F2EAEC] dark:border-[#342228]">
                    <span className="px-2 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none">
                      {item.source_line}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Section cards */}
          {!isLegacyFlat && sections.length > 0 && (
            <div className="flex flex-col gap-4">
              {sections.map((sec, secIdx) => {
                const isRules = Boolean(sec.is_rules);
                const color = CHEAT_SHEET_COLORS[secIdx % CHEAT_SHEET_COLORS.length];
                return (
                  <div
                    key={secIdx}
                    data-testid={isRules ? 'card-quick-rules' : 'card-cheat-section'}
                    className={`rounded-[12px] overflow-hidden shadow-sm ${
                      isRules
                        ? 'border-2 border-dashed border-[#FF9DC0] bg-[#FFF5F8] dark:bg-[#2C1820]'
                        : 'bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730]'
                    }`}
                  >
                    <div
                      className="px-3.5 py-2.5 font-bold text-xs tracking-wide flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: isRules ? '#FF9DC0' : color,
                        color: '#1A1A1A',
                      }}
                    >
                      <span className="truncate">{sec.heading}</span>
                      {isRules && (
                        <span className="px-1.5 py-0.5 rounded-[4px] bg-[#1A1A1A]/15 text-[10px] font-extrabold uppercase tracking-wider">
                          Rules
                        </span>
                      )}
                    </div>
                    <div className="p-3 flex flex-col gap-2">
                      {Array.isArray(sec.points) &&
                        sec.points.map((pt: CheatSheetPoint, ptIdx: number) => {
                          const chipText = formatSourceChip(pt.source_lines || pt.source_line);
                          return (
                            <div
                              key={ptIdx}
                              data-testid="cheat-point-item"
                              className="p-2.5 rounded-[9px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#F0E6E8] dark:border-[#342228] flex flex-col gap-1.5"
                            >
                              <div className="text-xs text-[#241B1D] dark:text-[#F4E9EA] leading-relaxed">
                                {renderHighlightedPoint(pt.text, pt.key_terms, isRules ? '#C026D3' : color)}
                              </div>
                              {chipText && (
                                <div className="flex justify-end pt-1">
                                  <span
                                    data-testid="chip-source-line"
                                    className="px-2 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none"
                                  >
                                    {chipText}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Mobile Remainder card for cards/legacy */}
          {remainderLines && remainderLines.length > 0 && (
            <div
              id="mobile-card-more-from-notes"
              data-testid="mobile-card-more-from-notes"
              className="rounded-[12px] overflow-hidden shadow-sm bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col"
            >
              <div
                className="px-3.5 py-2 font-bold text-xs flex items-center justify-between gap-2"
                style={{
                  backgroundColor: CHEAT_SHEET_COLORS[sections.length % CHEAT_SHEET_COLORS.length],
                  color: '#1A1A1A',
                }}
              >
                <span className="truncate font-bold">More from your notes</span>
                <span className="px-1.5 py-0.5 rounded-[4px] bg-[#1A1A1A]/15 text-[10px] font-extrabold uppercase">
                  {remainderLines.length}
                </span>
              </div>
              <div
                data-testid="remainder-columns"
                className="p-3 columns-1 gap-4 space-y-1.5"
              >
                {remainderLines.map((rl, rlIdx) => {
                  const lineNumbers = rl.line_numbers && rl.line_numbers.length > 0 ? rl.line_numbers : [rl.line_no];
                  const rangeLabel = rl.range_label || (lineNumbers.length > 1 ? formatSourceRangeCompact(lineNumbers) : `L${rl.line_no}`);
                  return (
                    <div
                      key={rlIdx}
                      data-testid="remainder-line-item"
                      className="break-inside-avoid flex items-start gap-2 py-1 px-2 rounded-[6px]"
                    >
                      <span
                        data-testid="chip-source-line"
                        className="px-1.5 py-0.5 rounded-[999px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[9px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 mt-0.5 select-none"
                      >
                        {rangeLabel}
                      </span>
                      <span className="text-xs text-[#241B1D] dark:text-[#F4E9EA] font-normal leading-snug break-words">
                        {rl.text}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

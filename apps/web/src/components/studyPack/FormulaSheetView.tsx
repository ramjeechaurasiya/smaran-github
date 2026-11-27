import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  FormulaSheetData,
  FormulaItem,
  FormulaVariable,
  ScopeLine,
  formatSourceChip,
  parseSourceLines,
  isFigureId,
} from '@smaran/shared';
import { ZoomPanSurface, ZoomPanSurfaceRef } from './ZoomPanSurface';
import { ChatFormula, InlineSymbol, renderTextWithLatex } from '../ui/FormulaBlock';
import { Figure } from '../figures';
import {
  AlertCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  FileText,
  Loader2,
  X,
  Sigma,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { PDFDocument } from 'pdf-lib';

export interface FormulaSheetViewProps {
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
export const FORMULA_SHEET_COLORS = [
  '#6DB8FF', // Soft Sky Blue
  '#A8E08A', // Sage Lime
  '#FFC66B', // Soft Amber
  '#B79CFF', // Lavender Purple
  '#FF9DC0', // Pastel Rose
  '#5FD6C8', // Bright Teal
];

export const FormulaSheetView: React.FC<FormulaSheetViewProps> = ({
  data,
  status,
  partialMessage,
  scopeLines = [],
  onRetry,
  onRetryFailedParts,
  packId: _packId,
  runId: _runId,
}) => {
  // Check for legacy flat items array
  const isLegacyFlat =
    Array.isArray(data) ||
    (data && typeof data === 'object' && Array.isArray((data as any).items) && !('groups' in data));

  const legacyItems: any[] = useMemo(() => {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object' && Array.isArray((data as any).items)) return (data as any).items;
    return [];
  }, [data]);

  // Normalized FormulaSheetData
  const sheetData: FormulaSheetData = useMemo(() => {
    if (isLegacyFlat) {
      return {
        title: 'Formula Sheet',
        groups: [],
        uncovered_lines: [],
      };
    }
    if (data && typeof data === 'object' && Array.isArray(data.groups)) {
      return data as FormulaSheetData;
    }
    return {
      title: 'Formula Sheet',
      groups: [],
      uncovered_lines: [],
    };
  }, [data, isLegacyFlat]);

  const groups = sheetData.groups || [];

  // Top Bar & Coverage states
  const [showUncovered, setShowUncovered] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportType, setExportType] = useState<'image' | 'pdf' | null>(null);

  // Selected item / popover state for note line inspection
  const [selectedFormula, setSelectedFormula] = useState<{
    latex: string;
    name: string;
    source_line?: string;
    source_lines?: number[];
    note_id?: string | null;
    note_label?: string | null;
    line_in_note?: number | null;
  } | null>(null);

  // Surface ref for fit control
  const surfaceRef = useRef<ZoomPanSurfaceRef>(null);
  const sheetContentRef = useRef<HTMLDivElement>(null);

  // Re-fit surface on mount or data change
  useEffect(() => {
    const timer = setTimeout(() => {
      surfaceRef.current?.fitToScreen();
    }, 150);
    return () => clearTimeout(timer);
  }, [groups.length, isLegacyFlat]);

  // Calculate formula line coverage
  const remainderLines = sheetData.remainder_lines;
  const hasRemainderField = Array.isArray(remainderLines);
  const remainderCount = remainderLines?.length || 0;

  const coverageStats = useMemo(() => {
    const totalFormulaLines = sheetData.formula_lines_total ?? 0;
    const coveredFormulaLines = sheetData.formula_lines_covered ?? 0;
    const ratio = totalFormulaLines > 0 ? (coveredFormulaLines / totalFormulaLines) * 100 : 100;
    return {
      total: totalFormulaLines,
      covered: coveredFormulaLines,
      percent: Math.round(ratio),
      uncovered: sheetData.uncovered_lines || [],
    };
  }, [sheetData]);

  const shownCount = hasRemainderField ? coverageStats.covered + remainderCount : coverageStats.covered;

  // Map for note lines lookup
  const lineTextMap = useMemo(() => {
    const m = new Map<number, ScopeLine>();
    for (const l of scopeLines) {
      const num = (l as any).n ?? (l as any).line_no ?? (l as any).line_number ?? 1;
      m.set(num, l);
    }
    return m;
  }, [scopeLines]);

  // Export as Image (PNG)
  const handleExportImage = useCallback(async () => {
    if (!sheetContentRef.current || isExporting) return;
    setIsExporting(true);
    setExportType('image');

    try {
      await new Promise((r) => setTimeout(r, 60));
      const isDark = document.documentElement.classList.contains('dark');
      const dataUrl = await toPng(sheetContentRef.current, {
        pixelRatio: 2,
        skipFonts: true,
        backgroundColor: isDark ? '#1E1418' : '#FAF7F8',
        style: {
          transform: 'none',
          transformOrigin: 'top left',
          margin: '0',
          padding: '24px',
          width: '1500px',
        },
      });

      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${sheetData.title || 'formula_sheet'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error('[FormulaSheet] Image export failed:', err);
    } finally {
      setIsExporting(false);
      setExportType(null);
    }
  }, [isExporting, sheetData.title]);

  // Export as PDF
  const handleExportPdf = useCallback(async () => {
    if (!sheetContentRef.current || isExporting) return;
    setIsExporting(true);
    setExportType('pdf');

    try {
      await new Promise((r) => setTimeout(r, 60));
      const isDark = document.documentElement.classList.contains('dark');
      const dataUrl = await toPng(sheetContentRef.current, {
        pixelRatio: 2,
        skipFonts: true,
        backgroundColor: isDark ? '#1E1418' : '#FAF7F8',
        style: {
          transform: 'none',
          transformOrigin: 'top left',
          margin: '0',
          padding: '24px',
          width: '1500px',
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
      a.download = `${sheetData.title || 'formula_sheet'}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[FormulaSheet] PDF export failed:', err);
    } finally {
      setIsExporting(false);
      setExportType(null);
    }
  }, [isExporting, sheetData.title]);

  // Handle source chip click
  const handleSourceChipClick = (formula: FormulaItem) => {
    setSelectedFormula({
      latex: formula.latex,
      name: formula.name,
      source_line: formula.source_line,
      source_lines: formula.source_lines,
      note_id: formula.note_id,
      note_label: formula.note_label,
      line_in_note: formula.line_in_note,
    });
  };

  // State 1: Failed state
  if (status === 'failed') {
    return (
      <div
        id="state-formula-sheet-failed"
        data-testid="state-formula-sheet-failed"
        className="p-6 rounded-[14px] bg-[#FFF5F6] dark:bg-[#2B171D] border border-[#FFCCD5] dark:border-[#521C28] flex flex-col items-center justify-center gap-3 text-center my-4"
      >
        <AlertCircle className="w-8 h-8 text-[#D93856]" />
        <h4 className="text-base font-bold text-[#241B1D] dark:text-white">
          Could not generate formula sheet
        </h4>
        <p className="text-xs text-[#6B5A5C] dark:text-[#C4B5B8] max-w-md">
          {partialMessage || 'We were unable to generate the formula sheet from these notes. Check that your notes contain mathematical or scientific equations, then try again.'}
        </p>
        {onRetry && (
          <button
            onClick={onRetry}
            data-testid="btn-retry-formula-sheet"
            className="mt-2 px-4 py-2 rounded-[8px] bg-[#7B3F57] hover:bg-[#683448] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm min-h-[44px] min-w-[44px]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        )}
      </div>
    );
  }

  // State 2: No formulas found state (Honesty of Content)
  if (status === 'NO_FORMULAS' || (!isLegacyFlat && groups.length === 0 && (sheetData.empty_reason || scopeLines.length > 0))) {
    return (
      <div
        id="state-no-formulas"
        data-testid="state-no-formulas"
        className="p-8 rounded-[14px] bg-white dark:bg-[#24181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center gap-3 text-center my-4 shadow-sm"
      >
        <div className="w-12 h-12 rounded-full bg-[#FAF7F8] dark:bg-[#2E1F24] border border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5]">
          <Sigma className="w-6 h-6" />
        </div>
        <h4 className="text-base font-bold text-[#241B1D] dark:text-white">
          No formulas found in your notes.
        </h4>
        <p className="text-xs text-[#6B5A5C] dark:text-[#C4B5B8] max-w-md leading-relaxed">
          The selected notes do not contain any mathematical formulas, equations, or scientific laws. Add formula lines to your notes or switch to another study pack module.
        </p>
      </div>
    );
  }

  // State 3: Empty notes scope
  if (scopeLines.length === 0 && groups.length === 0 && legacyItems.length === 0) {
    return (
      <div
        id="state-empty-scope"
        data-testid="state-empty-scope"
        className="p-8 rounded-[14px] bg-white dark:bg-[#24181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center gap-3 text-center my-4 shadow-sm"
      >
        <p className="text-xs text-[#6B5A5C] dark:text-[#C4B5B8]">
          Add notes to generate study pack formula sheet.
        </p>
      </div>
    );
  }

  return (
    <div
      id="formula-sheet-container"
      data-testid="formula-sheet-container"
      className="flex flex-col gap-3 w-full"
    >
      {/* 1. Partial State Warning Banner */}
      {status === 'partial' && (
        <div
          id="banner-partial-state"
          data-testid="banner-partial-state"
          className="p-3 rounded-[10px] bg-[#FFF8EB] dark:bg-[#2E2416] border border-[#FFE0A3] dark:border-[#523B19] flex items-center justify-between gap-3 text-xs text-[#7A5400] dark:text-[#FFD885]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {partialMessage || 'Partial formula sheet generated. Some formulas could not be completed.'}
            </span>
          </div>
          {onRetryFailedParts && (
            <button
              onClick={onRetryFailedParts}
              data-testid="btn-retry-failed-parts"
              className="px-3 py-1 rounded-[6px] bg-[#D98200] hover:bg-[#B36B00] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors min-h-[44px] min-w-[44px]"
            >
              <RefreshCw className="w-3 h-3" />
              Retry failed parts
            </button>
          )}
        </div>
      )}

      {/* 2. Top Bar with Formula Coverage & Client-Side Export Actions */}
      <div
        id="formula-sheet-top-bar"
        data-testid="formula-sheet-top-bar"
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-white dark:bg-[#24181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm"
      >
        {/* Coverage indicator */}
        <div className="flex items-center gap-2">
          <span
            data-testid="formula-sheet-coverage-text"
            className="text-xs font-semibold text-[#241B1D] dark:text-white"
          >
            {hasRemainderField
              ? `Shown ${shownCount} of ${coverageStats.total} formula lines · Organised by AI: ${coverageStats.covered} of ${coverageStats.total}`
              : coverageStats.total > 0
              ? `Covers ${coverageStats.covered} of ${coverageStats.total} formula lines`
              : `${groups.length} formula group${groups.length === 1 ? '' : 's'}`}
          </span>

          {coverageStats.uncovered.length > 0 && (
            <button
              onClick={() => setShowUncovered(!showUncovered)}
              data-testid="btn-toggle-not-covered"
              className="px-2 py-0.5 rounded-[4px] bg-[#F2EAEC] dark:bg-[#342228] text-[11px] font-medium text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#E8DDE0] dark:hover:bg-[#452D35] inline-flex items-center justify-center gap-1 transition-colors min-h-[44px] min-w-[44px]"
            >
              <span>Not covered ({coverageStats.uncovered.length})</span>
              {showUncovered ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
        </div>

        {/* Client-side Export Buttons (PNG & PDF) */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleExportImage}
            disabled={isExporting}
            data-testid="btn-export-image"
            className="px-2.5 py-1 rounded-[6px] bg-white dark:bg-[#2E1F24] border border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#FAF7F8] dark:hover:bg-[#3A272E] text-xs font-medium text-[#241B1D] dark:text-white inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 min-h-[44px] min-w-[44px]"
            title="Save as image (PNG)"
          >
            {isExporting && exportType === 'image' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            )}
            <span>Save as image</span>
          </button>

          <button
            onClick={handleExportPdf}
            disabled={isExporting}
            data-testid="btn-export-pdf"
            className="px-2.5 py-1 rounded-[6px] bg-white dark:bg-[#2E1F24] border border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#FAF7F8] dark:hover:bg-[#3A272E] text-xs font-medium text-[#241B1D] dark:text-white inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 min-h-[44px] min-w-[44px]"
            title="Save as PDF document"
          >
            {isExporting && exportType === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            )}
            <span>Save as PDF</span>
          </button>
        </div>
      </div>

      {/* 3. Collapsible Drawer of Uncovered Formula Lines */}
      {showUncovered && coverageStats.uncovered.length > 0 && (
        <div
          id="drawer-uncovered-lines"
          data-testid="drawer-uncovered-lines"
          className="p-3 rounded-[10px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-1.5 max-h-48 overflow-y-auto"
        >
          <span className="text-[11px] font-bold text-[#6B5A5C] dark:text-[#B09FA3] uppercase tracking-wider">
            Uncovered Formula Lines ({coverageStats.uncovered.length}) — these lines are shown in the last card:
          </span>
          {coverageStats.uncovered.map((item: any, idx: number) => (
            <div
              key={idx}
              className="text-xs text-[#241B1D] dark:text-[#F3EDEE] font-mono flex items-start gap-2 py-0.5"
            >
              <span className="px-1.5 py-0.2 rounded bg-[#E8DDE0] dark:bg-[#3E2730] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] shrink-0">
                L{item.line_number}
              </span>
              <span className="truncate">{item.snippet || item.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* 4. ZoomPanSurface Container */}
      <ZoomPanSurface
        ref={surfaceRef}
        contentWidth={1500}
        contentHeight={750}
        fitMode="width"
        initialAlignTop={true}
        className="min-h-[580px] h-[650px] w-full rounded-[16px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] overflow-hidden"
      >
        <div
          ref={sheetContentRef}
          id="sheet-content-canvas"
          data-testid="sheet-content-canvas"
          className="p-6 w-[1500px] min-h-[500px] flex flex-col gap-6 bg-[#FAF7F8] dark:bg-[#1E1418]"
        >
          {/* Legacy View Fallback */}
          {isLegacyFlat && legacyItems.length > 0 ? (
            <div className="flex flex-col gap-3">
              <span className="text-xs font-semibold text-[#6B5A5C] dark:text-[#B09FA3]">
                Formula List (Legacy View)
              </span>
              <div className="columns-1 md:columns-2 gap-4">
                {legacyItems.map((item: any, idx: number) => (
                  <div
                    key={idx}
                    className="break-inside-avoid mb-4 p-4 rounded-[12px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col gap-2"
                  >
                    <ChatFormula formula={item.formula_text} />
                    {item.meaning && (
                      <span className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                        {item.meaning}
                      </span>
                    )}
                    {item.source_line && (
                      <span className="text-[10px] font-mono text-[#7B3F57] dark:text-[#FFB7C5]">
                        {item.source_line}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Modern Redesigned Poster Layout: 4 columns on desktop, 2 on tablet, 1 on phone */
            <div className="flex flex-col gap-6 w-full">
              <div className="columns-1 sm:columns-2 lg:columns-4 gap-4">
                {groups.map((group, groupIdx: number) => {
                  const headerColor = FORMULA_SHEET_COLORS[groupIdx % FORMULA_SHEET_COLORS.length];

                  return (
                    <div
                      key={groupIdx}
                      id={`formula-group-${groupIdx}`}
                      data-testid="formula-group-card"
                      className="break-inside-avoid mb-4 rounded-[12px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm overflow-hidden flex flex-col"
                    >
                      {/* Header Band with Curated Cycling Colour, Numbered Badge, and Figure */}
                      <div
                        data-testid="formula-header-band"
                        className="px-3.5 py-2 font-bold text-sm tracking-wide border-b border-black/10 select-none flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: headerColor,
                          color: '#1A1A1A',
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            data-testid="section-number-badge"
                            className="w-5 h-5 rounded-full bg-[#1A1A1A] text-white text-[10px] font-extrabold flex items-center justify-center shrink-0"
                          >
                            {groupIdx + 1}
                          </span>
                          <h3 className="truncate font-bold text-sm text-[#1A1A1A]">{group.heading}</h3>
                        </div>
                        {group.figure_id && isFigureId(group.figure_id) && (
                          <div data-testid="section-figure" className="shrink-0 flex items-center">
                            <Figure id={group.figure_id} size={36} accent="#1A1A1A" />
                          </div>
                        )}
                      </div>

                      {/* Group Formulas Body */}
                      <div className="p-3.5 flex flex-col gap-3">
                        {group.formulas.map((formula: FormulaItem, formulaIdx: number) => (
                          <div
                            key={formulaIdx}
                            id={`formula-item-${groupIdx}-${formulaIdx}`}
                            data-testid="formula-item"
                            className="flex flex-col gap-1.5 pb-2.5 border-b border-[#F2EAEC] dark:border-[#342228] last:border-b-0 last:pb-0"
                          >
                            {/* Formula Name & Source Chip */}
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#241B1D] dark:text-white truncate">
                                {formula.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleSourceChipClick(formula)}
                                data-testid="btn-source-chip"
                                className="px-1.5 py-0.5 rounded-[4px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] text-[10px] font-mono font-medium text-[#7B3F57] dark:text-[#FFB7C5] hover:border-[#7B3F57] dark:hover:border-[#FFB7C5] transition-colors shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                              >
                                {formula.source_line || formatSourceChip(formula.source_lines)}
                              </button>
                            </div>

                            {/* Typeset Formula via ChatFormula (KaTeX) */}
                            <div
                              data-testid="formula-box-container"
                              className="py-1 px-2 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#F2EAEC] dark:border-[#342228] flex items-center justify-center text-center overflow-hidden [scrollbar-width:none] min-h-[40px] max-w-full"
                            >
                              <ChatFormula formula={formula.latex} />
                            </div>

                            {/* Formula Meaning */}
                            {formula.meaning && (
                              <p className="text-xs text-[#241B1D] dark:text-[#F3EDEE] leading-snug">
                                {renderTextWithLatex(formula.meaning)}
                              </p>
                            )}

                            {/* Inline Variables: "where x = distance (m), t = time (s)" */}
                            {formula.variables && formula.variables.length > 0 && (
                              <div
                                data-testid="formula-variables-inline"
                                className="text-[11px] text-[#4A3B3E] dark:text-[#D1C3C6] leading-snug pt-0.5"
                              >
                                <span className="font-semibold text-[#7B3F57] dark:text-[#FFB7C5] italic">where </span>
                                {formula.variables.map((v: FormulaVariable, vIdx: number) => (
                                  <React.Fragment key={vIdx}>
                                    <span className="font-mono inline-flex items-center gap-0.5">
                                      <strong className="font-bold text-[#241B1D] dark:text-white">
                                        <InlineSymbol symbol={v.symbol} />
                                      </strong>
                                      <span>{' = '}{renderTextWithLatex(v.meaning)}{v.unit ? ` (${v.unit})` : ''}</span>
                                    </span>
                                    {vIdx < formula.variables.length - 1 ? ', ' : ''}
                                  </React.Fragment>
                                ))}
                              </div>
                            )}

                            {/* Short "Use when: ..." in italic muted text */}
                            {formula.when_to_use && (
                              <div className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3] italic pt-0.5">
                                <span className="font-semibold not-italic text-[#7B3F57] dark:text-[#FFB7C5]">Use when: </span>
                                {renderTextWithLatex(formula.when_to_use)}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Last Section: More from your notes - Full-Width Band Below */}
              {remainderLines && remainderLines.length > 0 && (
                <div
                  id="card-more-from-notes"
                  data-testid="card-more-from-notes"
                  className="w-full rounded-[14px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm overflow-hidden flex flex-col"
                >
                  <div
                    id="header-band-more-from-notes"
                    data-testid="header-band"
                    className="px-4 py-2.5 font-bold text-xs tracking-wide border-b border-black/10 select-none flex items-center justify-between"
                    style={{
                      backgroundColor: FORMULA_SHEET_COLORS[groups.length % FORMULA_SHEET_COLORS.length],
                      color: '#1A1A1A',
                    }}
                  >
                    <h3 className="truncate font-bold text-xs">More from your notes</h3>
                    <span className="px-1.5 py-0.5 rounded-[4px] bg-[#1A1A1A]/15 text-[10px] font-extrabold uppercase tracking-wider">
                      {remainderLines.length}
                    </span>
                  </div>

                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-2">
                    {remainderLines.map((rl, rlIdx) => (
                      <div
                        key={rlIdx}
                        id={`remainder-formula-${rlIdx}`}
                        data-testid="remainder-line-item"
                        onClick={() =>
                          setSelectedFormula({
                            latex: '',
                            name: `Note Line ${rl.line_no}`,
                            source_line: `L${rl.line_no}`,
                            source_lines: [rl.line_no],
                          })
                        }
                        className="flex items-start gap-2 py-1 px-1.5 rounded-[6px] hover:bg-[#FAF7F8] dark:hover:bg-[#1E1418] cursor-pointer transition-colors group"
                      >
                        <span
                          id={`chip-source-remainder-${rlIdx}`}
                          data-testid="chip-source-line"
                          className="px-1.5 py-0.5 rounded-[4px] bg-[#FFF0F4] dark:bg-[#341F28] text-[9px] font-mono font-bold text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 mt-0.5"
                        >
                          L{rl.line_no}
                        </span>
                        <span className="text-xs text-[#241B1D] dark:text-[#F4E9EA] font-normal leading-snug break-words">
                          {rl.text}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </ZoomPanSurface>

      {/* 5. Source Lines Popover / Modal */}
      {selectedFormula && (
        <div
          id="popover-source-lines"
          data-testid="popover-source-lines"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={() => setSelectedFormula(null)}
        >
          <div
            className="w-full max-w-md p-5 rounded-[14px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#F2EAEC] dark:border-[#342228] pb-2">
              <span className="text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] truncate">
                {selectedFormula.name}
              </span>
              <button
                type="button"
                onClick={() => setSelectedFormula(null)}
                data-testid="btn-close-source-popover"
                className="p-1 rounded hover:bg-[#F2EAEC] dark:hover:bg-[#342228] text-[#6B5A5C] dark:text-[#B09FA3] min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formula typeset preview */}
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#B09FA3]">
                Formula:
              </span>
              <div className="py-1 px-2 rounded-[6px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-center">
                <ChatFormula formula={selectedFormula.latex} />
              </div>
            </div>

            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
              <span className="text-[11px] font-bold text-[#6B5A5C] dark:text-[#B09FA3]">
                Source Notes Lines:
              </span>
              {parseSourceLines(
                selectedFormula.source_lines || selectedFormula.source_line || ''
              ).map((lineNum) => {
                const lineObj = lineTextMap.get(lineNum);
                const noteName = lineObj?.note_label || selectedFormula.note_label || 'Notes';
                const lineText = lineObj?.text || `Line ${lineNum}`;

                return (
                  <div
                    key={lineNum}
                    className="p-2.5 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#F2EAEC] dark:border-[#342228] flex flex-col gap-1 text-xs"
                  >
                    <span className="text-[10px] font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
                      {noteName} · Line {lineNum}
                    </span>
                    <p
                      data-testid="source-note-line-text"
                      className="text-[#241B1D] dark:text-white font-mono text-[11px] leading-relaxed whitespace-pre-wrap select-text m-0"
                    >
                      {lineText}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  FlashcardItem,
  FlashcardData,
  ScopeLine,
  formatSourceRangeCompact,
  isFigureId,
} from '@smaran/shared';
import { Figure } from '../figures';
import { ChatFormula } from '../ui/FormulaBlock';
import { ChevronLeft, ChevronRight, LayoutGrid, Layers, RefreshCw } from 'lucide-react';

export interface FlashcardsViewProps {
  data: FlashcardData | FlashcardItem[] | any;
  status?: string;
  partialMessage?: string;
  scopeLines?: ScopeLine[];
  packId?: string;
  runId?: string;
  onRetry?: () => void;
  onRetryFailedParts?: () => void;
}

export const FLASHCARD_BAND_COLORS = [
  '#6DB8FF',
  '#A8E08A',
  '#FFC66B',
  '#B79CFF',
  '#FF9DC0',
  '#5FD6C8',
];

export const FlashcardsView: React.FC<FlashcardsViewProps> = ({
  data,
  status,
  partialMessage,
  scopeLines = [],
  packId,
  onRetry,
  onRetryFailedParts,
}) => {
  // Normalize incoming data (supports both new FlashcardData and old array of items)
  const { allCards, meaningfulTotal, meaningfulCovered, isLongNote, longNoteMessage } = useMemo(() => {
    if (!data) {
      return {
        allCards: [],
        meaningfulTotal: 0,
        meaningfulCovered: 0,
        isLongNote: false,
        longNoteMessage: '',
      };
    }

    if (Array.isArray(data)) {
      // Old saved flashcards set
      const cards: FlashcardItem[] = data.map((item: any) => ({
        type: item.type || 'concept',
        front: item.front || '',
        back: item.back || '',
        explanation: item.explanation,
        formula: item.formula,
        figure_id: item.figure_id,
        source_units: item.source_units,
        source_lines: item.source_lines || (item.source_line ? [item.source_line] : []),
        source_line: item.source_line,
        is_remainder: item.is_remainder || false,
        tag: item.tag,
      }));
      return {
        allCards: cards,
        meaningfulTotal: scopeLines.length || cards.length,
        meaningfulCovered: cards.length,
        isLongNote: false,
        longNoteMessage: '',
      };
    }

    const aiCards: FlashcardItem[] = Array.isArray(data.cards) ? data.cards : [];
    const remainderCards: FlashcardItem[] = Array.isArray(data.remainder_cards) ? data.remainder_cards : [];
    const combined = [...aiCards, ...remainderCards];

    const total = data.meaningful_total ?? scopeLines.length ?? combined.length;
    const covered = data.meaningful_covered ?? aiCards.length;

    return {
      allCards: combined,
      meaningfulTotal: total,
      meaningfulCovered: covered,
      isLongNote: !!data.is_long_note,
      longNoteMessage: data.long_note_message || 'This is a long note. The first part became flashcards; the rest is under From your notes.',
    };
  }, [data, scopeLines]);

  const [mode, setMode] = useState<'deck' | 'grid'>('deck');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flippedMap, setFlippedMap] = useState<Record<number, boolean>>({});
  const [, setRatedMap] = useState<Record<number, string>>({});
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Check prefers-reduced-motion media query
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(media.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  const totalCards = allCards.length;
  const currentCard = allCards[currentIndex] || allCards[0];
  const isCurrentFlipped = !!flippedMap[currentIndex];

  const toggleFlip = useCallback((idx: number) => {
    setFlippedMap((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }, []);

  const handleNext = useCallback(() => {
    if (currentIndex < totalCards - 1) {
      setCurrentIndex((prev) => prev + 1);
    }
  }, [currentIndex, totalCards]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  }, [currentIndex]);

  const handleRate = useCallback((idx: number, rating: string) => {
    setRatedMap((prev) => ({ ...prev, [idx]: rating }));
    if (packId) {
      const card = allCards[idx];
      fetch(`/api/study-packs/${packId}/flashcards/${idx}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ rating, card }),
      }).catch((err) => console.warn('[Flashcards] Review record failed:', err));
    }
    // Automatically advance on rating if not last card
    if (idx < totalCards - 1) {
      setCurrentIndex(idx + 1);
    }
  }, [packId, allCards, totalCards]);

  // Keyboard navigation for Deck mode
  useEffect(() => {
    if (mode !== 'deck' || totalCards === 0) return;

    function handleKeyDown(e: KeyboardEvent) {
      // Don't intercept if typing in an input or textarea
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        toggleFlip(currentIndex);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, currentIndex, totalCards, toggleFlip, handleNext, handlePrev]);

  // Touch swipe handling for Deck mode
  const touchStartXRef = useRef<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (deltaX < -50) {
      handleNext();
    } else if (deltaX > 50) {
      handlePrev();
    }
  };

  if (totalCards === 0) {
    return (
      <div className="p-8 text-center text-sm text-[#6B5A5C] dark:text-[#B09FA3]">
        {partialMessage || 'Nothing could be made from these notes. Check that the notes have enough text, then retry.'}
        {onRetry && (
          <div className="mt-4">
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 min-h-[44px] rounded-[8px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] transition-colors"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    );
  }

  // Format source chip string (static, e.g. "L168-171" or "L14")
  function formatChip(card: FlashcardItem): string {
    if (card.source_lines && card.source_lines.length > 0) {
      return formatSourceRangeCompact(card.source_lines);
    }
    if (card.source_line) {
      return `L${card.source_line}`;
    }
    if (card.source_units && card.source_units.length > 0) {
      return card.source_units.join(', ');
    }
    return '';
  }

  return (
    <div className="flex flex-col gap-4 w-full select-none" data-testid="flashcards-container">
      {/* Top Banner & Long-Note Message */}
      {isLongNote && (
        <div
          id="banner-long-note"
          data-testid="banner-long-note"
          className="p-3 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-xs text-[#7B3F57] dark:text-[#FFB7C5] font-medium"
        >
          {longNoteMessage}
        </div>
      )}

      {/* Partial failure notice if any chunk failed */}
      {status === 'partial' && onRetryFailedParts && (
        <div className="p-3 rounded-[10px] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs text-amber-800 dark:text-amber-200">
          <span>{partialMessage || 'Made partial flashcards from some notes. Check the failed parts, then retry.'}</span>
          <button
            type="button"
            onClick={onRetryFailedParts}
            className="flex items-center gap-1.5 px-3 py-1 min-h-[44px] rounded-[6px] bg-amber-600 hover:bg-amber-700 text-white font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry failed parts</span>
          </button>
        </div>
      )}

      {/* Top Bar: Controls & Coverage */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#E8DDE0] dark:border-[#3E2730]">
        {/* Coverage Line: Shown X of Y · Organised by AI: A of Y */}
        <div
          id="text-flashcards-coverage"
          data-testid="flashcards-coverage"
          className="text-xs font-semibold text-[#241B1D] dark:text-[#E8DDE0]"
        >
          Shown {meaningfulTotal} of {meaningfulTotal} lines · Organised by AI: {meaningfulCovered} of {meaningfulTotal}
        </div>

        {/* Mode Toggle Buttons: Deck vs Grid */}
        <div className="flex items-center gap-1.5 bg-[#FAF5F6] dark:bg-[#201519] p-1 rounded-[10px] border border-[#E8DDE0] dark:border-[#3E2730]">
          <button
            type="button"
            id="btn-mode-deck"
            data-testid="btn-mode-deck"
            onClick={() => setMode('deck')}
            className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[44px] rounded-[8px] text-xs font-bold transition-all cursor-pointer ${
              mode === 'deck'
                ? 'bg-[#7B3F57] text-white shadow-sm'
                : 'text-[#6B5A5C] dark:text-[#B09FA3] hover:text-[#241B1D] dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Deck</span>
          </button>
          <button
            type="button"
            id="btn-mode-grid"
            data-testid="btn-mode-grid"
            onClick={() => setMode('grid')}
            className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[44px] rounded-[8px] text-xs font-bold transition-all cursor-pointer ${
              mode === 'grid'
                ? 'bg-[#7B3F57] text-white shadow-sm'
                : 'text-[#6B5A5C] dark:text-[#B09FA3] hover:text-[#241B1D] dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* ===================== DECK MODE ===================== */}
      {mode === 'deck' && (
        <div className="flex flex-col items-center gap-4 w-full py-2">
          {/* Deck Progress Counter */}
          <div
            id="text-deck-progress"
            data-testid="deck-progress"
            className="text-xs font-bold text-[#6B5A5C] dark:text-[#B09FA3]"
          >
            {currentIndex + 1} / {totalCards}
          </div>

          {/* 3D Flip Card Container */}
          <div
            className="w-full max-w-[560px] h-[340px] cursor-pointer [perspective:1000px]"
            onClick={() => toggleFlip(currentIndex)}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div
              id={`flashcard-${currentIndex}`}
              data-testid="flashcard"
              className={`relative w-full h-full rounded-[16px] shadow-md border border-[#E8DDE0] dark:border-[#3E2730] ${
                prefersReducedMotion
                  ? 'transition-none'
                  : 'transition-transform duration-[450ms] [transform-style:preserve-3d]'
              } ${!prefersReducedMotion && isCurrentFlipped ? '[transform:rotateY(180deg)]' : ''}`}
            >
              {/* FRONT FACE */}
              <div
                className={`absolute inset-0 w-full h-full rounded-[16px] bg-white dark:bg-[#25181D] overflow-hidden flex flex-col justify-between ${
                  prefersReducedMotion
                    ? isCurrentFlipped
                      ? 'opacity-0 pointer-events-none transition-opacity duration-200'
                      : 'opacity-100 pointer-events-auto transition-opacity duration-200'
                    : '[backface-visibility:hidden]'
                }`}
              >
                {/* Cycling Colored Band */}
                <div
                  className="px-4 py-2.5 flex items-center justify-between font-bold"
                  style={{
                    backgroundColor: FLASHCARD_BAND_COLORS[currentIndex % 6],
                    color: '#1A1A1A',
                  }}
                  data-testid="card-band"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center text-[11px] font-bold">
                      {currentIndex + 1}
                    </span>
                    {currentCard.is_remainder ? (
                      <span className="px-2 py-0.5 rounded-[4px] text-[10px] uppercase font-bold border border-dashed border-[#E880A6] bg-white/70 text-[#9C2750]">
                        From your notes
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-[4px] text-[10px] uppercase tracking-wider bg-white/70 text-[#1A1A1A] font-bold">
                        {currentCard.type || 'Concept'}
                      </span>
                    )}
                  </div>

                  {/* Optional Small Figure */}
                  {currentCard.figure_id && isFigureId(currentCard.figure_id) && (
                    <div className="shrink-0 flex items-center" data-testid="card-figure">
                      <Figure
                        id={currentCard.figure_id}
                        size={32}
                        accent="#1A1A1A"
                        aria-label={`Illustration: ${currentCard.figure_id}`}
                      />
                    </div>
                  )}
                </div>

                {/* Front Content (Prompt / Question) */}
                <div className="flex-1 flex items-center justify-center p-6 text-center overflow-y-auto">
                  <p className="text-base sm:text-lg font-semibold text-[#241B1D] dark:text-white leading-relaxed">
                    {currentCard.front}
                  </p>
                </div>

                {/* Front Bottom Hint */}
                <div className="px-4 py-2.5 flex items-center justify-between border-t border-[#F2EAEC] dark:border-[#342228] text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                  <span>Click card to flip · Space or Enter</span>
                  <span className="font-mono text-[10px]">{formatChip(currentCard)}</span>
                </div>
              </div>

              {/* BACK FACE */}
              <div
                className={`absolute inset-0 w-full h-full rounded-[16px] bg-[#FAF7F8] dark:bg-[#1E1417] overflow-hidden flex flex-col justify-between ${
                  prefersReducedMotion
                    ? isCurrentFlipped
                      ? 'opacity-100 pointer-events-auto transition-opacity duration-200'
                      : 'opacity-0 pointer-events-none transition-opacity duration-200'
                    : '[transform:rotateY(180deg)] [backface-visibility:hidden]'
                }`}
              >
                {/* Back Top Band (Answer indicator) */}
                <div
                  className="px-4 py-2.5 flex items-center justify-between font-bold"
                  style={{
                    backgroundColor: FLASHCARD_BAND_COLORS[currentIndex % 6],
                    color: '#1A1A1A',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center text-[11px] font-bold">
                      {currentIndex + 1}
                    </span>
                    <span className="text-[11px] uppercase tracking-wider font-bold">
                      Answer
                    </span>
                  </div>
                  {/* Static Source Chip (No click, not a button, not focusable) */}
                  <span
                    className="text-[10px] font-mono font-bold text-[#1A1A1A] bg-white/70 px-2 py-0.5 rounded-[4px] pointer-events-none"
                    data-testid="static-source-chip"
                  >
                    {formatChip(currentCard)}
                  </span>
                </div>

                {/* Back Content (Answer, LaTeX Formula, Explanation) */}
                <div className="flex-1 flex flex-col justify-center items-center p-6 text-center overflow-y-auto gap-3">
                  <p className="text-sm sm:text-base text-[#241B1D] dark:text-white leading-relaxed">
                    {currentCard.back}
                  </p>

                  {/* KaTeX formula on back */}
                  {currentCard.formula && (
                    <div className="w-full my-1 py-1 px-3 bg-white dark:bg-[#25181D] rounded-[8px] border border-[#E8DDE0] dark:border-[#3E2730] overflow-x-auto" data-testid="card-formula">
                      <ChatFormula formula={currentCard.formula} />
                    </div>
                  )}

                  {/* Optional explanation */}
                  {currentCard.explanation && (
                    <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3] italic leading-relaxed max-w-md">
                      {currentCard.explanation}
                    </p>
                  )}
                </div>

                {/* Back Bottom Hint */}
                <div className="px-4 py-2.5 flex items-center justify-between border-t border-[#F2EAEC] dark:border-[#342228] text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                  <span>Click card to flip back</span>
                  {currentCard.is_remainder && (
                    <span className="text-[10px] font-bold text-[#9C2750] dark:text-[#FFB7C5]">
                      From your notes
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Controls: Prev / Next */}
          <div className="flex items-center justify-center gap-4 w-full max-w-[560px] pt-1">
            <button
              type="button"
              id="btn-deck-prev"
              data-testid="btn-deck-prev"
              disabled={currentIndex === 0}
              onClick={handlePrev}
              className="flex items-center gap-1 px-4 py-2 min-h-[44px] rounded-[10px] border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] text-xs font-bold text-[#241B1D] dark:text-white hover:bg-[#FAF5F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-sm"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              id="btn-deck-next"
              data-testid="btn-deck-next"
              disabled={currentIndex === totalCards - 1}
              onClick={handleNext}
              className="flex items-center gap-1 px-4 py-2 min-h-[44px] rounded-[10px] border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] text-xs font-bold text-[#241B1D] dark:text-white hover:bg-[#FAF5F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-sm"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Spaced Revision Rating Buttons (shown after flipping) */}
          {isCurrentFlipped && (
            <div className="flex flex-wrap items-center justify-center gap-2 w-full max-w-[560px] pt-2 animate-fadeIn">
              <button
                type="button"
                id="btn-rate-again"
                data-testid="btn-rate-again"
                onClick={() => handleRate(currentIndex, 'again')}
                className="flex-1 py-2 px-3 min-h-[44px] rounded-[8px] text-xs font-bold bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-800 hover:bg-red-100 transition-colors cursor-pointer"
              >
                Again (1d)
              </button>
              <button
                type="button"
                id="btn-rate-hard"
                data-testid="btn-rate-hard"
                onClick={() => handleRate(currentIndex, 'hard')}
                className="flex-1 py-2 px-3 min-h-[44px] rounded-[8px] text-xs font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
              >
                Hard (3d)
              </button>
              <button
                type="button"
                id="btn-rate-good"
                data-testid="btn-rate-good"
                onClick={() => handleRate(currentIndex, 'good')}
                className="flex-1 py-2 px-3 min-h-[44px] rounded-[8px] text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors cursor-pointer"
              >
                Good (7d)
              </button>
              <button
                type="button"
                id="btn-rate-easy"
                data-testid="btn-rate-easy"
                onClick={() => handleRate(currentIndex, 'easy')}
                className="flex-1 py-2 px-3 min-h-[44px] rounded-[8px] text-xs font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                Easy (15d)
              </button>
            </div>
          )}
        </div>
      )}

      {/* ===================== GRID MODE ===================== */}
      {mode === 'grid' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 w-full">
          {allCards.map((card, idx) => {
            const isFlipped = !!flippedMap[idx];
            return (
              <div
                key={idx}
                id={`flashcard-${idx}`}
                data-testid="flashcard"
                role="button"
                tabIndex={0}
                aria-label={`Flashcard ${idx + 1}, ${isFlipped ? 'Answer' : 'Prompt'}`}
                onClick={() => toggleFlip(idx)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    toggleFlip(idx);
                  }
                }}
                className="min-h-[220px] h-[220px] rounded-[14px] [perspective:1000px] cursor-pointer outline-none focus:ring-2 focus:ring-[#7B3F57] select-none"
              >
                <div
                  className={`relative w-full h-full rounded-[14px] shadow-sm hover:shadow-md border border-[#E8DDE0] dark:border-[#3E2730] hover:border-[#7B3F57] dark:hover:border-[#FFB7C5] ${
                    prefersReducedMotion
                      ? 'transition-none'
                      : 'transition-transform duration-[450ms] [transform-style:preserve-3d]'
                  } ${!prefersReducedMotion && isFlipped ? '[transform:rotateY(180deg)]' : ''}`}
                >
                  {/* FRONT FACE */}
                  <div
                    className={`absolute inset-0 w-full h-full rounded-[14px] bg-white dark:bg-[#25181D] overflow-hidden flex flex-col justify-between ${
                      prefersReducedMotion
                        ? isFlipped
                          ? 'opacity-0 pointer-events-none transition-opacity duration-200'
                          : 'opacity-100 pointer-events-auto transition-opacity duration-200'
                        : '[backface-visibility:hidden]'
                    }`}
                  >
                    {/* Cycling Colored Band */}
                    <div
                      className="px-3 py-2 flex items-center justify-between font-bold"
                      style={{
                        backgroundColor: FLASHCARD_BAND_COLORS[idx % 6],
                        color: '#1A1A1A',
                      }}
                      data-testid="card-band"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center text-[10px] font-bold">
                          {idx + 1}
                        </span>
                        {card.is_remainder ? (
                          <span className="px-1.5 py-0.5 rounded-[4px] text-[9px] uppercase font-bold border border-dashed border-[#E880A6] bg-white/70 text-[#9C2750]">
                            From notes
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded-[4px] text-[9px] uppercase font-bold bg-white/70 text-[#1A1A1A]">
                            {card.type || 'Concept'}
                          </span>
                        )}
                      </div>
                      {card.figure_id && isFigureId(card.figure_id) && (
                        <Figure
                          id={card.figure_id}
                          size={24}
                          accent="#1A1A1A"
                          aria-label={`Illustration: ${card.figure_id}`}
                        />
                      )}
                    </div>

                    {/* Card Body */}
                    <div className="p-3 flex flex-col gap-1 flex-1 overflow-y-auto">
                      <span className="text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                        Front (Prompt)
                      </span>
                      <p className="text-xs font-semibold text-[#241B1D] dark:text-white leading-relaxed">
                        {card.front}
                      </p>
                    </div>

                    {/* Card Bottom: Click to flip & Open in Deck */}
                    <div className="px-3 py-1.5 border-t border-[#F2EAEC] dark:border-[#342228] flex items-center justify-between text-[10px] text-[#6B5A5C] dark:text-[#B09FA3]">
                      <span
                        className="font-mono font-bold text-[9px] px-1.5 py-0.5 rounded-[4px] bg-[#FAF5F6] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] pointer-events-none"
                        data-testid="static-source-chip"
                      >
                        {formatChip(card)}
                      </span>
                      <button
                        type="button"
                        id={`btn-grid-open-deck-${idx}`}
                        data-testid={`btn-grid-open-deck-${idx}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCurrentIndex(idx);
                          setMode('deck');
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 min-h-[44px] rounded-[6px] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FAF5F6] dark:hover:bg-[#342228] transition-colors cursor-pointer"
                        title="Open this card in Deck mode"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Open in Deck</span>
                      </button>
                    </div>
                  </div>

                  {/* BACK FACE */}
                  <div
                    className={`absolute inset-0 w-full h-full rounded-[14px] bg-white dark:bg-[#25181D] overflow-hidden flex flex-col justify-between ${
                      prefersReducedMotion
                        ? !isFlipped
                          ? 'opacity-0 pointer-events-none transition-opacity duration-200'
                          : 'opacity-100 pointer-events-auto transition-opacity duration-200'
                        : '[transform:rotateY(180deg)] [backface-visibility:hidden]'
                    }`}
                  >
                    {/* Cycling Colored Band */}
                    <div
                      className="px-3 py-2 flex items-center justify-between font-bold"
                      style={{
                        backgroundColor: FLASHCARD_BAND_COLORS[idx % 6],
                        color: '#1A1A1A',
                      }}
                      data-testid="card-band"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center text-[10px] font-bold">
                          {idx + 1}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[4px] text-[9px] uppercase font-bold bg-white/70 text-[#1A1A1A]">
                          Answer
                        </span>
                      </div>
                      {card.figure_id && isFigureId(card.figure_id) && (
                        <Figure
                          id={card.figure_id}
                          size={24}
                          accent="#1A1A1A"
                          aria-label={`Illustration: ${card.figure_id}`}
                        />
                      )}
                    </div>

                    {/* Card Body */}
                    <div className="p-3 flex flex-col gap-1.5 flex-1 overflow-y-auto">
                      <span className="text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                        Back (Answer)
                      </span>
                      <p className="text-xs font-semibold text-[#241B1D] dark:text-white leading-relaxed">
                        {card.back}
                      </p>
                      {card.formula && (
                        <div className="py-0.5" data-testid="card-formula">
                          <ChatFormula formula={card.formula} />
                        </div>
                      )}
                      {card.explanation && (
                        <p className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3] italic">
                          {card.explanation}
                        </p>
                      )}
                    </div>

                    {/* Card Bottom: Click to flip & Open in Deck */}
                    <div className="px-3 py-1.5 border-t border-[#F2EAEC] dark:border-[#342228] flex items-center justify-between text-[10px] text-[#6B5A5C] dark:text-[#B09FA3]">
                      <span
                        className="font-mono font-bold text-[9px] px-1.5 py-0.5 rounded-[4px] bg-[#FAF5F6] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] pointer-events-none"
                        data-testid="static-source-chip"
                      >
                        {formatChip(card)}
                      </span>
                      <button
                        type="button"
                        id={`btn-grid-open-deck-back-${idx}`}
                        data-testid={`btn-grid-open-deck-${idx}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCurrentIndex(idx);
                          setMode('deck');
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 min-h-[44px] rounded-[6px] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FAF5F6] dark:hover:bg-[#342228] transition-colors cursor-pointer"
                        title="Open this card in Deck mode"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Open in Deck</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell.js';
import { api } from '../../lib/api.js';
import { useActiveExam } from '../../lib/examScopeStore.js';
import {
  RotateCcw,
  CheckCircle2,
  XCircle,
  Sparkles,
  Calendar,
  AlertCircle,
  RefreshCw,
  BookOpen,
} from 'lucide-react';

const PALETTE = ['#6DB8FF', '#A8E08A', '#FFC66B', '#B79CFF', '#FF9DC0', '#5FD6C8'];

interface RecallCardItem {
  id: string;
  recall_id: string;
  item_type: 'mistake' | 'flashcard';
  item_key: string;
  box: number;
  due_at: string;
  streak_correct: number;
  question: string;
  front?: string;
  back?: string;
  options?: string[];
  correct_answer: string;
  user_answer?: string;
  explanation?: string;
  source?: string;
  source_lines?: number[];
  subject_name?: string;
  status?: string;
  is_remainder?: boolean;
}

interface ReviewResultRecord {
  item: RecallCardItem;
  rating: 'known' | 'again';
  oldBox: number;
  newBox: number;
  mastered?: boolean;
}

export interface QuickRecallProps {
  hideAppShell?: boolean;
}

export const QuickRecallPage: React.FC<QuickRecallProps> = ({ hideAppShell = false }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { examVersion } = useActiveExam();

  // Session state
  const [selectedLimit, setSelectedLimit] = useState<number>(10);
  const [items, setItems] = useState<RecallCardItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [optionChecked, setOptionChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nextDueAt, setNextDueAt] = useState<string | null>(null);

  // Completed session state
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [reviewHistory, setReviewHistory] = useState<ReviewResultRecord[]>([]);

  // Motion preference
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(media.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  const singleItemId = searchParams.get('item');

  const fetchDueItems = useCallback(async () => {
    setItems([]);
    setLoading(true);
    setError(null);
    try {
      const forceFail = searchParams.get('forceFail') === 'true';
      if (forceFail) {
        throw new Error('Forced network error for testing');
      }

      const res = await api.recall.getDue(selectedLimit);
      let loaded = res.items || [];

      // If user came from "Practice now" on a specific mistake
      if (singleItemId) {
        const found = loaded.find((it) => it.item_key === singleItemId);
        if (found) {
          loaded = [found, ...loaded.filter((it) => it.item_key !== singleItemId)];
        }
      }

      setItems(loaded);
      setNextDueAt(res.next_due_at || null);
      setCurrentIndex(0);
      setIsFlipped(false);
      setSelectedOption(null);
      setOptionChecked(false);
      setSessionCompleted(false);
      setReviewHistory([]);
    } catch (err: any) {
      console.error('[QuickRecall] Fetch error:', err);
      setError(err.message || 'Failed to load recall session');
    } finally {
      setLoading(false);
    }
  }, [selectedLimit, singleItemId, searchParams]);

  useEffect(() => {
    fetchDueItems();
    const handleExamChange = () => {
      fetchDueItems();
    };
    window.addEventListener('smaran:exam-changed', handleExamChange);
    return () => window.removeEventListener('smaran:exam-changed', handleExamChange);
  }, [fetchDueItems, examVersion]);

  const currentItem = items[currentIndex];
  const totalInSession = items.length;

  const handleFlip = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

  const handleRate = useCallback(
    async (rating: 'known' | 'again') => {
      if (!currentItem) return;

      const oldBox = currentItem.box || 1;
      try {
        const res = await api.recall.review({
          id: currentItem.id,
          item_type: currentItem.item_type,
          item_key: currentItem.item_key,
          rating,
        });

        const newBox = res.box || (rating === 'known' ? Math.min(5, oldBox + 1) : 1);
        const record: ReviewResultRecord = {
          item: currentItem,
          rating,
          oldBox,
          newBox,
          mastered: res.mastered,
        };
        setReviewHistory((prev) => [...prev, record]);

        if (currentIndex < items.length - 1) {
          setCurrentIndex((prev) => prev + 1);
          setIsFlipped(false);
          setSelectedOption(null);
          setOptionChecked(false);
        } else {
          setSessionCompleted(true);
        }
      } catch (err: any) {
        console.error('[QuickRecall] Rate error:', err);
      }
    },
    [currentItem, currentIndex, items.length]
  );

  // Keyboard navigation
  useEffect(() => {
    if (loading || sessionCompleted || !currentItem) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleFlip();
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        handleRate('known');
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handleRate('again');
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [loading, sessionCompleted, currentItem, handleFlip, handleRate]);

  const formatNextDueDate = (isoStr: string | null) => {
    if (!isoStr) return 'tomorrow';
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return 'tomorrow';
    }
  };

  // Score calculations for Finish Screen
  const knownCount = reviewHistory.filter((r) => r.rating === 'known').length;
  const scorePercent = totalInSession > 0 ? Math.round((knownCount / totalInSession) * 100) : 0;
  const masteredCount = reviewHistory.filter((r) => r.mastered).length;

  const pageContent = (
    <div
      id="quick-recall-page"
      data-testid="quick-recall-page"
      className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6"
    >
        {/* Top Bar: Title & Length Chips */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E8DDE0] dark:border-[#3E2730]">
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#241B1D] dark:text-white flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-[#6366F1]" />
              <span>Quick Recall</span>
            </h1>
            <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5">
              Spaced Leitner repetition: 1, 2, 4, 8, 16 day intervals.
            </p>
          </div>

          {/* Session Length Chips */}
          {!sessionCompleted && (
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#FAF5F6] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730]">
              {[5, 10, 20].map((len) => {
                const active = selectedLimit === len;
                return (
                  <button
                    key={len}
                    type="button"
                    id={`chip-length-${len}`}
                    data-testid={`chip-length-${len}`}
                    onClick={() => setSelectedLimit(len)}
                    className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#4F46E5] text-white shadow-xs'
                        : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white'
                    }`}
                  >
                    {len} cards
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Loading State */}
        {loading ? (
          <div
            id="recall-loading-skeleton"
            data-testid="recall-loading-skeleton"
            className="flex flex-col gap-4 animate-pulse items-center justify-center p-12"
          >
            <div className="w-full max-w-md h-72 rounded-3xl bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-6 w-32 bg-neutral-200 dark:bg-neutral-800 rounded-md" />
          </div>
        ) : error ? (
          /* Error State with Retry */
          <div
            id="recall-error-state"
            data-testid="recall-error-state"
            className="p-8 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-center flex flex-col items-center justify-center gap-3"
          >
            <AlertCircle className="w-10 h-10 text-rose-500" />
            <h3 className="text-base font-bold text-rose-800 dark:text-rose-200">
              Unable to start recall session
            </h3>
            <p className="text-xs text-rose-700 dark:text-rose-300 max-w-sm">{error}</p>
            <button
              type="button"
              id="btn-retry"
              data-testid="btn-retry"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.delete('forceFail');
                setSearchParams(next);
                fetchDueItems();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          /* Empty State: Nothing due */
          <div
            id="recall-empty-state"
            data-testid="recall-empty-state"
            className="p-10 rounded-2xl bg-[#FAF5F6] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] text-center flex flex-col items-center justify-center gap-4"
          >
            <div className="w-16 h-16 rounded-2xl bg-white dark:bg-[#2A1820] border border-[#E8DDE0] dark:border-[#4A353D] flex items-center justify-center shadow-xs">
              <Calendar className="w-8 h-8 text-[#6366F1]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#241B1D] dark:text-white">
                Nothing due. Come back tomorrow.
              </h3>
              <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-1 max-w-sm">
                Next review scheduled for:{' '}
                <span className="font-semibold text-[#241B1D] dark:text-white">
                  {formatNextDueDate(nextDueAt)}
                </span>
                .
              </p>
            </div>
            <button
              type="button"
              id="btn-go-to-mistakes"
              data-testid="btn-go-to-mistakes"
              onClick={() => navigate('/mistakes')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#6366F1] text-white font-bold text-sm hover:bg-[#4F46E5] transition-colors cursor-pointer shadow-xs flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4" />
              <span>Go to Mistake Notebook</span>
            </button>
          </div>
        ) : sessionCompleted ? (
          /* Finish Screen with Score Ring & Leitner Summary */
          <div
            id="recall-finish-screen"
            data-testid="recall-finish-screen"
            className="p-8 sm:p-10 rounded-3xl bg-white dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col items-center text-center gap-6"
          >
            <div className="flex flex-col items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold text-xs">
                Session Complete!
              </span>
              <h2 className="text-2xl font-display font-bold text-[#241B1D] dark:text-white">
                Great job reinforcing your memory!
              </h2>
            </div>

            {/* Circular SVG Score Ring */}
            <div className="relative w-36 h-36 flex items-center justify-center" data-testid="recall-score-ring">
              <svg className="w-36 h-36 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  className="stroke-neutral-200 dark:stroke-neutral-800"
                  strokeWidth="8"
                  fill="transparent"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  className="stroke-[#6366F1] transition-all duration-700 ease-out"
                  strokeWidth="8"
                  strokeDasharray={2 * Math.PI * 40}
                  strokeDashoffset={2 * Math.PI * 40 * (1 - scorePercent / 100)}
                  strokeLinecap="round"
                  fill="transparent"
                />
              </svg>
              <div className="absolute flex flex-col items-center">
                <span className="text-3xl font-display font-bold text-[#241B1D] dark:text-white">
                  {scorePercent}%
                </span>
                <span className="text-[11px] font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
                  {knownCount} / {totalInSession} known
                </span>
              </div>
            </div>

            {/* Leitner Box Movement Summary */}
            <div className="w-full max-w-md p-4 rounded-2xl bg-[#FAF5F6] dark:bg-[#2A1820] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-2.5 text-left text-xs">
              <div className="font-bold text-[#241B1D] dark:text-white pb-1 border-b border-[#E8DDE0] dark:border-[#3E2730]">
                Leitner Box Progress
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6B5A5C] dark:text-[#C9B7B9]">Cards moved up a box:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {reviewHistory.filter((r) => r.newBox > r.oldBox).length} cards
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6B5A5C] dark:text-[#C9B7B9]">Reset to Box 1 (Due today):</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">
                  {reviewHistory.filter((r) => r.rating === 'again').length} cards
                </span>
              </div>
              {masteredCount > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-dashed border-[#E8DDE0] dark:border-[#3E2730]">
                  <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                    ★ Mastered today (2x correct):
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    {masteredCount} mistakes
                  </span>
                </div>
              )}
            </div>

            {/* Next Due Date */}
            <div className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
              Next review due on:{' '}
              <span className="font-semibold text-[#241B1D] dark:text-white">
                {formatNextDueDate(nextDueAt)}
              </span>
            </div>

            {/* Action Button */}
            <button
              type="button"
              id="btn-to-mistakes"
              data-testid="btn-to-mistakes"
              onClick={() => navigate('/mistakes')}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#6366F1] text-white font-bold text-sm hover:bg-[#4F46E5] transition-colors cursor-pointer shadow-xs flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4" />
              <span>Go to Mistake Notebook</span>
            </button>
          </div>
        ) : (
          /* Active Card Session */
          <div className="flex flex-col gap-5 items-center">
            {/* Progress & Leitner Box Indicator */}
            <div className="w-full flex items-center justify-between text-xs font-bold text-[#6B5A5C] dark:text-[#C9B7B9]">
              <span id="recall-progress" data-testid="recall-progress">
                {currentIndex + 1} / {totalInSession}
              </span>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-[#FAF5F6] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] text-[#241B1D] dark:text-white">
                  Box {currentItem?.box || 1} of 5
                </span>
                {currentItem?.streak_correct !== undefined && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    ({currentItem.streak_correct} streak)
                  </span>
                )}
              </div>
            </div>

            {/* The Colorful Flip Card */}
            {(() => {
              const bandColor = PALETTE[currentIndex % PALETTE.length];
              const isMistake = currentItem.item_type === 'mistake';
              const hasOptions = Array.isArray(currentItem.options) && currentItem.options.length > 0;

              return (
                <div
                  id="recall-card"
                  data-testid="recall-card"
                  className="w-full rounded-3xl bg-white dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm overflow-hidden flex flex-col"
                >
                  {/* Band Header */}
                  <div
                    style={{ backgroundColor: bandColor }}
                    className="p-3 sm:px-5 text-[#1A1A1A] font-bold text-xs flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-white/80 text-[#1A1A1A] text-[11px] font-bold uppercase tracking-wide">
                        {isMistake ? 'Mistake Review' : 'Flashcard'}
                      </span>
                      {currentItem.subject_name && (
                        <span className="font-semibold text-xs text-[#1A1A1A]">
                          · {currentItem.subject_name}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-[#1A1A1A]/80">
                      Space to flip
                    </span>
                  </div>

                  {/* Card Body */}
                  <div
                    className={`p-6 sm:p-8 flex flex-col gap-5 min-h-[260px] justify-between ${
                      prefersReducedMotion ? 'transition-none' : 'transition-opacity duration-200'
                    }`}
                  >
                    {/* Front / Back Toggle based on isFlipped */}
                    {!isFlipped ? (
                      /* FRONT FACE */
                      <div data-testid="recall-card-front" className="flex flex-col gap-4">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9]">
                          {isMistake ? 'Question' : 'Front'}
                        </span>
                        <p className="text-lg sm:text-xl font-bold text-[#241B1D] dark:text-white leading-relaxed">
                          {currentItem.question || currentItem.front}
                        </p>

                        {/* If mistake has options, render 4 options for fast practice */}
                        {isMistake && hasOptions && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                            {currentItem.options!.map((opt, oIdx) => {
                              const isSelected = selectedOption === opt;
                              const isCorrectOpt = opt === currentItem.correct_answer;
                              let btnStyle =
                                'bg-[#FAF5F6] dark:bg-[#2E1F24] border-[#E8DDE0] dark:border-[#4A353D] text-[#241B1D] dark:text-white hover:border-[#6366F1]';

                              if (optionChecked) {
                                if (isCorrectOpt) {
                                  btnStyle =
                                    'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200 font-bold';
                                } else if (isSelected) {
                                  btnStyle =
                                    'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200';
                                }
                              }

                              return (
                                <button
                                  key={oIdx}
                                  type="button"
                                  onClick={() => {
                                    setSelectedOption(opt);
                                    setOptionChecked(true);
                                  }}
                                  className={`min-h-[44px] p-3 text-left rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer flex items-center justify-between gap-2 ${btnStyle}`}
                                >
                                  <span>{opt}</span>
                                  {optionChecked && isCorrectOpt && (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                  )}
                                  {optionChecked && isSelected && !isCorrectOpt && (
                                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      /* BACK FACE */
                      <div data-testid="recall-card-back" className="flex flex-col gap-4">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Answer
                        </span>
                        <p className="text-lg sm:text-xl font-bold text-[#241B1D] dark:text-white leading-relaxed">
                          {currentItem.correct_answer || currentItem.back}
                        </p>

                        {currentItem.explanation && (
                          <div className="p-3 rounded-xl bg-[#FAF5F6] dark:bg-[#2E1F24] border border-[#E8DDE0] dark:border-[#4A353D] text-xs text-[#4A3B3E] dark:text-[#E8DDE0] mt-1">
                            <span className="font-bold text-[#241B1D] dark:text-white block mb-0.5">
                              Explanation:
                            </span>
                            {currentItem.explanation}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Flip Button */}
                    <button
                      type="button"
                      id="btn-flip"
                      data-testid="btn-flip"
                      onClick={handleFlip}
                      className="min-h-[44px] self-center px-4 py-1.5 rounded-xl text-xs font-bold text-[#6366F1] dark:text-[#A5B4FC] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isFlipped ? 'Show Question' : 'Flip to Reveal Answer'}</span>
                    </button>
                  </div>

                  {/* Rating Controls: Big Known and Again buttons */}
                  <div className="p-4 sm:p-5 bg-[#FAF5F6] dark:bg-[#1A1014] border-t border-[#E8DDE0] dark:border-[#3E2730] grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      id="btn-rate-again"
                      data-testid="btn-rate-again"
                      onClick={() => handleRate('again')}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white dark:bg-[#25181D] border-2 border-rose-300 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-98"
                    >
                      <XCircle className="w-4 h-4 text-rose-600" />
                      <span>Again (A)</span>
                    </button>

                    <button
                      type="button"
                      id="btn-rate-known"
                      data-testid="btn-rate-known"
                      onClick={() => handleRate('known')}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#6366F1] hover:bg-[#4F46E5] text-white font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-98"
                    >
                      <CheckCircle2 className="w-4 h-4 text-white" />
                      <span>Known (K)</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
  );

  return hideAppShell ? pageContent : <AppShell pageTitle="Quick Recall">{pageContent}</AppShell>;
};

export default QuickRecallPage;

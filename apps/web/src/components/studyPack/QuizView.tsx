import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Check,
  X,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  HelpCircle,
} from 'lucide-react';
import {
  StudyPackData,
} from './StudyPackView';
import {
  selectSessionQuestions,
  formatSourceRangeCompact,
  isFigureId,
} from '@smaran/shared';
import { api } from '../../lib/api';

const BAND_COLORS = ['#6DB8FF', '#A8E08A', '#FFC66B', '#B79CFF', '#FF9DC0', '#5FD6C8'];
const OPTION_BADGE_COLORS = ['#6DB8FF', '#A8E08A', '#FFC66B', '#B79CFF'];

export interface QuizViewProps {
  pack: StudyPackData;
  nodeId?: string;
  scopeLinesCount?: number;
}

export const QuizView: React.FC<QuizViewProps> = ({
  pack,
  scopeLinesCount,
}) => {
  // 1. Extract raw items / QuizData structure
  const rawPackItems = pack.items as any;

  const allAiQuestions: any[] = useMemo(() => {
    if (Array.isArray(rawPackItems)) return rawPackItems;
    return rawPackItems?.questions || [];
  }, [rawPackItems]);

  const allServerQuestions: any[] = useMemo(() => {
    if (Array.isArray(rawPackItems)) return [];
    return rawPackItems?.server_questions || [];
  }, [rawPackItems]);

  const reviseUnits: any[] = useMemo(() => {
    if (Array.isArray(rawPackItems)) return [];
    return rawPackItems?.revise_units || [];
  }, [rawPackItems]);

  const totalBankQuestions = useMemo(() => {
    return [...allAiQuestions, ...allServerQuestions];
  }, [allAiQuestions, allServerQuestions]);

  // 2. Session length selector: 5 (default), 10, 20, All
  const [lengthSetting, setLengthSetting] = useState<'5' | '10' | '20' | 'All'>('5');
  const todaySeed = useMemo(() => new Date().toISOString().split('T')[0], []);

  // 3. Select session questions round-robin across chunks
  const sessionQuestions = useMemo(() => {
    if (totalBankQuestions.length === 0) return [];
    return selectSessionQuestions(totalBankQuestions, lengthSetting, todaySeed);
  }, [totalBankQuestions, lengthSetting, todaySeed]);

  // 4. Session navigation and state
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [userAnswers, setUserAnswers] = useState<Record<number, { selectedIndex: number; isCorrect: boolean; correctIndex: number; explanation?: string }>>({});
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [attempting, setAttempting] = useState<boolean>(false);

  // Initialize existing attempts from pack if already recorded
  useEffect(() => {
    const existing: Record<number, any> = {};
    sessionQuestions.forEach((q: any, idx: number) => {
      if (q.attempted && q.attempt) {
        existing[idx] = {
          selectedIndex: q.attempt.selected_index,
          isCorrect: q.attempt.is_correct,
          correctIndex: q.correct_index !== undefined ? q.correct_index : q.attempt.selected_index,
          explanation: q.explanation,
        };
      } else if (q.attempted && q.selected_index !== undefined) {
        existing[idx] = {
          selectedIndex: q.selected_index,
          isCorrect: q.is_correct ?? (q.selected_index === q.correct_index),
          correctIndex: q.correct_index ?? q.selected_index,
          explanation: q.explanation,
        };
      }
    });
    setUserAnswers(existing);
    setCurrentIndex(0);
    setIsFinished(false);
  }, [sessionQuestions]);

  const totalQuestions = sessionQuestions.length;
  const currentQuestion = sessionQuestions[currentIndex];
  const currentAnswer = userAnswers[currentIndex];
  const isCurrentAnswered = currentAnswer !== undefined;

  // Band colour cycling: 6 colours
  const bandColor = BAND_COLORS[currentIndex % BAND_COLORS.length];

  // Answer handler
  const handleSelectOption = useCallback(
    async (optionIndex: number) => {
      if (!currentQuestion || isCurrentAnswered || attempting) return;

      // Find global index in totalBankQuestions for backend recording
      const globalIndex = totalBankQuestions.indexOf(currentQuestion);
      const validGlobalIndex = globalIndex >= 0 ? globalIndex : currentIndex;

      setAttempting(true);
      try {
        const res = await api.studyPack.attemptQuiz(pack.id, validGlobalIndex, optionIndex);
        setUserAnswers((prev) => ({
          ...prev,
          [currentIndex]: {
            selectedIndex: optionIndex,
            isCorrect: res.is_correct,
            correctIndex: res.correct_index,
            explanation: res.explanation || currentQuestion.explanation,
          },
        }));
      } catch (err) {
        // Fallback local check if network issues or mock
        const isCorr = currentQuestion.correct_index !== undefined ? optionIndex === currentQuestion.correct_index : true;
        setUserAnswers((prev) => ({
          ...prev,
          [currentIndex]: {
            selectedIndex: optionIndex,
            isCorrect: isCorr,
            correctIndex: currentQuestion.correct_index ?? optionIndex,
            explanation: currentQuestion.explanation,
          },
        }));
      } finally {
        setAttempting(false);
      }
    },
    [currentQuestion, isCurrentAnswered, attempting, pack.id, totalBankQuestions, currentIndex]
  );

  const handleNext = useCallback(() => {
    if (currentIndex < totalQuestions - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setIsFinished(true);
    }
  }, [currentIndex, totalQuestions]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  }, [currentIndex]);

  const handleRestart = () => {
    setUserAnswers({});
    setCurrentIndex(0);
    setIsFinished(false);
  };

  // Keyboard controls: 1-4 for options, Enter or arrows for navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Avoid capturing inside inputs
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

      if (!isFinished && currentQuestion) {
        if (!isCurrentAnswered && !attempting) {
          if (e.key === '1') {
            e.preventDefault();
            handleSelectOption(0);
          } else if (e.key === '2') {
            e.preventDefault();
            handleSelectOption(1);
          } else if (e.key === '3') {
            e.preventDefault();
            handleSelectOption(2);
          } else if (e.key === '4') {
            e.preventDefault();
            handleSelectOption(3);
          }
        }

        if (e.key === 'Enter' || e.key === 'ArrowRight') {
          if (isCurrentAnswered) {
            e.preventDefault();
            handleNext();
          }
        } else if (e.key === 'ArrowLeft') {
          if (currentIndex > 0) {
            e.preventDefault();
            handlePrev();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFinished, currentQuestion, isCurrentAnswered, attempting, handleSelectOption, handleNext, handlePrev, currentIndex]);

  // Coverage calculation
  const totalMeaningful = pack.total_lines || scopeLinesCount || 0;
  const coveredMeaningful = pack.covers_lines || 0;

  // Score calculation
  const answeredList = Object.values(userAnswers);
  const correctCount = answeredList.filter((a) => a.isCorrect).length;
  const scorePercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  // Figure helper
  const renderFigure = (figureId?: string) => {
    if (!figureId || !isFigureId(figureId)) return null;
    return (
      <div
        className="w-8 h-8 rounded-full bg-[#FAF7F8] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-center shrink-0 shadow-sm"
        aria-label={`Illustration: ${figureId}`}
        title={`Illustration: ${figureId}`}
      >
        <span className="text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">FIG</span>
      </div>
    );
  };

  if (totalQuestions === 0) {
    return (
      <div className="p-6 rounded-[16px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] text-center flex flex-col items-center gap-3">
        <HelpCircle className="w-8 h-8 text-[#8C7A7E]" />
        <p className="text-sm font-bold text-[#241B1D] dark:text-white">
          Nothing could be made from these notes.
        </p>
        <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
          Check that the notes have enough text, then retry.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 w-full max-w-[840px] mx-auto select-none">
      {/* Top Bar: Coverage & Length Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-[12px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#241B1D] dark:text-white">
            Questions cover {coveredMeaningful} of {totalMeaningful} lines
          </span>
        </div>

        {/* Length Selector: 5 · 10 · 20 · All */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Quiz Length Selector">
          <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3] mr-1">Questions:</span>
          {(['5', '10', '20', 'All'] as const).map((len) => {
            const isSelected = lengthSetting === len;
            return (
              <button
                key={len}
                type="button"
                data-testid={`quiz-length-${len.toLowerCase()}`}
                onClick={() => {
                  setLengthSetting(len);
                  setUserAnswers({});
                  setCurrentIndex(0);
                  setIsFinished(false);
                }}
                className={`min-h-[44px] px-2.5 py-1 rounded-[6px] text-xs font-bold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#7B3F57] text-white shadow-sm'
                    : 'bg-white dark:bg-[#25181D] text-[#6B5A5C] dark:text-[#C9B7B9] border border-[#E8DDE0] dark:border-[#3E2730] hover:bg-[#FFF0F4]'
                }`}
              >
                {len}
              </button>
            );
          })}
        </div>
      </div>

      {/* Long Note Banner if present */}
      {pack.message && (
        <div className="p-3 rounded-[10px] bg-[#FFF0F4] dark:bg-[#2A1820] border border-[#FFD5DF] dark:border-[#522938] text-xs text-[#7B3F57] dark:text-[#FFB7C5] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{pack.message}</span>
        </div>
      )}

      {/* Main Card View OR Results View */}
      {!isFinished && currentQuestion ? (
        <div
          id={`quiz-item-${currentIndex}`}
          data-testid="quiz-item"
          className="rounded-[16px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm overflow-hidden flex flex-col"
        >
          {/* Top Band in Cycling Colours */}
          <div
            className="px-4 py-2.5 flex items-center justify-between transition-colors"
            style={{ backgroundColor: bandColor }}
          >
            <div className="flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-full bg-white/90 text-[#1A1A1A] font-bold text-xs flex items-center justify-center shadow-xs"
                aria-label={`Question ${currentIndex + 1}`}
              >
                {currentIndex + 1}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/80 text-[#1A1A1A] text-[11px] font-bold uppercase tracking-wider">
                {currentQuestion.is_server_built ? 'From your notes' : (currentQuestion.type || 'Concept')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {renderFigure(currentQuestion.figure_id)}
              {/* Static Source Chip (No click-to-open, non-focusable) */}
              {currentQuestion.source_lines && currentQuestion.source_lines.length > 0 && (
                <span
                  role="text"
                  tabIndex={-1}
                  className="px-2 py-0.5 rounded-[4px] bg-white/80 text-[#1A1A1A] text-[11px] font-mono pointer-events-none select-none font-bold"
                >
                  {formatSourceRangeCompact(currentQuestion.source_lines)}
                </span>
              )}
            </div>
          </div>

          {/* Question Body */}
          <div className="p-4 sm:p-6 flex flex-col gap-4">
            <h2 className="text-sm sm:text-base font-bold text-[#241B1D] dark:text-white leading-relaxed">
              {currentQuestion.question}
            </h2>

            {/* Options List (4 Buttons with cycling colored badges) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {(currentQuestion.options || []).map((opt: string, optIdx: number) => {
                const letter = String.fromCharCode(65 + optIdx);
                const badgeColor = OPTION_BADGE_COLORS[optIdx % OPTION_BADGE_COLORS.length];

                const isSelected = currentAnswer?.selectedIndex === optIdx;
                const isCorrect = currentAnswer?.correctIndex === optIdx;

                let btnStyles = 'bg-[#FAF7F8] dark:bg-[#1E1418] border-[#E8DDE0] dark:border-[#3E2730] text-[#241B1D] dark:text-[#E8DDE0] hover:bg-[#FFF0F4]';

                if (isCurrentAnswered) {
                  if (isCorrect) {
                    btnStyles = 'bg-[#D5F3D8] dark:bg-[#1B3522] border-2 border-[#4ADE80] text-[#1B3820] dark:text-[#D1F2D6] font-bold';
                  } else if (isSelected && !currentAnswer.isCorrect) {
                    btnStyles = 'bg-[#FEE2E2] dark:bg-[#3B181A] border-2 border-[#EF4444] text-[#991B1B] dark:text-[#FCA5A5] font-bold';
                  } else {
                    btnStyles = 'opacity-60 bg-[#FAF7F8] dark:bg-[#1E1418] border-[#E8DDE0] dark:border-[#3E2730] text-[#8C7A7E]';
                  }
                }

                return (
                  <button
                    key={optIdx}
                    type="button"
                    id={`quiz-${currentIndex}-opt-${optIdx}`}
                    data-testid={`quiz-option-${optIdx}`}
                    disabled={isCurrentAnswered || attempting}
                    onClick={() => handleSelectOption(optIdx)}
                    className={`min-h-[44px] p-3 rounded-[10px] border text-left text-xs transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default shadow-xs ${btnStyles}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-6 h-6 rounded-full text-[#1A1A1A] font-bold text-xs flex items-center justify-center shrink-0 shadow-xs"
                        style={{ backgroundColor: badgeColor }}
                      >
                        {letter}
                      </span>
                      <span className="truncate">{opt}</span>
                    </div>

                    {/* Feedback Icon */}
                    {isCurrentAnswered && (
                      <div className="shrink-0">
                        {isCorrect && (
                          <div className="flex items-center gap-1 text-[#16A34A] dark:text-[#4ADE80] font-bold text-[11px]">
                            <Check className="w-4 h-4" />
                            <span>Correct</span>
                          </div>
                        )}
                        {isSelected && !currentAnswer.isCorrect && (
                          <div className="flex items-center gap-1 text-[#EF4444] dark:text-[#F87171] font-bold text-[11px]">
                            <X className="w-4 h-4" />
                            <span>Not quite</span>
                          </div>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Feedback & Explanation Panel (Tinted with Card Colour) */}
            {isCurrentAnswered && (
              <div
                id={`quiz-feedback-${currentIndex}`}
                data-testid="quiz-feedback"
                className="p-3.5 rounded-[12px] border text-xs flex flex-col gap-1.5 transition-all"
                style={{
                  backgroundColor: `${bandColor}15`,
                  borderColor: `${bandColor}40`,
                }}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  {currentAnswer.isCorrect ? (
                    <span className="text-[#16A34A] dark:text-[#4ADE80] flex items-center gap-1">
                      <Check className="w-4 h-4" /> Correct!
                    </span>
                  ) : (
                    <span className="text-[#DC2626] dark:text-[#F87171] flex items-center gap-1">
                      <X className="w-4 h-4" /> Not quite
                    </span>
                  )}
                </div>

                {currentAnswer.explanation && (
                  <p className="text-[12px] text-[#241B1D] dark:text-[#E8DDE0] leading-relaxed">
                    {currentAnswer.explanation}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Progress Bar & Next Controls */}
          <div className="px-4 py-3 bg-[#FAF7F8] dark:bg-[#1E1418] border-t border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={handlePrev}
                className="min-h-[44px] min-w-[44px] p-2 rounded-[8px] border border-[#E8DDE0] dark:border-[#3E2730] text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-white dark:hover:bg-[#25181D] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
                aria-label="Previous question"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <span className="text-xs font-bold text-[#6B5A5C] dark:text-[#B09FA3]">
                {currentIndex + 1} / {totalQuestions}
              </span>
            </div>

            {/* Colored Progress Bar */}
            <div className="flex-1 max-w-[200px] h-2 rounded-full bg-[#E8DDE0] dark:bg-[#3E2730] overflow-hidden hidden sm:block">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${((currentIndex + 1) / totalQuestions) * 100}%`,
                  backgroundColor: bandColor,
                }}
              />
            </div>

            <button
              type="button"
              disabled={!isCurrentAnswered}
              onClick={handleNext}
              className="min-h-[44px] px-4 py-2 rounded-[8px] bg-[#7B3F57] text-white font-bold text-xs hover:bg-[#683448] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1.5 shadow-sm"
            >
              <span>{currentIndex === totalQuestions - 1 ? 'See results' : 'Next'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        /* Results View */
        <div className="rounded-[16px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] p-6 shadow-sm flex flex-col gap-6">
          <div className="flex flex-col items-center justify-center text-center gap-3">
            {/* Score Ring */}
            <div className="relative w-28 h-28 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="transparent"
                  stroke="currentColor"
                  strokeWidth="8"
                  className="text-[#E8DDE0] dark:text-[#3E2730]"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="transparent"
                  stroke="#7B3F57"
                  strokeWidth="8"
                  strokeDasharray={`${2 * Math.PI * 40}`}
                  strokeDashoffset={`${2 * Math.PI * 40 * (1 - scorePercent / 100)}`}
                  strokeLinecap="round"
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-[#241B1D] dark:text-white">
                  {scorePercent}%
                </span>
                <span className="text-[10px] text-[#6B5A5C] dark:text-[#B09FA3]">
                  {correctCount} / {totalQuestions}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="text-base font-bold text-[#241B1D] dark:text-white">
                {scorePercent === 100
                  ? 'Outstanding recall! All concepts mastered.'
                  : scorePercent >= 70
                  ? 'Great work! Solid grasp of these notes.'
                  : 'Good effort! Revise the lines below to strengthen memory.'}
              </h3>
              <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                Questions cover {coveredMeaningful} of {totalMeaningful} lines
              </p>
            </div>

            {/* Restart Session Button */}
            <button
              type="button"
              onClick={handleRestart}
              className="min-h-[44px] px-4 py-2 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FFF0F4] cursor-pointer flex items-center gap-1.5 shadow-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Try again</span>
            </button>
          </div>

          {/* Visible Revise List from B4 (Not collapsed) */}
          {reviseUnits.length > 0 && (
            <div className="flex flex-col gap-2.5 pt-4 border-t border-[#E8DDE0] dark:border-[#3E2730]">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#FFC66B]" />
                <h4 className="text-xs font-bold text-[#241B1D] dark:text-white uppercase tracking-wider">
                  Not covered by questions · revise these lines
                </h4>
              </div>

              <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto pr-1">
                {reviseUnits.map((item: any, idx: number) => {
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] flex items-start justify-between gap-3 text-xs"
                    >
                      <span className="text-[#241B1D] dark:text-[#E8DDE0] leading-relaxed">
                        {item.text}
                      </span>
                      {item.line_numbers && (
                        <span
                          role="text"
                          tabIndex={-1}
                          className="px-2 py-0.5 rounded-[4px] bg-[#F0EAEB] dark:bg-[#342329] text-[#7B3F57] dark:text-[#FFB7C5] text-[11px] font-mono pointer-events-none select-none font-bold shrink-0"
                        >
                          {formatSourceRangeCompact(item.line_numbers)}
                        </span>
                      )}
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

import React, { useState } from 'react';
import { Badge } from './Badge';

export interface FlashcardData {
  id: string;
  front: string;
  back: string;
  sourceLine?: number;
  unclear?: boolean;
  topic?: string;
}

export interface FlashcardProps {
  card: FlashcardData;
  onRate?: (rating: 'again' | 'hard' | 'good' | 'easy') => void;
  showRatingButtons?: boolean;
}

export const Flashcard: React.FC<FlashcardProps> = ({
  card,
  onRate,
  showRatingButtons = true,
}) => {
  const [isFlipped, setIsFlipped] = useState(false);

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col items-center">
      {/* 3D Flip Card Container */}
      <div
        className="w-full h-80 cursor-pointer [perspective:1000px]"
        onClick={() => setIsFlipped(!isFlipped)}
      >
        <div
          className={`relative w-full h-full rounded-2xl transition-transform duration-500 [transform-style:preserve-3d] shadow-md border border-[var(--color-border)] ${
            isFlipped ? '[transform:rotateY(180deg)]' : ''
          }`}
        >
          {/* Front Face */}
          <div className="absolute inset-0 w-full h-full p-6 flex flex-col justify-between rounded-2xl bg-[var(--color-surface)] [backface-visibility:hidden]">
            <div className="flex items-center justify-between">
              {card.topic ? (
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary-base)]">
                  {card.topic}
                </span>
              ) : <div />}
              <span className="text-xs text-[var(--color-text-tertiary)] flex items-center gap-1">
                <span>Click to flip</span>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </span>
            </div>

            <div className="flex-1 flex items-center justify-center text-center px-4">
              <p className="text-lg md:text-xl font-medium text-[var(--color-text-primary)] leading-relaxed">
                {card.front}
              </p>
            </div>

            <div className="flex items-center justify-center">
              <span className="text-xs font-medium text-[var(--color-text-tertiary)]">
                Question
              </span>
            </div>
          </div>

          {/* Back Face */}
          <div className="absolute inset-0 w-full h-full p-6 flex flex-col justify-between rounded-2xl bg-[var(--color-background-subtle)] [transform:rotateY(180deg)] [backface-visibility:hidden]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-success)]">
                Answer
              </span>
              {card.sourceLine && (
                <Badge variant="from-notes" size="sm">
                  Line {card.sourceLine}
                </Badge>
              )}
            </div>

            <div className="flex-1 flex items-center justify-center text-center px-4 overflow-y-auto">
              <p className="text-base md:text-lg text-[var(--color-text-primary)] leading-relaxed">
                {card.back}
              </p>
            </div>

            {card.unclear && (
              <div className="text-center">
                <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                  ⚠️ Note was marked unclear in source
                </span>
              </div>
            )}

            <div className="flex items-center justify-center">
              <span className="text-xs text-[var(--color-text-tertiary)]">
                Click anywhere to flip back
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Spaced Revision Rating Buttons (shown after flipping) */}
      {showRatingButtons && isFlipped && onRate && (
        <div className="mt-6 flex items-center justify-center gap-2 sm:gap-3 w-full animate-fadeIn">
          <button
            type="button"
            onClick={() => onRate('again')}
            className="flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-800 hover:bg-red-100 transition-colors"
          >
            Again (1d)
          </button>
          <button
            type="button"
            onClick={() => onRate('hard')}
            className="flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 transition-colors"
          >
            Hard (3d)
          </button>
          <button
            type="button"
            onClick={() => onRate('good')}
            className="flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors"
          >
            Good (7d)
          </button>
          <button
            type="button"
            onClick={() => onRate('easy')}
            className="flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-colors"
          >
            Easy (15d)
          </button>
        </div>
      )}
    </div>
  );
};

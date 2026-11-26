import React, { useState } from 'react';

export type MasteryLevel = 0 | 1 | 2 | 3;

export interface HeatmapCellProps {
  id?: string;
  topicName: string;
  level: MasteryLevel;
  accuracy?: number; // 0 - 100
  reviewsCount?: number;
  lastRevised?: string; // Formatted date string or null
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
}

export const HeatmapCell: React.FC<HeatmapCellProps> = ({
  topicName,
  level,
  accuracy,
  reviewsCount = 0,
  lastRevised,
  onClick,
  size = 'md',
}) => {
  const [showTooltip, setShowTooltip] = useState(false);

  // Level color tokens mapping from tokens.css
  const levelColors: Record<MasteryLevel, { bg: string; border: string; label: string }> = {
    0: {
      bg: 'bg-slate-100 dark:bg-slate-800',
      border: 'border-slate-200 dark:border-slate-700',
      label: 'Untouched',
    },
    1: {
      bg: 'bg-red-200 dark:bg-red-900/60',
      border: 'border-red-300 dark:border-red-800',
      label: 'Weak',
    },
    2: {
      bg: 'bg-amber-200 dark:bg-amber-900/60',
      border: 'border-amber-300 dark:border-amber-800',
      label: 'Medium',
    },
    3: {
      bg: 'bg-emerald-400 dark:bg-emerald-700',
      border: 'border-emerald-500 dark:border-emerald-600',
      label: 'Strong',
    },
  };

  const current = levelColors[level];

  const sizeClasses = {
    sm: 'w-4 h-4 rounded-sm',
    md: 'w-6 h-6 rounded',
    lg: 'w-8 h-8 rounded-md',
  }[size];

  return (
    <div
      className="relative inline-block"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={`${topicName}: ${current.label} (${accuracy !== undefined ? `${accuracy}%` : 'No attempts'})`}
        className={`
          ${sizeClasses} ${current.bg} border ${current.border}
          transition-transform duration-150 hover:scale-110 hover:z-10 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-base)]
          cursor-pointer
        `}
      />

      {showTooltip && (
        <div
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2.5 bg-[var(--color-surface)] text-[var(--color-text-primary)] rounded-lg shadow-lg border border-[var(--color-border)] text-xs z-50 pointer-events-none animate-fadeIn"
        >
          <p className="font-semibold text-sm line-clamp-1">{topicName}</p>
          <div className="mt-1.5 flex items-center justify-between text-[var(--color-text-secondary)]">
            <span>Status:</span>
            <span className="font-medium text-[var(--color-text-primary)]">{current.label}</span>
          </div>
          {accuracy !== undefined && (
            <div className="flex items-center justify-between text-[var(--color-text-secondary)]">
              <span>Accuracy:</span>
              <span className="font-medium text-[var(--color-text-primary)]">{accuracy}%</span>
            </div>
          )}
          <div className="flex items-center justify-between text-[var(--color-text-secondary)]">
            <span>Reviews:</span>
            <span className="font-medium text-[var(--color-text-primary)]">{reviewsCount}</span>
          </div>
          {lastRevised && (
            <div className="mt-1 pt-1 border-t border-[var(--color-border)] text-[10px] text-[var(--color-text-tertiary)]">
              Last revised: {lastRevised}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

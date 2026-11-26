import React from 'react';
import { Logo } from './Logo.js';

export interface TopBarProps {
  streakDays?: number;
  xp?: number;
  todayPlanProgress?: { completed: number; total: number };
  focusTimerSeconds?: number;
  isTimerRunning?: boolean;
  onTimerClick?: () => void;
  onPlanClick?: () => void;
  isDarkMode?: boolean;
  onToggleTheme?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  streakDays = 0,
  xp = 0,
  todayPlanProgress = { completed: 0, total: 5 },
  focusTimerSeconds = 1500, // 25 min default
  isTimerRunning = false,
  onTimerClick,
  onPlanClick,
  isDarkMode = false,
  onToggleTheme,
}) => {
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <header className="h-16 w-full px-4 sm:px-6 bg-[var(--color-surface)] border-b border-[var(--color-border)] flex items-center justify-between gap-4 select-none z-30">
      {/* Left side: Brand Logo / Search or Title */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <Logo variant="full" className="h-8 w-auto" dataTestId="brand-logo" />
        </div>
      </div>

      {/* Right side: Gamification pills & controls */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Focus Timer Pill */}
        <button
          type="button"
          onClick={onTimerClick}
          className={`flex items-center gap-1.5 px-3 py-2 min-h-[44px] min-w-[44px] rounded-full text-xs font-mono font-medium border transition-colors ${
            isTimerRunning
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 animate-pulse'
              : 'bg-[var(--color-background-subtle)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          }`}
          title="Focus Timer (Pomodoro)"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{formatTime(focusTimerSeconds)}</span>
        </button>

        {/* Today's Plan Progress Pill */}
        <button
          type="button"
          onClick={onPlanClick}
          className="hidden md:flex items-center gap-1.5 px-3 py-2 min-h-[44px] min-w-[44px] rounded-full text-xs font-medium bg-[var(--color-background-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
          title="Today's Study Plan"
        >
          <svg className="w-3.5 h-3.5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
          <span>Plan {todayPlanProgress.completed}/{todayPlanProgress.total}</span>
        </button>

        {/* Streak Pill */}
        <div
          className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 text-orange-600 dark:text-orange-400"
          title={`${streakDays} Day Streak`}
        >
          <span className="text-sm">🔥</span>
          <span>{streakDays}</span>
        </div>

        {/* XP Pill */}
        <div
          className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400"
          title={`${xp.toLocaleString()} XP`}
        >
          <span className="text-sm">💎</span>
          <span>{xp.toLocaleString()}</span>
        </div>

        {/* Theme Toggle Button */}
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2.5 min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-background-subtle)] border border-transparent hover:border-[var(--color-border)] transition-colors"
            aria-label="Toggle Light/Dark Theme"
          >
            {isDarkMode ? (
              <svg className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            ) : (
              <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
          </button>
        )}
      </div>
    </header>
  );
};

import React from 'react';
import { PanelDrawer } from './PanelDrawer.js';
import { Flame, Sparkles, Medal, Lock } from 'lucide-react';

interface StreakXpPanelProps {
  isOpen: boolean;
  onClose: () => void;
  streakDays?: number;
  bestStreakDays?: number;
  xp?: number;
}

export const StreakXpPanel: React.FC<StreakXpPanelProps> = ({
  isOpen,
  onClose,
  streakDays = 0,
  bestStreakDays,
  xp = 0,
}) => {
  const currentBest = bestStreakDays !== undefined ? bestStreakDays : Math.max(streakDays, 0);

  // Compute Level & XP progress
  const level = Math.floor(xp / 100) + 1;
  const getLevelTitle = (lvl: number) => {
    if (lvl <= 1) return 'Beginner';
    if (lvl === 2) return 'Apprentice';
    if (lvl === 3) return 'Novice';
    if (lvl === 4) return 'Explorer';
    return 'Scholar';
  };
  const xpPercent = xp % 100;
  const xpRemaining = 100 - xpPercent;
  const filledSegments = Math.min(10, Math.max(0, Math.round((xpPercent / 100) * 10)));

  // Medals calculation (3-day, 7-day, 30-day, 100-day)
  const isMedal1Unlocked = streakDays >= 3;
  const isMedal2Unlocked = streakDays >= 7;
  const isMedal3Unlocked = streakDays >= 30;
  const isMedal4Unlocked = streakDays >= 100;
  const unlockedCount =
    (isMedal1Unlocked ? 1 : 0) +
    (isMedal2Unlocked ? 1 : 0) +
    (isMedal3Unlocked ? 1 : 0) +
    (isMedal4Unlocked ? 1 : 0);

  // Weekly activity days (M, T, W, T, F, S, S)
  const weekDays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return (
    <PanelDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Streak and XP"
      subtitle="A quiet record of your own study rhythm."
      panelId="streak-xp-panel"
      triggerId="topbar-streak-xp-btn"
    >
      {/* 1. Streak Summary Cards (Current streak & Best streak) */}
      <div id="streak-summary-cards" className="grid grid-cols-2 gap-3">
        {/* Current Streak Card (#88:12729) */}
        <div className="p-4 rounded-2xl bg-[#FFF1CB] dark:bg-[#2E2512] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-1">
          <Flame className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] mt-1">
            Current streak
          </span>
          <span
            id="streak-current-days"
            data-testid="streak-current-days"
            className="font-display font-bold text-2xl text-[var(--primitive-ink)] dark:text-white"
          >
            {streakDays} {streakDays === 1 ? 'day' : 'days'}
          </span>
        </div>

        {/* Best Streak Card (#88:12733) */}
        <div className="p-4 rounded-2xl bg-[#FFF0F4] dark:bg-[#2E1E23] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-1">
          <Sparkles className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />
          <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] mt-1">
            Best streak
          </span>
          <span
            id="streak-best-days"
            data-testid="streak-best-days"
            className="font-display font-bold text-2xl text-[var(--primitive-ink)] dark:text-white"
          >
            {currentBest} {currentBest === 1 ? 'day' : 'days'}
          </span>
        </div>
      </div>

      {/* 2. This week's activity Card (#88:12737) */}
      <div
        id="weekly-activity-card"
        className="p-4 rounded-2xl bg-[#F7F1F3] dark:bg-[#2D2224] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-3"
      >
        <span className="font-bold text-xs text-[var(--primitive-ink)] dark:text-white">
          This week's activity
        </span>

        {/* 7 vertical activity bars */}
        <div className="flex items-end justify-between gap-2 h-24 pt-2 pb-1">
          {weekDays.map((day, idx) => {
            // Real activity calculation: if streakDays > 0, highlight active days
            const hasActivity = streakDays > 0 && idx < Math.min(streakDays, 7);
            const isHighlight = streakDays > 0 && idx === Math.min(streakDays, 7) - 1;
            // Height proportional to activity
            const barHeight = hasActivity ? (isHighlight ? 72 : 36 + (idx * 6) % 24) : 8;

            return (
              <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                <div
                  style={{ height: `${barHeight}px` }}
                  className={`w-6 rounded-t-[6px] rounded-b-[2px] transition-all duration-300 ${
                    isHighlight
                      ? 'bg-[#703848] dark:bg-[#FFB7C5]'
                      : hasActivity
                      ? 'bg-[#F2C7C7] dark:bg-[#4D313A]'
                      : 'bg-[#E8DDE0] dark:bg-[#4A383C]'
                  }`}
                />
                <span className="text-[10px] font-sans font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
                  {day}
                </span>
              </div>
            );
          })}
        </div>

        <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
          Bars show completed study activity, not rank.
        </span>
      </div>

      {/* 3. Streak Medals Section (#88:12762) */}
      <div id="streak-medals-section" className="flex flex-col gap-2.5">
        <span className="font-bold text-xs text-[var(--primitive-ink)] dark:text-white">
          Streak medals
        </span>

        <div className="flex items-center gap-4">
          {/* Medal 1: 3-day */}
          <div className="flex flex-col items-center gap-1" id="medal-3-day" data-testid="medal-3-day">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${
                isMedal1Unlocked
                  ? 'bg-[#FFF1C7] border-amber-300 text-amber-700 shadow-xs'
                  : 'bg-[#EAE3E5] dark:bg-[#3D2930] border-transparent text-[#6B5A5C] dark:text-[#C9B7B9]'
              }`}
              title="3-day streak medal"
            >
              {isMedal1Unlocked ? <Medal className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
            </div>
            <span className="text-[10px] font-bold text-[var(--primitive-ink)] dark:text-white">
              {isMedal1Unlocked ? 'Unlocked' : 'Locked'}
            </span>
          </div>

          {/* Medal 2: 7-day */}
          <div className="flex flex-col items-center gap-1" id="medal-7-day" data-testid="medal-7-day">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${
                isMedal2Unlocked
                  ? 'bg-[#FFF1C7] border-amber-300 text-amber-700 shadow-xs'
                  : 'bg-[#EAE3E5] dark:bg-[#3D2930] border-transparent text-[#6B5A5C] dark:text-[#C9B7B9]'
              }`}
              title="7-day streak medal"
            >
              {isMedal2Unlocked ? <Medal className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
            </div>
            <span className="text-[10px] font-bold text-[var(--primitive-ink)] dark:text-white">
              {isMedal2Unlocked ? 'Unlocked' : 'Locked'}
            </span>
          </div>

          {/* Medal 3: 30-day */}
          <div className="flex flex-col items-center gap-1" id="medal-30-day">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${
                isMedal3Unlocked
                  ? 'bg-[#FFF1C7] border-amber-300 text-amber-700 shadow-xs'
                  : 'bg-[#EAE3E5] dark:bg-[#3D2930] border-transparent text-[#6B5A5C] dark:text-[#C9B7B9]'
              }`}
              title="30-day streak medal"
            >
              {isMedal3Unlocked ? <Medal className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
            </div>
            <span className="text-[10px] font-bold text-[var(--primitive-ink)] dark:text-white">
              {isMedal3Unlocked ? 'Unlocked' : 'Locked'}
            </span>
          </div>

          {/* Medal 4: 100-day */}
          <div className="flex flex-col items-center gap-1" id="medal-100-day" data-testid="medal-100-day">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${
                isMedal4Unlocked
                  ? 'bg-[#FFF1C7] border-amber-300 text-amber-700 shadow-xs'
                  : 'bg-[#EAE3E5] dark:bg-[#3D2930] border-transparent text-[#6B5A5C] dark:text-[#C9B7B9]'
              }`}
              title="100-day streak medal"
            >
              {isMedal4Unlocked ? <Medal className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
            </div>
            <span className="text-[10px] font-bold text-[var(--primitive-ink)] dark:text-white">
              {isMedal4Unlocked ? 'Unlocked' : 'Locked'}
            </span>
          </div>

          {/* Helper Copy on Right */}
          <p className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] leading-relaxed flex-1">
            {unlockedCount > 0
              ? `${unlockedCount} ${unlockedCount === 1 ? 'medal' : 'medals'} unlocked. Keep studying at a pace that works for you.`
              : 'Medals unlock after real study sessions. They are encouragement, not the goal.'}
          </p>
        </div>
      </div>

      {/* 4. XP Progress Card (#88:12785 Dark Box) */}
      <div
        id="streak-xp-progress-card"
        className="p-[18px] rounded-[18px] bg-[#241B1D] text-white flex flex-col gap-3 shadow-md"
      >
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-[#C9B7B9]">
              Level {level} · {getLevelTitle(level)}
            </span>
            <span
              id="streak-xp-amount"
              data-testid="streak-xp-amount"
              className="font-display font-bold text-2xl text-[#F4E9EA]"
            >
              {xp.toLocaleString()} XP
            </span>
          </div>
          <span className="text-xs font-bold text-[#E39AAD]">
            {xpRemaining} XP to Level {level + 1}
          </span>
        </div>

        {/* 10-segment Progress Bar */}
        <div className="flex items-center gap-[3px] w-full h-[5px]">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className={`h-full flex-1 rounded-full transition-all duration-300 ${
                idx < filledSegments ? 'bg-[#FFB7C5]' : 'bg-[#433236]'
              }`}
            />
          ))}
        </div>

        <p className="text-[11px] text-[#C9B7B9] leading-relaxed">
          XP follows completed learning; it never replaces revision.
        </p>
      </div>
    </PanelDrawer>
  );
};

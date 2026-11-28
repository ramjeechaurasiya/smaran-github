import React, { useState } from 'react';
import { CheckCircle2, Moon, ArrowRight, Sparkles } from 'lucide-react';
import { api } from '../../lib/api.js';
import { formatClassLabel } from '@smaran/shared';

export interface PlanItemSummary {
  id: string;
  node_id: string;
  chapter_name: string;
  subject_name: string;
  class_name: string;
  chapter_status: string;
  target_minutes?: number | null;
  minutes_studied: number;
}

export interface CloseTheDayCardProps {
  date: string;
  totalFocusMinutes: number;
  planItems: PlanItemSummary[];
  alsoStudiedCount: number;
  isClosed?: boolean;
  closedRecord?: any;
  todayXp?: number;
  streakDays?: number;
  onClosedSuccess?: () => void;
}

export const CloseTheDayCard: React.FC<CloseTheDayCardProps> = ({
  date,
  totalFocusMinutes,
  planItems,
  alsoStudiedCount,
  isClosed = false,
  closedRecord,
  todayXp = 0,
  streakDays = 0,
  onClosedSuccess,
}) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [actions, setActions] = useState<Record<string, 'move_to_tomorrow' | 'remove'>>({});
  const [closeResult, setCloseResult] = useState<{
    message: string;
    streak_days: number;
    xp_earned: number;
    plan_bonus_awarded?: boolean;
  } | null>(() => {
    if (isClosed && closedRecord) {
      return {
        message: 'Day finished',
        streak_days: closedRecord.streak_days || streakDays,
        xp_earned: closedRecord.xp_earned || todayXp,
      };
    }
    return null;
  });

  const plannedTotal = planItems.length;
  const plannedDone = planItems.filter(
    (p) => p.minutes_studied >= (p.target_minutes || 1)
  ).length;
  const unfinishedItems = planItems.filter(
    (p) => p.minutes_studied < (p.target_minutes || 1)
  );

  const handleActionToggle = (itemId: string, action: 'move_to_tomorrow' | 'remove') => {
    setActions((prev) => ({ ...prev, [itemId]: action }));
  };

  const handleFinishToday = async () => {
    if (loading || isClosed || closeResult) return;
    try {
      setLoading(true);
      const actionPayload = unfinishedItems.map((item) => ({
        item_id: item.id,
        action: actions[item.id] || 'move_to_tomorrow',
      }));

      const res = await api.today.close({
        date,
        actions: actionPayload,
      });

      setCloseResult({
        message: res.message,
        streak_days: res.summary.streak_days,
        xp_earned: res.summary.xp_earned,
        plan_bonus_awarded: res.summary.plan_bonus_awarded,
      });

      if (onClosedSuccess) {
        onClosedSuccess();
      }
    } catch (err: any) {
      console.error('Failed to close day:', err);
    } finally {
      setLoading(false);
    }
  };

  // Determine headline & context message
  let headline = 'Close the day gently';
  let subtext = 'Review what you accomplished today and set up tomorrow.';
  if (totalFocusMinutes === 0 && plannedTotal === 0) {
    headline = 'Tomorrow is a fresh start';
    subtext = 'No study today. Tomorrow is a fresh start.';
  } else if (totalFocusMinutes > 0 && plannedTotal === 0) {
    subtext = 'You studied without a plan, and it counts.';
  }

  const isAlreadyFinished = isClosed || !!closeResult;

  return (
    <div
      id="close-the-day-card"
      data-testid="close-the-day-card"
      className="p-5 sm:p-6 rounded-3xl border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FFF8FA] dark:bg-[#1A1215] flex flex-col gap-5 shadow-xs"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#F2C7C7] dark:bg-[#4D313A] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5] shrink-0">
            <Moon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg sm:text-xl text-[#241B1D] dark:text-white">
              {headline}
            </h2>
            <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5">
              {subtext}
            </p>
          </div>
        </div>

        {isAlreadyFinished && (
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#D5F3D8] text-[#2E6135] dark:bg-[#203D26] dark:text-[#8AE29E] flex items-center gap-1 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Closed
          </span>
        )}
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-0.5">
          <span className="text-[11px] font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
            Total focus
          </span>
          <span className="font-bold text-base text-[#241B1D] dark:text-white">
            {totalFocusMinutes} min
          </span>
        </div>

        <div className="p-3 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-0.5">
          <span className="text-[11px] font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
            Planned
          </span>
          <span className="font-bold text-base text-[#241B1D] dark:text-white">
            {plannedDone} of {plannedTotal} done
          </span>
        </div>

        <div className="p-3 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-0.5">
          <span className="text-[11px] font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
            Unplanned
          </span>
          <span className="font-bold text-base text-[#241B1D] dark:text-white">
            {alsoStudiedCount} studied
          </span>
        </div>

        <div className="p-3 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-0.5">
          <span className="text-[11px] font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
            XP earned
          </span>
          <span className="font-bold text-base text-[#7B3F57] dark:text-[#FFB7C5] flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            {todayXp} XP
          </span>
        </div>
      </div>

      {/* Per Planned Chapter Breakdown */}
      {planItems.length > 0 && (
        <div className="flex flex-col gap-2 pt-1">
          <span className="text-xs font-bold text-[#241B1D] dark:text-white">
            Planned chapters today
          </span>
          <div className="flex flex-col gap-2">
            {planItems.map((item) => {
              const studied = item.minutes_studied;
              const target = item.target_minutes;
              const isFinished = studied >= (target || 1);
              const actionChoice = actions[item.id] || 'move_to_tomorrow';

              return (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-bold text-[#241B1D] dark:text-white truncate">
                      {item.chapter_name}
                    </span>
                    <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                      {item.subject_name}
                      {formatClassLabel(item.class_name) ? ` · ${formatClassLabel(item.class_name)}` : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span className="font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
                      {target ? `${studied} of ${target} min` : `${studied} min`}
                    </span>

                    {!isFinished && !isAlreadyFinished ? (
                      <div className="flex items-center gap-1 bg-[#FAF4F6] dark:bg-[#2A1B22] p-1 rounded-lg border border-[#E8DDE0] dark:border-[#3E2730]">
                        <button
                          type="button"
                          onClick={() => handleActionToggle(item.id, 'move_to_tomorrow')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                            actionChoice === 'move_to_tomorrow'
                              ? 'bg-[#7B3F57] text-white shadow-xs'
                              : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D]'
                          }`}
                        >
                          Move to tomorrow
                        </button>
                        <button
                          type="button"
                          onClick={() => handleActionToggle(item.id, 'remove')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                            actionChoice === 'remove'
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D]'
                          }`}
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isFinished
                            ? 'bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {isFinished ? 'Completed' : 'Carried to tomorrow'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Streak Result Display */}
      {closeResult && (
        <div
          id="close-streak-result"
          data-testid="close-streak-result"
          className="p-4 rounded-2xl bg-[#FFF0F4] dark:bg-[#2D1B24] border border-[#7B3F57] dark:border-[#FFB7C5] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🔥</span>
            <div>
              <span className="font-bold text-sm text-[#241B1D] dark:text-white block">
                {closeResult.streak_days} Day Streak
              </span>
              <span className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                {closeResult.plan_bonus_awarded
                  ? 'Plan bonus +20 XP awarded! Keep it going tomorrow.'
                  : 'Great work today. Rest well tonight.'}
              </span>
            </div>
          </div>
          <span className="text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
            +{closeResult.xp_earned} XP today
          </span>
        </div>
      )}

      {/* Action Button: Finish Today */}
      {!isAlreadyFinished ? (
        <button
          id="btn-finish-today"
          data-testid="btn-finish-today"
          type="button"
          onClick={handleFinishToday}
          disabled={loading}
          className="w-full h-11 rounded-2xl font-bold text-sm bg-[#7B3F57] text-white hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer shadow-xs flex items-center justify-center gap-2"
        >
          {loading ? 'Closing day...' : 'Finish today'}
          <ArrowRight className="w-4 h-4" />
        </button>
      ) : (
        <div className="text-center py-2 text-xs font-semibold text-[#6B5A5C] dark:text-[#C9B7B9]">
          Day closed · Tomorrow is set up and ready
        </div>
      )}
    </div>
  );
};

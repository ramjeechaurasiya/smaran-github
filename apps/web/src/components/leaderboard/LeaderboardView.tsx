// apps/web/src/components/leaderboard/LeaderboardView.tsx
// TASK P7-A: Screen 16 Leaderboard View
// Figma Batch 7 / Screen 16 Leaderboard (#107:56005)

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Trophy, 
  Flame, 
  ArrowUp, 
  ArrowDown, 
  Minus, 
  AlertCircle, 
  RefreshCw, 
  ShieldCheck, 
  UserCheck, 
  BookOpen
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { UserAvatar } from '../profile/UserAvatar.js';

const CYCLING_COLORS = [
  '#6DB8FF',
  '#A8E08A',
  '#FFC66B',
  '#B79CFF',
  '#FF9DC0',
  '#5FD6C8',
];

interface LeaderboardEntry {
  rank: number;
  display_name: string;
  avatar_choice: string;
  avatar_type?: 'emoji' | 'preset' | 'initial';
  avatar_bg?: string;
  points: number;
  streak_days: number;
  trend: 'up' | 'down' | 'same';
  is_current_user: boolean;
}

interface LeaderboardData {
  period: string;
  exam: string;
  total_participants: number;
  entries: LeaderboardEntry[];
  current_user: {
    rank: number;
    points: number;
    streak_days: number;
    trend: 'up' | 'down' | 'same';
    opted_in: boolean;
    display_name: string;
    is_in_top_20: boolean;
  };
}

export const LeaderboardView: React.FC = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<'weekly' | 'all_time'>('weekly');
  const [exam, setExam] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<LeaderboardData | null>(null);

  // Quick opt-in inline state
  const [showOptInForm, setShowOptInForm] = useState(false);
  const [nicknameInput, setNicknameInput] = useState('');
  const [optInSaving, setOptInSaving] = useState(false);
  const [optInError, setOptInError] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await api.leaderboard.get({ period, exam });
      setData(res);
      setNicknameInput(res.current_user.display_name === 'You' ? '' : res.current_user.display_name);
    } catch (err: any) {
      console.error('[LeaderboardView] fetch error:', err);
      setLoadError(err.message || 'Failed to load leaderboard');
    } finally {
      setLoading(false);
    }
  }, [period, exam]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  const handleQuickOptIn = async (shouldOptIn: boolean) => {
    try {
      setOptInSaving(true);
      setOptInError(null);
      await api.leaderboard.updateSettings({
        opted_in: shouldOptIn,
        display_name: shouldOptIn ? nicknameInput.trim() : '',
      });
      setShowOptInForm(false);
      await fetchLeaderboard();
    } catch (err: any) {
      console.error('[LeaderboardView] opt-in error:', err);
      setOptInError(err.message || 'Failed to update leaderboard settings');
    } finally {
      setOptInSaving(false);
    }
  };

  return (
    <div id="leaderboard-container" className="flex flex-col gap-6 w-full max-w-4xl mx-auto animate-fadeIn">
      {/* Header matching Figma #107:56071 */}
      <div className="flex flex-col gap-1">
        <h1 id="leaderboard-heading" className="font-display font-bold text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          A little encouragement, not a competition
        </h1>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Streaks and XP stay secondary to revision. Focus on steady daily progress.
        </p>
      </div>

      {/* Filter and Period Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-3 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs">
        {/* Period Selector Tabs */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#F7F1F3] dark:bg-[#2D2124]">
          <button
            type="button"
            id="tab-period-weekly"
            data-testid="tab-period-weekly"
            onClick={() => setPeriod('weekly')}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              period === 'weekly'
                ? 'bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] shadow-xs'
                : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-[var(--primitive-ink)] dark:hover:text-white'
            }`}
          >
            This week
          </button>
          <button
            type="button"
            id="tab-period-all-time"
            data-testid="tab-period-all-time"
            onClick={() => setPeriod('all_time')}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              period === 'all_time'
                ? 'bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] shadow-xs'
                : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-[var(--primitive-ink)] dark:hover:text-white'
            }`}
          >
            All time
          </button>
        </div>

        {/* Exam Target Filter Dropdown */}
        <div className="flex items-center gap-2">
          <label htmlFor="select-exam-filter" className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Exam target:
          </label>
          <select
            id="select-exam-filter"
            data-testid="select-exam-filter"
            value={exam}
            onChange={(e) => setExam(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold bg-[#F7F1F3] dark:bg-[#2D2124] text-[var(--primitive-ink)] dark:text-white border border-[#E8DDE0] dark:border-[#4A383C] cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-[#7B3F57]"
          >
            <option value="all">All exams</option>
            <option value="boards">Boards (CBSE/ICSE)</option>
            <option value="jee">JEE Main & Adv</option>
            <option value="neet">NEET</option>
            <option value="ssc">SSC</option>
            <option value="banking">Banking</option>
          </select>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div
          id="leaderboard-skeleton"
          data-testid="leaderboard-skeleton"
          className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] animate-pulse flex flex-col gap-4 min-h-[300px]"
        >
          <div className="h-6 w-48 bg-gray-200 dark:bg-gray-700 rounded-lg" />
          <div className="flex flex-col gap-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 w-full bg-gray-100 dark:bg-gray-800 rounded-xl" />
            ))}
          </div>
        </div>
      )}

      {/* Error State with Retry */}
      {!loading && loadError && (
        <div
          id="leaderboard-error"
          data-testid="leaderboard-error"
          className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-col items-center justify-center gap-3 text-center"
        >
          <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
          <h4 className="font-bold text-base text-red-800 dark:text-red-200">Unable to load leaderboard</h4>
          <p className="text-xs text-red-700 dark:text-red-300 max-w-sm">{loadError}</p>
          <button
            type="button"
            id="btn-leaderboard-retry"
            data-testid="btn-leaderboard-retry"
            onClick={fetchLeaderboard}
            className="min-h-[44px] flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Main Content when loaded successfully */}
      {!loading && !loadError && data && (
        <div className="flex flex-col gap-6">
          {/* Privacy Opt-in Banner (if student is NOT opted in) */}
          {!data.current_user.opted_in && (
            <div
              id="card-leaderboard-optin-prompt"
              className="p-4 sm:p-5 rounded-2xl bg-[#FFF0F4] dark:bg-[#3D2930] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <ShieldCheck className="w-6 h-6 text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1">
                  <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                    Join the student leaderboard
                  </span>
                  <span id="privacy-leaderboard-notice" className="text-xs text-[#7B3F57] dark:text-[#FFB7C5] max-w-xl">
                    Minors study here. Only your nickname, avatar, streak and points are shown to others. Your email, phone and real name are never displayed.
                  </span>
                </div>
              </div>

              {!showOptInForm ? (
                <button
                  type="button"
                  id="btn-open-optin-form"
                  onClick={() => setShowOptInForm(true)}
                  className="min-h-[44px] shrink-0 px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] hover:opacity-90 transition-opacity cursor-pointer flex items-center gap-2"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Choose nickname</span>
                </button>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    id="input-leaderboard-name"
                    data-testid="input-leaderboard-name"
                    placeholder="Nickname (3-20 chars)"
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    maxLength={20}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#241B1D] text-[var(--primitive-ink)] dark:text-white border border-[#E8DDE0] dark:border-[#4A383C] focus:ring-2 focus:ring-[#7B3F57]"
                  />
                  <button
                    type="button"
                    id="btn-save-leaderboard-settings"
                    data-testid="btn-save-leaderboard-settings"
                    disabled={optInSaving || nicknameInput.trim().length < 3}
                    onClick={() => handleQuickOptIn(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] disabled:opacity-50 cursor-pointer"
                  >
                    {optInSaving ? 'Saving...' : 'Join now'}
                  </button>
                  <button
                    type="button"
                    id="btn-cancel-optin-form"
                    onClick={() => setShowOptInForm(false)}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
              {optInError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 w-full">{optInError}</p>
              )}
            </div>
          )}

          {/* Empty State */}
          {data.entries.length === 0 ? (
            <div
              id="leaderboard-empty"
              data-testid="leaderboard-empty"
              className="p-10 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col items-center justify-center gap-4 text-center"
            >
              <div className="w-16 h-16 rounded-full bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5]">
                <Trophy className="w-8 h-8" />
              </div>
              <div className="flex flex-col gap-1 max-w-sm">
                <h4 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                  No classmates on this board yet
                </h4>
                <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  No classmates on this board yet. Be the first to earn points today!
                </p>
              </div>
              <button
                type="button"
                id="btn-empty-action"
                data-testid="btn-empty-action"
                onClick={() => navigate('/study')}
                className="min-h-[44px] flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>Start a study session to earn your first XP</span>
              </button>
            </div>
          ) : (
            /* Leaderboard Table matching Figma #107:56006 */
            <div
              id="leaderboard-table"
              data-testid="leaderboard-table"
              className="rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs overflow-hidden flex flex-col"
            >
              {/* Table Header */}
              <div id="leaderboard-header-row" className="grid grid-cols-12 px-4 sm:px-6 py-3 border-b border-[#E8DDE0] dark:border-[#4A383C] text-[11px] font-bold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] uppercase tracking-wider bg-[#FAF5F7] dark:bg-[#2A1F22]">
                <div className="col-span-2 sm:col-span-1 text-center">Rank</div>
                <div className="col-span-6 sm:col-span-6">Student</div>
                <div className="col-span-2 sm:col-span-2 text-center">Streak</div>
                <div className="col-span-2 sm:col-span-3 text-right">Points</div>
              </div>

              {/* Rows */}
              <div className="flex flex-col divide-y divide-[#E8DDE0] dark:divide-[#3D2C30]">
                {data.entries.map((entry, idx) => {
                  const bandColor = CYCLING_COLORS[idx % CYCLING_COLORS.length];
                  return (
                    <div
                      key={entry.rank}
                      id={`leaderboard-row-${entry.rank}`}
                      data-testid={`leaderboard-row-${entry.rank}`}
                      className={`grid grid-cols-12 items-center px-4 sm:px-6 py-3.5 transition-colors leaderboard-row ${
                        entry.is_current_user
                          ? 'bg-[#FFF0F4] dark:bg-[#3D2930] font-semibold highlight-current-user'
                          : 'hover:bg-gray-50/50 dark:hover:bg-gray-800/20'
                      }`}
                    >
                      {/* Rank badge with cycling band color */}
                      <div className="col-span-2 sm:col-span-1 flex items-center justify-center">
                        <span
                          className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shadow-2xs"
                          style={{ backgroundColor: bandColor, color: '#1A1A1A' }}
                        >
                          {entry.rank}
                        </span>
                      </div>

                      {/* Student nickname and trend arrow */}
                      <div className="col-span-6 sm:col-span-6 flex items-center gap-3">
                        <UserAvatar
                          avatarType={entry.avatar_type === 'emoji' || entry.avatar_type === 'preset' ? entry.avatar_type : null}
                          avatarValue={entry.avatar_choice}
                          avatarBg={entry.avatar_bg || '#EADEDE'}
                          initials={entry.display_name.charAt(0).toUpperCase()}
                          size="sm"
                          className="w-8 h-8"
                        />
                        <div className="flex items-center gap-2">
                          <span className="leaderboard-name font-bold text-sm text-[var(--primitive-ink)] dark:text-white truncate max-w-[140px] sm:max-w-xs">
                            {entry.display_name}
                          </span>
                          {entry.is_current_user && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#7B3F57] text-white dark:bg-[#FFB7C5] dark:text-[#241B1D]">
                              You
                            </span>
                          )}
                          {/* Trend indicator */}
                          {entry.trend === 'up' && (
                            <span title="Moved up" className="text-emerald-600 dark:text-emerald-400 flex items-center">
                              <ArrowUp className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {entry.trend === 'down' && (
                            <span title="Moved down" className="text-rose-600 dark:text-rose-400 flex items-center">
                              <ArrowDown className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {entry.trend === 'same' && (
                            <span title="No change" className="text-gray-400 dark:text-gray-500 flex items-center">
                              <Minus className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Streak flame */}
                      <div className="col-span-2 sm:col-span-2 flex items-center justify-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                        <Flame className="w-4 h-4 fill-amber-500 text-amber-500" />
                        <span>{entry.streak_days}d</span>
                      </div>

                      {/* Points / XP */}
                      <div className="leaderboard-points col-span-2 sm:col-span-3 flex items-center justify-end gap-1 text-right font-display font-bold text-sm sm:text-base text-[#7B3F57] dark:text-[#FFB7C5]">
                        <span>{entry.points.toLocaleString()}</span>
                        <span className="text-xs font-normal text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                          XP
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pinned Current User Row (When outside top 20 or private) */}
              {!data.current_user.is_in_top_20 && (
                <div
                  id="pinned-user-row"
                  data-testid="pinned-user-row"
                  className="p-4 bg-[#FAF5F7] dark:bg-[#2D2124] border-t-2 border-[#7B3F57] dark:border-[#FFB7C5] flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#7B3F57] text-white dark:bg-[#FFB7C5] dark:text-[#241B1D] flex items-center justify-center font-bold text-xs">
                      #{data.current_user.rank}
                    </div>
                    <div className="flex flex-col">
                      <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                        {data.current_user.opted_in
                          ? `You are #${data.current_user.rank} of ${data.total_participants}`
                          : `Your rank (only you can see this): #${data.current_user.rank} of ${data.total_participants}`}
                      </span>
                      <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        {data.current_user.opted_in
                          ? 'Keep studying to break into the Top 20!'
                          : 'Join the leaderboard in Settings to share your progress publicly.'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                      <Flame className="w-4 h-4 fill-amber-500 text-amber-500" />
                      <span>{data.current_user.streak_days}d</span>
                    </div>
                    <div className="font-display font-bold text-sm sm:text-base text-[#7B3F57] dark:text-[#FFB7C5]">
                      {data.current_user.points.toLocaleString()} XP
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};


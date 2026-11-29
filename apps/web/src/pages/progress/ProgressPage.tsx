import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell.js';
import { ProgressHeatmapPage } from './ProgressHeatmapPage.js';
import { WeeklyReportPage } from '../reports/WeeklyReportPage.js';
import { LeaderboardView } from '../../components/leaderboard/LeaderboardView.js';
import { Calendar, BarChart2, Trophy } from 'lucide-react';

export const ProgressPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') === 'weekly' ? 'weekly' : searchParams.get('tab') === 'leaderboard' ? 'leaderboard' : 'heatmap';

  const handleSelectTab = (tab: 'heatmap' | 'weekly' | 'leaderboard') => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next);
  };

  return (
    <AppShell pageTitle="Progress">
      <div id="progress-page-container" className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-4 flex flex-col gap-4 animate-fadeIn">
        {/* Progress Sub-Tabs Bar */}
        <div
          id="progress-subtabs-bar"
          data-testid="progress-subtabs-bar"
          className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#F7F1F3] dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] self-start"
        >
          <button
            type="button"
            id="subtab-heatmap"
            data-testid="subtab-heatmap"
            onClick={() => handleSelectTab('heatmap')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
              currentTab === 'heatmap'
                ? 'bg-[#7B3F57] text-white shadow-xs dark:bg-[#FFB7C5] dark:text-[#241B1D]'
                : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Activity Heatmap</span>
          </button>

          <button
            type="button"
            id="subtab-weekly"
            data-testid="subtab-weekly"
            onClick={() => handleSelectTab('weekly')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
              currentTab === 'weekly'
                ? 'bg-[#7B3F57] text-white shadow-xs dark:bg-[#FFB7C5] dark:text-[#241B1D]'
                : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white'
            }`}
          >
            <BarChart2 className="w-4 h-4" />
            <span>Weekly Report</span>
          </button>

          <button
            type="button"
            id="subtab-leaderboard"
            data-testid="subtab-leaderboard"
            onClick={() => handleSelectTab('leaderboard')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
              currentTab === 'leaderboard'
                ? 'bg-[#7B3F57] text-white shadow-xs dark:bg-[#FFB7C5] dark:text-[#241B1D]'
                : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span>Leaderboard</span>
          </button>
        </div>

        {/* Sub-Tab View Content */}
        {currentTab === 'heatmap' ? (
          <ProgressHeatmapPage hideAppShell />
        ) : currentTab === 'weekly' ? (
          <WeeklyReportPage hideAppShell />
        ) : (
          <LeaderboardView />
        )}
      </div>
    </AppShell>
  );
};

export default ProgressPage;


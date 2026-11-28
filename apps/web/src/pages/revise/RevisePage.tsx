import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell.js';
import { MistakeNotebookPage } from '../study/MistakeNotebookPage.js';
import { QuickRecallPage } from '../study/QuickRecallPage.js';
import { BookOpen, Sparkles } from 'lucide-react';

export const RevisePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') === 'recall' ? 'recall' : 'mistakes';

  const handleSelectTab = (tab: 'mistakes' | 'recall', itemId?: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    if (itemId) {
      next.set('item', itemId);
    } else {
      next.delete('item');
    }
    setSearchParams(next);
  };

  return (
    <AppShell pageTitle="Revise">
      <div id="revise-page-container" className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 flex flex-col gap-4">
        {/* Revise Sub-Tabs Bar */}
        <div
          id="revise-subtabs-bar"
          data-testid="revise-subtabs-bar"
          className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#F7F1F3] dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] self-start"
        >
          <button
            type="button"
            id="subtab-mistakes"
            data-testid="subtab-mistakes"
            onClick={() => handleSelectTab('mistakes')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
              currentTab === 'mistakes'
                ? 'bg-[#F43F5E] text-white shadow-xs'
                : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Mistake Notebook</span>
          </button>

          <button
            type="button"
            id="subtab-recall"
            data-testid="subtab-recall"
            onClick={() => handleSelectTab('recall')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
              currentTab === 'recall'
                ? 'bg-[#6366F1] text-white shadow-xs'
                : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Quick Recall</span>
          </button>
        </div>

        {/* Sub-Tab View Content */}
        {currentTab === 'mistakes' ? (
          <MistakeNotebookPage
            hideAppShell
            onOpenRecall={(itemId) => handleSelectTab('recall', itemId)}
          />
        ) : (
          <QuickRecallPage hideAppShell />
        )}
      </div>
    </AppShell>
  );
};

export default RevisePage;


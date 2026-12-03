import React, { useState } from 'react';
import { FIGURES_LIST, Figure } from '../../components/figures/index.js';
import { Moon, Sun } from 'lucide-react';

export const FiguresGalleryPage: React.FC = () => {
  const [isDark, setIsDark] = useState<boolean>(() => {
    return document.documentElement.classList.contains('dark');
  });
  const [sizeMode, setSizeMode] = useState<'both' | '120' | '64'>('both');
  const [accentColor, setAccentColor] = useState<string>('#6DB8FF');

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('smaran_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
      localStorage.setItem('smaran_theme', 'light');
    }
  };

  const physicsFigs = FIGURES_LIST.filter((f) => f.subject === 'physics');
  const mathsFigs = FIGURES_LIST.filter((f) => f.subject === 'maths');
  const chemBioFigs = FIGURES_LIST.filter((f) => f.subject === 'chemistry_biology');

  const renderSection = (title: string, items: typeof FIGURES_LIST) => (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between border-b border-[#E8DDE0] dark:border-[#3E2730] pb-2">
        <h2 className="text-sm font-bold tracking-wide uppercase text-[#7B3F57] dark:text-[#FFB7C5]">
          {title} ({items.length})
        </h2>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
        {items.map((fig) => (
          <div
            key={fig.id}
            data-testid="figure-card"
            className="flex flex-col items-center justify-between p-3.5 rounded-[12px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm hover:shadow-md transition-shadow gap-2 text-[#241B1D] dark:text-white"
          >
            {/* Display Figure(s) */}
            <div className="flex flex-col items-center justify-center w-full min-h-[90px] py-1 gap-2">
              {(sizeMode === 'both' || sizeMode === '120') && (
                <div className="flex flex-col items-center gap-1">
                  <Figure id={fig.id} size={100} accent={accentColor} />
                  {sizeMode === 'both' && (
                    <span className="text-[9px] text-[#6B5A5C] dark:text-[#B09FA3]">100px</span>
                  )}
                </div>
              )}
              {(sizeMode === 'both' || sizeMode === '64') && (
                <div className="flex flex-col items-center gap-1">
                  <Figure id={fig.id} size={64} accent={accentColor} />
                  {sizeMode === 'both' && (
                    <span className="text-[9px] text-[#6B5A5C] dark:text-[#B09FA3]">64px</span>
                  )}
                </div>
              )}
            </div>

            {/* Label and ID */}
            <div className="w-full flex flex-col items-center text-center gap-0.5 pt-1 border-t border-[#F2EAEC] dark:border-[#342228]">
              <span
                data-testid="figure-label"
                className="text-xs font-bold truncate max-w-full"
                title={fig.label}
              >
                {fig.label}
              </span>
              <code
                data-testid="figure-id"
                className="text-[10px] font-mono text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FAF7F8] dark:bg-[#1E1418] px-1.5 py-0.5 rounded border border-[#E8DDE0] dark:border-[#3E2730] truncate max-w-full"
              >
                {fig.id}
              </code>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div
      id="figures-gallery-page"
      data-testid="figures-gallery-page"
      className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#FAF7F8] dark:bg-[#1E1418] text-[#241B1D] dark:text-white p-4 sm:p-6 lg:p-8 flex flex-col gap-6"
    >
      {/* Top Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-[16px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#FFC66B] text-[#1A1A1A]">
              Dev Only
            </span>
            <h1 className="text-lg sm:text-xl font-bold">
              Illustration Figures Gallery
            </h1>
          </div>
          <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
            {FIGURE_IDS_COUNT} curated inline SVG figures (120×90 viewBox, line art, no external images, light and dark compatible).
          </p>
        </div>

        {/* Gallery Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Accent Color Selector */}
          <div className="flex items-center gap-1.5 text-xs bg-[#FAF7F8] dark:bg-[#1E1418] p-1.5 rounded-[8px] border border-[#E8DDE0] dark:border-[#3E2730]">
            <span className="text-[11px] font-semibold text-[#6B5A5C] dark:text-[#B09FA3]">Accent:</span>
            {['#6DB8FF', '#A8E08A', '#FFC66B', '#B79CFF', '#FF9DC0', '#5FD6C8'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setAccentColor(c)}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 rounded-full border ${accentColor === c ? 'ring-2 ring-[#7B3F57] dark:ring-white' : 'border-black/20'}`}
                title={c}
              />
            ))}
          </div>

          {/* Size Mode Toggle */}
          <div className="flex items-center bg-[#FAF7F8] dark:bg-[#1E1418] rounded-[8px] border border-[#E8DDE0] dark:border-[#3E2730] p-1 text-xs">
            <button
              type="button"
              onClick={() => setSizeMode('both')}
              className={`px-2 py-1 rounded text-xs font-semibold ${sizeMode === 'both' ? 'bg-[#7B3F57] text-white' : 'text-[#6B5A5C] dark:text-[#B09FA3]'}`}
            >
              Both
            </button>
            <button
              type="button"
              onClick={() => setSizeMode('120')}
              className={`px-2 py-1 rounded text-xs font-semibold ${sizeMode === '120' ? 'bg-[#7B3F57] text-white' : 'text-[#6B5A5C] dark:text-[#B09FA3]'}`}
            >
              120px
            </button>
            <button
              type="button"
              onClick={() => setSizeMode('64')}
              className={`px-2 py-1 rounded text-xs font-semibold ${sizeMode === '64' ? 'bg-[#7B3F57] text-white' : 'text-[#6B5A5C] dark:text-[#B09FA3]'}`}
            >
              64px
            </button>
          </div>

          {/* Theme Toggle Button */}
          <button
            id="btn-toggle-theme"
            data-testid="btn-toggle-theme"
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] text-[#241B1D] dark:text-white hover:bg-[#F2EAEC] dark:hover:bg-[#321B24] transition-colors flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer min-h-[44px] min-w-[44px]"
            title="Toggle theme (Light / Dark)"
          >
            {isDark ? <Sun className="w-4 h-4 text-[#FFC66B]" /> : <Moon className="w-4 h-4 text-[#7B3F57]" />}
            <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
          </button>
        </div>
      </div>

      {/* Figures Sections */}
      <div className="flex flex-col gap-6">
        {renderSection('Physics', physicsFigs)}
        {renderSection('Mathematics', mathsFigs)}
        {renderSection('Chemistry & Biology', chemBioFigs)}
      </div>
    </div>
  );
};

const FIGURE_IDS_COUNT = FIGURES_LIST.length;

export default FiguresGalleryPage;

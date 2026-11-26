import React from 'react';

export type NavItemKey = 'home' | 'study' | 'revise' | 'progress' | 'profile';

export interface LeftMenuItemProps {
  itemKey: NavItemKey;
  label: string;
  isActive: boolean;
  onClick: () => void;
  badge?: string | number;
  isMobile?: boolean;
}

export const LeftMenuItem: React.FC<LeftMenuItemProps> = ({
  itemKey,
  label,
  isActive,
  onClick,
  badge,
  isMobile = false,
}) => {
  const getIcon = () => {
    switch (itemKey) {
      case 'home':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
          </svg>
        );
      case 'study':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
        );
      case 'revise':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        );
      case 'progress':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
        );
      case 'profile':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        );
    }
  };

  if (isMobile) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`flex flex-col items-center justify-center flex-1 py-2 select-none transition-colors min-h-[44px] min-w-[44px] ${
          isActive
            ? 'text-[var(--color-primary-base)] font-semibold'
            : 'text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]'
        }`}
      >
        <span className="relative">
          {getIcon()}
          {badge !== undefined && (
            <span className="absolute -top-1 -right-2 px-1 py-0.2 bg-[var(--color-error)] text-white text-[9px] font-bold rounded-full">
              {badge}
            </span>
          )}
        </span>
        <span className="text-[10px] mt-1 tracking-tight">{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`
        w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-sm transition-all select-none min-h-[44px] min-w-[44px]
        ${
          isActive
            ? 'bg-[var(--color-primary-subtle)] text-[var(--color-primary-base)] font-semibold'
            : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-background-subtle)] hover:text-[var(--color-text-primary)]'
        }
      `}
    >
      <div className="flex items-center gap-3">
        <span className={isActive ? 'text-[var(--color-primary-base)]' : 'text-[var(--color-text-tertiary)]'}>
          {getIcon()}
        </span>
        <span>{label}</span>
      </div>

      {badge !== undefined && (
        <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-[var(--color-background-subtle)] text-[var(--color-text-secondary)]">
          {badge}
        </span>
      )}
    </button>
  );
};

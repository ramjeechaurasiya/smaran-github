import React from 'react';

export interface SessionData {
  id: string;
  isCurrent: boolean;
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'unknown';
  browser: string;
  os: string;
  locationCity?: string;
  locationCountry?: string;
  ipMasked?: string;
  createdAt: string; // ISO date or formatted
  lastActive: string; // ISO date or formatted
}

export interface SessionCardProps {
  session: SessionData;
  onRevoke?: (sessionId: string) => void;
  isRevoking?: boolean;
}

export const SessionCard: React.FC<SessionCardProps> = ({
  session,
  onRevoke,
  isRevoking = false,
}) => {
  const getDeviceIcon = () => {
    switch (session.deviceType) {
      case 'mobile':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <rect x="7" y="2" width="10" height="20" rx="2" strokeWidth={2} />
            <line x1="11" y1="18" x2="13" y2="18" strokeWidth={2} strokeLinecap="round" />
          </svg>
        );
      case 'tablet':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <rect x="4" y="2" width="16" height="20" rx="2" strokeWidth={2} />
            <line x1="11" y1="18" x2="13" y2="18" strokeWidth={2} strokeLinecap="round" />
          </svg>
        );
      case 'desktop':
      default:
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <rect x="2" y="3" width="20" height="14" rx="2" strokeWidth={2} />
            <line x1="8" y1="21" x2="16" y2="21" strokeWidth={2} strokeLinecap="round" />
            <line x1="12" y1="17" x2="12" y2="21" strokeWidth={2} strokeLinecap="round" />
          </svg>
        );
    }
  };

  const locationDisplay = session.locationCity
    ? `${session.locationCity}${session.locationCountry ? `, ${session.locationCountry}` : ''}`
    : 'Unknown location';

  return (
    <div className="flex items-center justify-between p-4 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl transition-all hover:border-[var(--color-border-hover,var(--color-border))]">
      <div className="flex items-start gap-3.5">
        <div className="p-2.5 rounded-lg bg-[var(--color-background-subtle)] text-[var(--color-text-secondary)]">
          {getDeviceIcon()}
        </div>

        <div className="flex flex-col text-left">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[var(--color-text-primary)]">
              {session.browser} on {session.os}
            </span>
            {session.isCurrent && (
              <span className="px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 rounded-full">
                This device
              </span>
            )}
          </div>

          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            {locationDisplay} {session.ipMasked ? `• IP: ${session.ipMasked}` : ''}
          </p>

          <p className="text-[11px] text-[var(--color-text-tertiary)] mt-1">
            Last active: {session.lastActive}
          </p>
        </div>
      </div>

      {!session.isCurrent && onRevoke && (
        <button
          type="button"
          onClick={() => onRevoke(session.id)}
          disabled={isRevoking}
          className="text-xs font-medium text-[var(--color-error)] hover:text-red-700 dark:hover:text-red-400 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
        >
          {isRevoking ? 'Logging out...' : 'Log out'}
        </button>
      )}
    </div>
  );
};

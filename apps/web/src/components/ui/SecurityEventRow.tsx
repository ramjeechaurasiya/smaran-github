import React from 'react';

export type SecurityEventType =
  | 'password_changed'
  | 'email_changed'
  | 'new_device_login'
  | 'two_factor_enabled'
  | 'two_factor_disabled'
  | 'session_revoked'
  | 'data_exported';

export interface SecurityEventData {
  id: string;
  type: SecurityEventType;
  title: string;
  description?: string;
  timestamp: string; // Formatted date & time
  location?: string;
}

export interface SecurityEventRowProps {
  event: SecurityEventData;
}

export const SecurityEventRow: React.FC<SecurityEventRowProps> = ({ event }) => {
  const getEventIcon = () => {
    switch (event.type) {
      case 'password_changed':
        return (
          <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        );
      case 'email_changed':
        return (
          <svg className="w-4 h-4 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
        );
      case 'new_device_login':
        return (
          <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
        );
      case 'two_factor_enabled':
      case 'two_factor_disabled':
        return (
          <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
        );
      case 'data_exported':
        return (
          <svg className="w-4 h-4 text-teal-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
        );
      default:
        return (
          <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
    }
  };

  return (
    <div className="flex items-center justify-between py-3.5 px-4 border-b border-[var(--color-border)] last:border-b-0 hover:bg-[var(--color-background-subtle)]/50 transition-colors">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] flex-shrink-0">
          {getEventIcon()}
        </div>

        <div className="flex flex-col text-left">
          <p className="text-sm font-medium text-[var(--color-text-primary)]">
            {event.title}
          </p>
          {event.description && (
            <p className="text-xs text-[var(--color-text-secondary)]">
              {event.description}
            </p>
          )}
          {event.location && (
            <p className="text-[11px] text-[var(--color-text-tertiary)]">
              {event.location}
            </p>
          )}
        </div>
      </div>

      <span className="text-xs text-[var(--color-text-tertiary)] font-mono flex-shrink-0">
        {event.timestamp}
      </span>
    </div>
  );
};

import React, { useEffect } from 'react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastProps {
  id: string;
  type?: ToastType;
  title: string;
  message?: string;
  duration?: number; // ms, default 4000
  onClose: (id: string) => void;
}

export const Toast: React.FC<ToastProps> = ({
  id,
  type = 'info',
  title,
  message,
  duration = 4000,
  onClose,
}) => {
  useEffect(() => {
    if (duration <= 0) return;
    const timer = setTimeout(() => onClose(id), duration);
    return () => clearTimeout(timer);
  }, [id, duration, onClose]);

  const typeConfig: Record<ToastType, { icon: React.ReactNode; border: string; bg: string }> = {
    success: {
      border: 'border-emerald-500',
      bg: 'bg-emerald-50 dark:bg-emerald-950/80',
      icon: (
        <svg className="w-5 h-5 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      ),
    },
    error: {
      border: 'border-red-500',
      bg: 'bg-red-50 dark:bg-red-950/80',
      icon: (
        <svg className="w-5 h-5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      ),
    },
    warning: {
      border: 'border-amber-500',
      bg: 'bg-amber-50 dark:bg-amber-950/80',
      icon: (
        <svg className="w-5 h-5 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      ),
    },
    info: {
      border: 'border-blue-500',
      bg: 'bg-blue-50 dark:bg-blue-950/80',
      icon: (
        <svg className="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
  };

  const current = typeConfig[type];

  return (
    <div
      role="alert"
      className={`flex items-start gap-3 p-4 rounded-xl border-l-4 shadow-lg bg-[var(--color-surface)] border-[var(--color-border)] ${current.border} max-w-sm w-full animate-slideIn`}
    >
      <div className="flex-shrink-0 mt-0.5">{current.icon}</div>
      <div className="flex-1 text-left">
        <h4 className="text-sm font-semibold text-[var(--color-text-primary)]">{title}</h4>
        {message && <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">{message}</p>}
      </div>
      <button
        type="button"
        onClick={() => onClose(id)}
        className="text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] p-0.5"
        aria-label="Dismiss toast"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
};

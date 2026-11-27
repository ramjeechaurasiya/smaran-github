import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface PanelDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  panelId: string;
  triggerId?: string;
  children: React.ReactNode;
}

export const PanelDrawer: React.FC<PanelDrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  panelId,
  triggerId,
  children,
}) => {
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Focus trap, Escape key listener, and return-focus on close
  useEffect(() => {
    if (!isOpen) return;

    // Focus the close button immediately when opened
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        if (!drawerRef.current) return;
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        const focusableElements = Array.from(focusable).filter(
          (el) => !el.hasAttribute('disabled') && el.offsetParent !== null
        );

        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (!drawerRef.current.contains(document.activeElement)) {
          e.preventDefault();
          firstElement.focus();
          return;
        }

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      // Return focus to the trigger button that opened this panel
      if (triggerId) {
        const triggerEl = document.getElementById(triggerId);
        if (triggerEl) {
          triggerEl.focus();
        }
      }
    };
  }, [isOpen, onClose, triggerId]);

  if (!isOpen) return null;

  const titleId = `${panelId}-title`;

  return (
    <>
      {/* 1. Dimmed Scrim (closes on click) */}
      <div
        id={`${panelId}-scrim`}
        data-testid={`${panelId}-scrim`}
        className="fixed inset-0 z-40 bg-[rgba(36,27,29,0.45)] dark:bg-black/60 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* 2. Slideover Drawer (500px on desktop, full width on mobile) */}
      <div
        ref={drawerRef}
        id={panelId}
        data-testid={panelId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fixed top-0 bottom-0 right-0 z-50 w-full sm:w-[500px] h-screen bg-white dark:bg-[#1E1719] border-l border-[#E8DDE0] dark:border-[#4A383C] shadow-[-12px_0px_28px_0px_rgba(36,27,29,0.18)] flex flex-col focus:outline-none overflow-hidden animate-fadeIn text-[var(--primitive-ink)] dark:text-[var(--primitive-off-white)]"
      >
        {/* Panel Header */}
        <header className="px-6 py-5 border-b border-[#E8DDE0] dark:border-[#3D2930] flex items-center justify-between shrink-0">
          <div className="flex flex-col gap-1 pr-4 min-w-0">
            <h2
              id={titleId}
              className="font-display font-bold text-2xl leading-tight text-[var(--primitive-ink)] dark:text-white truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <div
                id="panel-subtitle"
                data-testid="panel-subtitle"
                className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] truncate"
              >
                {subtitle}
              </div>
            )}
          </div>
          <button
            ref={closeBtnRef}
            id="panel-close-btn"
            data-testid="panel-close-btn"
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-[10px] bg-[#F7F1F3] dark:bg-[#2D2224] flex items-center justify-center text-[var(--primitive-ink)] dark:text-white hover:opacity-80 transition-opacity focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Panel Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-5">
          {children}
        </div>
      </div>
    </>
  );
};

import React from 'react';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  icon?: React.ReactNode;
  onRemove?: () => void;
  size?: 'sm' | 'md';
}

export const Chip: React.FC<ChipProps> = ({
  label,
  selected = false,
  onClick,
  disabled = false,
  icon,
  onRemove,
  size = 'md',
}) => {
  const isSmall = size === 'sm';

  return (
    <button
      type="button"
      onClick={!disabled ? onClick : undefined}
      disabled={disabled}
      className={`
        inline-flex items-center gap-1.5 rounded-full font-medium transition-all select-none min-h-[44px]
        ${isSmall ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm'}
        ${
          selected
            ? 'bg-[var(--color-primary-base)] text-white shadow-sm hover:bg-[var(--color-primary-dark)]'
            : 'bg-[var(--color-surface)] text-[var(--color-text-secondary)] border border-[var(--color-border)] hover:bg-[var(--color-background-subtle)] hover:text-[var(--color-text-primary)]'
        }
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
        focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-base)]/30
      `}
    >
      {icon && <span className="flex items-center justify-center">{icon}</span>}
      <span>{label}</span>
      {onRemove && (
        <span
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            if (!disabled) onRemove();
          }}
          className="ml-1 hover:text-white/80 focus:outline-none"
          aria-label={`Remove ${label}`}
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </span>
      )}
    </button>
  );
};

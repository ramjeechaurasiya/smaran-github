import React from 'react';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  size?: 'sm' | 'md';
}

export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
  size = 'md',
}) => {
  const toggleId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  const isSmall = size === 'sm';
  const trackWidth = isSmall ? 'w-9 h-5' : 'w-11 h-6';
  const thumbSize = isSmall ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const thumbTranslate = isSmall ? 'translate-x-4' : 'translate-x-5';

  return (
    <div className="flex items-center justify-between gap-4">
      {(label || description) && (
        <div className="flex flex-col text-left">
          {label && (
            <label
              htmlFor={toggleId}
              className={`text-sm font-medium ${
                disabled ? 'text-[var(--color-text-tertiary)]' : 'text-[var(--color-text-primary)] cursor-pointer'
              }`}
            >
              {label}
            </label>
          )}
          {description && (
            <span className="text-xs text-[var(--color-text-tertiary)]">
              {description}
            </span>
          )}
        </div>
      )}

      <button
        id={toggleId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`
          relative inline-flex items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-base)]/30
          ${trackWidth}
          ${checked ? 'bg-[var(--color-primary-base)]' : 'bg-[var(--color-border)]'}
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
        `}
      >
        <span
          className={`
            inline-block rounded-full bg-white shadow-sm transform transition-transform duration-200 ease-in-out
            ${thumbSize}
            ${checked ? thumbTranslate : 'translate-x-1'}
          `}
        />
      </button>
    </div>
  );
};

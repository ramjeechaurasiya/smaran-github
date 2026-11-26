import React, { forwardRef, InputHTMLAttributes } from 'react';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: React.ReactNode;
  description?: string;
  error?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, error, className = '', id, disabled, ...props }, ref) => {
    const inputId = id || (typeof label === 'string' ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
      <div className="flex flex-col gap-1">
        <label
          htmlFor={inputId}
          className={`min-h-[44px] inline-flex items-center gap-3 select-none py-1 ${
            disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
          }`}
        >
          <div className="relative flex items-center justify-center mt-0.5">
            <input
              ref={ref}
              type="checkbox"
              id={inputId}
              disabled={disabled}
              className={`
                peer appearance-none w-4 h-4 rounded border transition-colors outline-none
                bg-[var(--color-surface)] border-[var(--color-border)]
                checked:bg-[var(--color-primary-base)] checked:border-[var(--color-primary-base)]
                focus:ring-2 focus:ring-[var(--color-primary-base)]/20 focus:border-[var(--color-primary-base)]
                disabled:bg-[var(--color-background-subtle)] disabled:border-[var(--color-border)]
                ${error ? 'border-[var(--color-error)]' : ''}
                ${className}
              `}
              {...props}
            />
            {/* Checkmark SVG */}
            <svg
              className="absolute w-3 h-3 text-white pointer-events-none hidden peer-checked:block transition-transform duration-100"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              viewBox="0 0 24 24"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>

          {(label || description) && (
            <div className="flex flex-col text-left">
              {label && (
                <span className="text-sm font-medium text-[var(--color-text-primary)]">
                  {label}
                </span>
              )}
              {description && (
                <span className="text-xs text-[var(--color-text-tertiary)]">
                  {description}
                </span>
              )}
            </div>
          )}
        </label>

        {error && (
          <p className="text-xs text-[var(--color-error)] font-medium pl-7">
            {error}
          </p>
        )}
      </div>
    );
  }
);

Checkbox.displayName = 'Checkbox';

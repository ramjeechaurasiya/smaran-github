import React from 'react';
import { Loader2, AlertCircle } from 'lucide-react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  hideErrorMessage?: boolean;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      error,
      hideErrorMessage = false,
      isLoading = false,
      disabled = false,
      leftIcon,
      rightIcon,
      className = '',
      id,
      ...props
    },
    ref
  ) => {
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    let borderStyles = 'border-border focus:border-text-main focus:ring-1 focus:ring-text-main';
    if (error) {
      borderStyles = 'border-error text-error focus:border-error focus:ring-1 focus:ring-error';
    }

    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium text-text-main">
            {label}
          </label>
        )}
        <div className="relative flex items-center w-full">
          {leftIcon && (
            <div className="absolute left-3 text-text-muted pointer-events-none flex items-center">
              {leftIcon}
            </div>
          )}
          <input
            id={inputId}
            ref={ref}
            disabled={disabled || isLoading}
            className={`w-full bg-surface text-text-main placeholder:text-text-muted text-sm rounded border px-3.5 py-2.5 min-h-[44px] transition-all outline-none disabled:bg-[#D9CED0]/30 dark:disabled:bg-[#5C4A4E]/30 disabled:cursor-not-allowed ${
              leftIcon ? 'pl-10' : ''
            } ${rightIcon || isLoading || error ? 'pr-11' : ''} ${borderStyles} ${className}`}
            {...props}
          />
          <div className="absolute right-3 flex items-center gap-1.5 text-text-muted">
            {isLoading && <Loader2 className="w-4 h-4 animate-spin text-accent-main pointer-events-none" />}
            {error && !isLoading && <AlertCircle className="w-4 h-4 text-error pointer-events-none" />}
            {rightIcon && !isLoading && <div className="flex items-center">{rightIcon}</div>}
          </div>
        </div>
        {error && !hideErrorMessage ? (
          <p className="text-xs text-error font-medium">{error}</p>
        ) : helperText ? (
          <p className="text-xs text-text-muted">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';

import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'text' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  isError?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      isError = false,
      disabled = false,
      leftIcon,
      rightIcon,
      className = '',
      ...props
    },
    ref
  ) => {
    // Base styles
    const baseStyles =
      'inline-flex items-center justify-center font-medium transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed select-none';

    // Sizes
    const sizeStyles = {
      sm: 'text-xs px-3 py-1.5 rounded-sm gap-1.5',
      md: 'text-sm px-4 py-2.5 rounded gap-2 min-h-[44px]',
      lg: 'text-base px-6 py-3.5 rounded-md gap-2.5',
    }[size];

    // Variants
    let variantStyles = '';
    if (variant === 'primary') {
      variantStyles =
        'bg-[#FFB7C5] dark:bg-[#E39AAD] text-[#171214] dark:text-[#171214] font-semibold hover:bg-[#F2A7B5] dark:hover:bg-[#D58C9F] active:bg-[#E296A4] focus:ring-[#FFB7C5] disabled:bg-[#D9CED0] dark:disabled:bg-[#5C4A4E] disabled:text-[#6B5A5C] dark:disabled:text-[#A8989A]';
    } else if (variant === 'secondary' || variant === 'outline') {
      variantStyles =
        'bg-surface border border-border text-text-main hover:bg-[#F7EEF0] dark:hover:bg-[#382B2E] active:bg-[#EADEDE] dark:active:bg-[#433437] focus:ring-border disabled:border-disabled disabled:text-text-muted';
    } else if (variant === 'text' || variant === 'ghost') {
      variantStyles =
        'bg-transparent text-text-main hover:bg-surface active:bg-[#EADEDE] dark:active:bg-[#382B2E] focus:ring-accent-main disabled:text-text-muted';
    } else if (variant === 'danger') {
      variantStyles =
        'bg-red-600 text-white font-medium hover:bg-red-700 active:bg-red-800 focus:ring-red-500 disabled:bg-red-300';
    } else if (variant === 'icon') {
      variantStyles =
        'p-2.5 rounded-md bg-transparent text-text-main hover:bg-surface active:bg-[#EADEDE] dark:active:bg-[#382B2E] focus:ring-accent-main disabled:text-text-muted';
    }

    // Error state styling
    if (isError) {
      variantStyles = 'bg-error text-white hover:bg-red-700 focus:ring-error';
    }

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`${baseStyles} ${sizeStyles} ${variantStyles} ${className}`}
        {...props}
      >
        {isLoading && <Loader2 className="w-4 h-4 animate-spin text-current" />}
        {!isLoading && leftIcon && <span className="flex-shrink-0">{leftIcon}</span>}
        <span>{children}</span>
        {!isLoading && rightIcon && <span className="flex-shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';

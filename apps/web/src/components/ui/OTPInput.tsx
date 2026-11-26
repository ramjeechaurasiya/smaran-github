import React, { useRef, useState, useEffect } from 'react';

export interface OTPInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  error?: string;
  resendCooldown?: number; // in seconds, default 60
  onResend?: () => void;
  isResending?: boolean;
}

export const OTPInput: React.FC<OTPInputProps> = ({
  length = 6,
  value,
  onChange,
  onComplete,
  disabled = false,
  error,
  resendCooldown = 60,
  onResend,
  isResending = false,
}) => {
  const [cooldown, setCooldown] = useState(resendCooldown);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);

  // Split value into array of characters
  const digits = Array.from({ length }, (_, i) => value[i] || '');

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleDigitChange = (index: number, char: string) => {
    if (disabled) return;
    // Allow only single numeric digit
    const cleaned = char.replace(/[^0-9]/g, '');
    if (!cleaned) {
      // Clear current digit
      const nextDigits = [...digits];
      nextDigits[index] = '';
      const nextVal = nextDigits.join('');
      onChange(nextVal);
      return;
    }

    const nextDigits = [...digits];
    nextDigits[index] = cleaned[cleaned.length - 1]; // Take the last entered digit
    const nextVal = nextDigits.join('');
    onChange(nextVal);

    // Auto-focus next input
    if (index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }

    if (nextVal.length === length && onComplete) {
      onComplete(nextVal);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        // Current box empty, move back and delete previous
        inputsRef.current[index - 1]?.focus();
        const nextDigits = [...digits];
        nextDigits[index - 1] = '';
        onChange(nextDigits.join(''));
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (disabled) return;
    const pasted = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, length);
    if (!pasted) return;

    onChange(pasted);
    const targetIndex = Math.min(pasted.length, length - 1);
    inputsRef.current[targetIndex]?.focus();

    if (pasted.length === length && onComplete) {
      onComplete(pasted);
    }
  };

  const handleResendClick = () => {
    if (cooldown > 0 || isResending || disabled) return;
    onResend?.();
    setCooldown(resendCooldown);
  };

  return (
    <div className="flex flex-col items-center w-full">
      <div className="flex items-center justify-center gap-2 sm:gap-3" onPaste={handlePaste}>
        {digits.map((digit, index) => {
          const hasError = !!error;
          return (
            <input
              key={index}
              ref={(el) => (inputsRef.current[index] = el)}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={1}
              value={digit}
              disabled={disabled}
              onChange={(e) => handleDigitChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              className={`w-11 h-14 sm:w-12 sm:h-16 text-center text-2xl font-mono font-semibold rounded-lg border-2 transition-all outline-none bg-[var(--color-surface)] text-[var(--color-text-primary)]
                ${hasError
                  ? 'border-[var(--color-error)] focus:border-[var(--color-error)] focus:ring-2 focus:ring-[var(--color-error)]/20'
                  : 'border-[var(--color-border)] focus:border-[var(--color-primary-base)] focus:ring-2 focus:ring-[var(--color-primary-base)]/20'
                }
                ${disabled ? 'opacity-50 cursor-not-allowed bg-[var(--color-background-subtle)]' : ''}
              `}
              aria-label={`Digit ${index + 1}`}
            />
          );
        })}
      </div>

      {error && (
        <p className="mt-2 text-sm text-[var(--color-error)] text-center font-medium animate-fadeIn">
          {error}
        </p>
      )}

      {onResend && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-[var(--color-text-secondary)]">
          <span>Didn't receive the code?</span>
          {cooldown > 0 ? (
            <span className="font-mono font-medium text-[var(--color-text-tertiary)]">
              Resend in {cooldown}s
            </span>
          ) : (
            <button
              type="button"
              onClick={handleResendClick}
              disabled={isResending || disabled}
              className="text-[var(--color-primary-base)] font-medium hover:underline focus:outline-none disabled:opacity-50"
            >
              {isResending ? 'Resending...' : 'Resend code'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

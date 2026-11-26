import React, { useState } from 'react';
import { Eye, EyeOff, Lock, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Input, InputProps } from './Input.js';

export interface PasswordInputProps extends Omit<InputProps, 'type'> {
  showStrengthMeter?: boolean;
  breachedMessage?: string | null;
  showTrustBadge?: boolean;
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  (
    {
      label,
      showStrengthMeter = false,
      breachedMessage = null,
      showTrustBadge = false,
      value,
      onChange,
      ...props
    },
    ref
  ) => {
    const [showPassword, setShowPassword] = useState(false);
    const pwdValue = (value as string) || '';

    // Calculate basic strength score (0 to 3) based on 12-char rule
    let strengthScore = 0;
    if (pwdValue.length >= 12) strengthScore++;
    if (/[A-Z]/.test(pwdValue) && /[0-9]/.test(pwdValue)) strengthScore++;
    if (/[^A-Za-z0-9]/.test(pwdValue)) strengthScore++;

    // When breached, cap strength meter at Weak (score 0)
    if (breachedMessage) {
      strengthScore = 0;
    }

    const strengthLabels = ['Weak password', 'Fair password', 'Good password', 'Strong password'];
    const strengthColors = ['bg-error', 'bg-warning', 'bg-[#FFE1B3]', 'bg-success'];
    const strengthTextColors = ['text-error', 'text-warning', 'text-warning', 'text-[#2E7D32]'];

    return (
      <div className="flex flex-col gap-1.5 w-full">
        <div className="relative">
          <Input
            label={label}
            type={showPassword ? 'text' : 'password'}
            ref={ref}
            value={value}
            onChange={onChange}
            leftIcon={<Lock className="w-4 h-4 text-text-muted" />}
            rightIcon={
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowPassword((prev) => !prev)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded text-text-muted hover:text-text-main focus:outline-none focus:ring-1 focus:ring-text-main cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            }
            {...props}
          />
        </div>

        {/* Password Strength Meter */}
        {showStrengthMeter && pwdValue.length > 0 && (
          <div className="flex flex-col gap-1.5 mt-1">
            <div className="flex items-center gap-1.5">
              {[0, 1, 2, 3].map((step) => (
                <div
                  key={step}
                  className={`h-1.5 flex-1 rounded-full transition-all duration-200 ${
                    step <= strengthScore ? strengthColors[strengthScore] : 'bg-border'
                  }`}
                />
              ))}
            </div>
            <span className={`text-xs font-medium ${strengthTextColors[strengthScore]}`}>
              {strengthLabels[strengthScore]}
            </span>
          </div>
        )}

        {/* Breached Password Callout */}
        {breachedMessage && (
          <div className="flex items-start gap-2 p-2.5 rounded bg-error/10 border border-error/30 text-error text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Security Alert: </span>
              {breachedMessage}
            </div>
          </div>
        )}

        {/* Permanent Honest Trust Note (Section 0D item f) */}
        {showTrustBadge && (
          <div className="flex items-center gap-1.5 text-xs text-text-muted mt-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-success" />
            <span>Your password is encrypted and never visible to anyone, including us.</span>
          </div>
        )}
      </div>
    );
  }
);

PasswordInput.displayName = 'PasswordInput';

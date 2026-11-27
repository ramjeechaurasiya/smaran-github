import React from 'react';

export interface ProfileCompletionRingProps {
  percent: number;
  size?: number; // e.g. 64 for compact Home card, 72 for Profile page card
  strokeWidth?: number; // default 6
  ringId?: string; // default "profile-completion-ring"
  pctId?: string; // default "profile-completion-pct"
  className?: string;
}

/**
 * Shared Profile Completion Circular SVG Progress Ring
 * - Starts at 12 o'clock with round caps
 * - Stroke width 6px, track in muted tint of the plum/rose hue
 * - Contrast >= 3:1 for ring stroke vs track, >= 4.5:1 for text
 * - Tabular numbers with "%" smaller than digits, centered both ways
 * - Number fits strictly inside inner clear circle (zero stroke overlap for 0%, 8%, 88%, 100%)
 * - Fixed width/height with flex-shrink-0 to prevent shrinking on mobile
 * - Accessible role="progressbar" with aria-valuenow and aria-label
 * - Respects prefers-reduced-motion (no animation when reduced)
 */
export const ProfileCompletionRing: React.FC<ProfileCompletionRingProps> = ({
  percent,
  size = 72,
  strokeWidth = 6,
  ringId = 'profile-completion-ring',
  pctId = 'profile-completion-pct',
  className = '',
}) => {
  const clampedPercent = Math.min(100, Math.max(0, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clampedPercent / 100) * circumference;

  // Font sizes derived from diameter:
  // For 1-2 digits: ~0.27 x diameter for digits
  // For 3 digits (100%): ~0.21 x diameter for digits
  const isThreeDigits = clampedPercent >= 100;
  const digitsFontSize = isThreeDigits ? Math.round(size * 0.21) : Math.round(size * 0.27);
  const pctFontSize = Math.max(10, Math.round(digitsFontSize * 0.68));

  return (
    <div
      id={ringId}
      data-testid={ringId}
      role="progressbar"
      aria-valuenow={clampedPercent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`Profile ${clampedPercent}% complete`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        minHeight: `${size}px`,
      }}
      className={`relative flex items-center justify-center shrink-0 flex-shrink-0 select-none ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        {/* Track circle in muted tint of the plum/rose hue */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          fill="none"
          stroke="#E8DDE0"
          className="dark:stroke-[#4A383C]"
        />

        {/* Progress stroke with round caps, starting at 12 o'clock */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          fill="none"
          stroke="#7B3F57"
          transform={`rotate(-90 ${center} ${center})`}
          className="dark:stroke-[#FFB7C5] motion-safe:transition-all motion-safe:duration-500 motion-reduce:transition-none"
        />
      </svg>

      {/* Percentage text centered both ways, tabular numbers, inside inner clear circle */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span
          id={pctId}
          data-testid={pctId}
          className="font-bold tabular-nums inline-flex items-baseline justify-center text-[#241B1D] dark:text-white leading-none tracking-tight"
          style={{ fontSize: `${digitsFontSize}px` }}
        >
          <span>{clampedPercent}</span>
          <span
            className="font-semibold ml-0.5"
            style={{ fontSize: `${pctFontSize}px` }}
          >
            %
          </span>
        </span>
      </div>
    </div>
  );
};
export default ProfileCompletionRing;


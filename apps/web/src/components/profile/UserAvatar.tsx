import React, { useState } from 'react';
import { PresetSvg } from './presetAvatars.js';

export interface UserAvatarProps {
  avatarType?: 'photo' | 'emoji' | 'preset' | null;
  avatarValue?: string | null;
  avatarBg?: string | null;
  initials?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  id?: string;
  'data-testid'?: string;
}

const SIZE_MAP = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-xl',
  xl: 'w-20 h-20 text-2xl',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarType,
  avatarValue,
  avatarBg,
  initials = 'S',
  size = 'md',
  className = '',
  id,
  'data-testid': testId,
}) => {
  const [photoError, setPhotoError] = useState(false);
  const sizeClasses = SIZE_MAP[size] || SIZE_MAP.md;

  if (avatarType === 'photo' && !photoError) {
    const photoUrl = avatarValue && avatarValue.startsWith('/') ? avatarValue : '/api/profile/avatar';
    return (
      <div
        id={id}
        data-testid={testId}
        className={`relative rounded-full overflow-hidden shrink-0 border border-black/5 dark:border-white/10 ${sizeClasses} ${className}`}
      >
        <img
          src={photoUrl}
          alt="Profile Avatar"
          onError={() => setPhotoError(true)}
          className="w-full h-full object-cover rounded-full"
        />
      </div>
    );
  }

  if (avatarType === 'emoji' && avatarValue) {
    const bg = avatarBg || '#6DB8FF';
    return (
      <div
        id={id}
        data-testid={testId}
        style={{ backgroundColor: bg }}
        className={`rounded-full shrink-0 flex items-center justify-center select-none shadow-xs border border-black/5 dark:border-white/10 ${sizeClasses} ${className}`}
      >
        <span className="leading-none text-center transform scale-110">{avatarValue}</span>
      </div>
    );
  }

  if (avatarType === 'preset' && avatarValue) {
    const bg = avatarBg || '#A8E08A';
    return (
      <div
        id={id}
        data-testid={testId}
        style={{ backgroundColor: bg }}
        className={`rounded-full shrink-0 flex items-center justify-center overflow-hidden p-1 select-none shadow-xs border border-black/5 dark:border-white/10 ${sizeClasses} ${className}`}
      >
        <PresetSvg name={avatarValue} />
      </div>
    );
  }

  // Fallback initial
  const defaultBg = avatarBg || '#F2C7C7';
  const cleanInitial = (initials || 'S').trim().charAt(0).toUpperCase() || 'S';

  return (
    <div
      id={id}
      data-testid={testId}
      style={{ backgroundColor: defaultBg }}
      className={`rounded-full shrink-0 flex items-center justify-center font-bold text-[#7B3F57] dark:text-[#FFB7C5] select-none border border-black/5 dark:border-white/10 ${sizeClasses} ${className}`}
    >
      <span>{cleanInitial}</span>
    </div>
  );
};


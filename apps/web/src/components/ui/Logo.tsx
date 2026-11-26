import React, { useState, useEffect } from 'react';
import smaranLogoLight from '../../assets/smaran_logo_light.svg';
import smaranLogoDark from '../../assets/smaran_logo_dark.svg';
import smaranIconLight from '../../assets/smaran_icon_v3.svg';
import smaranIconDark from '../../assets/smaran_icon_dark.svg';

export interface LogoProps {
  variant?: 'full' | 'symbol';
  isDark?: boolean;
  className?: string;
  alt?: string;
  dataTestId?: string;
}

export const Logo: React.FC<LogoProps> = ({
  variant = 'full',
  isDark: propIsDark,
  className = '',
  alt = 'Smaran',
  dataTestId = 'brand-logo',
}) => {
  const [systemIsDark, setSystemIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const checkDark = () => {
      setSystemIsDark(document.documentElement.classList.contains('dark'));
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes' && m.attributeName === 'class') {
          checkDark();
        }
      }
    });

    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, []);

  const activeDark = typeof propIsDark === 'boolean' ? propIsDark : systemIsDark;

  const src =
    variant === 'full'
      ? activeDark
        ? smaranLogoDark
        : smaranLogoLight
      : activeDark
      ? smaranIconDark
      : smaranIconLight;

  return (
    <img
      src={src}
      alt={alt}
      data-testid={dataTestId}
      className={`object-contain ${className}`}
    />
  );
};


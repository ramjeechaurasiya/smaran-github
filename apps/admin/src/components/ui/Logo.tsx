import React from 'react';
import smaranLogoLight from '../../assets/smaran_logo_light.svg';
import smaranLogoDark from '../../assets/smaran_logo_dark.svg';

export interface LogoProps {
  className?: string;
  isDark?: boolean;
  alt?: string;
  dataTestId?: string;
  width?: number;
  height?: number;
}

export const Logo: React.FC<LogoProps> = ({
  className = '',
  isDark,
  alt = 'Smaran',
  dataTestId = 'brand-logo',
  width = 184,
  height = 51,
}) => {
  const [systemIsDark, setSystemIsDark] = React.useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      document.documentElement.getAttribute('data-theme') === 'dark'
    );
  });

  React.useEffect(() => {
    if (typeof document === 'undefined') return;

    const checkDark = () => {
      setSystemIsDark(
        document.documentElement.classList.contains('dark') ||
          document.documentElement.getAttribute('data-theme') === 'dark'
      );
    };

    const observer = new MutationObserver(() => checkDark());
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => observer.disconnect();
  }, []);

  const activeDark = typeof isDark === 'boolean' ? isDark : systemIsDark;
  const src = activeDark ? smaranLogoDark : smaranLogoLight;

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      data-testid={dataTestId}
      className={`object-contain ${className}`}
    />
  );
};


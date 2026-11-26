import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api.js';

interface GoogleButtonProps {
  onStatusChange?: (enabled: boolean) => void;
}

export const GoogleButton: React.FC<GoogleButtonProps> = ({ onStatusChange }) => {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let isMounted = true;
    api.auth.getGoogleStatus()
      .then((res) => {
        if (isMounted) {
          const isEn = Boolean(res?.enabled);
          setEnabled(isEn);
          if (onStatusChange) onStatusChange(isEn);
        }
      })
      .catch(() => {
        if (isMounted) {
          setEnabled(false);
          if (onStatusChange) onStatusChange(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [onStatusChange]);

  if (!enabled) {
    return null;
  }

  const handleClick = () => {
    window.location.href = '/api/auth/google';
  };

  return (
    <div className="relative w-full">
      <button
        type="button"
        id="btn-google-auth"
        onClick={handleClick}
        className="w-full flex items-center justify-center gap-3 px-4 py-2.5 min-h-[44px] rounded-lg border text-sm font-medium transition-colors bg-surface hover:bg-border/30 border-border text-text-main cursor-pointer"
        aria-label="Continue with Google"
      >
        <svg width="18" height="18" className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.03 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
          />
        </svg>
        <span>Continue with Google</span>
      </button>
    </div>
  );
};

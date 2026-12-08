import React, { useCallback, useEffect, useRef, useState } from 'react';

interface TurnstileRenderOptions {
  sitekey: string;
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: (errorCode?: string) => void;
  'timeout-callback'?: () => void;
  theme?: 'light' | 'dark' | 'auto';
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
  ready?: (cb: () => void) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export const TURNSTILE_LOAD_ERROR = 'Bot verification failed to load. Please retry.';
export const TURNSTILE_REQUIRED_ERROR = 'Please complete the bot verification check before continuing.';

export function clearTurnstileError(prev: string | null): string | null {
  return prev === TURNSTILE_LOAD_ERROR || prev === TURNSTILE_REQUIRED_ERROR ? null : prev;
}

/**
 * Returns the configured Cloudflare Turnstile site key from Vite env, or '' when unset.
 */
export function getTurnstileSiteKey(): string {
  const raw = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export const isTurnstileEnabled = Boolean(getTurnstileSiteKey());

let scriptLoadPromise: Promise<TurnstileApi> | null = null;

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Turnstile requires a browser environment'));
  }

  if (window.turnstile && typeof window.turnstile.render === 'function') {
    return Promise.resolve(window.turnstile);
  }

  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise<TurnstileApi>((resolve, reject) => {
      const waitForApi = () => {
        if (window.turnstile && typeof window.turnstile.render === 'function') {
          resolve(window.turnstile);
          return;
        }
        if (window.turnstile && typeof window.turnstile.ready === 'function') {
          window.turnstile.ready(() => {
            if (window.turnstile) {
              resolve(window.turnstile);
            } else {
              scriptLoadPromise = null;
              reject(new Error('Cloudflare Turnstile failed to initialize'));
            }
          });
          return;
        }
        scriptLoadPromise = null;
        reject(new Error('Cloudflare Turnstile API unavailable'));
      };

      const handleError = () => {
        scriptLoadPromise = null;
        reject(new Error('Failed to load Cloudflare Turnstile script'));
      };

      const existing = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
      );
      if (existing) {
        if (window.turnstile) {
          waitForApi();
          return;
        }
        existing.addEventListener('load', waitForApi, { once: true });
        existing.addEventListener('error', handleError, { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.addEventListener('load', waitForApi, { once: true });
      script.addEventListener('error', handleError, { once: true });
      document.head.appendChild(script);
    });
  }

  return scriptLoadPromise;
}

/**
 * Shared Turnstile state hook for auth forms and protected reset actions.
 * When VITE_TURNSTILE_SITE_KEY is unset, canSubmit stays true and tokenPayload is empty.
 */
export function useTurnstile() {
  const [token, setToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);

  const reset = useCallback(() => {
    if (!isTurnstileEnabled) return;
    setToken('');
    setResetSignal((n) => n + 1);
  }, []);

  const tokenPayload: { 'cf-turnstile-response'?: string } =
    isTurnstileEnabled && token ? { 'cf-turnstile-response': token } : {};

  return {
    enabled: isTurnstileEnabled,
    token,
    setToken,
    resetSignal,
    reset,
    canSubmit: !isTurnstileEnabled || Boolean(token),
    tokenPayload,
  };
}

export interface TurnstileWidgetProps {
  onToken: (token: string) => void;
  onExpire?: () => void;
  onError?: (code?: string) => void;
  resetSignal?: number;
  className?: string;
}

/**
 * Reusable explicit-render Cloudflare Turnstile widget.
 * Renders nothing and loads no script when VITE_TURNSTILE_SITE_KEY is missing.
 */
export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  onToken,
  onExpire,
  onError,
  resetSignal = 0,
  className = '',
}) => {
  const siteKey = getTurnstileSiteKey();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (!siteKey) return;

    let cancelled = false;

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;

        if (widgetIdRef.current !== null) {
          try {
            turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore cleanup errors
          }
          widgetIdRef.current = null;
        }

        const handleExpired = () => {
          onTokenRef.current('');
          if (widgetIdRef.current !== null && window.turnstile) {
            try {
              window.turnstile.reset(widgetIdRef.current);
            } catch {
              // ignore reset errors
            }
          }
          onExpireRef.current?.();
        };

        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
          callback: (token: string) => {
            onTokenRef.current(token);
          },
          'expired-callback': handleExpired,
          'timeout-callback': handleExpired,
          'error-callback': (errorCode?: string) => {
            onTokenRef.current('');
            onErrorRef.current?.(errorCode);
          },
        });
      })
      .catch((err: any) => {
        if (!cancelled) {
          onTokenRef.current('');
          onErrorRef.current?.(err?.message || 'load_error');
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (!siteKey || !resetSignal) return;
    onTokenRef.current('');
    if (widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset errors
      }
    }
  }, [siteKey, resetSignal]);

  if (!siteKey) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      data-testid="turnstile-widget"
      className={`flex justify-center min-h-[65px] max-w-full overflow-x-auto ${className}`}
    />
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { WifiOff, Loader2, FlaskConical } from 'lucide-react';
import { api, subscribeSlowStart, subscribeOffline, subscribeMockProvider } from '../lib/api.js';

export const SystemBanners: React.FC = () => {
  const urlForcesOffline = typeof window !== 'undefined' && window.location.search.includes('offline=true');
  const [isOffline, setIsOffline] = useState(urlForcesOffline || (!navigator.onLine));
  const [isSlowStart, setIsSlowStart] = useState(false);
  const [isMockProvider, setIsMockProvider] = useState<boolean>(false);
  const isCheckingRef = useRef(false);

  useEffect(() => {
    // If URL has ?offline=true, keep forced offline for manual visual review
    if (window.location.search.includes('offline=true')) {
      setIsOffline(true);
      return;
    }

    const checkProvider = async () => {
      try {
        const u = await api.ai.getUsage();
        if (u && u.provider) {
          setIsMockProvider(u.provider === 'mock');
        }
      } catch {
        // fail silently if offline or server starting
      }
    };

    const verifyConnectivity = async () => {
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;

      // 1. If the browser OS directly reports offline, set offline immediately
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        isCheckingRef.current = false;
        return;
      }

      // 2. Active WAN probe: Detects real internet loss even when Windows
      // virtual adapters (WSL, Docker, Hyper-V) keep navigator.onLine reporting true.
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);

        // Cloudflare CORS endpoint with cache buster
        await fetch(`https://cloudflare.com/cdn-cgi/trace?_=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        setIsOffline(false);
      } catch (err: any) {
        // Fallback probe to Google favicon in case Cloudflare is unreachable
        try {
          const controller2 = new AbortController();
          const timeoutId2 = setTimeout(() => controller2.abort(), 2000);
          await fetch(`https://www.google.com/favicon.ico?_=${Date.now()}`, {
            method: 'HEAD',
            mode: 'no-cors',
            cache: 'no-store',
            signal: controller2.signal,
          });
          clearTimeout(timeoutId2);
          setIsOffline(false);
        } catch (err2) {
          // Both probes failed -> completely disconnected from outside internet
          setIsOffline(true);
        }
      } finally {
        isCheckingRef.current = false;
      }
    };

    const handleOnline = () => {
      verifyConnectivity();
      checkProvider();
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial check on mount
    verifyConnectivity();
    checkProvider();

    // Check periodically every 2.5 seconds to instantly reflect Wi-Fi/internet disconnect
    const interval = setInterval(verifyConnectivity, 2500);

    // Check on window focus and document visibility
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        verifyConnectivity();
        checkProvider();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', () => {
      verifyConnectivity();
      checkProvider();
    });

    const unsubscribeSlow = subscribeSlowStart((slow) => {
      setIsSlowStart(slow);
    });

    const unsubscribeOffline = subscribeOffline((offline) => {
      setIsOffline(offline);
    });

    const unsubscribeMock = subscribeMockProvider((isMock) => {
      setIsMockProvider(isMock);
    });

    // Expose tester helpers on window
    (window as any).__smaran_setOffline = (offline: boolean) => setIsOffline(offline);
    (window as any).__smaran_setMockProvider = (mock: boolean) => setIsMockProvider(mock);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', verifyConnectivity);
      unsubscribeSlow();
      unsubscribeOffline();
      unsubscribeMock();
    };
  }, []);

  return (
    <>
      {isOffline && (
        <div
          id="offline-banner"
          role="status"
          aria-live="polite"
          className="w-full bg-[#FFF1C7] dark:bg-[#3D2E14] text-[#3D2E14] dark:text-[#FFF1C7] px-4 py-2.5 text-center text-xs sm:text-sm font-medium flex items-center justify-center gap-2 border-b border-[#F2D88C] dark:border-[#5C4620] shadow-sm sticky top-0 z-[9999] animate-fadeIn"
        >
          <WifiOff className="w-4 h-4 text-[#8A4F0B] dark:text-[#E3A861] shrink-0" />
          <span>
            You are currently offline. Smaran will automatically reconnect when your internet is back.
          </span>
        </div>
      )}

      {isSlowStart && !isOffline && (
        <div
          id="slow-start-banner"
          role="status"
          className="w-full bg-[#FFF8E6] dark:bg-[#2E2325] text-[#8A4F0B] dark:text-[#E3A861] px-4 py-2 text-center text-xs sm:text-sm font-medium flex items-center justify-center gap-2 border-b border-[#FFE1B3] dark:border-[#4A383C] shadow-sm sticky top-0 z-[9998] animate-fadeIn"
        >
          <Loader2 className="w-4 h-4 animate-spin text-[#8A4F0B] dark:text-[#E3A861] shrink-0" />
          <span>
            Smaran server is waking up from free-tier standby (takes 30–50 seconds on cold start). Please keep this page open...
          </span>
        </div>
      )}

      {isMockProvider && (
        <div
          id="mock-ai-banner"
          data-testid="mock-ai-banner"
          role="status"
          aria-live="polite"
          className="w-full bg-[#FEF3C7] dark:bg-[#78350F]/40 text-[#92400E] dark:text-[#FDE68A] px-4 py-1.5 text-center text-xs sm:text-sm font-medium flex items-center justify-center gap-2 border-b border-[#FCD34D] dark:border-[#B45309]/50 shadow-sm sticky top-0 z-[9997] animate-fadeIn"
        >
          <FlaskConical className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0" />
          <span>Test mode: AI answers are fake</span>
        </div>
      )}
    </>
  );
};

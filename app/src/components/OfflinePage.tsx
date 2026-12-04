import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { ChatBoatLogo } from './ChatBoatLogo';
import { DEFAULT_CHATBOAT_BASE_URL, getApiBaseUrl, resolveApiUrl } from '../lib/api';

declare global {
  interface Window {
    __CHATBOAT_SET_OFFLINE__?: (offline: boolean) => void;
    ChatBoatAndroid?: {
      syncSessionToken?: (token: string, apiBase: string) => void;
      showNotification?: (payloadJson: string) => void;
      onAppReady?: () => void;
      isNetworkAvailable?: () => boolean;
    };
  }
}

export function OfflinePage() {
  const getInitialOffline = (): boolean => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    try {
      if (typeof window !== 'undefined' && window.ChatBoatAndroid?.isNetworkAvailable) {
        return !window.ChatBoatAndroid.isNetworkAvailable();
      }
    } catch {
      // ignore native bridge check error
    }
    return false;
  };

  const [isOffline, setIsOffline] = useState<boolean>(getInitialOffline);
  const [attempts, setAttempts] = useState(0);
  const [checking, setChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number>(Date.now());
  const inFlightRef = useRef(false);

  const probeConnectivity = useCallback(async (manual = false): Promise<boolean> => {
    if (inFlightRef.current && !manual) return false;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setAttempts((prev) => prev + 1);
      setLastCheckedAt(Date.now());
      return false;
    }

    try {
      if (typeof window !== 'undefined' && window.ChatBoatAndroid?.isNetworkAvailable) {
        if (!window.ChatBoatAndroid.isNetworkAvailable()) {
          setIsOffline(true);
          setAttempts((prev) => prev + 1);
          setLastCheckedAt(Date.now());
          return false;
        }
      }
    } catch {
      // fallback to fetch probe
    }

    inFlightRef.current = true;
    if (manual) setChecking(true);

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 850) : null;

    try {
      const explicitBase = getApiBaseUrl();
      const targetUrl =
        explicitBase
          ? `${explicitBase}/api/health`
          : typeof window !== 'undefined' && window.location.protocol === 'file:'
            ? `${DEFAULT_CHATBOAT_BASE_URL}/api/health`
            : resolveApiUrl('/api/health');

      await fetch(`${targetUrl}${targetUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller?.signal,
      });

      setIsOffline(false);
      setAttempts(0);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('chatboat:online'));
      }
      return true;
    } catch {
      setIsOffline(true);
      setAttempts((prev) => prev + 1);
      setLastCheckedAt(Date.now());
      return false;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      inFlightRef.current = false;
      if (manual) setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      setIsOffline(true);
    };

    const handleOnline = () => {
      void probeConnectivity(true);
    };

    window.__CHATBOAT_SET_OFFLINE__ = (offline: boolean) => {
      if (offline) {
        setIsOffline(true);
      } else {
        void probeConnectivity(true);
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    // Check immediately on mount if starting offline or when native reports offline
    if (getInitialOffline()) {
      void probeConnectivity(false);
    }

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      delete window.__CHATBOAT_SET_OFFLINE__;
    };
  }, [probeConnectivity]);

  // Every-second automatic reconnect loop whenever offline
  useEffect(() => {
    if (!isOffline) return;

    const intervalId = setInterval(() => {
      void probeConnectivity(false);
    }, 1000);

    return () => clearInterval(intervalId);
  }, [isOffline, probeConnectivity]);

  if (!isOffline) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="No Internet Connection"
      className="fixed inset-0 z-[9999] bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center px-6 py-10 text-center select-none"
    >
      <div className="max-w-sm w-full">
        <div className="relative mx-auto w-24 h-24 flex items-center justify-center mb-7">
          <span className="absolute inset-0 rounded-3xl bg-sky-500/15 dark:bg-sky-400/15 animate-ping" />
          <div className="relative flex items-center justify-center">
            <ChatBoatLogo size={68} />
            <span className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-md ring-4 ring-slate-50 dark:ring-slate-950">
              <WifiOff className="w-4 h-4" />
            </span>
          </div>
        </div>

        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white tracking-tight">
          No Internet Connection
        </h1>
        <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          ChatBoat is unable to connect to the internet right now. Your chats will resume automatically as soon as your connection returns.
        </p>

        <div className="mt-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3.5 shadow-sm">
          <div className="flex items-center justify-center gap-2.5 text-xs font-medium text-sky-600 dark:text-sky-400">
            <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
            <span>Reconnecting automatically every 1 second...</span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 font-mono">
            Attempt #{Math.max(1, attempts)} · Last check {new Date(lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void probeConnectivity(true)}
          disabled={checking}
          className="mt-6 w-full py-3 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-70 text-white text-sm font-semibold shadow-sm shadow-sky-600/20 inline-flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'Checking Connection...' : 'Retry Now'}</span>
        </button>
      </div>
    </div>
  );
}

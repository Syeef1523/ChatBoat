import React, { useCallback, useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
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
      className="fixed inset-0 z-[9999] bg-[#0B1120] flex flex-col items-center justify-center px-6 py-10 text-center select-none"
    >
      <div className="max-w-xs w-full flex flex-col items-center">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/15 flex items-center justify-center mb-5">
          <WifiOff className="w-7 h-7 text-amber-400" strokeWidth={2} />
        </div>

        <h1 className="text-[22px] font-display font-bold text-white tracking-tight">
          No Internet Connection
        </h1>
        <p className="mt-2.5 text-[13.5px] text-slate-400 leading-relaxed">
          You are currently offline. ChatBoat is attempting to reconnect to our server...
        </p>

        <div className="mt-6 inline-flex items-center justify-center gap-2.5 px-4 py-2 rounded-full bg-slate-800/75 border border-slate-700/60 shadow-sm">
          <span
            className="w-3.5 h-3.5 rounded-full border-2 border-sky-400 border-t-transparent animate-spin shrink-0"
            aria-hidden="true"
          />
          <span className="text-xs font-medium text-slate-200">Waiting for network...</span>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState, useCallback } from 'react';
import { ApiError, apiFetch, getApiBaseUrl, setApiBaseUrl } from '../lib/api';
import { ChatBoatLogo } from '../components/ChatBoatLogo';
import { WifiOff, Loader2, Globe } from 'lucide-react';

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(false);

  const checkConnection = useCallback(async () => {
    if (checking) return;
    setChecking(true);
    try {
      const base = getApiBaseUrl() || window.location.origin;
      const res = await fetch(`${base}/api/health`, { method: 'GET', cache: 'no-store' });
      if (res.ok) {
        setOffline(false);
      } else {
        setOffline(true);
      }
    } catch {
      setOffline(true);
    } finally {
      setChecking(false);
    }
  }, [checking]);

  useEffect(() => {
    const onOnline = () => void checkConnection();
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const timer = setInterval(() => {
      void checkConnection();
    }, 1000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      clearInterval(timer);
    };
  }, [checkConnection]);

  if (!offline) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center text-white">
      <div className="max-w-md w-full space-y-6">
        <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-400 flex items-center justify-center mx-auto ring-8 ring-amber-500/10">
          <WifiOff className="w-8 h-8 animate-pulse" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-display font-bold">No Internet Connection</h2>
          <p className="text-sm text-slate-300">
            ChatBoat is trying to reconnect automatically every second. Please check your network connection.
          </p>
        </div>

        <div className="pt-2 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => void checkConnection()}
            disabled={checking}
            className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            <span>{checking ? 'Reconnecting...' : 'Retry Connection Now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

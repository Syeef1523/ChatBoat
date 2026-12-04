import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, AlertCircle, Copy, Info, Share2, X } from 'lucide-react';
import { copyTextToClipboard, subscribeShareSheet, type ShareSheetRequest } from '../lib/share';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastItem['type']) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [shareSheet, setShareSheet] = useState<ShareSheetRequest | null>(null);
  const [copiedInModal, setCopiedInModal] = useState(false);
  const shareInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  useEffect(() => {
    return subscribeShareSheet((req) => {
      setShareSheet(req);
      setCopiedInModal(Boolean(req?.autoCopied));
    });
  }, []);

  const dismiss = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const handleCopyFromModal = () => {
    if (!shareSheet) return;
    void copyTextToClipboard(shareSheet.url, shareInputRef.current).then((ok) => {
      if (ok) {
        setCopiedInModal(true);
        showToast('Link copied to clipboard!', 'success');
      } else {
        shareInputRef.current?.focus();
        shareInputRef.current?.select();
        showToast('Long-press the highlighted link above and tap Copy.', 'info');
      }
    });
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      {shareSheet && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setShareSheet(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Share2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-slate-900 dark:text-white truncate">
                    {shareSheet.title}
                  </h3>
                  {shareSheet.text && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{shareSheet.text}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShareSheet(null)}
                aria-label="Close share dialog"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">Share Link</label>
              <input
                ref={shareInputRef}
                type="text"
                readOnly
                value={shareSheet.url}
                onFocus={(e) => {
                  e.currentTarget.select();
                  e.currentTarget.setSelectionRange(0, shareSheet.url.length);
                }}
                onClick={(e) => {
                  e.currentTarget.select();
                  e.currentTarget.setSelectionRange(0, shareSheet.url.length);
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 select-all focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShareSheet(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Done
              </button>
              <button
                type="button"
                onClick={handleCopyFromModal}
                className={`px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-1.5 text-white transition-colors ${
                  copiedInModal ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                {copiedInModal ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedInModal ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="fixed bottom-20 lg:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm transition-all bg-white dark:bg-slate-900 ${
              t.type === 'error'
                ? 'border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : t.type === 'success'
                  ? 'border-sky-200 dark:border-sky-900/60 text-slate-900 dark:text-slate-100'
                  : 'border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />}
            {t.type === 'error' && <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

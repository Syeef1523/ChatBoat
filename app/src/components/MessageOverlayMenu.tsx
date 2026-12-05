import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface OverlayMenuAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  destructive?: boolean;
  onClick: () => void;
}

export interface OverlayMenuAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export function TelegramDateDivider({ label }: { label: string }) {
  return (
    <div className="my-3 flex justify-center pointer-events-none select-none">
      <span className="px-3 py-1 rounded-full text-[11px] font-medium tracking-tight bg-slate-900/[0.08] dark:bg-white/[0.11] text-slate-600 dark:text-slate-300 backdrop-blur-xs">
        {label}
      </span>
    </div>
  );
}

export function MessageOverlayMenu({
  open,
  anchorRect,
  align = 'left',
  emojis,
  selectedEmoji,
  onSelectEmoji,
  actions,
  onClose,
}: {
  open: boolean;
  anchorRect: OverlayMenuAnchorRect | null;
  align?: 'left' | 'right';
  emojis?: string[];
  selectedEmoji?: string | null;
  onSelectEmoji?: (emoji: string) => void;
  actions: OverlayMenuAction[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open || !anchorRect) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const menuEl = menuRef.current;
    const menuWidth = menuEl?.offsetWidth || 220;
    const menuHeight = menuEl?.offsetHeight || 240;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 12;

    let left = align === 'right' ? anchorRect.right - menuWidth : anchorRect.left;
    if (left + menuWidth > vw - pad) left = vw - menuWidth - pad;
    if (left < pad) left = pad;

    const spaceBelow = vh - anchorRect.bottom - pad;
    const spaceAbove = anchorRect.top - pad;
    let top: number;
    if (spaceBelow >= menuHeight + 8) {
      top = anchorRect.bottom + 8;
    } else if (spaceAbove >= menuHeight + 8) {
      top = anchorRect.top - menuHeight - 8;
    } else {
      top = Math.max(pad, Math.min(vh - menuHeight - pad, anchorRect.top + anchorRect.height / 2 - menuHeight / 2));
    }

    setCoords({ top, left, ready: true });
  }, [open, anchorRect, align, actions.length, emojis?.length]);

  if (!open || !anchorRect) return null;

  return (
    <div
      className="fixed inset-0 z-50"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={menuRef}
        data-msg-menu="true"
        data-no-longpress="true"
        onClick={(e) => e.stopPropagation()}
        style={{
          top: `${coords.top}px`,
          left: `${coords.left}px`,
          visibility: coords.ready ? 'visible' : 'hidden',
        }}
        className="fixed w-52 max-w-[calc(100vw-24px)] rounded-2xl shadow-[0_8px_28px_rgba(15,23,42,0.16)] dark:shadow-[0_10px_32px_rgba(0,0,0,0.45)]"
      >
        <div
          style={{ clipPath: 'inset(0 round 16px)' }}
          className="isolate w-full rounded-2xl overflow-hidden bg-white/65 dark:bg-slate-900/65 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.12] p-1.5 text-xs"
        >
          {emojis && emojis.length > 0 && onSelectEmoji && (
            <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-black/[0.06] dark:border-white/[0.08]">
              {emojis.map((em) => {
                const isSelected = selectedEmoji === em;
                return (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      onSelectEmoji(em);
                      onClose();
                    }}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-all text-base ${
                      isSelected
                        ? 'bg-sky-500/20 ring-1 ring-sky-500/60 scale-110'
                        : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:scale-125'
                    }`}
                  >
                    {em}
                  </button>
                );
              })}
            </div>
          )}

          <div className="space-y-0.5">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  action.onClick();
                  onClose();
                }}
                className={`w-full px-3 py-2 text-left rounded-xl flex items-center gap-2.5 font-medium transition-colors ${
                  action.destructive
                    ? 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
                    : 'text-slate-800 dark:text-slate-100 hover:bg-black/[0.06] dark:hover:bg-white/[0.09]'
                }`}
              >
                <span className="shrink-0">{action.icon}</span>
                <span className="truncate">{action.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

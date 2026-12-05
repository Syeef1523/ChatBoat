import React, { useRef, useState } from 'react';
import { Reply } from 'lucide-react';

export function SwipeToReplyRow({
  disabled = false,
  onReply,
  children,
  className = '',
}: {
  disabled?: boolean;
  onReply: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const [offset, setOffset] = useState(0);
  const [swipingActive, setSwipingActive] = useState(false);

  const touchRef = useRef<{
    startX: number;
    startY: number;
    swiping: boolean;
    cancelled: boolean;
    reachedThreshold: boolean;
  } | null>(null);

  const blockClickUntilRef = useRef(0);

  const resetSwipe = (commitReply: boolean) => {
    touchRef.current = null;
    setSwipingActive(false);
    setOffset(0);
    if (commitReply) {
      onReply();
    }
  };

  return (
    <div
      className={`relative select-none ${className}`}
      style={{ touchAction: 'pan-y' }}
      onTouchStart={(e) => {
        if (disabled || e.touches.length !== 1) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-msg-menu="true"], input, textarea, button, a')) return;
        const touch = e.touches[0];
        touchRef.current = {
          startX: touch.clientX,
          startY: touch.clientY,
          swiping: false,
          cancelled: false,
          reachedThreshold: false,
        };
      }}
      onTouchMove={(e) => {
        const st = touchRef.current;
        if (!st || st.cancelled || e.touches.length !== 1) return;
        const touch = e.touches[0];
        const dx = touch.clientX - st.startX;
        const dy = touch.clientY - st.startY;

        if (!st.swiping) {
          if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.2) {
            st.cancelled = true;
            return;
          }
          if (Math.abs(dx) > 8) {
            st.swiping = true;
            setSwipingActive(true);
          } else {
            return;
          }
        }

        const clamped = Math.max(-65, Math.min(65, dx * 0.7));
        setOffset(clamped);

        const reached = Math.abs(dx) >= 28;
        if (reached && !st.reachedThreshold) {
          st.reachedThreshold = true;
          try {
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              navigator.vibrate(20);
            }
          } catch {
            // ignore
          }
        } else if (!reached) {
          st.reachedThreshold = false;
        }
      }}
      onTouchEnd={() => {
        const st = touchRef.current;
        if (!st) return;
        const shouldReply = st.swiping && st.reachedThreshold && !disabled;
        if (st.swiping) {
          blockClickUntilRef.current = Date.now() + 300;
        }
        resetSwipe(shouldReply);
      }}
      onTouchCancel={() => {
        if (!touchRef.current) return;
        resetSwipe(false);
      }}
      onClickCapture={(e) => {
        if (Date.now() < blockClickUntilRef.current) {
          blockClickUntilRef.current = 0;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {offset !== 0 && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-10 flex items-center justify-center w-8 h-8 rounded-full transition-all ${
            offset < 0 ? 'right-2' : 'left-2'
          } ${
            Math.abs(offset) >= 28
              ? 'bg-sky-600 text-white shadow-md opacity-100 scale-100'
              : 'bg-slate-900/20 dark:bg-white/20 text-slate-700 dark:text-slate-200 opacity-80 scale-90'
          }`}
        >
          <Reply className="w-4 h-4" />
        </div>
      )}

      <div
        style={{
          transform: offset !== 0 ? `translate3d(${offset}px, 0, 0)` : undefined,
        }}
        className={swipingActive ? '' : 'transition-transform duration-200 ease-out'}
      >
        {children}
      </div>
    </div>
  );
}

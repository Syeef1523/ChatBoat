import { useCallback, useRef } from 'react';
import type React from 'react';

interface UseLongPressSelectionOptions {
  isSelectionMode: boolean;
  onLongPress: (id: string) => void;
  onToggleSelect: (id: string) => void;
  delayMs?: number;
}

const INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, label, [data-no-longpress="true"]';

export function useLongPressSelection({
  isSelectionMode,
  onLongPress,
  onToggleSelect,
  delayMs = 420,
}: UseLongPressSelectionOptions) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredIdRef = useRef<string | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  }, []);

  const getItemProps = useCallback(
    (id: string, enabled = true) => {
      if (!enabled) return {};

      return {
        onPointerDown: (e: React.PointerEvent) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest(INTERACTIVE_SELECTOR)) return;

          clearTimer();
          startPosRef.current = { x: e.clientX, y: e.clientY };
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            triggeredIdRef.current = id;
            try {
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate(15);
              }
            } catch {
              // ignore unsupported vibrate errors
            }
            onLongPress(id);
          }, delayMs);
        },
        onPointerMove: (e: React.PointerEvent) => {
          if (!startPosRef.current || timerRef.current === null) return;
          const dx = Math.abs(e.clientX - startPosRef.current.x);
          const dy = Math.abs(e.clientY - startPosRef.current.y);
          if (dx > 8 || dy > 8) {
            clearTimer();
          }
        },
        onPointerUp: () => {
          clearTimer();
        },
        onPointerCancel: () => {
          clearTimer();
        },
        onPointerLeave: () => {
          clearTimer();
        },
        onClickCapture: (e: React.MouseEvent) => {
          if (triggeredIdRef.current === id) {
            triggeredIdRef.current = null;
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (isSelectionMode) {
            const target = e.target as HTMLElement | null;
            if (target?.closest(INTERACTIVE_SELECTOR)) return;
            e.preventDefault();
            e.stopPropagation();
            onToggleSelect(id);
          }
        },
        onContextMenu: (e: React.MouseEvent) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest(INTERACTIVE_SELECTOR)) return;
          e.preventDefault();
          clearTimer();
          if (triggeredIdRef.current === id) {
            triggeredIdRef.current = null;
            return;
          }
          onLongPress(id);
        },
      };
    },
    [clearTimer, delayMs, isSelectionMode, onLongPress, onToggleSelect]
  );

  return { getItemProps, clearTimer };
}

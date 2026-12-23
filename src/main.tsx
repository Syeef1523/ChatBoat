import {createRoot} from 'react-dom/client';
import './lib/firebase';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const preventEvent = (e: Event) => {
    e.preventDefault();
  };

  // Block multi-finger pinch-to-zoom
  document.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  // Block iOS Safari gesture zoom
  document.addEventListener('gesturestart', preventEvent, { passive: false });
  document.addEventListener('gesturechange', preventEvent, { passive: false });
  document.addEventListener('gestureend', preventEvent, { passive: false });

  // Block desktop Ctrl/Cmd + scroll/trackpad zoom
  window.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  const isEditableTarget = (target: EventTarget | null): boolean => {
    if (!target || !(target instanceof Node)) return false;
    const el = target.nodeType === Node.ELEMENT_NODE ? (target as HTMLElement) : target.parentElement;
    if (!el) return false;
    if (el.isContentEditable) return true;
    return Boolean(el.closest('input, textarea, select, [contenteditable="true"], [contenteditable]'));
  };

  // Block keyboard zoom and copy/cut/select-all shortcuts outside editable fields
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === '+' || key === '=' || key === '-' || key === '_' || key === '0') {
      e.preventDefault();
      return;
    }
    if ((key === 'c' || key === 'x' || key === 'a') && !isEditableTarget(e.target)) {
      e.preventDefault();
    }
  });

  // Block native text selection/copying/context menus only outside editable fields
  document.addEventListener('selectstart', (e: Event) => {
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
  });
  document.addEventListener('copy', (e: Event) => {
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
  });
  document.addEventListener('cut', (e: Event) => {
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
  });
  document.addEventListener('dragstart', preventEvent);
  document.addEventListener('contextmenu', preventEvent);
}

createRoot(document.getElementById('root')!).render(<App />);

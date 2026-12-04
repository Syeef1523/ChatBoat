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

  // Block keyboard zoom and copy/cut/select-all shortcuts
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === '+' || key === '=' || key === '-' || key === '_' || key === '0') {
      e.preventDefault();
      return;
    }
    if (key === 'c' || key === 'x') {
      e.preventDefault();
      return;
    }
    if (key === 'a') {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (!isEditable) {
        e.preventDefault();
      }
    }
  });

  // Block native text selection outside editable fields and block copying/context menus
  document.addEventListener('selectstart', (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    e.preventDefault();
  });
  document.addEventListener('copy', preventEvent);
  document.addEventListener('cut', preventEvent);
  document.addEventListener('dragstart', preventEvent);
  document.addEventListener('contextmenu', preventEvent);
}

createRoot(document.getElementById('root')!).render(<App />);

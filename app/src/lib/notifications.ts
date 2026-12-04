import { DEFAULT_CHATBOAT_BASE_URL, getApiBaseUrl, getSessionToken } from './api';
import type { NotificationItem } from '../types/chatboat';

export interface AppNotificationPayload {
  id: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  type?: string;
  timestamp?: number;
}

const CHATBOAT_LARGE_ICON = '/icons/icon-192.png';
const CHATBOAT_BADGE_ICON = '/icons/badge-72.png';

const seenNotificationIds = new Set<string>();
let swRegistration: ServiceWorkerRegistration | null = null;
let permissionListenerAttached = false;

function rememberNotificationId(id: string): boolean {
  if (!id) return true;
  if (seenNotificationIds.has(id)) return false;
  seenNotificationIds.add(id);
  if (seenNotificationIds.size > 300) {
    const first = seenNotificationIds.values().next().value;
    if (first) seenNotificationIds.delete(first);
  }
  return true;
}

export function resolveNotificationUrl(item: {
  referenceType?: NotificationItem['referenceType'];
  referenceId?: string;
}): string {
  if (item.referenceType === 'chat' && item.referenceId) {
    return `/chats/${encodeURIComponent(item.referenceId)}`;
  }
  if (item.referenceType === 'group' && item.referenceId) {
    return `/groups/${encodeURIComponent(item.referenceId)}`;
  }
  if (item.referenceType === 'channel' && item.referenceId) {
    return `/channels/${encodeURIComponent(item.referenceId)}`;
  }
  if (item.referenceType === 'profile' && item.referenceId) {
    return `/users/${encodeURIComponent(item.referenceId)}`;
  }
  return '/app';
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (window.location.protocol === 'file:') return null;
  if (swRegistration) return swRegistration;

  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    swRegistration = reg;

    const periodicSync = (reg as unknown as {
      periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
    }).periodicSync;
    if (periodicSync) {
      periodicSync.register('chatboat-notification-sync', { minInterval: 60 * 1000 }).catch(() => {});
    }
    return reg;
  } catch {
    return null;
  }
}

export async function syncNotificationSession(enabled: boolean): Promise<void> {
  const token = getSessionToken();
  const apiBase =
    getApiBaseUrl() ||
    (typeof window !== 'undefined' && window.location.protocol !== 'file:'
      ? window.location.origin
      : DEFAULT_CHATBOAT_BASE_URL);

  try {
    window.ChatBoatAndroid?.syncSessionToken?.(token, apiBase);
  } catch {
    // ignore if not inside Android WebView
  }

  try {
    const reg = await registerNotificationServiceWorker();
    const target = reg?.active || navigator.serviceWorker?.controller;
    target?.postMessage({
      type: token ? 'SYNC_CONFIG' : 'LOGOUT',
      token,
      apiBase,
      enabled,
    });
  } catch {
    // ignore SW sync failure
  }
}

export function ensureAutoNotificationPermission(): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'default') return;

  const tryRequest = () => {
    Notification.requestPermission().catch(() => {});
  };

  try {
    Notification.requestPermission().catch(() => {});
  } catch {
    // Ignore synchronous error when browser requires user gesture
  }

  if (!permissionListenerAttached && typeof document !== 'undefined') {
    permissionListenerAttached = true;
    const onFirstGesture = () => {
      if (Notification.permission === 'default') {
        tryRequest();
      }
      document.removeEventListener('pointerdown', onFirstGesture, true);
      document.removeEventListener('keydown', onFirstGesture, true);
    };
    document.addEventListener('pointerdown', onFirstGesture, true);
    document.addEventListener('keydown', onFirstGesture, true);
  }
}

export async function dispatchStandardNotification(payload: AppNotificationPayload): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!rememberNotificationId(payload.id)) return;

  // 1. Native Android WebView bridge takes priority when running inside the Android app
  try {
    if (window.ChatBoatAndroid?.showNotification) {
      window.ChatBoatAndroid.showNotification(
        JSON.stringify({
          ...payload,
          iconUrl: `${DEFAULT_CHATBOAT_BASE_URL}${CHATBOAT_LARGE_ICON}`,
          smallIcon: 'ic_notification',
        })
      );
      return;
    }
  } catch {
    // fall through to web notifications
  }

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return;
  }

  // 2. Service Worker showNotification (reliable across mobile WebViews & background tabs)
  try {
    const reg = swRegistration || (await registerNotificationServiceWorker());
    if (reg?.showNotification) {
      await reg.showNotification(payload.title || 'ChatBoat', {
        body: payload.body,
        icon: CHATBOAT_LARGE_ICON,
        badge: CHATBOAT_BADGE_ICON,
        tag: payload.tag,
        data: { url: payload.url, notificationId: payload.id },
      });
      return;
    }
  } catch {
    // fall back to window.Notification
  }

  // 3. Direct browser Notification API fallback
  try {
    const notif = new Notification(payload.title || 'ChatBoat', {
      body: payload.body,
      icon: CHATBOAT_LARGE_ICON,
      badge: CHATBOAT_BADGE_ICON,
      tag: payload.tag,
    });
    notif.onclick = () => {
      window.focus();
      if (payload.url && window.location.pathname !== payload.url) {
        window.location.assign(payload.url);
      }
      notif.close();
    };
  } catch {
    // ignore unsupported environment
  }
}

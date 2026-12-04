// @ts-nocheck
const SW_VERSION = 'chatboat-sw-v1.1.2';
const CACHE_NAME = 'chatboat-app-shell-v1.1.2';
const DB_NAME = 'chatboat_sw_db';
const DB_STORE = 'kv';
const DEFAULT_API_BASE = 'https://chatboat.orgs.bd';

const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/notification-icon.png',
  '/icons/badge-72.png',
];

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kvGet(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    });
  } catch {
    return undefined;
  }
}

async function kvSet(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore storage errors
  }
}

function resolveNotificationRoute(item) {
  if (!item) return '/app';
  if (item.url && typeof item.url === 'string') return item.url;
  const refType = item.referenceType;
  const refId = item.referenceId;
  if (refType === 'chat' && refId) return `/chats/${encodeURIComponent(refId)}`;
  if (refType === 'group' && refId) return `/groups/${encodeURIComponent(refId)}`;
  if (refType === 'channel' && refId) return `/channels/${encodeURIComponent(refId)}`;
  if (refType === 'profile' && refId) return `/users/${encodeURIComponent(refId)}`;
  return '/app';
}

function buildNotificationOptions(payload) {
  const targetUrl = resolveNotificationRoute(payload);
  return {
    body: String(payload.body || 'New activity on ChatBoat'),
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/badge-72.png',
    tag: String(payload.tag || payload.notificationId || payload.id || `chatboat-${Date.now()}`),
    renotify: true,
    vibrate: [120, 60, 120],
    timestamp: Number(payload.timestamp || payload.createdAt || Date.now()),
    data: {
      url: targetUrl,
      notificationId: payload.notificationId || payload.id || null,
      apiBase: payload.apiBase || '',
    },
  };
}

async function pollUnreadNotificationsInBackground() {
  const auth = await kvGet('auth');
  if (!auth || !auth.token) return;
  if (auth.enabled === false) return;

  const apiBase = (auth.apiBase || self.location.origin || DEFAULT_API_BASE).replace(/\/+$/, '');
  const lastSeenAt = Number(auth.lastCheckedAt || 0);
  const seenIds = Array.isArray(auth.seenIds) ? auth.seenIds : [];
  const seenSet = new Set(seenIds);

  const query = new URLSearchParams({ unreadOnly: '1' });
  if (lastSeenAt > 0) query.set('since', String(lastSeenAt));

  try {
    const res = await fetch(`${apiBase}/api/notifications?${query.toString()}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${auth.token}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data?.notifications) ? data.notifications : [];
    let maxCreatedAt = lastSeenAt;

    for (const item of list) {
      if (!item || !item.notificationId || seenSet.has(item.notificationId)) continue;
      seenSet.add(item.notificationId);
      if (Number(item.createdAt) > maxCreatedAt) {
        maxCreatedAt = Number(item.createdAt);
      }
      await self.registration.showNotification(
        item.title || 'ChatBoat',
        buildNotificationOptions({
          ...item,
          apiBase,
          tag: `cb-${item.referenceType || 'app'}-${item.referenceId || item.notificationId}`,
        })
      );
    }

    const nextSeen = Array.from(seenSet).slice(-150);
    await kvSet('auth', {
      ...auth,
      lastCheckedAt: maxCreatedAt || Date.now(),
      seenIds: nextSeen,
    });
  } catch {
    // Offline or transient network error; will retry next sync
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('chatboat-app-shell-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SYNC_CONFIG') {
    event.waitUntil(
      (async () => {
        const prev = (await kvGet('auth')) || {};
        await kvSet('auth', {
          token: msg.token || '',
          apiBase: msg.apiBase || self.location.origin || DEFAULT_API_BASE,
          enabled: msg.enabled !== false,
          lastCheckedAt: prev.lastCheckedAt || Date.now(),
          seenIds: Array.isArray(prev.seenIds) ? prev.seenIds : [],
        });
      })()
    );
  } else if (msg.type === 'LOGOUT') {
    event.waitUntil(kvSet('auth', { token: '', enabled: false, lastCheckedAt: 0, seenIds: [] }));
  } else if (msg.type === 'SHOW_NOTIFICATION' && msg.payload) {
    event.waitUntil(
      self.registration.showNotification(
        msg.payload.title || 'ChatBoat',
        buildNotificationOptions(msg.payload)
      )
    );
  } else if (msg.type === 'POLL_NOW') {
    event.waitUntil(pollUnreadNotificationsInBackground());
  }
});

// Works even when app/tabs are completely closed when Web Push payload arrives
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let payload = null;
      if (event.data) {
        try {
          payload = event.data.json();
        } catch {
          payload = { title: 'ChatBoat', body: event.data.text() };
        }
      }
      if (payload && (payload.title || payload.body)) {
        await self.registration.showNotification(
          payload.title || 'ChatBoat',
          buildNotificationOptions(payload)
        );
      } else {
        await pollUnreadNotificationsInBackground();
      }
    })()
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'chatboat-notification-sync') {
    event.waitUntil(pollUnreadNotificationsInBackground());
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'chatboat-notification-sync') {
    event.waitUntil(pollUnreadNotificationsInBackground());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetPath = typeof data.url === 'string' && data.url ? data.url : '/app';
  const targetFullUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      if (data.notificationId) {
        const auth = await kvGet('auth');
        if (auth && auth.token) {
          const apiBase = (data.apiBase || auth.apiBase || self.location.origin || DEFAULT_API_BASE).replace(/\/+$/, '');
          fetch(`${apiBase}/api/notifications/${encodeURIComponent(data.notificationId)}/read`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${auth.token}` },
            keepalive: true,
          }).catch(() => {});
        }
      }

      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client) {
            await client.navigate(targetFullUrl);
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetFullUrl);
      }
    })()
  );
});

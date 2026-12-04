import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch, detectBackendMode, isStaticHtmlMode, resolveWsUrl, setSessionToken } from '../lib/api';
import {
  dispatchStandardNotification,
  ensureAutoNotificationPermission,
  resolveNotificationUrl,
  syncNotificationSession,
} from '../lib/notifications';
import type { NotificationItem, UserPrivate } from '../types/chatboat';
import { useTheme } from './ThemeContext';

type WsHandler = (payload: unknown) => void;

interface AuthContextValue {
  user: UserPrivate | null;
  loading: boolean;
  wsConnected: boolean;
  serverlessMode: boolean;
  refreshUser: () => Promise<UserPrivate | null>;
  setUser: React.Dispatch<React.SetStateAction<UserPrivate | null>>;
  logout: () => Promise<void>;
  subscribeWs: (event: string, handler: WsHandler) => () => void;
  sendTyping: (targetType: 'chat' | 'group', targetId: string, isTyping: boolean) => void;
  sendWsRequest: <T = unknown>(event: string, payload: Record<string, unknown>) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  wsConnected: false,
  serverlessMode: false,
  refreshUser: async () => null,
  setUser: () => {},
  logout: async () => {},
  subscribeWs: () => () => {},
  sendTyping: () => {},
  sendWsRequest: async () => {
    throw new ApiError('WebSocket connection unavailable.', 503);
  },
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserPrivate | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [serverlessMode, setServerlessMode] = useState(false);
  const { setTheme } = useTheme();

  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Map<string, Set<WsHandler>>>(new Map());
  const pendingWsRef = useRef<
    Map<string, { resolve: (val: unknown) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>
  >(new Map());

  const refreshUser = useCallback(async (): Promise<UserPrivate | null> => {
    try {
      const data = await apiFetch<{ user: UserPrivate | null; sessionToken?: string }>('/api/auth/me');
      if (data.sessionToken) {
        setSessionToken(data.sessionToken);
      }
      setUser(data.user);
      if (data.user?.themePreference) {
        setTheme(data.user.themePreference);
      }
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [setTheme]);

  useEffect(() => {
    void refreshUser();
    const onRecoveredOnline = () => {
      void refreshUser();
    };
    window.addEventListener('chatboat:online', onRecoveredOnline);
    return () => window.removeEventListener('chatboat:online', onRecoveredOnline);
  }, [refreshUser]);

  // Auto-register Service Worker, request permission, and sync Android/SW background session
  useEffect(() => {
    if (!user || user.isBanned) {
      void syncNotificationSession(false);
      return;
    }
    const enabled = user.notificationPrefs?.browserPush !== false;
    if (enabled) {
      ensureAutoNotificationPermission();
    }
    void syncNotificationSession(enabled);
  }, [user?.uid, user?.isBanned, user?.notificationPrefs?.browserPush]);

  // Real-time WebSocket connection (skipped gracefully in serverless HTTP mode such as Netlify)
  useEffect(() => {
    if (!user || user.isBanned) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setServerlessMode(false);
      return;
    }

    let closedIntentionally = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingInterval: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closedIntentionally) return;
      const ws = new WebSocket(resolveWsUrl('/ws'));
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data as string) as { event: string; payload: unknown };
          if (parsed.event === 'ws:ack') {
            const ack = parsed.payload as { requestId?: string; ok?: boolean; status?: number; error?: string };
            if (ack?.requestId && pendingWsRef.current.has(ack.requestId)) {
              const entry = pendingWsRef.current.get(ack.requestId)!;
              pendingWsRef.current.delete(ack.requestId);
              clearTimeout(entry.timer);
              if (ack.ok) {
                entry.resolve(ack);
              } else {
                entry.reject(new ApiError(String(ack.error || 'Request failed'), Number(ack.status || 400)));
              }
            }
            return;
          }
          if (parsed.event === 'account:banned') {
            void refreshUser();
            return;
          }
          if (parsed.event === 'user:updated') {
            const data = parsed.payload as { user?: { uid?: string } };
            if (data?.user?.uid === user.uid) {
              void refreshUser();
            }
          }
          if (parsed.event === 'story:updated') {
            const data = parsed.payload as { authorId?: string };
            if (data?.authorId === user.uid) {
              void refreshUser();
            }
          }
          const notificationsAllowed = user.notificationPrefs?.browserPush !== false;
          const isViewingRoute = (routePath: string) =>
            typeof document !== 'undefined' &&
            !document.hidden &&
            typeof window !== 'undefined' &&
            window.location.pathname === routePath;

          if (parsed.event === 'chat:message' && notificationsAllowed) {
            const data = parsed.payload as {
              chatId?: string;
              chat?: { chatId?: string; otherUser?: { displayName?: string }; mutedBy?: Record<string, boolean> };
              message?: { messageId?: string; senderId?: string; text?: string; type?: string };
            };
            const chatId = data?.chatId || data?.chat?.chatId || '';
            const targetUrl = chatId ? `/chats/${encodeURIComponent(chatId)}` : '/app';
            const isMuted = Boolean(data?.chat?.mutedBy?.[user.uid]);
            if (data?.message?.senderId !== user.uid && !isMuted && !isViewingRoute(targetUrl)) {
              void dispatchStandardNotification({
                id: `msg-${data.message?.messageId || Date.now()}`,
                title: data.chat?.otherUser?.displayName || 'New Message',
                body: data.message?.text || (data.message?.type === 'image' ? 'Sent a photo' : 'New message'),
                url: targetUrl,
                tag: `cb-chat-${chatId || 'dm'}`,
                type: 'private_message',
              });
            }
          }
          if (parsed.event === 'group:message' && notificationsAllowed) {
            const data = parsed.payload as {
              groupId?: string;
              group?: { groupId?: string; name?: string; isMuted?: boolean };
              message?: { messageId?: string; senderId?: string; text?: string; type?: string; sender?: { displayName?: string } };
            };
            const groupId = data?.groupId || data?.group?.groupId || '';
            const targetUrl = groupId ? `/groups/${encodeURIComponent(groupId)}` : '/app';
            if (data?.message?.senderId !== user.uid && !data?.group?.isMuted && !isViewingRoute(targetUrl)) {
              const senderPrefix = data.message?.sender?.displayName ? `${data.message.sender.displayName}: ` : '';
              void dispatchStandardNotification({
                id: `gmsg-${data.message?.messageId || Date.now()}`,
                title: data.group?.name || 'Group Message',
                body: `${senderPrefix}${data.message?.text || (data.message?.type === 'image' ? 'Sent a photo' : 'New message')}`,
                url: targetUrl,
                tag: `cb-group-${groupId || 'group'}`,
                type: 'group_message',
              });
            }
          }
          if (parsed.event === 'channel:post' && notificationsAllowed) {
            const data = parsed.payload as {
              channelId?: string;
              channel?: { channelId?: string; name?: string };
              post?: { postId?: string; authorId?: string; text?: string; type?: string };
            };
            const channelId = data?.channelId || data?.channel?.channelId || '';
            const targetUrl = channelId ? `/channels/${encodeURIComponent(channelId)}` : '/app';
            if (data?.post?.authorId !== user.uid && !isViewingRoute(targetUrl)) {
              void dispatchStandardNotification({
                id: `cpost-${data.post?.postId || Date.now()}`,
                title: data.channel?.name || 'Channel Update',
                body: data.post?.text || (data.post?.type === 'image' ? 'Posted a photo' : 'New channel post'),
                url: targetUrl,
                tag: `cb-channel-${channelId || 'ch'}`,
                type: 'channel_post',
              });
            }
          }
          if (parsed.event === 'notification:new' && notificationsAllowed) {
            const notif = parsed.payload as NotificationItem;
            if (notif && notif.notificationId) {
              const targetUrl = resolveNotificationUrl(notif);
              if (!isViewingRoute(targetUrl)) {
                void dispatchStandardNotification({
                  id: `notif-${notif.notificationId}`,
                  title: notif.title || 'ChatBoat',
                  body: notif.body || 'New notification',
                  url: targetUrl,
                  tag: `cb-${notif.referenceType}-${notif.referenceId || notif.notificationId}`,
                  type: notif.type,
                  timestamp: notif.createdAt,
                });
              }
            }
          }
          const handlers = listenersRef.current.get(parsed.event);
          if (handlers) {
            for (const fn of handlers) fn(parsed.payload);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        for (const [reqId, entry] of pendingWsRef.current.entries()) {
          clearTimeout(entry.timer);
          entry.reject(new ApiError('Connection lost while sending. Please try again.', 503));
          pendingWsRef.current.delete(reqId);
        }
        if (!closedIntentionally) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    void (async () => {
      try {
        const mode = await detectBackendMode();
        if (closedIntentionally) return;
        if (mode === 'static' || isStaticHtmlMode()) {
          setServerlessMode(true);
          setWsConnected(false);
          return;
        }
        const health = await apiFetch<{ ok?: boolean; serverless?: boolean }>('/api/health');
        if (closedIntentionally) return;
        if (health?.serverless) {
          setServerlessMode(true);
          setWsConnected(false);
          return;
        }
      } catch {
        // Proceed with WebSocket attempt if health check fails transiently
      }
      if (closedIntentionally) return;
      setServerlessMode(false);
      connect();
      pingInterval = setInterval(() => {
        if (
          wsRef.current?.readyState === WebSocket.OPEN &&
          (typeof document === 'undefined' || document.visibilityState === 'visible')
        ) {
          wsRef.current.send(JSON.stringify({ event: 'ping' }));
        }
      }, 25_000);
    })();

    return () => {
      closedIntentionally = true;
      if (pingInterval) clearInterval(pingInterval);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      for (const [reqId, entry] of pendingWsRef.current.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new ApiError('Connection closed. Please retry.', 503));
        pendingWsRef.current.delete(reqId);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user?.uid, user?.isBanned, user?.notificationPrefs?.browserPush, refreshUser]);

  // Fallback periodic unread-notification check when WS is disconnected (e.g. serverless mode)
  useEffect(() => {
    if (!user || user.isBanned || wsConnected) return;
    if (user.notificationPrefs?.browserPush === false) return;

    let lastPollAt = Date.now();
    const timer = setInterval(async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const res = await apiFetch<{ notifications: NotificationItem[] }>(
          `/api/notifications?unreadOnly=1&since=${lastPollAt}`
        );
        const list = res.notifications || [];
        for (const item of list) {
          if (item.createdAt > lastPollAt) lastPollAt = item.createdAt;
          const targetUrl = resolveNotificationUrl(item);
          if (typeof document !== 'undefined' && (document.hidden || window.location.pathname !== targetUrl)) {
            await dispatchStandardNotification({
              id: `notif-${item.notificationId}`,
              title: item.title || 'ChatBoat',
              body: item.body || 'New notification',
              url: targetUrl,
              tag: `cb-${item.referenceType}-${item.referenceId || item.notificationId}`,
              type: item.type,
              timestamp: item.createdAt,
            });
          }
        }
      } catch {
        // silent poll retry
      }
    }, 15_000);

    return () => clearInterval(timer);
  }, [user?.uid, user?.isBanned, user?.notificationPrefs?.browserPush, wsConnected]);

  // Active browser presence heartbeat & visibility/unload offline sync (static HTML/CSS/JS, serverless, and WS)
  useEffect(() => {
    if (!user || user.isBanned) return;

    let disposed = false;
    let offlineSentForHidden = false;

    const sendPresence = (online: boolean) => {
      if (disposed && online) return;
      if (!online) {
        if (offlineSentForHidden) return;
        offlineSentForHidden = true;
      } else {
        offlineSentForHidden = false;
      }

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ event: 'presence', payload: { online } }));
        return;
      }

      void apiFetch('/api/users/me/presence', {
        method: 'POST',
        body: JSON.stringify({ online }),
      }).catch(() => {});
    };

    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      sendPresence(true);
    } else {
      sendPresence(false);
    }

    const heartbeat = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        sendPresence(true);
      }
    }, 20_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendPresence(true);
      } else {
        sendPresence(false);
      }
    };

    const handlePageExit = () => {
      sendPresence(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);

    return () => {
      disposed = true;
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
    };
  }, [user?.uid, user?.isBanned]);

  const subscribeWs = useCallback((event: string, handler: WsHandler) => {
    if (!listenersRef.current.has(event)) {
      listenersRef.current.set(event, new Set());
    }
    listenersRef.current.get(event)!.add(handler);
    return () => {
      listenersRef.current.get(event)?.delete(handler);
    };
  }, []);

  const sendTyping = useCallback((targetType: 'chat' | 'group', targetId: string, isTyping: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: 'typing', payload: { targetType, targetId, isTyping } }));
    }
  }, []);

  const sendWsRequest = useCallback(<T = unknown>(event: string, payload: Record<string, unknown>): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new ApiError('Real-time connection is unavailable. Please refresh and try again.', 503));
        return;
      }
      const requestId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const timer = setTimeout(() => {
        if (pendingWsRef.current.has(requestId)) {
          pendingWsRef.current.delete(requestId);
          reject(new ApiError('Message send timed out. Please try again.', 504));
        }
      }, 12_000);

      pendingWsRef.current.set(requestId, {
        resolve: resolve as (val: unknown) => void,
        reject,
        timer,
      });
      ws.send(JSON.stringify({ event, payload: { ...payload, requestId } }));
    });
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setSessionToken(null);
      void syncNotificationSession(false);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        wsConnected,
        serverlessMode,
        refreshUser,
        setUser,
        logout,
        subscribeWs,
        sendTyping,
        sendWsRequest,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

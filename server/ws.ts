import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import crypto from 'node:crypto';
import { db, ensureRtdbReady, persistDb, PRESENCE_ONLINE_TTL_MS, syncLatestFromRtdbIfStale } from './store.ts';
import { sendGroupMessageCore, sendPrivateMessageCore } from './messaging.ts';

interface ClientSocket {
  ws: WebSocket;
  uid: string;
  sessionId: string;
}

const clientsByUid = new Map<string, Set<ClientSocket>>();

const SESSION_SECRET = process.env.SESSION_SECRET || 'chatboat-dev-session-secret-change-in-prod';

export function signSessionId(sessionId: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

export function verifySignedSessionCookie(cookieValue: string | undefined): string | null {
  if (!cookieValue) return null;
  const idx = cookieValue.lastIndexOf('.');
  if (idx <= 0) return null;
  const sessionId = cookieValue.slice(0, idx);
  const sig = cookieValue.slice(idx + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = decodeURIComponent(part.slice(eq + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

export function emitToUser(uid: string, event: string, payload: unknown): void {
  const set = clientsByUid.get(uid);
  if (!set || set.size === 0) return;
  const data = JSON.stringify({ event, payload });
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(data);
    }
  }
}

export function emitToUsers(uids: string[], event: string, payload: unknown): void {
  const unique = new Set(uids);
  for (const uid of unique) {
    emitToUser(uid, event, payload);
  }
}

export function disconnectUserSockets(uid: string, reason = 'ACCOUNT_BANNED'): void {
  const set = clientsByUid.get(uid);
  if (!set) return;
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ event: 'account:banned', payload: { reason } }));
      client.ws.close(4003, reason);
    }
  }
  clientsByUid.delete(uid);
}

export function setupWebSocketServer(server: HttpServer): void {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    let queryToken: string | undefined;
    if (req.url) {
      try {
        const parsedUrl = new URL(req.url, 'http://localhost');
        queryToken = parsedUrl.searchParams.get('token') || undefined;
      } catch {
        // ignore
      }
    }
    const sessionId = verifySignedSessionCookie(cookies.cb_session || queryToken);
    if (!sessionId) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const session = db.sessions[sessionId];
    if (!session) {
      ws.close(4001, 'Session expired');
      return;
    }

    const user = db.users[session.uid];
    if (!user || user.isBanned) {
      ws.close(4003, 'Forbidden');
      return;
    }

    const client: ClientSocket = { ws, uid: user.uid, sessionId };
    if (!clientsByUid.has(user.uid)) {
      clientsByUid.set(user.uid, new Set());
    }
    clientsByUid.get(user.uid)!.add(client);

    const now = Date.now();
    session.isOnline = true;
    session.lastActiveAt = now;
    user.isOnline = true;
    user.lastSeen = now;
    void (async () => {
      await ensureRtdbReady();
      await syncLatestFromRtdbIfStale(0);
      const freshSession = db.sessions[sessionId];
      const freshUser = db.users[user.uid];
      if (!freshSession || !freshUser) return;
      const ts = Date.now();
      freshSession.isOnline = true;
      freshSession.lastActiveAt = ts;
      freshUser.isOnline = true;
      freshUser.lastSeen = ts;
      await persistDb();
    })();

    // Notify conversation partners that user is online
    broadcastPresence(user.uid, true, user.lastSeen);

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { event: string; payload?: Record<string, unknown> };
        if (msg.event === 'typing' && msg.payload) {
          const { targetType, targetId, isTyping } = msg.payload as {
            targetType?: 'chat' | 'group';
            targetId?: string;
            isTyping?: boolean;
          };
          if (!targetId) return;
          if (targetType === 'chat') {
            const chat = db.chats[targetId];
            if (chat && chat.participants.includes(user.uid)) {
              const others = chat.participants.filter((p) => p !== user.uid);
              emitToUsers(others, 'typing', {
                targetType: 'chat',
                targetId,
                uid: user.uid,
                displayName: user.displayName,
                isTyping: Boolean(isTyping),
              });
            }
          } else if (targetType === 'group') {
            const members = db.groupMembers[targetId] || [];
            if (members.some((m) => m.uid === user.uid)) {
              const others = members.filter((m) => m.uid !== user.uid).map((m) => m.uid);
              emitToUsers(others, 'typing', {
                targetType: 'group',
                targetId,
                uid: user.uid,
                displayName: user.displayName,
                isTyping: Boolean(isTyping),
              });
            }
          }
        } else if (msg.event === 'chat:send' && msg.payload) {
          const requestId = String(msg.payload.requestId || '');
          await ensureRtdbReady();
          await syncLatestFromRtdbIfStale(0);
          const currentUser = db.users[user.uid];
          const result =
            currentUser && !currentUser.isBanned
              ? await sendPrivateMessageCore(
                  currentUser,
                  {
                    chatId: String(msg.payload.chatId || ''),
                    type: msg.payload.type ? String(msg.payload.type) : 'text',
                    text: msg.payload.text ? String(msg.payload.text) : '',
                    imageURL: msg.payload.imageURL ? String(msg.payload.imageURL) : '',
                    imageURLs: Array.isArray(msg.payload.imageURLs) ? msg.payload.imageURLs.map(String) : undefined,
                    replyToId: msg.payload.replyToId ? String(msg.payload.replyToId) : null,
                    forwardedFrom:
                      msg.payload.forwardedFrom && typeof msg.payload.forwardedFrom === 'object'
                        ? (msg.payload.forwardedFrom as { name?: string; username?: string })
                        : null,
                  },
                  { emitToUser, emitToUsers }
                )
              : { ok: false as const, status: 403, error: 'Account is suspended or unavailable.' };

          if (ws.readyState === WebSocket.OPEN && requestId) {
            ws.send(JSON.stringify({ event: 'ws:ack', payload: { requestId, ...result } }));
          }
        } else if (msg.event === 'group:send' && msg.payload) {
          const requestId = String(msg.payload.requestId || '');
          await ensureRtdbReady();
          await syncLatestFromRtdbIfStale(0);
          const currentUser = db.users[user.uid];
          const result =
            currentUser && !currentUser.isBanned
              ? await sendGroupMessageCore(
                  currentUser,
                  {
                    groupId: String(msg.payload.groupId || ''),
                    type: msg.payload.type ? String(msg.payload.type) : 'text',
                    text: msg.payload.text ? String(msg.payload.text) : '',
                    imageURL: msg.payload.imageURL ? String(msg.payload.imageURL) : '',
                    imageURLs: Array.isArray(msg.payload.imageURLs) ? msg.payload.imageURLs.map(String) : undefined,
                    replyToId: msg.payload.replyToId ? String(msg.payload.replyToId) : null,
                    forwardedFrom:
                      msg.payload.forwardedFrom && typeof msg.payload.forwardedFrom === 'object'
                        ? (msg.payload.forwardedFrom as { name?: string; username?: string })
                        : null,
                  },
                  { emitToUser, emitToUsers }
                )
              : { ok: false as const, status: 403, error: 'Account is suspended or unavailable.' };

          if (ws.readyState === WebSocket.OPEN && requestId) {
            ws.send(JSON.stringify({ event: 'ws:ack', payload: { requestId, ...result } }));
          }
        } else if (msg.event === 'presence' && msg.payload) {
          const online = msg.payload.online !== false;
          const currentUser = db.users[user.uid];
          if (currentUser) {
            const now = Date.now();
            if (db.sessions[sessionId]) {
              db.sessions[sessionId].isOnline = online;
              if (online) {
                db.sessions[sessionId].lastActiveAt = now;
              }
            }
            const hasActiveOtherSession = Object.values(db.sessions).some(
              (s) =>
                s.sessionId !== sessionId &&
                s.uid === user.uid &&
                s.isOnline === true &&
                now - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
            );
            const nextOnline = online || hasActiveOtherSession;
            const wasOnline = currentUser.isOnline;
            if (online) {
              currentUser.isOnline = true;
              currentUser.lastSeen = now;
            } else if (!hasActiveOtherSession) {
              currentUser.isOnline = false;
              currentUser.lastSeen = now;
            }
            if (wasOnline !== nextOnline) {
              void (async () => {
                await ensureRtdbReady();
                await syncLatestFromRtdbIfStale(0);
                const freshUser = db.users[user.uid];
                if (!freshUser) return;
                const ts = Date.now();
                if (db.sessions[sessionId]) {
                  db.sessions[sessionId].isOnline = online;
                  if (online) db.sessions[sessionId].lastActiveAt = ts;
                }
                const otherActive = Object.values(db.sessions).some(
                  (s) =>
                    s.sessionId !== sessionId &&
                    s.uid === user.uid &&
                    s.isOnline === true &&
                    ts - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
                );
                if (online) {
                  freshUser.isOnline = true;
                  freshUser.lastSeen = ts;
                } else if (!otherActive) {
                  freshUser.isOnline = false;
                  freshUser.lastSeen = ts;
                }
                await persistDb();
              })();
              broadcastPresence(user.uid, nextOnline, currentUser.lastSeen);
            }
          }
        } else if (msg.event === 'ping') {
          const currentUser = db.users[user.uid];
          const now = Date.now();
          if (currentUser?.isOnline) {
            currentUser.lastSeen = now;
            if (db.sessions[sessionId]) {
              db.sessions[sessionId].lastActiveAt = now;
            }
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: 'pong', payload: { ts: now } }));
          }
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      if (db.sessions[sessionId]) {
        db.sessions[sessionId].isOnline = false;
      }
      const set = clientsByUid.get(user.uid);
      if (set) {
        set.delete(client);
        if (set.size === 0) {
          clientsByUid.delete(user.uid);
          const currentUser = db.users[user.uid];
          if (currentUser) {
            const now = Date.now();
            const hasActiveOtherSession = Object.values(db.sessions).some(
              (s) =>
                s.sessionId !== sessionId &&
                s.uid === user.uid &&
                s.isOnline === true &&
                now - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
            );
            if (!hasActiveOtherSession) {
              currentUser.isOnline = false;
              currentUser.lastSeen = now;
              void (async () => {
                await ensureRtdbReady();
                await syncLatestFromRtdbIfStale(0);
                const freshUser = db.users[user.uid];
                if (!freshUser) return;
                const ts = Date.now();
                if (db.sessions[sessionId]) {
                  db.sessions[sessionId].isOnline = false;
                }
                const otherActive = Object.values(db.sessions).some(
                  (s) =>
                    s.sessionId !== sessionId &&
                    s.uid === user.uid &&
                    s.isOnline === true &&
                    ts - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
                );
                if (!otherActive) {
                  freshUser.isOnline = false;
                  freshUser.lastSeen = ts;
                  await persistDb();
                }
              })();
              broadcastPresence(user.uid, false, currentUser.lastSeen);
            }
          }
        }
      }
    });
  });
}

export function broadcastPresence(uid: string, isOnline: boolean, lastSeen: number): void {
  const user = db.users[uid];
  if (!user || !user.privacyPrefs.showOnlineStatus) return;

  const interestedUids = new Set<string>();
  for (const chat of Object.values(db.chats)) {
    if (chat.participants.includes(uid)) {
      for (const p of chat.participants) {
        if (p !== uid) interestedUids.add(p);
      }
    }
  }
  emitToUsers(Array.from(interestedUids), 'presence:update', {
    uid,
    isOnline,
    lastSeen: user.privacyPrefs.showLastSeen ? lastSeen : 0,
  });
}

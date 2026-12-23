import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import {
  BOTMOTHER_COMMANDS,
  CB_BOTMOTHER_UID,
  collectAffectedParticipantUids,
  db,
  defaultNotificationPrefs,
  defaultPrivacyPrefs,
  generateBotApiToken,
  generateId,
  generateUniqueTenDigitEntityId,
  hashBotToken,
  persistDb,
  syncLatestFromRtdbIfStale,
  toDeletedPublicUser,
  toPublicUser,
  verifyBotTokenConstantTime,
  type StoredBotMeta,
  type StoredUser,
} from './store.ts';
import { pushRtdbUpload } from './rtdb.ts';
import { checkRateLimit } from './middleware.ts';
import type {
  BotCommand,
  BotInlineKeyboardButton,
  BotKeyboardButton,
  BotReplyKeyboardMarkup,
  BotReplyMarkup,
  BotUpdate,
  Chat,
  GroupMessage,
  Message,
} from '../src/types/chatboat.ts';

export interface BotEmitCallbacks {
  emitToUser: (uid: string, event: string, payload: unknown) => void;
  emitToUsers: (uids: string[], event: string, payload: unknown) => void;
}

const BOT_TOKEN_FORMAT_RE = /^(\d{6,16}):([A-Za-z0-9_-]{10,64})$/;
const BOT_ROUTE_RE = /^\/bot(\d{6,16}:[A-Za-z0-9_-]{10,64})\/([A-Za-z0-9_]+)\/?$/;
const BOT_USERNAME_RE = /^[A-Za-z0-9_]{6,24}$/;
const RESERVED_BOT_USERNAMES = new Set(['__proto__', 'constructor', 'prototype', 'botmother', 'cbnoti']);
const MAX_BOT_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const botPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BOT_PHOTO_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (ALLOWED_IMAGE_MIMES.has(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported image format. Please send a JPEG, PNG, WebP, or GIF image.'));
    }
  },
});

// In-memory Long Polling waiters keyed by botUid
const pollWaiters = new Map<string, Set<() => void>>();

function notifyPollWaiters(botUid: string): void {
  const waiters = pollWaiters.get(botUid);
  if (!waiters || waiters.size === 0) return;
  for (const fn of Array.from(waiters)) {
    fn();
  }
  waiters.clear();
}

function waitForBotUpdate(botUid: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const set = pollWaiters.get(botUid);
      if (set) {
        set.delete(finish);
        if (set.size === 0) pollWaiters.delete(botUid);
      }
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    if (!pollWaiters.has(botUid)) pollWaiters.set(botUid, new Set());
    pollWaiters.get(botUid)!.add(finish);
  });
}

// ============================================================================
// SSRF & URL SAFETY HELPERS
// ============================================================================

function isPrivateIpAddress(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')) return true;
  const v4Mapped = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  if (net.isIPv4(v4Mapped)) {
    const parts = v4Mapped.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  return false;
}

export async function validateSafeExternalUrl(
  rawUrl: string,
  opts: { allowHttp?: boolean } = {}
): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 1024) {
    return { ok: false, error: 'URL must be between 1 and 1024 characters.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }
  const protocol = parsed.protocol.toLowerCase();
  const allowedProtocols = opts.allowHttp !== false ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(protocol)) {
    return { ok: false, error: opts.allowHttp === false ? 'Webhook URL must use HTTPS.' : 'Only HTTP and HTTPS URLs are allowed.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, error: 'Private or local addresses are not allowed.' };
  }
  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      return { ok: false, error: 'Private or loopback IP addresses are not allowed.' };
    }
    return { ok: true, url: parsed };
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIpAddress(r.address))) {
      return { ok: false, error: 'Target host resolves to a restricted network address.' };
    }
  } catch {
    return { ok: false, error: 'Could not resolve target hostname.' };
  }
  return { ok: true, url: parsed };
}

function sanitizeButtonUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  // Allow safe internal ChatBoat SPA paths
  if (/^\/(b|u|c|g|docs|app|chats|groups|channels)(\/|$|\?)/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeReplyMarkup(raw: unknown): BotReplyMarkup | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (obj.remove_keyboard === true) {
    return { remove_keyboard: true };
  }

  if (Array.isArray(obj.inline_keyboard)) {
    const rows: BotInlineKeyboardButton[][] = [];
    for (const rawRow of obj.inline_keyboard.slice(0, 12)) {
      if (!Array.isArray(rawRow)) continue;
      const row: BotInlineKeyboardButton[] = [];
      for (const rawBtn of rawRow.slice(0, 8)) {
        if (!rawBtn || typeof rawBtn !== 'object') continue;
        const b = rawBtn as Record<string, unknown>;
        const text = String(b.text || '').trim().slice(0, 64);
        if (!text) continue;
        const btn: BotInlineKeyboardButton = { text };
        const safeUrl = sanitizeButtonUrl(b.url);
        if (safeUrl) {
          btn.url = safeUrl;
        } else if (b.copy_text) {
          const copyVal =
            typeof b.copy_text === 'string'
              ? b.copy_text
              : typeof (b.copy_text as { text?: unknown }).text === 'string'
                ? (b.copy_text as { text: string }).text
                : '';
          if (copyVal.trim()) btn.copy_text = { text: copyVal.trim().slice(0, 256) };
        } else if (typeof b.callback_data === 'string' && b.callback_data.trim()) {
          btn.callback_data = b.callback_data.trim().slice(0, 128);
        } else {
          continue;
        }
        row.push(btn);
      }
      if (row.length > 0) rows.push(row);
    }
    return rows.length > 0 ? { inline_keyboard: rows } : null;
  }

  if (Array.isArray(obj.keyboard)) {
    const rows: (BotKeyboardButton | string)[][] = [];
    for (const rawRow of obj.keyboard.slice(0, 12)) {
      if (!Array.isArray(rawRow)) continue;
      const row: (BotKeyboardButton | string)[] = [];
      for (const rawBtn of rawRow.slice(0, 8)) {
        if (typeof rawBtn === 'string') {
          const text = rawBtn.trim().slice(0, 64);
          if (text) row.push({ text });
        } else if (rawBtn && typeof rawBtn === 'object') {
          const b = rawBtn as Record<string, unknown>;
          const text = String(b.text || '').trim().slice(0, 64);
          if (!text) continue;
          const btn: BotKeyboardButton = { text };
          if (b.request_contact === true) btn.request_contact = true;
          if (b.request_location === true) btn.request_location = true;
          row.push(btn);
        }
      }
      if (row.length > 0) rows.push(row);
    }
    if (rows.length === 0) return null;
    const markup: BotReplyKeyboardMarkup = {
      keyboard: rows,
      resize_keyboard: obj.resize_keyboard !== false,
      one_time_keyboard: obj.one_time_keyboard === true,
    };
    if (typeof obj.input_field_placeholder === 'string' && obj.input_field_placeholder.trim()) {
      markup.input_field_placeholder = obj.input_field_placeholder.trim().slice(0, 64);
    }
    return markup;
  }

  return null;
}

export function parseCommandsText(raw: string): { ok: true; commands: BotCommand[] } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === '/empty' || trimmed.toLowerCase() === 'none') {
    return { ok: true, commands: [] };
  }
  const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 50) {
    return { ok: false, error: 'You can define up to 50 commands.' };
  }
  const commands: BotCommand[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const match = /^\/?([a-z0-9_]{1,32})\s*[-:]\s*(.{1,120})$/i.exec(line);
    if (!match) {
      return {
        ok: false,
        error: `Invalid format on line: "${line.slice(0, 40)}".\nUse: command - Description`,
      };
    }
    const cmd = match[1].toLowerCase();
    const desc = match[2].trim();
    if (seen.has(cmd)) continue;
    seen.add(cmd);
    commands.push({ command: cmd, description: desc });
  }
  return { ok: true, commands };
}

function sanitizeCommandArray(raw: unknown): { ok: true; commands: BotCommand[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'commands must be an array of { command, description }.' };
  if (raw.length > 50) return { ok: false, error: 'Maximum 50 commands allowed.' };
  const commands: BotCommand[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const command = String(obj.command || '').trim().replace(/^\//, '').toLowerCase();
    const description = String(obj.description || '').trim();
    if (!/^[a-z0-9_]{1,32}$/.test(command)) {
      return { ok: false, error: `Invalid command name: "${command}". Use 1-32 lowercase letters, numbers, or underscores.` };
    }
    if (!description || description.length > 120) {
      return { ok: false, error: `Description for /${command} must be 1-120 characters.` };
    }
    if (seen.has(command)) continue;
    seen.add(command);
    commands.push({ command, description });
  }
  return { ok: true, commands };
}

// ============================================================================
// IMAGE UPLOAD HELPER (IMGBB + LOCAL/RTDB FALLBACK)
// ============================================================================

async function uploadBufferToImgbbOrFallback(
  buffer: Buffer,
  mimeType: string,
  ownerUid: string,
  context: 'chat' | 'group_chat' | 'channel_post' | 'avatar' = 'chat',
  originalName = 'bot_photo.jpg'
): Promise<{ url: string; thumbUrl: string; imageId: string }> {
  const imageId = generateId('img');
  const mime = (mimeType || 'image/jpeg').toLowerCase();
  const apiKey = process.env.IMGBB_API_KEY || '';

  let url = '';
  let thumbUrl = '';
  let deleteUrl = '';

  if (apiKey) {
    try {
      const form = new URLSearchParams();
      form.append('image', buffer.toString('base64'));
      form.append('name', `chatboat_bot_${Date.now()}`);
      const imgbbRes = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(10000),
      });
      const payload = (await imgbbRes.json()) as {
        success?: boolean;
        data?: { url?: string; display_url?: string; thumb?: { url?: string }; delete_url?: string };
      };
      if (imgbbRes.ok && payload.success && payload.data?.url) {
        url = payload.data.display_url || payload.data.url;
        thumbUrl = payload.data.thumb?.url || url;
        deleteUrl = payload.data.delete_url || '';
      }
    } catch {
      // Fall back to persistent RTDB / local uploads
    }
  }

  if (!url) {
    const extFromName = path.extname(originalName).replace('.', '').toLowerCase();
    const ext = EXT_BY_MIME[mime] || (extFromName && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extFromName) ? extFromName : 'jpg');
    const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    const filename = `${imageId}.${ext}`;
    const status = await pushRtdbUpload(imageId, {
      ext,
      mimeType: normalizedMime,
      base64: buffer.toString('base64'),
      sizeBytes: buffer.length,
      createdAt: Date.now(),
    });
    if (status !== 'ok') {
      throw new Error('Could not persist bot photo to Firebase storage. Please retry.');
    }
    url = `/api/uploads/${filename}`;
    thumbUrl = url;
  }

  db.imageMetadata[imageId] = {
    imageId,
    ownerId: ownerUid,
    context,
    url,
    thumbUrl,
    deleteUrl,
    sizeBytes: buffer.length,
    mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
    createdAt: Date.now(),
  };

  return { url, thumbUrl, imageId };
}

// ============================================================================
// BOT UPDATE DISPATCH (LONG POLLING + WEBHOOK)
// ============================================================================

export function enqueueBotUpdate(
  botUid: string,
  partial: Omit<BotUpdate, 'update_id'>
): BotUpdate | null {
  const botMeta = db.bots?.[botUid];
  const botUser = db.users?.[botUid];
  if (!botMeta || !botUser || botUser.isBanned || botUid === CB_BOTMOTHER_UID) return null;

  botMeta.lastUpdateId = (botMeta.lastUpdateId || 0) + 1;
  const update: BotUpdate = {
    update_id: botMeta.lastUpdateId,
    ...partial,
  };
  if (!Array.isArray(botMeta.updates)) botMeta.updates = [];
  botMeta.updates.push(update);
  if (botMeta.updates.length > 200) {
    botMeta.updates = botMeta.updates.slice(-200);
  }
  botMeta.updatedAt = Date.now();

  // Wake any active Long Polling request immediately
  notifyPollWaiters(botUid);

  // Fire-and-forget Webhook delivery if configured
  if (botMeta.webhookUrl) {
    const webhookUrl = botMeta.webhookUrl;
    const webhookSecret = botMeta.webhookSecret || '';
    void dispatchWebhook(webhookUrl, webhookSecret, update);
  }

  return update;
}

async function dispatchWebhook(webhookUrl: string, webhookSecret: string, update: BotUpdate): Promise<void> {
  try {
    const safe = await validateSafeExternalUrl(webhookUrl, { allowHttp: true });
    if (!safe.ok) return;
    await fetch(safe.url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'ChatBoatBotAPI/1.0',
        ...(webhookSecret ? { 'X-ChatBoat-Bot-Api-Secret-Token': webhookSecret } : {}),
      },
      body: JSON.stringify(update),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Webhook delivery is best-effort; errors do not block chat flow
  }
}

export function buildBotMessageUpdate(params: {
  message: Message | GroupMessage;
  sender: StoredUser;
  chatType: 'private' | 'group';
  chatId: string;
  chatTitle?: string;
  chatUsername?: string;
}): Omit<BotUpdate, 'update_id'> {
  const m = params.message;
  const photos = (m.imageURLs?.length ? m.imageURLs : m.imageURL ? [m.imageURL] : []).map((url, idx) => ({
    url,
    file_id: `${m.messageId}_photo_${idx}`,
  }));
  return {
    message: {
      message_id: m.messageId,
      date: Math.floor((m.createdAt || Date.now()) / 1000),
      ...(m.type === 'image' ? (m.text ? { caption: m.text } : {}) : { text: m.text }),
      ...(photos.length > 0 ? { photo: photos } : {}),
      from: {
        id: params.sender.userId || params.sender.uid,
        is_bot: Boolean(params.sender.isBot),
        first_name: params.sender.displayName,
        username: params.sender.username,
        is_verified: Boolean(params.sender.isVerified),
        is_official: Boolean(params.sender.isOfficial),
        photo_url: params.sender.photoURL || '',
        phone_number:
          params.sender.privacyPrefs?.showPhoneNumber !== false && params.sender.phoneNumber
            ? `${params.sender.phoneCountryCode || ''}${params.sender.phoneNumber}`
            : '',
      },
      chat: {
        id: params.chatId,
        type: params.chatType,
        ...(params.chatTitle ? { title: params.chatTitle } : {}),
        ...(params.chatUsername ? { username: params.chatUsername } : {}),
      },
      ...(m.replyTo
        ? {
            reply_to_message: {
              message_id: m.replyTo.messageId,
              text: m.replyTo.text,
            },
          }
        : {}),
    },
  };
}

export function shouldBotReceiveGroupMessage(botUid: string, _text?: string): boolean {
  const botMeta = db.bots?.[botUid];
  const botUser = db.users?.[botUid];
  if (!botMeta || !botUser || botUser.isBanned || botUid === CB_BOTMOTHER_UID) return false;
  return true;
}

// ============================================================================
// CHAT DELIVERY HELPERS FOR BOTS & BOTMOTHER
// ============================================================================

export function getOrCreatePrivateChat(uidA: string, uidB: string): Chat {
  const sorted = [uidA, uidB].sort();
  const chatId = `chat_${sorted[0]}_${sorted[1]}`;
  let chat = db.chats[chatId];
  if (!chat) {
    const now = Date.now();
    chat = {
      chatId,
      participants: sorted,
      createdAt: now,
      lastMessage: '',
      lastMessageType: 'none',
      lastMessageSenderId: null,
      lastMessageAt: now,
      unreadCounts: { [uidA]: 0, [uidB]: 0 },
      pinnedBy: {},
      archivedBy: {},
      mutedBy: {},
      clearedAt: {},
      deletedFor: {},
      pinnedMessageId: null,
    };
    db.chats[chatId] = chat;
    db.messages[chatId] = [];
  }
  return chat;
}

function sendBotPrivateMessage(
  botUser: StoredUser,
  recipientUid: string,
  params: {
    text?: string;
    imageURL?: string;
    imageURLs?: string[];
    replyMarkup?: BotReplyMarkup | null;
    replyToId?: string | null;
  },
  callbacks: BotEmitCallbacks
): Message {
  const chat = getOrCreatePrivateChat(botUser.uid, recipientUid);
  const now = Date.now();
  const type = params.imageURL || params.imageURLs?.length ? 'image' : 'text';
  const images =
    type === 'image'
      ? (params.imageURLs?.length ? params.imageURLs : params.imageURL ? [params.imageURL] : [])
      : [];
  const text = String(params.text || '').trim();

  let replySnapshot = null;
  if (params.replyToId) {
    const targetMsg = (db.messages[chat.chatId] || []).find((m) => m.messageId === params.replyToId && !m.deletedAt);
    if (targetMsg) {
      const s = db.users[targetMsg.senderId];
      replySnapshot = {
        messageId: targetMsg.messageId,
        senderId: targetMsg.senderId,
        senderName: s?.displayName || 'User',
        type: targetMsg.type,
        text: targetMsg.type === 'image' && !targetMsg.text ? 'Photo' : targetMsg.text.slice(0, 140),
      };
    }
  }

  let messageReplyMarkup: BotReplyMarkup | null = null;
  if (params.replyMarkup) {
    if ('remove_keyboard' in params.replyMarkup) {
      chat.activeReplyKeyboard = null;
    } else if ('keyboard' in params.replyMarkup) {
      chat.activeReplyKeyboard = params.replyMarkup;
    } else if ('inline_keyboard' in params.replyMarkup) {
      messageReplyMarkup = params.replyMarkup;
    }
  }

  const msg: Message = {
    messageId: generateId('msg'),
    chatId: chat.chatId,
    senderId: botUser.uid,
    type,
    text,
    imageURL: images[0] || '',
    imageURLs: images,
    replyTo: replySnapshot,
    forwardedFrom: null,
    reactions: {},
    readBy: [botUser.uid],
    ...(messageReplyMarkup ? { replyMarkup: messageReplyMarkup } : {}),
    createdAt: now,
    editedAt: null,
    deletedAt: null,
    deletedFor: [],
  };

  if (!db.messages[chat.chatId]) db.messages[chat.chatId] = [];
  db.messages[chat.chatId].push(msg);

  const photoLabel = images.length > 1 ? `${images.length} Photos` : 'Photo';
  chat.lastMessage = type === 'image' ? (text ? `${photoLabel}: ${text}` : photoLabel) : text.replace(/\s+/g, ' ').slice(0, 120);
  chat.lastMessageType = type;
  chat.lastMessageSenderId = botUser.uid;
  chat.lastMessageAt = now;
  chat.unreadCounts[recipientUid] = (chat.unreadCounts[recipientUid] || 0) + 1;
  delete chat.deletedFor[recipientUid];

  const hydratedChat: Chat = { ...chat, otherUser: toPublicUser(botUser, recipientUid) };
  callbacks.emitToUser(recipientUid, 'chat:message', { chatId: chat.chatId, message: msg, chat: hydratedChat });
  return msg;
}

function editBotPrivateMessage(
  chatId: string,
  messageId: string,
  text: string,
  replyMarkup: BotReplyMarkup | null | undefined,
  recipientUid: string,
  callbacks: BotEmitCallbacks
): Message | null {
  const list = db.messages[chatId] || [];
  const msg = list.find((m) => m.messageId === messageId && !m.deletedAt);
  if (!msg) return null;
  msg.text = text;
  msg.editedAt = Date.now();
  if (replyMarkup !== undefined) {
    if (replyMarkup && 'inline_keyboard' in replyMarkup) {
      msg.replyMarkup = replyMarkup;
    } else if (replyMarkup === null) {
      delete msg.replyMarkup;
    }
  }
  const chat = db.chats[chatId];
  if (chat && list[list.length - 1]?.messageId === msg.messageId) {
    chat.lastMessage = text.replace(/\s+/g, ' ').slice(0, 120);
  }
  callbacks.emitToUser(recipientUid, 'chat:message:update', { chatId, message: msg });
  return msg;
}

// ============================================================================
// BOTMOTHER (@botmother) INTERACTIVE ENGINE
// ============================================================================

function getUserOwnedBots(ownerUid: string): StoredBotMeta[] {
  return Object.values(db.bots || {})
    .filter((b) => b.ownerUid === ownerUid && db.users[b.botUid])
    .sort((a, b) => a.createdAt - b.createdAt);
}

function buildBotMotherWelcomeText(): string {
  return (
    `I can help you create and manage **ChatBoat bots**. If you're new to the Bot API, read the documentation at /docs/bots.\n\n` +
    `You can control me using these commands:\n\n` +
    `/newbot - create a new bot\n` +
    `/mybots - edit and manage your bots\n\n` +
    `**Edit Bots**\n` +
    `/setname - change a bot's name\n` +
    `/setabouttext - change bot about info\n` +
    `/setdescription - change bot welcome description\n` +
    `/setuserpic - change bot profile photo\n` +
    `/setcommands - change the list of commands\n` +
    `/deletebot - delete a bot\n\n` +
    `**Bot Settings**\n` +
    `/token - view bot API token\n` +
    `/revoke - revoke bot API token\n` +
    `/setwebhook - configure or remove webhook URL\n` +
    `/cancel - cancel current operation`
  );
}

function buildBotMotherHomeMarkup(): BotReplyMarkup {
  return {
    inline_keyboard: [
      [
        { text: '➕ Create New Bot', callback_data: 'bm:newbot' },
        { text: '🤖 My Bots', callback_data: 'bm:mybots' },
      ],
      [
        { text: '📖 Bot API Docs', url: '/docs/bots' },
      ],
    ],
  };
}

function buildMyBotsMarkup(ownerUid: string): { text: string; markup: BotReplyMarkup } {
  const bots = getUserOwnedBots(ownerUid);
  if (bots.length === 0) {
    return {
      text: `You currently have no bots.\n\nTap **Create New Bot** or send /newbot to create your first ChatBoat bot!`,
      markup: {
        inline_keyboard: [[{ text: '➕ Create New Bot', callback_data: 'bm:newbot' }]],
      },
    };
  }
  const rows: BotInlineKeyboardButton[][] = [];
  for (let i = 0; i < bots.length; i += 2) {
    const row: BotInlineKeyboardButton[] = bots.slice(i, i + 2).map((b) => ({
      text: `@${b.username}`,
      callback_data: `bm:bot:${b.botUid}`,
    }));
    rows.push(row);
  }
  rows.push([{ text: '➕ Create New Bot', callback_data: 'bm:newbot' }]);
  return {
    text: `Choose a bot from the list below:`,
    markup: { inline_keyboard: rows },
  };
}

function buildBotDetailPanel(bot: StoredBotMeta): { text: string; markup: BotReplyMarkup } {
  const botUser = db.users[bot.botUid];
  const name = botUser?.displayName || bot.username;
  const webhookLabel = bot.webhookUrl ? 'Active' : 'Not set (Polling)';
  const text =
    `What do you want to do with **${name}** (@${bot.username})?\n\n` +
    `Bot ID: \`${bot.botId}\`\n` +
    `Link: /b/${bot.username}\n` +
    `Commands: ${bot.commands.length}\n` +
    `Webhook: ${webhookLabel}`;

  const markup: BotReplyMarkup = {
    inline_keyboard: [
      [
        { text: '🔑 API Token', callback_data: `bm:token:${bot.botUid}` },
        { text: '♻️ Revoke Token', callback_data: `bm:revoke_ask:${bot.botUid}` },
      ],
      [
        { text: 'Edit Name', callback_data: `bm:edit:name:${bot.botUid}` },
        { text: 'Edit About', callback_data: `bm:edit:about:${bot.botUid}` },
      ],
      [
        { text: 'Edit Description', callback_data: `bm:edit:desc:${bot.botUid}` },
        { text: 'Edit Botpic', callback_data: `bm:edit:pic:${bot.botUid}` },
      ],
      [
        { text: 'Edit Commands', callback_data: `bm:edit:cmds:${bot.botUid}` },
        { text: 'Webhook', callback_data: `bm:edit:webhook:${bot.botUid}` },
      ],
      [
        { text: `Open @${bot.username}`, url: `/b/${bot.username}` },
        { text: '🗑 Delete Bot', callback_data: `bm:del_ask:${bot.botUid}` },
      ],
      [{ text: '« Back to Bot List', callback_data: 'bm:mybots' }],
    ],
  };
  return { text, markup };
}

function buildBotPickerPrompt(ownerUid: string, actionPrefix: string, heading: string): { text: string; markup: BotReplyMarkup } {
  const bots = getUserOwnedBots(ownerUid);
  if (bots.length === 0) {
    return {
      text: `You don't have any bots yet. Send /newbot to create one first.`,
      markup: { inline_keyboard: [[{ text: '➕ Create New Bot', callback_data: 'bm:newbot' }]] },
    };
  }
  const rows: BotInlineKeyboardButton[][] = [];
  for (let i = 0; i < bots.length; i += 2) {
    rows.push(
      bots.slice(i, i + 2).map((b) => ({
        text: `@${b.username}`,
        callback_data: `${actionPrefix}:${b.botUid}`,
      }))
    );
  }
  return { text: heading, markup: { inline_keyboard: rows } };
}

function createNewUserBot(ownerUid: string, displayName: string, username: string): { botUser: StoredUser; botMeta: StoredBotMeta } {
  const now = Date.now();
  const botUid = generateId('bot');
  const botId = generateUniqueTenDigitEntityId();
  const usernameLower = username.toLowerCase();
  const token = generateBotApiToken(botId);
  const tokenHash = hashBotToken(token);

  const botUser: StoredUser = {
    uid: botUid,
    userId: botId,
    displayName: displayName.trim().slice(0, 48),
    username,
    usernameLowercase: usernameLower,
    email: `${botUid}@bot.chatboat.internal`,
    emailLowercase: `${botUid}@bot.chatboat.internal`,
    phoneCountryCode: '',
    phoneNumber: '',
    phoneNormalized: '',
    passwordHash: '',
    emailVerified: true,
    profileSetupComplete: true,
    photoURL: '',
    bio: '',
    isVerified: false,
    isOfficial: false,
    isBanned: false,
    isOwner: false,
    isBot: true,
    isNonRepliable: false,
    isOnline: false,
    lastSeen: 0,
    themePreference: 'system',
    language: 'en',
    notificationPrefs: defaultNotificationPrefs(),
    privacyPrefs: { ...defaultPrivacyPrefs(), showPhoneNumber: false, showLastSeen: false },
    chatCategories: [],
    createdAt: now,
    updatedAt: now,
  };

  const botMeta: StoredBotMeta = {
    botUid,
    botId,
    ownerUid,
    username,
    token,
    tokenHash,
    about: '',
    description: '',
    commands: [],
    allowGroups: true,
    privacyMode: true,
    webhookUrl: '',
    webhookSecret: '',
    lastUpdateId: 0,
    updates: [],
    createdAt: now,
    updatedAt: now,
  };

  db.users[botUid] = botUser;
  db.usernameRegistry[usernameLower] = botUid;
  db.userIdRegistry[botId] = botUid;
  db.bots[botUid] = botMeta;
  db.botTokenIndex[botId] = botUid;

  return { botUser, botMeta };
}

function permanentlyDeleteBot(botUid: string): void {
  const botMeta = db.bots[botUid];
  const botUser = db.users[botUid];
  if (botMeta) {
    delete db.botTokenIndex[botMeta.botId];
    delete db.bots[botUid];
  }
  if (botUser) {
    delete db.usernameRegistry[botUser.usernameLowercase];
    delete db.userIdRegistry[botUser.userId];
    delete db.users[botUid];
  }
  notifyPollWaiters(botUid);
}

export async function handleBotMotherMessage(
  senderUser: StoredUser,
  userMessage: Message,
  callbacks: BotEmitCallbacks
): Promise<Message[]> {
  const bmUser = db.users[CB_BOTMOTHER_UID];
  if (!bmUser) return [];

  const ownerUid = senderUser.uid;
  const text = String(userMessage.text || '').trim();
  const cmdWord = text.startsWith('/') ? text.split(/\s+/)[0].toLowerCase().split('@')[0] : '';
  const botMessages: Message[] = [];

  const reply = (outText: string, replyMarkup?: BotReplyMarkup | null) => {
    botMessages.push(sendBotPrivateMessage(bmUser, ownerUid, { text: outText, replyMarkup }, callbacks));
  };

  const execute = async (): Promise<void> => {
  // Global commands always work and reset session when appropriate
  if (cmdWord === '/cancel') {
    if (db.botMotherSessions[ownerUid]) {
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      reply('The current operation has been cancelled. Send /mybots or /newbot anytime.');
    } else {
      reply('No active command to cancel. I wasn\'t doing anything anyway!');
    }
    return;
  }

  if (cmdWord === '/start' || cmdWord === '/help') {
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    reply(buildBotMotherWelcomeText(), buildBotMotherHomeMarkup());
    return;
  }

  if (cmdWord === '/newbot') {
    db.botMotherSessions[ownerUid] = { step: 'awaiting_newbot_name', updatedAt: Date.now() };
    await persistDb();
    reply(
      `Alright, a new bot! How are we going to call it? Please choose a **name** for your bot.\n\nSend /cancel to abort.`
    );
    return;
  }

  if (cmdWord === '/mybots') {
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    const view = buildMyBotsMarkup(ownerUid);
    reply(view.text, view.markup);
    return;
  }

  const pickerMap: Record<string, { prefix: string; prompt: string }> = {
    '/token': { prefix: 'bm:token', prompt: 'Choose a bot to view its API token:' },
    '/revoke': { prefix: 'bm:revoke_ask', prompt: 'Choose a bot to revoke its API token:' },
    '/setname': { prefix: 'bm:edit:name', prompt: 'Choose a bot to change its name:' },
    '/setabouttext': { prefix: 'bm:edit:about', prompt: 'Choose a bot to change its about text:' },
    '/setdescription': { prefix: 'bm:edit:desc', prompt: 'Choose a bot to change its description:' },
    '/setuserpic': { prefix: 'bm:edit:pic', prompt: 'Choose a bot to change its profile photo:' },
    '/setcommands': { prefix: 'bm:edit:cmds', prompt: 'Choose a bot to update its commands list:' },
    '/setwebhook': { prefix: 'bm:edit:webhook', prompt: 'Choose a bot to configure or remove its webhook:' },
    '/deletebot': { prefix: 'bm:del_ask', prompt: 'Choose a bot to delete permanently:' },
  };
  if (pickerMap[cmdWord]) {
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    const spec = pickerMap[cmdWord];
    const view = buildBotPickerPrompt(ownerUid, spec.prefix, spec.prompt);
    reply(view.text, view.markup);
    return;
  }

  // Handle active multi-step wizard session
  const session = db.botMotherSessions[ownerUid];
  if (!session) {
    reply(
      `Sorry, I didn't understand that command.\nSend /help to see all commands or tap a button below.`,
      buildBotMotherHomeMarkup()
    );
    return;
  }

  if (session.step === 'awaiting_newbot_name') {
    if (!text || text.length > 48) {
      reply('Please send a valid bot name (1–48 characters).');
      return;
    }
    session.step = 'awaiting_newbot_username';
    session.tempName = text;
    session.updatedAt = Date.now();
    await persistDb();
    reply(
      `Good. Now let's choose a **username** for your bot.\nIt must end in \`bot\` or \`_bot\`. Like this, for example: \`weather_bot\` or \`NewsBot\`.\n\nUse 6–24 characters (letters, numbers, underscores).`
    );
    return;
  }

  if (session.step === 'awaiting_newbot_username') {
    const candidate = text.replace(/^@/, '').trim();
    if (!BOT_USERNAME_RE.test(candidate)) {
      reply('Sorry, that username is invalid. Use 6–24 characters containing only letters, numbers, and underscores.');
      return;
    }
    if (!/bot$/i.test(candidate)) {
      reply('Sorry, the username must end in `bot` or `_bot`. For example: `my_helper_bot` or `HelperBot`.');
      return;
    }
    const lower = candidate.toLowerCase();
    if (RESERVED_BOT_USERNAMES.has(lower) || db.usernameRegistry[lower]) {
      reply(`Sorry, @${candidate} is already taken. Please try another username ending in \`bot\`.`);
      return;
    }

    const botName = session.tempName || candidate;
    const { botMeta } = createNewUserBot(ownerUid, botName, candidate);
    delete db.botMotherSessions[ownerUid];
    await persistDb();

    reply(
      `Done! Congratulations on your new bot **${botName}**.\n` +
        `You will find it at /b/${botMeta.username} (@${botMeta.username}).\n\n` +
        `Use this token to access the ChatBoat HTTP Bot API:\n` +
        `\`${botMeta.token}\`\n\n` +
        `Keep your token **secure** and store it safely — anyone with this token can control your bot.\n\n` +
        `For full API docs & examples, visit /docs/bots.`,
      {
        inline_keyboard: [
          [
            { text: `Open @${botMeta.username}`, url: `/b/${botMeta.username}` },
            { text: '⚙️ Manage Bot', callback_data: `bm:bot:${botMeta.botUid}` },
          ],
          [{ text: '📖 Bot API Docs', url: '/docs/bots' }],
        ],
      }
    );
    return;
  }

  // Remaining steps target an existing owned bot
  const targetBot = session.targetBotUid ? db.bots[session.targetBotUid] : undefined;
  const targetUser = session.targetBotUid ? db.users[session.targetBotUid] : undefined;
  if (!targetBot || !targetUser || targetBot.ownerUid !== ownerUid) {
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    reply('That bot could not be found. Send /mybots to try again.');
    return;
  }

  if (session.step === 'awaiting_setname') {
    if (!text || text.length > 48) {
      reply('Please send a valid name (1–48 characters).');
      return;
    }
    targetUser.displayName = text;
    targetUser.updatedAt = Date.now();
    targetBot.updatedAt = Date.now();
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    callbacks.emitToUser(ownerUid, 'user:updated', { user: toPublicUser(targetUser, ownerUid) });
    reply(`Success! Bot name updated to **${text}** (@${targetBot.username}).`, {
      inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${targetBot.botUid}` }]],
    });
    return;
  }

  if (session.step === 'awaiting_setabout') {
    const newAbout = text.toLowerCase() === '/empty' ? '' : text.slice(0, 140);
    targetBot.about = newAbout;
    targetUser.bio = newAbout;
    targetUser.updatedAt = Date.now();
    targetBot.updatedAt = Date.now();
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    callbacks.emitToUser(ownerUid, 'user:updated', { user: toPublicUser(targetUser, ownerUid) });
    reply(`Success! About text updated for @${targetBot.username}.`, {
      inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${targetBot.botUid}` }]],
    });
    return;
  }

  if (session.step === 'awaiting_setdescription') {
    const newDesc = text.toLowerCase() === '/empty' ? '' : text.slice(0, 512);
    targetBot.description = newDesc;
    targetBot.updatedAt = Date.now();
    targetUser.updatedAt = Date.now();
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    callbacks.emitToUser(ownerUid, 'user:updated', { user: toPublicUser(targetUser, ownerUid) });
    reply(`Success! Welcome description updated for @${targetBot.username}.`, {
      inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${targetBot.botUid}` }]],
    });
    return;
  }

  if (session.step === 'awaiting_setuserpic') {
    const photoUrl = userMessage.type === 'image' ? userMessage.imageURL : '';
    if (!photoUrl) {
      reply(`Please send a **photo** to set as @${targetBot.username}'s profile picture, or send /cancel.`);
      return;
    }
    targetUser.photoURL = photoUrl;
    targetUser.updatedAt = Date.now();
    targetBot.updatedAt = Date.now();
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    callbacks.emitToUser(ownerUid, 'user:updated', { user: toPublicUser(targetUser, ownerUid) });
    reply(`Success! Profile photo updated for @${targetBot.username}.`, {
      inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${targetBot.botUid}` }]],
    });
    return;
  }

  if (session.step === 'awaiting_setcommands') {
    const parsed = parseCommandsText(text);
    if (!parsed.ok) {
      reply(parsed.error);
      return;
    }
    targetBot.commands = parsed.commands;
    targetBot.updatedAt = Date.now();
    targetUser.updatedAt = Date.now();
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    callbacks.emitToUser(ownerUid, 'user:updated', { user: toPublicUser(targetUser, ownerUid) });
    reply(
      parsed.commands.length === 0
        ? `Success! Command list cleared for @${targetBot.username}.`
        : `Success! Updated **${parsed.commands.length}** command(s) for @${targetBot.username}.`,
      { inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${targetBot.botUid}` }]] }
    );
    return;
  }

  if (session.step === 'awaiting_setwebhook') {
    if (text.toLowerCase() === '/empty' || text.toLowerCase() === 'remove' || text.toLowerCase() === 'off') {
      targetBot.webhookUrl = '';
      targetBot.webhookSecret = '';
      targetBot.updatedAt = Date.now();
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      reply(`Webhook removed for @${targetBot.username}. Use \`getUpdates\` long polling to receive updates.`, {
        inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${targetBot.botUid}` }]],
      });
      return;
    }
    const check = await validateSafeExternalUrl(text, { allowHttp: true });
    if (!check.ok) {
      reply(`Invalid webhook URL: ${check.error}\nSend a public HTTPS/HTTP URL, or send /empty to remove the webhook.`);
      return;
    }
    targetBot.webhookUrl = check.url.toString();
    targetBot.updatedAt = Date.now();
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    reply(`Success! Webhook set for @${targetBot.username}:\n\`${targetBot.webhookUrl}\``, {
      inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${targetBot.botUid}` }]],
    });
  }
  };

  await execute();
  if (botMessages.length > 0) {
    await persistDb();
  }
  return botMessages;
}

export async function handleBotMotherCallback(
  user: StoredUser,
  chatId: string,
  messageId: string,
  data: string,
  callbacks: BotEmitCallbacks
): Promise<{
  text?: string;
  show_alert?: boolean;
  botMessages: Message[];
  updatedMessage: Message | null;
}> {
  const ownerUid = user.uid;
  const bmUser = db.users[CB_BOTMOTHER_UID];
  const botMessages: Message[] = [];
  let updatedMessage: Message | null = null;
  if (!bmUser) return { text: 'BotMother unavailable.', botMessages, updatedMessage };

  const editPanel = (text: string, markup?: BotReplyMarkup | null) => {
    const edited = editBotPrivateMessage(chatId, messageId, text, markup ?? null, ownerUid, callbacks);
    if (edited) updatedMessage = edited;
  };
  const sendPrompt = (text: string, markup?: BotReplyMarkup | null) => {
    botMessages.push(sendBotPrivateMessage(bmUser, ownerUid, { text, replyMarkup: markup ?? null }, callbacks));
  };

  const execute = async (): Promise<{ text?: string; show_alert?: boolean }> => {

  if (data === 'bm:newbot') {
    db.botMotherSessions[ownerUid] = { step: 'awaiting_newbot_name', updatedAt: Date.now() };
    await persistDb();
    sendPrompt(`Alright, a new bot! How are we going to call it? Please choose a **name** for your bot.\n\nSend /cancel to abort.`);
    return {};
  }

  if (data === 'bm:mybots') {
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    const view = buildMyBotsMarkup(ownerUid);
    editPanel(view.text, view.markup);
    return {};
  }

  const parts = data.split(':');
  // bm:bot:<botUid>
  if (parts[1] === 'bot' && parts[2]) {
    const bot = db.bots[parts[2]];
    if (!bot || bot.ownerUid !== ownerUid) return { text: 'Bot not found.', show_alert: true };
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    const panel = buildBotDetailPanel(bot);
    editPanel(panel.text, panel.markup);
    return {};
  }

  // bm:token:<botUid>
  if (parts[1] === 'token' && parts[2]) {
    const bot = db.bots[parts[2]];
    if (!bot || bot.ownerUid !== ownerUid) return { text: 'Bot not found.', show_alert: true };
    editPanel(
      `Here is the API token for **@${bot.username}** (tap to copy):\n\n\`${bot.token}\`\n\nKeep it secret!`,
      {
        inline_keyboard: [
          [{ text: '♻️ Revoke Token', callback_data: `bm:revoke_ask:${bot.botUid}` }],
          [{ text: '« Back to Bot', callback_data: `bm:bot:${bot.botUid}` }],
        ],
      }
    );
    return {};
  }

  // bm:revoke_ask:<botUid>
  if (parts[1] === 'revoke_ask' && parts[2]) {
    const bot = db.bots[parts[2]];
    if (!bot || bot.ownerUid !== ownerUid) return { text: 'Bot not found.', show_alert: true };
    editPanel(
      `Are you sure you want to revoke the API token for **@${bot.username}**?\nThe old token will stop working immediately.`,
      {
        inline_keyboard: [
          [
            { text: 'Yes, revoke token', callback_data: `bm:revoke_ok:${bot.botUid}` },
            { text: 'Cancel', callback_data: `bm:bot:${bot.botUid}` },
          ],
        ],
      }
    );
    return {};
  }

  // bm:revoke_ok:<botUid>
  if (parts[1] === 'revoke_ok' && parts[2]) {
    const bot = db.bots[parts[2]];
    if (!bot || bot.ownerUid !== ownerUid) return { text: 'Bot not found.', show_alert: true };
    const nextToken = generateBotApiToken(bot.botId);
    bot.token = nextToken;
    bot.tokenHash = hashBotToken(nextToken);
    bot.updatedAt = Date.now();
    await persistDb();
    editPanel(
      `Your token for **@${bot.username}** has been replaced. The old token is now invalid.\n\nNew API Token (tap to copy):\n\`${nextToken}\``,
      {
        inline_keyboard: [[{ text: '« Back to Bot', callback_data: `bm:bot:${bot.botUid}` }]],
      }
    );
    return { text: 'New token generated!' };
  }

  // bm:edit:<field>:<botUid>
  if (parts[1] === 'edit' && parts[2] && parts[3]) {
    const field = parts[2];
    const bot = db.bots[parts[3]];
    if (!bot || bot.ownerUid !== ownerUid) return { text: 'Bot not found.', show_alert: true };
    const stepMap: Record<string, { step: StoredBotMeta['botUid'] extends string ? string : never; prompt: string }> = {
      name: {
        step: 'awaiting_setname',
        prompt: `OK. Send me the new **name** for @${bot.username}.\nSend /cancel to abort.`,
      },
      about: {
        step: 'awaiting_setabout',
        prompt: `OK. Send me the new **about text** for @${bot.username} (max 140 chars).\nSend /empty to clear or /cancel to abort.`,
      },
      desc: {
        step: 'awaiting_setdescription',
        prompt: `OK. Send me the new **welcome description** for @${bot.username} (shown before starting the bot).\nSend /empty to clear or /cancel to abort.`,
      },
      pic: {
        step: 'awaiting_setuserpic',
        prompt: `OK. Send me a **photo** to set as the profile picture for @${bot.username}.\nSend /cancel to abort.`,
      },
      cmds: {
        step: 'awaiting_setcommands',
        prompt:
          `OK. Send me a list of commands for @${bot.username}.\nPlease use this format:\n\n` +
          `\`start - Start the bot\`\n\`help - Show help menu\`\n\nSend /empty to clear or /cancel to abort.`,
      },
      webhook: {
        step: 'awaiting_setwebhook',
        prompt:
          `OK. Send me the **Webhook URL** (HTTPS/HTTP) for @${bot.username}.\n` +
          (bot.webhookUrl ? `Current: \`${bot.webhookUrl}\`\n\n` : '\n') +
          `Send /empty to remove the webhook, or /cancel to abort.`,
      },
    };
    const spec = stepMap[field];
    if (!spec) return {};
    db.botMotherSessions[ownerUid] = {
      step: spec.step as NonNullable<typeof db.botMotherSessions[string]>['step'],
      targetBotUid: bot.botUid,
      updatedAt: Date.now(),
    };
    await persistDb();
    sendPrompt(spec.prompt);
    return {};
  }

  // bm:del_ask:<botUid>
  if (parts[1] === 'del_ask' && parts[2]) {
    const bot = db.bots[parts[2]];
    if (!bot || bot.ownerUid !== ownerUid) return { text: 'Bot not found.', show_alert: true };
    editPanel(
      `⚠️ Are you sure you want to permanently delete **@${bot.username}**?\nThis will revoke its token and remove the bot.`,
      {
        inline_keyboard: [
          [
            { text: 'Yes, delete bot', callback_data: `bm:del_ok:${bot.botUid}` },
            { text: 'Cancel', callback_data: `bm:bot:${bot.botUid}` },
          ],
        ],
      }
    );
    return {};
  }

  // bm:del_ok:<botUid>
  if (parts[1] === 'del_ok' && parts[2]) {
    const bot = db.bots[parts[2]];
    if (!bot || bot.ownerUid !== ownerUid) return { text: 'Bot not found.', show_alert: true };
    const removedUsername = bot.username;
    const affectedUids = collectAffectedParticipantUids(bot.botUid);
    for (const chat of Object.values(db.chats || {})) {
      if (chat.participants.includes(bot.botUid)) {
        chat.activeReplyKeyboard = null;
      }
    }
    permanentlyDeleteBot(bot.botUid);
    delete db.botMotherSessions[ownerUid];
    await persistDb();
    if (affectedUids.length > 0) {
      callbacks.emitToUsers(affectedUids, 'user:updated', { user: toDeletedPublicUser(bot.botUid) });
    }
    const view = buildMyBotsMarkup(ownerUid);
    editPanel(`Bot @${removedUsername} has been deleted.\n\n${view.text}`, view.markup);
    return { text: `@${removedUsername} deleted.` };
  }

  return {};
  };

  const answer = await execute();
  if (botMessages.length > 0 || updatedMessage) {
    await persistDb();
  }
  return { ...answer, botMessages, updatedMessage };
}

// ============================================================================
// HTTP BOT API (TELEGRAM-COMPATIBLE REST JSON)
// ============================================================================

function authenticateBotToken(token: string): { botMeta: StoredBotMeta; botUser: StoredUser } | null {
  const m = BOT_TOKEN_FORMAT_RE.exec(token);
  if (!m) return null;
  const botId = m[1];
  const botUid = db.botTokenIndex?.[botId];
  if (!botUid) return null;
  const botMeta = db.bots?.[botUid];
  const botUser = db.users?.[botUid];
  if (!botMeta || !botUser || botUser.isBanned || botUid === CB_BOTMOTHER_UID) return null;
  if (!verifyBotTokenConstantTime(token, botMeta.tokenHash)) return null;
  return { botMeta, botUser };
}

function resolveChatTarget(
  botUser: StoredUser,
  rawChatId: unknown
):
  | { kind: 'private'; chat: Chat; recipientUid: string }
  | { kind: 'group'; groupId: string }
  | { kind: 'channel'; channelId: string }
  | { kind: 'error'; status: number; description: string } {
  const raw = String(rawChatId ?? '').trim();
  if (!raw) return { kind: 'error', status: 400, description: 'Bad Request: chat_id is empty' };

  // Direct chat_id
  if (raw.startsWith('chat_') && db.chats[raw]) {
    const chat = db.chats[raw];
    if (!chat.participants.includes(botUser.uid)) {
      return { kind: 'error', status: 403, description: 'Forbidden: bot is not a participant in this chat' };
    }
    const otherUid = chat.participants.find((p) => p !== botUser.uid);
    if (!otherUid || !db.users[otherUid]) {
      return { kind: 'error', status: 404, description: 'Bad Request: chat recipient not found' };
    }
    return { kind: 'private', chat, recipientUid: otherUid };
  }

  // Direct groupId
  if (raw.startsWith('grp_') && db.groups[raw]) {
    return { kind: 'group', groupId: raw };
  }

  // Direct channelId
  if (raw.startsWith('chn_') && db.channels[raw]) {
    return { kind: 'channel', channelId: raw };
  }

  // Resolve @username
  const cleanHandle = raw.replace(/^@+/, '').toLowerCase();
  if (db.usernameRegistry[cleanHandle]) {
    const targetUid = db.usernameRegistry[cleanHandle];
    const targetUser = db.users[targetUid];
    if (targetUser && !targetUser.isBanned && targetUid !== botUser.uid) {
      const chat = getOrCreatePrivateChat(botUser.uid, targetUid);
      return { kind: 'private', chat, recipientUid: targetUid };
    }
  }
  if (db.groupUsernameRegistry[cleanHandle]) {
    return { kind: 'group', groupId: db.groupUsernameRegistry[cleanHandle] };
  }
  if (db.channelUsernameRegistry[cleanHandle]) {
    return { kind: 'channel', channelId: db.channelUsernameRegistry[cleanHandle] };
  }

  // Resolve 8-digit userId or 10-digit group/channel ID
  if (/^\d{8,10}$/.test(raw)) {
    const targetUid = db.userIdRegistry[raw];
    if (targetUid && db.users[targetUid] && !db.users[targetUid].isBanned && targetUid !== botUser.uid) {
      const chat = getOrCreatePrivateChat(botUser.uid, targetUid);
      return { kind: 'private', chat, recipientUid: targetUid };
    }
    const group = Object.values(db.groups).find((g) => g.userId === raw);
    if (group) return { kind: 'group', groupId: group.groupId };
    const channel = Object.values(db.channels).find((c) => c.userId === raw);
    if (channel) return { kind: 'channel', channelId: channel.channelId };
  }

  return { kind: 'error', status: 400, description: 'Bad Request: chat not found' };
}

function serializeBotMessageResponse(msg: Message | GroupMessage, chatId: string) {
  return {
    message_id: msg.messageId,
    chat: { id: chatId },
    date: Math.floor(msg.createdAt / 1000),
    ...(msg.type === 'image' ? { caption: msg.text || '', photo: msg.imageURLs || [msg.imageURL] } : { text: msg.text }),
    ...(msg.replyMarkup ? { reply_markup: msg.replyMarkup } : {}),
  };
}

// Store pending callback query origins in memory so answerCallbackQuery knows who to toast/alert
const pendingCallbacks = new Map<string, { userUid: string; botUid: string; createdAt: number }>();

export function registerCallbackOrigin(callbackId: string, userUid: string, botUid: string): void {
  pendingCallbacks.set(callbackId, { userUid, botUid, createdAt: Date.now() });
  // Prune entries older than 5 minutes
  if (pendingCallbacks.size > 500) {
    const cutoff = Date.now() - 5 * 60 * 1000;
    for (const [k, v] of pendingCallbacks.entries()) {
      if (v.createdAt < cutoff) pendingCallbacks.delete(k);
    }
  }
}

export function createBotApiMiddleware(callbacks: BotEmitCallbacks): express.RequestHandler {
  return async (req: Request, res: Response, next) => {
    const match = BOT_ROUTE_RE.exec(req.path);
    if (!match) {
      next();
      return;
    }

    const token = match[1];
    const method = match[2];

    const auth = authenticateBotToken(token);
    if (!auth) {
      res.status(401).json({ ok: false, error_code: 401, description: 'Unauthorized: invalid or revoked bot token' });
      return;
    }

    const { botMeta, botUser } = auth;
    if (!checkRateLimit(`botapi:${botMeta.botUid}`, 120, 60 * 1000)) {
      res.status(429).json({ ok: false, error_code: 429, description: 'Too Many Requests: rate limit exceeded' });
      return;
    }

    // Parse multipart if sendPhoto uses FormData
    const handleMethod = async () => {
      const params: Record<string, unknown> = {
        ...(req.query as Record<string, unknown>),
        ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}),
      };

      const ok = (result: unknown) => res.json({ ok: true, result });
      const fail = (status: number, description: string) =>
        res.status(status).json({ ok: false, error_code: status, description });

      try {
        switch (method) {
          case 'getMe': {
            ok({
              id: botMeta.botId,
              uid: botMeta.botUid,
              is_bot: true,
              first_name: botUser.displayName,
              username: botUser.username,
              about: botMeta.about,
              description: botMeta.description,
              supports_inline_queries: false,
            });
            return;
          }

          case 'getChat': {
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === 'error') return fail(target.status, target.description);
            if (target.kind === 'private') {
              const other = db.users[target.recipientUid];
              const showPhonePublicly =
                other?.privacyPrefs?.showPhoneNumber !== false && Boolean(other?.phoneNumber);
              ok({
                id: target.chat.chatId,
                type: 'private',
                username: other?.username || '',
                first_name: other?.displayName || '',
                user_id: other?.userId || '',
                is_verified: Boolean(other?.isVerified),
                is_official: Boolean(other?.isOfficial),
                photo_url: other?.photoURL || '',
                phone_number: showPhonePublicly
                  ? `${other?.phoneCountryCode || ''}${other?.phoneNumber || ''}`
                  : '',
              });
              return;
            }
            if (target.kind === 'group') {
              const group = db.groups[target.groupId];
              ok({ id: group.groupId, type: 'group', title: group.name, username: group.username });
              return;
            }
            const channel = db.channels[target.channelId];
            ok({ id: channel.channelId, type: 'channel', title: channel.name, username: channel.username });
            return;
          }

          case 'sendMessage': {
            const text = String(params.text || '').trim();
            if (!text || text.length > 4000) {
              return fail(400, 'Bad Request: message text must be 1–4000 characters');
            }
            let replyMarkup: BotReplyMarkup | null = null;
            if (params.reply_markup) {
              const rawMarkup =
                typeof params.reply_markup === 'string'
                  ? JSON.parse(params.reply_markup)
                  : params.reply_markup;
              replyMarkup = sanitizeReplyMarkup(rawMarkup);
            }
            const replyToId = params.reply_to_message_id ? String(params.reply_to_message_id) : null;
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === 'error') return fail(target.status, target.description);

            if (target.kind === 'private') {
              const msg = sendBotPrivateMessage(
                botUser,
                target.recipientUid,
                { text, replyMarkup, replyToId },
                callbacks
              );
              await persistDb();
              ok(serializeBotMessageResponse(msg, target.chat.chatId));
              return;
            }

            if (target.kind === 'group') {
              const group = db.groups[target.groupId];
              if (!group || group.isBanned) return fail(403, 'Forbidden: group is unavailable or banned');
              const members = db.groupMembers[target.groupId] || [];
              const botMember = members.find((m) => m.uid === botUser.uid);
              if (!botMember) return fail(403, 'Forbidden: bot is not a member of this group');
              if (botMember.role === 'member' && (!group.allowMemberMessages || !botMember.canSendMessages)) {
                return fail(403, 'Forbidden: bot does not have permission to send messages in this group');
              }
              const now = Date.now();
              const msg: GroupMessage = {
                messageId: generateId('gmsg'),
                groupId: target.groupId,
                senderId: botUser.uid,
                type: 'text',
                text,
                imageURL: '',
                imageURLs: [],
                replyTo: null,
                reactions: {},
                ...(replyMarkup && 'inline_keyboard' in replyMarkup ? { replyMarkup } : {}),
                createdAt: now,
                editedAt: null,
                deletedAt: null,
              };
              if (!db.groupMessages[target.groupId]) db.groupMessages[target.groupId] = [];
              db.groupMessages[target.groupId].push(msg);
              group.lastMessage = `${botUser.displayName}: ${text.slice(0, 80)}`;
              group.lastMessageAt = now;
              group.updatedAt = now;
              await persistDb();
              const hydrated = { ...msg, sender: toPublicUser(botUser) };
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                'group:message',
                { groupId: target.groupId, message: hydrated, group }
              );
              ok(serializeBotMessageResponse(msg, target.groupId));
              return;
            }

            if (target.kind === 'channel') {
              const channel = db.channels[target.channelId];
              if (!channel || channel.isBanned) return fail(403, 'Forbidden: channel is unavailable or banned');
              if (channel.ownerId !== botUser.uid && !channel.admins.includes(botUser.uid)) {
                return fail(403, 'Forbidden: bot is not an admin of this channel');
              }
              const now = Date.now();
              const post = {
                postId: generateId('post'),
                channelId: channel.channelId,
                authorId: botUser.uid,
                type: 'text' as const,
                text,
                imageURL: '',
                imageURLs: [],
                reactions: {},
                views: 1,
                viewedBy: [],
                createdAt: now,
                editedAt: null,
                deletedAt: null,
              };
              if (!db.channelPosts[channel.channelId]) db.channelPosts[channel.channelId] = [];
              db.channelPosts[channel.channelId].push(post);
              channel.lastPostText = text.slice(0, 100);
              channel.lastPostAt = now;
              channel.updatedAt = now;
              await persistDb();
              const subs = db.channelSubscribers[channel.channelId] || [];
              callbacks.emitToUsers(subs, 'channel:post', {
                channelId: channel.channelId,
                post: { ...post, author: toPublicUser(botUser) },
                channel,
              });
              ok({ message_id: post.postId, chat: { id: channel.channelId }, date: Math.floor(now / 1000), text });
              return;
            }
            return;
          }

          case 'sendPhoto': {
            const caption = String(params.caption || params.text || '').trim().slice(0, 1000);
            let replyMarkup: BotReplyMarkup | null = null;
            if (params.reply_markup) {
              const rawMarkup =
                typeof params.reply_markup === 'string'
                  ? JSON.parse(params.reply_markup)
                  : params.reply_markup;
              replyMarkup = sanitizeReplyMarkup(rawMarkup);
            }
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === 'error') return fail(target.status, target.description);

            let uploadedUrl = '';
            if (req.file?.buffer) {
              const up = await uploadBufferToImgbbOrFallback(
                req.file.buffer,
                req.file.mimetype || 'image/jpeg',
                botUser.uid,
                target.kind === 'group' ? 'group_chat' : target.kind === 'channel' ? 'channel_post' : 'chat',
                req.file.originalname || 'bot_photo.jpg'
              );
              uploadedUrl = up.url;
            } else if (typeof params.photo === 'string' && params.photo.trim()) {
              const rawPhoto = params.photo.trim();
              if (rawPhoto.startsWith('data:image/')) {
                const dm = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(rawPhoto);
                if (!dm) return fail(400, 'Bad Request: invalid base64 image data URL');
                const buf = Buffer.from(dm[2], 'base64');
                if (buf.length > MAX_BOT_PHOTO_BYTES) return fail(400, 'Bad Request: image exceeds 5MB limit');
                const up = await uploadBufferToImgbbOrFallback(buf, dm[1], botUser.uid);
                uploadedUrl = up.url;
              } else if (rawPhoto.startsWith('/api/uploads/')) {
                uploadedUrl = rawPhoto;
              } else {
                const safeUrl = await validateSafeExternalUrl(rawPhoto, { allowHttp: true });
                if (!safeUrl.ok) return fail(400, `Bad Request: invalid photo URL (${safeUrl.error})`);
                const fetchRes = await fetch(safeUrl.url.toString(), { signal: AbortSignal.timeout(10000) });
                if (!fetchRes.ok) return fail(400, 'Bad Request: could not download photo from URL');
                const contentType = (fetchRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
                if (!ALLOWED_IMAGE_MIMES.has(contentType)) {
                  return fail(400, 'Bad Request: URL did not return a supported image');
                }
                const arrBuf = await fetchRes.arrayBuffer();
                if (arrBuf.byteLength > MAX_BOT_PHOTO_BYTES) return fail(400, 'Bad Request: photo exceeds 5MB limit');
                const up = await uploadBufferToImgbbOrFallback(Buffer.from(arrBuf), contentType, botUser.uid);
                uploadedUrl = up.url;
              }
            } else {
              return fail(400, 'Bad Request: photo is required (file upload, base64 data URL, or public image URL)');
            }

            if (target.kind === 'private') {
              const msg = sendBotPrivateMessage(
                botUser,
                target.recipientUid,
                {
                  text: caption,
                  imageURL: uploadedUrl,
                  imageURLs: [uploadedUrl],
                  replyMarkup,
                  replyToId: params.reply_to_message_id ? String(params.reply_to_message_id) : null,
                },
                callbacks
              );
              await persistDb();
              ok(serializeBotMessageResponse(msg, target.chat.chatId));
              return;
            }

            if (target.kind === 'group') {
              const group = db.groups[target.groupId];
              if (!group || group.isBanned) return fail(403, 'Forbidden: group is unavailable or banned');
              const members = db.groupMembers[target.groupId] || [];
              const botMember = members.find((m) => m.uid === botUser.uid);
              if (!botMember) return fail(403, 'Forbidden: bot is not a member of this group');
              const now = Date.now();
              const msg: GroupMessage = {
                messageId: generateId('gmsg'),
                groupId: target.groupId,
                senderId: botUser.uid,
                type: 'image',
                text: caption,
                imageURL: uploadedUrl,
                imageURLs: [uploadedUrl],
                replyTo: null,
                reactions: {},
                ...(replyMarkup && 'inline_keyboard' in replyMarkup ? { replyMarkup } : {}),
                createdAt: now,
                editedAt: null,
                deletedAt: null,
              };
              if (!db.groupMessages[target.groupId]) db.groupMessages[target.groupId] = [];
              db.groupMessages[target.groupId].push(msg);
              group.lastMessage = `${botUser.displayName}: ${caption ? `Photo: ${caption}` : 'Photo'}`;
              group.lastMessageAt = now;
              group.updatedAt = now;
              await persistDb();
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                'group:message',
                { groupId: target.groupId, message: { ...msg, sender: toPublicUser(botUser) }, group }
              );
              ok(serializeBotMessageResponse(msg, target.groupId));
              return;
            }

            if (target.kind === 'channel') {
              const channel = db.channels[target.channelId];
              if (!channel || channel.isBanned) return fail(403, 'Forbidden: channel is unavailable or banned');
              if (channel.ownerId !== botUser.uid && !channel.admins.includes(botUser.uid)) {
                return fail(403, 'Forbidden: bot is not an admin of this channel');
              }
              const now = Date.now();
              const post = {
                postId: generateId('post'),
                channelId: channel.channelId,
                authorId: botUser.uid,
                type: 'image' as const,
                text: caption,
                imageURL: uploadedUrl,
                imageURLs: [uploadedUrl],
                reactions: {},
                views: 1,
                viewedBy: [],
                createdAt: now,
                editedAt: null,
                deletedAt: null,
              };
              if (!db.channelPosts[channel.channelId]) db.channelPosts[channel.channelId] = [];
              db.channelPosts[channel.channelId].push(post);
              channel.lastPostText = caption || 'Photo';
              channel.lastPostAt = now;
              channel.updatedAt = now;
              await persistDb();
              const subs = db.channelSubscribers[channel.channelId] || [];
              callbacks.emitToUsers(subs, 'channel:post', {
                channelId: channel.channelId,
                post: { ...post, author: toPublicUser(botUser) },
                channel,
              });
              ok({ message_id: post.postId, chat: { id: channel.channelId }, date: Math.floor(now / 1000), caption, photo: [uploadedUrl] });
              return;
            }
            return;
          }

          case 'editMessageText': {
            const messageId = String(params.message_id || '').trim();
            const text = String(params.text || '').trim();
            if (!messageId || !text || text.length > 4000) {
              return fail(400, 'Bad Request: message_id and text (1–4000 chars) are required');
            }
            let replyMarkup: BotReplyMarkup | null | undefined = undefined;
            if (params.reply_markup !== undefined) {
              const rawMarkup =
                typeof params.reply_markup === 'string'
                  ? JSON.parse(params.reply_markup)
                  : params.reply_markup;
              replyMarkup = sanitizeReplyMarkup(rawMarkup);
            }
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === 'error') return fail(target.status, target.description);

            if (target.kind === 'private') {
              const existing = (db.messages[target.chat.chatId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, 'Bad Request: message not found');
              if (existing.senderId !== botUser.uid) return fail(403, 'Forbidden: bot can only edit its own messages');
              const updated = editBotPrivateMessage(
                target.chat.chatId,
                messageId,
                text,
                replyMarkup,
                target.recipientUid,
                callbacks
              );
              await persistDb();
              ok(updated ? serializeBotMessageResponse(updated, target.chat.chatId) : true);
              return;
            }
            if (target.kind === 'group') {
              const existing = (db.groupMessages[target.groupId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, 'Bad Request: message not found');
              if (existing.senderId !== botUser.uid) return fail(403, 'Forbidden: bot can only edit its own messages');
              existing.text = text;
              existing.editedAt = Date.now();
              if (replyMarkup !== undefined) {
                if (replyMarkup && 'inline_keyboard' in replyMarkup) existing.replyMarkup = replyMarkup;
                else delete existing.replyMarkup;
              }
              await persistDb();
              const members = db.groupMembers[target.groupId] || [];
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                'group:message:update',
                { groupId: target.groupId, message: { ...existing, sender: toPublicUser(botUser) } }
              );
              ok(serializeBotMessageResponse(existing, target.groupId));
              return;
            }
            return fail(400, 'Bad Request: editing channel posts via editMessageText is not supported');
          }

          case 'editMessageReplyMarkup': {
            const messageId = String(params.message_id || '').trim();
            if (!messageId) return fail(400, 'Bad Request: message_id is required');
            const rawMarkup =
              params.reply_markup
                ? typeof params.reply_markup === 'string'
                  ? JSON.parse(params.reply_markup)
                  : params.reply_markup
                : null;
            const replyMarkup = sanitizeReplyMarkup(rawMarkup);
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === 'error') return fail(target.status, target.description);

            if (target.kind === 'private') {
              const existing = (db.messages[target.chat.chatId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, 'Bad Request: message not found');
              if (existing.senderId !== botUser.uid) return fail(403, 'Forbidden: bot can only edit its own messages');
              if (replyMarkup && 'inline_keyboard' in replyMarkup) existing.replyMarkup = replyMarkup;
              else delete existing.replyMarkup;
              existing.editedAt = Date.now();
              await persistDb();
              callbacks.emitToUser(target.recipientUid, 'chat:message:update', {
                chatId: target.chat.chatId,
                message: existing,
              });
              ok(serializeBotMessageResponse(existing, target.chat.chatId));
              return;
            }
            if (target.kind === 'group') {
              const existing = (db.groupMessages[target.groupId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, 'Bad Request: message not found');
              if (existing.senderId !== botUser.uid) return fail(403, 'Forbidden: bot can only edit its own messages');
              if (replyMarkup && 'inline_keyboard' in replyMarkup) existing.replyMarkup = replyMarkup;
              else delete existing.replyMarkup;
              existing.editedAt = Date.now();
              await persistDb();
              const members = db.groupMembers[target.groupId] || [];
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                'group:message:update',
                { groupId: target.groupId, message: { ...existing, sender: toPublicUser(botUser) } }
              );
              ok(serializeBotMessageResponse(existing, target.groupId));
              return;
            }
            return fail(400, 'Bad Request: unsupported chat type');
          }

          case 'deleteMessage': {
            const messageId = String(params.message_id || '').trim();
            if (!messageId) return fail(400, 'Bad Request: message_id is required');
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === 'error') return fail(target.status, target.description);

            if (target.kind === 'private') {
              const list = db.messages[target.chat.chatId] || [];
              const idx = list.findIndex((m) => m.messageId === messageId);
              if (idx === -1) return fail(404, 'Bad Request: message not found');
              const existing = list[idx];
              if (existing.senderId !== botUser.uid) return fail(403, 'Forbidden: bot can only delete its own messages');
              list.splice(idx, 1);
              await persistDb();
              callbacks.emitToUser(target.recipientUid, 'chat:message:deleted', {
                chatId: target.chat.chatId,
                messageIds: [messageId],
                scope: 'both',
              });
              ok(true);
              return;
            }
            if (target.kind === 'group') {
              const list = db.groupMessages[target.groupId] || [];
              const idx = list.findIndex((m) => m.messageId === messageId);
              if (idx === -1) return fail(404, 'Bad Request: message not found');
              const existing = list[idx];
              if (existing.senderId !== botUser.uid) return fail(403, 'Forbidden: bot can only delete its own messages');
              list.splice(idx, 1);
              await persistDb();
              const members = db.groupMembers[target.groupId] || [];
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                'group:message:deleted',
                { groupId: target.groupId, messageIds: [messageId] }
              );
              ok(true);
              return;
            }
            return fail(400, 'Bad Request: unsupported chat type');
          }

          case 'answerCallbackQuery': {
            const callbackQueryId = String(params.callback_query_id || '').trim();
            if (!callbackQueryId) return fail(400, 'Bad Request: callback_query_id is required');
            const origin = pendingCallbacks.get(callbackQueryId);
            if (origin && origin.botUid === botMeta.botUid) {
              callbacks.emitToUser(origin.userUid, 'bot:callback_answer', {
                callback_query_id: callbackQueryId,
                text: String(params.text || '').slice(0, 200),
                show_alert: Boolean(params.show_alert),
              });
              pendingCallbacks.delete(callbackQueryId);
            }
            ok(true);
            return;
          }

          case 'getUpdates': {
            const botUid = botMeta.botUid;
            const offset = Number(params.offset || 0);
            const limit = Math.min(Math.max(Number(params.limit || 50), 1), 100);
            const timeoutSec = Math.min(Math.max(Number(params.timeout || 0), 0), 25);

            const collect = () => {
              const currentBot = db.bots?.[botUid];
              if (!currentBot) return [];
              const list = Array.isArray(currentBot.updates) ? currentBot.updates : [];
              if (offset > 0) {
                currentBot.updates = list.filter((u) => u.update_id >= offset);
                return currentBot.updates.slice(0, limit);
              }
              return list.slice(0, limit);
            };

            let result = collect();
            if (result.length === 0 && timeoutSec > 0) {
              const deadline = Date.now() + timeoutSec * 1000;
              while (result.length === 0) {
                const remaining = deadline - Date.now();
                if (remaining <= 0) break;
                await waitForBotUpdate(botUid, Math.min(1000, remaining));
                result = collect();
                if (result.length === 0) {
                  await syncLatestFromRtdbIfStale(0);
                  result = collect();
                }
              }
            }
            if (offset > 0) {
              await persistDb();
            }
            ok(result);
            return;
          }

          case 'setWebhook': {
            const rawUrl = String(params.url || '').trim();
            if (!rawUrl) {
              botMeta.webhookUrl = '';
              botMeta.webhookSecret = '';
              if (params.drop_pending_updates) botMeta.updates = [];
              botMeta.updatedAt = Date.now();
              await persistDb();
              ok(true);
              return;
            }
            const safe = await validateSafeExternalUrl(rawUrl, { allowHttp: true });
            if (!safe.ok) return fail(400, `Bad Request: invalid webhook URL (${safe.error})`);
            botMeta.webhookUrl = safe.url.toString();
            botMeta.webhookSecret = params.secret_token ? String(params.secret_token).slice(0, 128) : '';
            if (params.drop_pending_updates) botMeta.updates = [];
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }

          case 'deleteWebhook': {
            botMeta.webhookUrl = '';
            botMeta.webhookSecret = '';
            if (params.drop_pending_updates) botMeta.updates = [];
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }

          case 'getWebhookInfo': {
            ok({
              url: botMeta.webhookUrl || '',
              has_secret_token: Boolean(botMeta.webhookSecret),
              pending_update_count: Array.isArray(botMeta.updates) ? botMeta.updates.length : 0,
            });
            return;
          }

          case 'setMyCommands': {
            const rawCmds =
              typeof params.commands === 'string' ? JSON.parse(params.commands) : params.commands;
            const parsed = sanitizeCommandArray(rawCmds);
            if (!parsed.ok) return fail(400, parsed.error);
            botMeta.commands = parsed.commands;
            botMeta.updatedAt = Date.now();
            botUser.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }

          case 'getMyCommands': {
            ok(botMeta.commands || []);
            return;
          }

          case 'deleteMyCommands': {
            botMeta.commands = [];
            botMeta.updatedAt = Date.now();
            botUser.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }

          case 'setMyName': {
            const name = String(params.name || '').trim();
            if (!name || name.length > 48) return fail(400, 'Bad Request: name must be 1–48 characters');
            botUser.displayName = name;
            botUser.updatedAt = Date.now();
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }

          case 'getMyName': {
            ok({ name: botUser.displayName });
            return;
          }

          case 'setMyDescription': {
            botMeta.description = String(params.description || '').trim().slice(0, 512);
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }

          case 'getMyDescription': {
            ok({ description: botMeta.description || '' });
            return;
          }

          case 'setMyShortDescription': {
            const shortDesc = String(params.short_description || '').trim().slice(0, 140);
            botMeta.about = shortDesc;
            botUser.bio = shortDesc;
            botMeta.updatedAt = Date.now();
            botUser.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }

          case 'getMyShortDescription': {
            ok({ short_description: botMeta.about || '' });
            return;
          }

          default:
            fail(404, `Not Found: unknown method '${method}'`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected Bot API error';
        fail(400, msg);
      }
    };

    if (method === 'sendPhoto' && (req.headers['content-type'] || '').includes('multipart/form-data')) {
      botPhotoUpload.single('photo')(req, res, (err) => {
        if (err) {
          res.status(400).json({ ok: false, error_code: 400, description: err.message });
          return;
        }
        void handleMethod();
      });
      return;
    }

    await handleMethod();
  };
}

export function getPublicBotApiSpec(origin: string) {
  return {
    name: 'ChatBoat Bot API',
    version: '1.0.0',
    botMother: '@botmother',
    baseUrl: `${origin}/bot<TOKEN>/<METHOD>`,
    tokenFormat: '[bot_id]:[26_chars_A-Za-z0-9]',
    deepLinkFormat: `${origin}/b/<bot_username>?start=<payload>`,
    methods: [
      'getMe',
      'getChat',
      'sendMessage',
      'sendPhoto',
      'editMessageText',
      'editMessageReplyMarkup',
      'deleteMessage',
      'answerCallbackQuery',
      'getUpdates',
      'setWebhook',
      'deleteWebhook',
      'getWebhookInfo',
      'setMyCommands',
      'getMyCommands',
      'deleteMyCommands',
      'setMyName',
      'getMyName',
      'setMyDescription',
      'getMyDescription',
      'setMyShortDescription',
      'getMyShortDescription',
    ],
    botMotherCommands: BOTMOTHER_COMMANDS,
  };
}

// server/prodEntry.ts
import "dotenv/config";
import express2 from "express";
import fs from "node:fs";
import http from "node:http";
import path3 from "node:path";
import { fileURLToPath } from "node:url";

// server/app.ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";

// server/store.ts
import crypto from "node:crypto";

// server/rtdb.ts
var DEFAULT_RTDB_URL = "https://chatboat-official-default-rtdb.asia-southeast1.firebasedatabase.app";
var DEFAULT_RTDB_NODE = "cb_9f4a7e2c8b1d5036e9a4c2f7b810d5e3";
function getRtdbBaseUrl() {
  const base = (process.env.FIREBASE_DATABASE_URL || DEFAULT_RTDB_URL).replace(/\/+$/, "");
  const node = process.env.CHATBOAT_RTDB_KEY || DEFAULT_RTDB_NODE;
  return `${base}/chatboat_server/${encodeURIComponent(node)}`;
}
var MAX_MEMORY_UPLOADS = 30;
var memoryUploadCache = /* @__PURE__ */ new Map();
function cacheUploadInMemory(imageId, record) {
  const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return;
  if (memoryUploadCache.has(safeId)) {
    memoryUploadCache.delete(safeId);
  }
  memoryUploadCache.set(safeId, record);
  while (memoryUploadCache.size > MAX_MEMORY_UPLOADS) {
    const oldestKey = memoryUploadCache.keys().next().value;
    if (!oldestKey) break;
    memoryUploadCache.delete(oldestKey);
  }
}
function getCachedUploadFromMemory(imageId) {
  const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, "");
  const entry = memoryUploadCache.get(safeId);
  if (!entry) return null;
  memoryUploadCache.delete(safeId);
  memoryUploadCache.set(safeId, entry);
  return entry;
}
async function fetchRtdbStateTimestamp() {
  try {
    const res = await fetch(`${getRtdbBaseUrl()}/state/updatedAt.json`, {
      method: "GET",
      signal: AbortSignal.timeout(3e3)
    });
    if (res.status === 401 || res.status === 403) return { status: "denied" };
    if (!res.ok) return { status: "error" };
    const data = await res.json();
    return { status: "ok", data: typeof data === "number" ? data : null };
  } catch {
    return { status: "error" };
  }
}
async function fetchRtdbState() {
  try {
    const res = await fetch(`${getRtdbBaseUrl()}/state.json`, {
      method: "GET",
      signal: AbortSignal.timeout(7e3)
    });
    if (res.status === 401 || res.status === 403) return { status: "denied" };
    if (!res.ok) return { status: "error" };
    const data = await res.json();
    return { status: "ok", data };
  } catch {
    return { status: "error" };
  }
}
async function pushRtdbState(envelope) {
  try {
    const res = await fetch(`${getRtdbBaseUrl()}/state.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope),
      signal: AbortSignal.timeout(8e3)
    });
    if (res.status === 401 || res.status === 403) return "denied";
    return res.ok ? "ok" : "error";
  } catch {
    return "error";
  }
}
async function pushRtdbUpload(imageId, record) {
  try {
    const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, "");
    const res = await fetch(`${getRtdbBaseUrl()}/uploads/${encodeURIComponent(safeId)}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(15e3)
    });
    if (res.status === 401 || res.status === 403) return "denied";
    if (res.ok) {
      cacheUploadInMemory(safeId, record);
      return "ok";
    }
    return "error";
  } catch {
    return "error";
  }
}
async function fetchRtdbUpload(imageId) {
  const cached = getCachedUploadFromMemory(imageId);
  if (cached) return cached;
  try {
    const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, "");
    const res = await fetch(`${getRtdbBaseUrl()}/uploads/${encodeURIComponent(safeId)}.json`, {
      method: "GET",
      signal: AbortSignal.timeout(8e3)
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data.base64 !== "string") return null;
    cacheUploadInMemory(safeId, data);
    return data;
  } catch {
    return null;
  }
}

// src/lib/phone.ts
var UNKNOWN_COUNTRY_CODE = "+888";
var OWNER_USER_ID = "01010011";
var OWNER_PHONE_FORMATTED = "+888 000 000";
var OWNER_PHONE_NORMALIZED = "+888000000";
function formatUnknownLocalDigits(digits) {
  return digits.replace(/(\d{3})(?=\d)/g, "$1 ").trim();
}
function parsePhoneInput(rawCountryCode, rawLocalNumber) {
  const countryCode = String(rawCountryCode || "").trim();
  if (!/^\+\d{1,4}$/.test(countryCode)) {
    return { ok: false, error: "Please select a valid country code." };
  }
  let localDigits = String(rawLocalNumber || "").replace(/\D/g, "");
  const codeDigits = countryCode.slice(1);
  if (String(rawLocalNumber || "").trim().startsWith("+") && localDigits.startsWith(codeDigits)) {
    localDigits = localDigits.slice(codeDigits.length);
  }
  const isUnknownCountry = countryCode === UNKNOWN_COUNTRY_CODE;
  if (isUnknownCountry) {
    if (localDigits.length < 6 || localDigits.length > 10) {
      return {
        ok: false,
        error: "Unknown Country (+888) number must be 6\u201310 digits (example: +888 123 456)."
      };
    }
    const formatted = `${UNKNOWN_COUNTRY_CODE} ${formatUnknownLocalDigits(localDigits)}`;
    return {
      ok: true,
      countryCode,
      localDigits,
      normalized: `${countryCode}${localDigits}`,
      formatted,
      isUnknownCountry: true
    };
  }
  if (localDigits.length < 5 || localDigits.length > 14) {
    return {
      ok: false,
      error: "Please enter a valid phone number (5\u201314 digits after the country code)."
    };
  }
  return {
    ok: true,
    countryCode,
    localDigits,
    normalized: `${countryCode}${localDigits}`,
    formatted: `${countryCode} ${localDigits}`,
    isUnknownCountry: false
  };
}
function extractPhoneCandidatesForLogin(rawIdentifier) {
  const trimmed = String(rawIdentifier || "").trim();
  if (!trimmed || trimmed.includes("@")) return [];
  const compact = trimmed.replace(/[\s\-().]/g, "");
  if (/^\+\d{7,16}$/.test(compact)) {
    return [compact];
  }
  if (/^\d{8,16}$/.test(compact)) {
    return [`+${compact}`];
  }
  return [];
}

// server/store.ts
var STORY_TTL_MS = 24 * 60 * 60 * 1e3;
var IS_SERVERLESS = Boolean(typeof window !== "undefined");
var EMPTY_STATE = {
  meta: { updatedAt: 0, revision: 0 },
  users: {},
  usernameRegistry: {},
  emailRegistry: {},
  phoneRegistry: {},
  userIdRegistry: {},
  virtualNumbers: {},
  unknownNumberOtps: {},
  sessions: {},
  verificationTokens: {},
  chats: {},
  messages: {},
  groups: {},
  groupUsernameRegistry: {},
  groupMembers: {},
  groupMessages: {},
  channels: {},
  channelUsernameRegistry: {},
  channelSubscribers: {},
  channelPosts: {},
  channelComments: {},
  notifications: {},
  userBlocks: {},
  reports: [],
  adminLogs: [],
  imageMetadata: {},
  stories: {},
  bots: {},
  botTokenIndex: {},
  botMotherSessions: {},
  apkDownloadUrl: "",
  appUpdateVersion: "",
  appUpdateSize: "",
  ownerMessageSetting: "everyone",
  ownerAllowedUsernames: []
};
function sanitizeLoadedMessages(state) {
  for (const [chatId, list] of Object.entries(state.messages || {})) {
    if (!Array.isArray(list)) continue;
    state.messages[chatId] = list.filter(
      (m) => !m.deletedAt && m.text !== "This message was deleted."
    );
    const chat = state.chats?.[chatId];
    if (chat && chat.lastMessage === "This message was deleted.") {
      const latest = state.messages[chatId][state.messages[chatId].length - 1];
      chat.lastMessage = latest ? latest.type === "image" ? latest.text ? `Photo: ${latest.text}` : "Photo" : latest.text.slice(0, 120) : "";
      chat.lastMessageType = latest ? latest.type : "none";
      chat.lastMessageSenderId = latest ? latest.senderId : null;
      chat.lastMessageAt = latest ? latest.createdAt : chat.createdAt;
    }
  }
  for (const [groupId, list] of Object.entries(state.groupMessages || {})) {
    if (!Array.isArray(list)) continue;
    state.groupMessages[groupId] = list.filter(
      (m) => !m.deletedAt && m.text !== "This message was deleted."
    );
    const group = state.groups?.[groupId];
    if (group && group.lastMessage.endsWith("This message was deleted.")) {
      const latest = state.groupMessages[groupId][state.groupMessages[groupId].length - 1];
      if (!latest) {
        group.lastMessage = "No messages yet";
        group.lastMessageAt = group.createdAt;
      } else {
        const senderName = state.users?.[latest.senderId]?.displayName || "Member";
        group.lastMessage = latest.type === "system" ? latest.text.slice(0, 100) : `${senderName}: ${latest.type === "image" ? "Photo" : latest.text.slice(0, 80)}`;
        group.lastMessageAt = latest.createdAt;
      }
    }
  }
}
var db = structuredClone(EMPTY_STATE);
var CB_NOTIFICATIONS_BOT_UID = "bot_cb_notifications";
var CB_NOTIFICATIONS_BOT_USERNAME = "cbnoti";
var CB_BOTMOTHER_UID = "bot_cb_botmother";
var CB_BOTMOTHER_USERNAME = "botmother";
var BOTMOTHER_COMMANDS = [
  { command: "newbot", description: "Create a new bot" },
  { command: "mybots", description: "Edit and manage your bots" },
  { command: "setname", description: "Change a bot's display name" },
  { command: "setabouttext", description: "Change bot about info" },
  { command: "setdescription", description: "Change bot welcome description" },
  { command: "setuserpic", description: "Change bot profile photo" },
  { command: "setcommands", description: "Change the list of commands" },
  { command: "setwebhook", description: "Configure or remove webhook URL" },
  { command: "token", description: "View or copy bot API token" },
  { command: "revoke", description: "Revoke and regenerate API token" },
  { command: "deletebot", description: "Delete a bot permanently" },
  { command: "cancel", description: "Cancel the current operation" },
  { command: "help", description: "Show all available commands" }
];
function generateBotApiToken(botId) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let secret = "";
  for (let i = 0; i < 26; i += 1) {
    secret += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `${botId}:${secret}`;
}
function hashBotToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function verifyBotTokenConstantTime(token, expectedHash) {
  if (!token || !expectedHash) return false;
  const actual = Buffer.from(hashBotToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
function ensureSystemBots() {
  if (!db.bots || typeof db.bots !== "object") db.bots = {};
  if (!db.botTokenIndex || typeof db.botTokenIndex !== "object") db.botTokenIndex = {};
  if (!db.botMotherSessions || typeof db.botMotherSessions !== "object") db.botMotherSessions = {};
  const now = Date.now();
  const existing = db.users[CB_NOTIFICATIONS_BOT_UID];
  const botUsername = existing?.username || CB_NOTIFICATIONS_BOT_USERNAME;
  const botUsernameLower = botUsername.toLowerCase();
  const botUserId = existing?.userId && /^\d{10}$/.test(existing.userId) ? existing.userId : generateUniqueTenDigitEntityId();
  db.users[CB_NOTIFICATIONS_BOT_UID] = {
    uid: CB_NOTIFICATIONS_BOT_UID,
    userId: botUserId,
    displayName: existing?.displayName || "CB Notifications",
    username: botUsername,
    usernameLowercase: botUsernameLower,
    email: "notifications@chatboat.internal",
    emailLowercase: "notifications@chatboat.internal",
    phoneCountryCode: existing?.phoneCountryCode || "",
    phoneNumber: existing?.phoneNumber || "",
    phoneNormalized: existing?.phoneNormalized || "",
    passwordHash: "",
    emailVerified: true,
    profileSetupComplete: true,
    photoURL: existing?.photoURL || "",
    bio: existing?.bio !== void 0 ? existing.bio : "Official non-repliable notification bot for ChatBoat system messages, security updates, and account notices.",
    isVerified: existing ? Boolean(existing.isVerified) : true,
    isOfficial: existing ? Boolean(existing.isOfficial) : false,
    isBanned: false,
    isOwner: false,
    isBot: true,
    isNonRepliable: true,
    isOnline: false,
    lastSeen: 0,
    themePreference: "system",
    language: "en",
    notificationPrefs: {
      privateMessages: true,
      groupMessages: true,
      channelPosts: true,
      groupInvites: true,
      newSubscribers: true,
      adminNotices: true,
      browserPush: false
    },
    privacyPrefs: {
      showLastSeen: false,
      showOnlineStatus: false,
      allowGroupInvites: false,
      showPhoneNumber: false
    },
    chatCategories: Array.isArray(existing?.chatCategories) ? existing.chatCategories : [],
    createdAt: existing?.createdAt || now,
    updatedAt: existing?.updatedAt || now
  };
  db.usernameRegistry[botUsernameLower] = CB_NOTIFICATIONS_BOT_UID;
  const existingBm = db.users[CB_BOTMOTHER_UID];
  const bmUsername = existingBm?.username || CB_BOTMOTHER_USERNAME;
  const bmUsernameLower = bmUsername.toLowerCase();
  const bmUserId = existingBm?.userId && /^\d{10}$/.test(existingBm.userId) ? existingBm.userId : generateUniqueTenDigitEntityId(/* @__PURE__ */ new Set([botUserId]));
  db.users[CB_BOTMOTHER_UID] = {
    uid: CB_BOTMOTHER_UID,
    userId: bmUserId,
    displayName: existingBm?.displayName || "BotMother",
    username: bmUsername,
    usernameLowercase: bmUsernameLower,
    email: "botmother@chatboat.internal",
    emailLowercase: "botmother@chatboat.internal",
    phoneCountryCode: "",
    phoneNumber: "",
    phoneNormalized: "",
    passwordHash: "",
    emailVerified: true,
    profileSetupComplete: true,
    photoURL: existingBm?.photoURL || "",
    bio: existingBm?.bio !== void 0 ? existingBm.bio : "BotMother is the official bot to create and manage ChatBoat bots. Send /newbot to begin.",
    isVerified: existingBm ? Boolean(existingBm.isVerified) : true,
    isOfficial: existingBm ? Boolean(existingBm.isOfficial) : false,
    isBanned: false,
    isOwner: false,
    isBot: true,
    isNonRepliable: false,
    isOnline: false,
    lastSeen: 0,
    themePreference: "system",
    language: "en",
    notificationPrefs: {
      privateMessages: true,
      groupMessages: true,
      channelPosts: true,
      groupInvites: true,
      newSubscribers: true,
      adminNotices: true,
      browserPush: false
    },
    privacyPrefs: {
      showLastSeen: false,
      showOnlineStatus: false,
      allowGroupInvites: false,
      showPhoneNumber: false
    },
    chatCategories: Array.isArray(existingBm?.chatCategories) ? existingBm.chatCategories : [],
    createdAt: existingBm?.createdAt || now,
    updatedAt: existingBm?.updatedAt || now
  };
  db.usernameRegistry[bmUsernameLower] = CB_BOTMOTHER_UID;
  if (!db.bots[CB_BOTMOTHER_UID]) {
    db.bots[CB_BOTMOTHER_UID] = {
      botUid: CB_BOTMOTHER_UID,
      botId: bmUserId,
      ownerUid: "system",
      username: bmUsername,
      token: "",
      tokenHash: "",
      about: "Official ChatBoat bot creator & manager.",
      description: "I can help you create and manage ChatBoat bots.\n\nIf you are new to the ChatBoat Bot API, check the documentation at /docs/bots.",
      commands: BOTMOTHER_COMMANDS,
      allowGroups: false,
      privacyMode: true,
      webhookUrl: "",
      webhookSecret: "",
      lastUpdateId: 0,
      updates: [],
      createdAt: now,
      updatedAt: now
    };
  } else {
    db.bots[CB_BOTMOTHER_UID].botId = bmUserId;
    db.bots[CB_BOTMOTHER_UID].username = bmUsername;
    db.bots[CB_BOTMOTHER_UID].commands = BOTMOTHER_COMMANDS;
    db.bots[CB_BOTMOTHER_UID].allowGroups = false;
  }
}
var CB_NEWS_CHANNEL_ID = "chn_cbnews";
var CB_NEWS_USERNAME = "cbnews";
function ensureOfficialNewsChannel() {
  if (!db.channels || typeof db.channels !== "object") db.channels = {};
  if (!db.channelUsernameRegistry || typeof db.channelUsernameRegistry !== "object") db.channelUsernameRegistry = {};
  if (!db.channelSubscribers || typeof db.channelSubscribers !== "object") db.channelSubscribers = {};
  if (!db.channelPosts || typeof db.channelPosts !== "object") db.channelPosts = {};
  if (!db.channelComments || typeof db.channelComments !== "object") db.channelComments = {};
  const now = Date.now();
  const ownerUser = Object.values(db.users || {}).find((u) => u.isOwner && !u.isBanned) || null;
  const fallbackOwnerUid = ownerUser?.uid || CB_NOTIFICATIONS_BOT_UID;
  const existingId = db.channelUsernameRegistry[CB_NEWS_USERNAME] || (db.channels[CB_NEWS_CHANNEL_ID] ? CB_NEWS_CHANNEL_ID : "");
  let channel = existingId ? db.channels[existingId] : void 0;
  if (!channel) {
    const welcomePostId = "post_cbnews_welcome";
    const welcomeText = "Welcome to @cbnews \u2014 the official ChatBoat channel for platform announcements, feature releases, and important updates.";
    const initialSubs = ownerUser ? [ownerUser.uid] : [];
    const initialAdmins = ownerUser ? [ownerUser.uid] : [];
    channel = {
      channelId: CB_NEWS_CHANNEL_ID,
      userId: generateUniqueTenDigitEntityId(),
      name: "ChatBoat News",
      username: CB_NEWS_USERNAME,
      usernameLowercase: CB_NEWS_USERNAME,
      description: "Official ChatBoat announcements, feature releases, and community news.",
      photoURL: "",
      ownerId: fallbackOwnerUid,
      admins: initialAdmins,
      subscriberCount: initialSubs.length,
      isVerified: true,
      isOfficial: false,
      isBanned: false,
      pinnedPostId: null,
      lastPostText: welcomeText.slice(0, 100),
      lastPostAt: now,
      createdAt: now,
      updatedAt: now
    };
    db.channels[CB_NEWS_CHANNEL_ID] = channel;
    db.channelUsernameRegistry[CB_NEWS_USERNAME] = CB_NEWS_CHANNEL_ID;
    db.channelSubscribers[CB_NEWS_CHANNEL_ID] = initialSubs;
    db.channelPosts[CB_NEWS_CHANNEL_ID] = [
      {
        postId: welcomePostId,
        channelId: CB_NEWS_CHANNEL_ID,
        authorId: fallbackOwnerUid,
        type: "text",
        text: welcomeText,
        imageURL: "",
        imageURLs: [],
        reactions: {},
        views: Math.max(1, initialSubs.length),
        viewedBy: ownerUser ? [`u:${ownerUser.uid}`] : [],
        createdAt: now,
        editedAt: null,
        deletedAt: null
      }
    ];
  } else {
    db.channelUsernameRegistry[CB_NEWS_USERNAME] = channel.channelId;
    channel.isVerified = Boolean(channel.isVerified);
    channel.isOfficial = Boolean(channel.isOfficial);
    if (!db.channelSubscribers[channel.channelId]) db.channelSubscribers[channel.channelId] = [];
    if (!db.channelPosts[channel.channelId]) db.channelPosts[channel.channelId] = [];
    if (ownerUser) {
      if (channel.ownerId === CB_NOTIFICATIONS_BOT_UID || !db.users[channel.ownerId]) {
        channel.ownerId = ownerUser.uid;
      }
      if (!channel.admins.includes(ownerUser.uid)) {
        channel.admins.push(ownerUser.uid);
      }
      if (!db.channelSubscribers[channel.channelId].includes(ownerUser.uid)) {
        db.channelSubscribers[channel.channelId].push(ownerUser.uid);
      }
    }
    channel.subscriberCount = db.channelSubscribers[channel.channelId].length;
  }
  return channel;
}
ensureSystemBots();
ensureUserIdentityMigrations();
ensureOfficialNewsChannel();
var writePending = false;
var writing = false;
var rtdbHydrated = false;
var rtdbDeniedWarned = false;
var hasLocalWrites = false;
var lastRtdbCheckAt = 0;
var writeEpoch = 0;
var lastRemoteRevision = 0;
function getMaxDbTimestamp(state) {
  let maxTs = state.meta?.updatedAt || 0;
  for (const u of Object.values(state.users || {})) {
    if (u.uid !== CB_NOTIFICATIONS_BOT_UID && (u.updatedAt || 0) > maxTs) maxTs = u.updatedAt;
  }
  for (const c of Object.values(state.channels || {})) {
    if ((c.updatedAt || 0) > maxTs) maxTs = c.updatedAt;
  }
  for (const g of Object.values(state.groups || {})) {
    if ((g.updatedAt || 0) > maxTs) maxTs = g.updatedAt;
  }
  for (const ch of Object.values(state.chats || {})) {
    if ((ch.lastMessageAt || 0) > maxTs) maxTs = ch.lastMessageAt;
  }
  return maxTs;
}
function applyRemoteStateInPlace(remoteDb) {
  const merged = structuredClone(EMPTY_STATE);
  Object.assign(merged, remoteDb);
  sanitizeLoadedMessages(merged);
  for (const key of Object.keys(db)) {
    delete db[key];
  }
  Object.assign(db, merged);
  ensureSystemBots();
  ensureUserIdentityMigrations();
  ensureOfficialNewsChannel();
}
async function hydrateDbFromRtdb() {
  const res = await fetchRtdbState();
  lastRtdbCheckAt = Date.now();
  if (res.status === "denied") {
    if (!rtdbDeniedWarned) {
      rtdbDeniedWarned = true;
      console.warn("Firebase RTDB permission denied \u2014 update Realtime Database rules to enable cloud persistence.");
    }
    return;
  }
  if (res.status === "error") {
    return;
  }
  rtdbDeniedWarned = false;
  if (res.data && res.data.payload) {
    try {
      const remoteDb = JSON.parse(res.data.payload);
      const remoteUpdatedAt = Math.max(res.data.updatedAt || 0, remoteDb.meta?.updatedAt || 0);
      const remoteRevision = Math.max(res.data.revision || 0, remoteDb.meta?.revision || 0);
      remoteDb.meta = { updatedAt: remoteUpdatedAt, revision: remoteRevision };
      if (!hasLocalWrites) {
        applyRemoteStateInPlace(remoteDb);
      }
      lastRemoteRevision = Math.max(lastRemoteRevision, remoteRevision);
      rtdbHydrated = true;
      return;
    } catch (err) {
      console.error("Failed to parse Firebase RTDB state:", err);
    }
  }
  const now = Date.now();
  db.meta = {
    updatedAt: Math.max(now, getMaxDbTimestamp(db)),
    revision: Math.max(1, (db.meta?.revision || 0) + 1)
  };
  const pushStatus = await pushRtdbState({
    updatedAt: db.meta.updatedAt,
    revision: db.meta.revision,
    payload: JSON.stringify(db)
  });
  if (pushStatus === "ok") {
    lastRemoteRevision = db.meta.revision;
    rtdbHydrated = true;
  }
}
var hydratePromise = null;
async function ensureRtdbReady() {
  if (rtdbHydrated) return;
  if (!hydratePromise) {
    hydratePromise = hydrateDbFromRtdb().finally(() => {
      hydratePromise = null;
    });
  }
  await hydratePromise;
}
var syncPromise = null;
async function runSyncLatestFromRtdb() {
  if (writing) return;
  const epochBefore = writeEpoch;
  const tsRes = await fetchRtdbStateTimestamp();
  lastRtdbCheckAt = Date.now();
  if (tsRes.status !== "ok" || tsRes.data === null) return;
  if (writing || writeEpoch !== epochBefore) return;
  if (tsRes.data <= (db.meta?.updatedAt || 0)) return;
  const fullRes = await fetchRtdbState();
  lastRtdbCheckAt = Date.now();
  if (writing || writeEpoch !== epochBefore) return;
  if (fullRes.status === "ok" && fullRes.data?.payload) {
    try {
      const remoteDb = JSON.parse(fullRes.data.payload);
      const remoteUpdatedAt = Math.max(fullRes.data.updatedAt || 0, remoteDb.meta?.updatedAt || 0);
      const remoteRevision = Math.max(fullRes.data.revision || 0, remoteDb.meta?.revision || 0);
      const localUpdatedAt = db.meta?.updatedAt || 0;
      const localRevision = db.meta?.revision || 0;
      if (remoteUpdatedAt < localUpdatedAt || remoteUpdatedAt === localUpdatedAt && remoteRevision <= localRevision) {
        return;
      }
      remoteDb.meta = { updatedAt: remoteUpdatedAt, revision: remoteRevision };
      applyRemoteStateInPlace(remoteDb);
      lastRemoteRevision = Math.max(lastRemoteRevision, remoteRevision);
    } catch {
    }
  }
}
async function syncLatestFromRtdbIfStale(maxAgeMs = 4e3) {
  if (writing) return;
  if (!rtdbHydrated) {
    await ensureRtdbReady();
    return;
  }
  const now = Date.now();
  if (maxAgeMs > 0 && now - lastRtdbCheckAt < maxAgeMs) return;
  if (!syncPromise) {
    syncPromise = runSyncLatestFromRtdb().finally(() => {
      syncPromise = null;
    });
  }
  await syncPromise;
}
var activePersistPromise = null;
async function persistDb() {
  if (!rtdbHydrated) {
    await ensureRtdbReady();
    if (!rtdbHydrated) {
      console.warn("Skipping Firebase RTDB write because database is not yet hydrated.");
      return;
    }
  }
  hasLocalWrites = true;
  writeEpoch += 1;
  if (writing) {
    writePending = true;
    if (activePersistPromise) {
      await activePersistPromise;
    }
    return;
  }
  writing = true;
  activePersistPromise = (async () => {
    try {
      do {
        writePending = false;
        writeEpoch += 1;
        const prevMeta = db.meta ? { ...db.meta } : { updatedAt: 0, revision: 0 };
        const nextMeta = {
          updatedAt: Math.max(Date.now(), prevMeta.updatedAt + 1),
          revision: Math.max(prevMeta.revision, lastRemoteRevision) + 1
        };
        db.meta = nextMeta;
        const envelope = {
          updatedAt: nextMeta.updatedAt,
          revision: nextMeta.revision,
          payload: JSON.stringify(db)
        };
        let status = await pushRtdbState(envelope);
        if (status === "error") {
          await new Promise((resolve) => setTimeout(resolve, 150));
          status = await pushRtdbState(envelope);
        }
        if (status === "ok") {
          rtdbHydrated = true;
          rtdbDeniedWarned = false;
          lastRemoteRevision = Math.max(lastRemoteRevision, nextMeta.revision);
          lastRtdbCheckAt = Date.now();
        } else {
          db.meta = prevMeta;
          if (status === "denied" && !rtdbDeniedWarned) {
            rtdbDeniedWarned = true;
            console.warn("Firebase RTDB write denied \u2014 update Realtime Database rules to enable cloud persistence.");
          } else if (status === "error") {
            console.error("Firebase RTDB write failed after retry.");
          }
        }
      } while (writePending);
    } catch (err) {
      console.error("Error persisting ChatBoat store directly to Firebase RTDB:", err);
    } finally {
      writing = false;
      activePersistPromise = null;
    }
  })();
  await activePersistPromise;
}
function generateId(prefix = "") {
  const raw = crypto.randomBytes(10).toString("hex");
  return prefix ? `${prefix}_${raw}` : raw;
}
function deterministicEightDigitFallback(uid, usedIds) {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let candidateNum = (hash >>> 0) % 1e8;
  for (let attempt = 0; attempt < 1e4; attempt += 1) {
    const id = candidateNum.toString().padStart(8, "0");
    if (id !== OWNER_USER_ID && !usedIds.has(id)) {
      return id;
    }
    candidateNum = (candidateNum + 7919) % 1e8;
  }
  return generateUniqueEightDigitUserId();
}
function generateUniqueEightDigitUserId() {
  for (let i = 0; i < 200; i += 1) {
    const buf = crypto.randomBytes(4);
    const num = ((buf[0] << 24 | buf[1] << 16 | buf[2] << 8 | buf[3]) >>> 0) % 1e8;
    const candidate = num.toString().padStart(8, "0");
    if (candidate !== OWNER_USER_ID && !db.userIdRegistry[candidate]) {
      return candidate;
    }
  }
  for (let n = 10000002; n < 99999999; n += 1) {
    const candidate = n.toString().padStart(8, "0");
    if (candidate !== OWNER_USER_ID && !db.userIdRegistry[candidate]) {
      return candidate;
    }
  }
  return "99999999";
}
function collectUsedTenDigitEntityIds(extraUsed) {
  const used = new Set(extraUsed || []);
  for (const id of Object.keys(db.userIdRegistry || {})) {
    if (/^\d{10}$/.test(id)) used.add(id);
  }
  for (const u of Object.values(db.users || {})) {
    if (u.userId && /^\d{10}$/.test(u.userId)) used.add(u.userId);
  }
  for (const g of Object.values(db.groups || {})) {
    if (g.userId && /^\d{10}$/.test(g.userId)) used.add(g.userId);
  }
  for (const c of Object.values(db.channels || {})) {
    if (c.userId && /^\d{10}$/.test(c.userId)) used.add(c.userId);
  }
  return used;
}
function generateUniqueTenDigitEntityId(extraUsed) {
  const used = collectUsedTenDigitEntityIds(extraUsed);
  for (let i = 0; i < 400; i += 1) {
    const buf = crypto.randomBytes(6);
    const high = (buf[0] << 8 | buf[1]) >>> 0;
    const low = (buf[2] << 24 | buf[3] << 16 | buf[4] << 8 | buf[5]) >>> 0;
    const combined = high * 4294967296 + low;
    const num = 1e9 + combined % 9e9;
    const candidate = String(num);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  for (let n = 1e9; n <= 9999999999; n += 1) {
    const candidate = String(n);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return "9999999999";
}
function generateSixDigitOtp() {
  const buf = crypto.randomBytes(4);
  const num = 1e5 + ((buf[0] << 24 | buf[1] << 16 | buf[2] << 8 | buf[3]) >>> 0) % 9e5;
  return num.toString();
}
function ensureUserIdentityMigrations() {
  if (!db.userIdRegistry || typeof db.userIdRegistry !== "object") db.userIdRegistry = {};
  if (!db.phoneRegistry || typeof db.phoneRegistry !== "object") db.phoneRegistry = {};
  if (!db.virtualNumbers || typeof db.virtualNumbers !== "object") db.virtualNumbers = {};
  if (!db.unknownNumberOtps || typeof db.unknownNumberOtps !== "object") db.unknownNumberOtps = {};
  const nextUserIdRegistry = {};
  const nextPhoneRegistry = {};
  const usedEightDigitIds = /* @__PURE__ */ new Set([OWNER_USER_ID]);
  const usedTenDigitIds = /* @__PURE__ */ new Set();
  const ownerEmail = (process.env.OWNER_EMAIL || "syeef021@gmail.com").trim().toLowerCase();
  const sortedUsers = Object.values(db.users || {}).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  for (const u of sortedUsers) {
    if (!u.privacyPrefs) {
      u.privacyPrefs = defaultPrivacyPrefs();
    } else if (typeof u.privacyPrefs.showPhoneNumber !== "boolean") {
      u.privacyPrefs.showPhoneNumber = !u.isBot;
    }
    if (!Array.isArray(u.chatCategories)) {
      u.chatCategories = [];
    }
    if (typeof u.phoneCountryCode !== "string") u.phoneCountryCode = "";
    if (typeof u.phoneNumber !== "string") u.phoneNumber = "";
    if (typeof u.phoneNormalized !== "string") u.phoneNormalized = "";
    const isOwnerAccount = u.emailLowercase === ownerEmail || Boolean(u.isOwner);
    if (isOwnerAccount) {
      u.userId = OWNER_USER_ID;
      nextUserIdRegistry[OWNER_USER_ID] = u.uid;
      if (!u.phoneNormalized && !nextPhoneRegistry[OWNER_PHONE_NORMALIZED]) {
        u.phoneCountryCode = UNKNOWN_COUNTRY_CODE;
        u.phoneNumber = OWNER_PHONE_FORMATTED;
        u.phoneNormalized = OWNER_PHONE_NORMALIZED;
      }
    } else if (u.isBot) {
      if (!u.userId || !/^\d{10}$/.test(u.userId) || usedTenDigitIds.has(u.userId)) {
        u.userId = generateUniqueTenDigitEntityId(usedTenDigitIds);
      }
      usedTenDigitIds.add(u.userId);
      nextUserIdRegistry[u.userId] = u.uid;
    } else {
      if (!u.userId || !/^\d{8}$/.test(u.userId) || u.userId === OWNER_USER_ID || usedEightDigitIds.has(u.userId)) {
        u.userId = deterministicEightDigitFallback(u.uid, usedEightDigitIds);
      }
      usedEightDigitIds.add(u.userId);
      nextUserIdRegistry[u.userId] = u.uid;
    }
    if (u.phoneNormalized) {
      nextPhoneRegistry[u.phoneNormalized] = u.uid;
    }
  }
  const sortedGroups = Object.values(db.groups || {}).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  for (const g of sortedGroups) {
    if (!g.userId || !/^\d{10}$/.test(g.userId) || usedTenDigitIds.has(g.userId)) {
      g.userId = generateUniqueTenDigitEntityId(usedTenDigitIds);
    }
    usedTenDigitIds.add(g.userId);
  }
  const sortedChannels = Object.values(db.channels || {}).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  for (const c of sortedChannels) {
    if (!c.userId || !/^\d{10}$/.test(c.userId) || usedTenDigitIds.has(c.userId)) {
      c.userId = generateUniqueTenDigitEntityId(usedTenDigitIds);
    }
    usedTenDigitIds.add(c.userId);
  }
  db.userIdRegistry = nextUserIdRegistry;
  db.phoneRegistry = nextPhoneRegistry;
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const [salt, key] = storedHash.split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}
function defaultNotificationPrefs() {
  return {
    privateMessages: true,
    groupMessages: true,
    channelPosts: true,
    groupInvites: true,
    newSubscribers: true,
    adminNotices: true,
    browserPush: false
  };
}
function defaultPrivacyPrefs() {
  return {
    showLastSeen: true,
    showOnlineStatus: true,
    allowGroupInvites: true,
    showPhoneNumber: true
  };
}
var PRESENCE_ONLINE_TTL_MS = 45e3;
function isUserEffectivelyOnline(user, now = Date.now()) {
  if (user.isBot) return false;
  if (user.isBanned) return false;
  if (!user.isOnline) return false;
  const lastActive = Number(user.lastSeen || 0);
  if (!lastActive) return false;
  return now - lastActive <= PRESENCE_ONLINE_TTL_MS;
}
function toPublicUser(user, viewerUid) {
  const isSelfOrOwner = viewerUid === user.uid || (viewerUid ? db.users[viewerUid]?.isOwner : false);
  const showPhonePublicly = user.privacyPrefs?.showPhoneNumber !== false && Boolean(user.phoneNumber);
  const canSeeOnline = isSelfOrOwner || user.privacyPrefs.showOnlineStatus;
  const canSeeLastSeen = isSelfOrOwner || user.privacyPrefs.showLastSeen;
  const effectivelyOnline = isUserEffectivelyOnline(user);
  const blocked = Boolean(viewerUid && viewerUid !== user.uid && isUserBlockedEitherWay(viewerUid, user.uid));
  const activeStories = user.isBot || user.isNonRepliable || user.isBanned || blocked ? [] : getActiveStoriesForUser(user.uid);
  const storyCount = activeStories.length;
  const hasUnviewedStories = storyCount > 0 ? viewerUid && viewerUid !== user.uid ? activeStories.some((s) => !s.viewedBy?.[viewerUid]) : true : false;
  const botMeta = user.isBot ? db.bots?.[user.uid] : void 0;
  return {
    uid: user.uid,
    userId: user.userId || "",
    displayName: user.displayName,
    username: user.username,
    usernameLowercase: user.usernameLowercase,
    phoneNumber: showPhonePublicly ? user.phoneNumber : "",
    phoneCountryCode: showPhonePublicly ? user.phoneCountryCode : "",
    photoURL: user.photoURL,
    bio: user.bio,
    isVerified: user.isVerified,
    isOfficial: user.isOfficial,
    isBanned: user.isBanned,
    isOwner: user.isOwner,
    isBot: Boolean(user.isBot),
    isNonRepliable: Boolean(user.isNonRepliable),
    isOnline: user.isBot ? false : canSeeOnline ? effectivelyOnline : false,
    lastSeen: user.isBot ? 0 : canSeeLastSeen ? user.lastSeen : 0,
    storyCount,
    hasUnviewedStories,
    ...botMeta ? {
      botCommands: Array.isArray(botMeta.commands) ? botMeta.commands : [],
      botDescription: botMeta.description || ""
    } : {},
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}
function toDeletedPublicUser(uid) {
  return {
    uid,
    userId: "",
    displayName: "Deleted User",
    username: "",
    usernameLowercase: "",
    phoneNumber: "",
    phoneCountryCode: "",
    photoURL: "",
    bio: "",
    isVerified: false,
    isOfficial: false,
    isBanned: false,
    isOwner: false,
    isBot: false,
    isNonRepliable: false,
    isDeleted: true,
    isOnline: false,
    lastSeen: 0,
    storyCount: 0,
    hasUnviewedStories: false,
    createdAt: 0,
    updatedAt: 0
  };
}
function collectAffectedParticipantUids(targetUid) {
  const uids = /* @__PURE__ */ new Set();
  for (const chat of Object.values(db.chats || {})) {
    if (chat.participants.includes(targetUid)) {
      for (const p of chat.participants) {
        if (p !== targetUid) uids.add(p);
      }
    }
  }
  for (const members of Object.values(db.groupMembers || {})) {
    if (members.some((m) => m.uid === targetUid)) {
      for (const m of members) {
        if (m.uid !== targetUid) uids.add(m.uid);
      }
    }
  }
  return Array.from(uids);
}
function toPrivateUser(user) {
  const showPhonePublicly = user.privacyPrefs?.showPhoneNumber !== false && Boolean(user.phoneNumber);
  const effectivelyOnline = isUserEffectivelyOnline(user);
  const activeStories = user.isBot || user.isNonRepliable || user.isBanned ? [] : getActiveStoriesForUser(user.uid);
  const storyCount = activeStories.length;
  const botMeta = user.isBot ? db.bots?.[user.uid] : void 0;
  return {
    uid: user.uid,
    userId: user.userId || "",
    displayName: user.displayName,
    username: user.username,
    usernameLowercase: user.usernameLowercase,
    email: user.email,
    emailVerified: user.emailVerified,
    profileSetupComplete: user.profileSetupComplete,
    phoneNumber: showPhonePublicly ? user.phoneNumber : "",
    phoneCountryCode: showPhonePublicly ? user.phoneCountryCode : "",
    ownPhoneNumber: user.phoneNumber || "",
    ownPhoneCountryCode: user.phoneCountryCode || "",
    photoURL: user.photoURL,
    bio: user.bio,
    isVerified: user.isVerified,
    isOfficial: user.isOfficial,
    isBanned: user.isBanned,
    isOwner: user.isOwner,
    isBot: Boolean(user.isBot),
    isNonRepliable: Boolean(user.isNonRepliable),
    isOnline: user.isBot ? false : effectivelyOnline,
    lastSeen: user.isBot ? 0 : user.lastSeen,
    storyCount,
    hasUnviewedStories: storyCount > 0,
    ...botMeta ? {
      botCommands: Array.isArray(botMeta.commands) ? botMeta.commands : [],
      botDescription: botMeta.description || ""
    } : {},
    themePreference: user.themePreference,
    language: user.language,
    notificationPrefs: user.notificationPrefs,
    privacyPrefs: {
      ...defaultPrivacyPrefs(),
      ...user.privacyPrefs
    },
    chatCategories: Array.isArray(user.chatCategories) ? user.chatCategories : [],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}
var OWNER_EMAIL = (process.env.OWNER_EMAIL || "syeef021@gmail.com").trim().toLowerCase();
function syncOwnerPrivilege(user) {
  let changed = false;
  if (user.emailLowercase === OWNER_EMAIL && !user.isBanned) {
    if (!user.isOwner) {
      user.isOwner = true;
      changed = true;
    }
    if (user.userId !== OWNER_USER_ID) {
      const occupantUid = db.userIdRegistry[OWNER_USER_ID];
      if (occupantUid && occupantUid !== user.uid && db.users[occupantUid]) {
        const replacement = generateUniqueEightDigitUserId();
        db.users[occupantUid].userId = replacement;
        db.userIdRegistry[replacement] = occupantUid;
      }
      if (user.userId && db.userIdRegistry[user.userId] === user.uid) {
        delete db.userIdRegistry[user.userId];
      }
      user.userId = OWNER_USER_ID;
      db.userIdRegistry[OWNER_USER_ID] = user.uid;
      changed = true;
    }
    if (!user.phoneNormalized && !db.phoneRegistry[OWNER_PHONE_NORMALIZED]) {
      user.phoneCountryCode = UNKNOWN_COUNTRY_CODE;
      user.phoneNumber = OWNER_PHONE_FORMATTED;
      user.phoneNormalized = OWNER_PHONE_NORMALIZED;
      db.phoneRegistry[OWNER_PHONE_NORMALIZED] = user.uid;
      changed = true;
    }
    ensureOfficialNewsChannel();
  }
  return changed;
}
function isUserBlockedEitherWay(uidA, uidB) {
  const aBlocks = db.userBlocks[uidA] || [];
  const bBlocks = db.userBlocks[uidB] || [];
  return aBlocks.includes(uidB) || bBlocks.includes(uidA);
}
var RESERVED_USERNAMES = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
function isValidSixLetterUsername(username) {
  return /^[A-Za-z0-9_]{6}$/.test(username) && !RESERVED_USERNAMES.has(username.toLowerCase());
}
function isValidOwnerUsername(username) {
  return /^[A-Za-z0-9_]{4,32}$/.test(username) && !RESERVED_USERNAMES.has(username.toLowerCase());
}
function isValidUsernameForUser(username, allowOwnerRule) {
  return allowOwnerRule ? isValidOwnerUsername(username) : isValidSixLetterUsername(username);
}
function isValidEntityUsername(username, allowOwnerRule = false) {
  const pattern = allowOwnerRule ? /^[a-zA-Z0-9_]{4,24}$/ : /^[a-zA-Z0-9_]{6,24}$/;
  return pattern.test(username) && !RESERVED_USERNAMES.has(username.toLowerCase());
}
function addNotification(params) {
  const recipient = db.users[params.recipientId];
  if (!recipient || recipient.isBanned) return null;
  const prefs = recipient.notificationPrefs;
  if (params.type === "private_message" && !prefs.privateMessages) return null;
  if (params.type === "group_message" && !prefs.groupMessages) return null;
  if (params.type === "channel_post" && !prefs.channelPosts) return null;
  if (params.type === "group_invite" && !prefs.groupInvites) return null;
  if (params.type === "new_subscriber" && !prefs.newSubscribers) return null;
  if (params.type === "admin_notice" && !prefs.adminNotices) return null;
  const item = {
    notificationId: generateId("notif"),
    recipientId: params.recipientId,
    type: params.type,
    title: params.title,
    body: params.body.slice(0, 180),
    senderId: params.senderId,
    referenceId: params.referenceId,
    referenceType: params.referenceType,
    read: false,
    createdAt: Date.now()
  };
  if (!db.notifications[params.recipientId]) {
    db.notifications[params.recipientId] = [];
  }
  db.notifications[params.recipientId].unshift(item);
  if (db.notifications[params.recipientId].length > 150) {
    db.notifications[params.recipientId] = db.notifications[params.recipientId].slice(0, 150);
  }
  return item;
}
function recordAdminLog(params) {
  const log = {
    logId: generateId("alog"),
    actorId: params.actorId,
    actorUsername: params.actorUsername,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    targetLabel: params.targetLabel,
    details: params.details,
    createdAt: Date.now()
  };
  db.adminLogs.unshift(log);
  if (db.adminLogs.length > 500) {
    db.adminLogs = db.adminLogs.slice(0, 500);
  }
  return log;
}
function ensureNotificationBotChat(recipientUid) {
  ensureSystemBots();
  const recipient = db.users[recipientUid];
  const bot = db.users[CB_NOTIFICATIONS_BOT_UID];
  if (!recipient || !bot || recipient.isBot || recipientUid === CB_NOTIFICATIONS_BOT_UID) {
    return false;
  }
  const sorted = [CB_NOTIFICATIONS_BOT_UID, recipientUid].sort();
  const chatId = `chat_${sorted[0]}_${sorted[1]}`;
  if (db.chats[chatId]) {
    return false;
  }
  const now = Date.now();
  const title = "ChatBoat Official Notifications";
  const body = "Official account updates, verification notices, security alerts, and system announcements will be delivered here. Replies are disabled for this bot.";
  const formattedText = `${title}
${body}`;
  db.chats[chatId] = {
    chatId,
    participants: sorted,
    createdAt: now,
    lastMessage: formattedText.replace(/\s+/g, " ").slice(0, 120),
    lastMessageType: "text",
    lastMessageSenderId: CB_NOTIFICATIONS_BOT_UID,
    lastMessageAt: now,
    unreadCounts: { [CB_NOTIFICATIONS_BOT_UID]: 0, [recipientUid]: 1 },
    pinnedBy: {},
    archivedBy: {},
    mutedBy: {},
    clearedAt: {},
    deletedFor: {},
    pinnedMessageId: null
  };
  db.messages[chatId] = [
    {
      messageId: generateId("msg"),
      chatId,
      senderId: CB_NOTIFICATIONS_BOT_UID,
      type: "text",
      text: formattedText,
      imageURL: "",
      replyTo: null,
      forwardedFrom: null,
      reactions: {},
      readBy: [CB_NOTIFICATIONS_BOT_UID],
      createdAt: now,
      editedAt: null,
      deletedAt: null,
      deletedFor: []
    }
  ];
  return true;
}
function deliverOfficialBotMessage(recipientUid, title, body) {
  ensureSystemBots();
  const recipient = db.users[recipientUid];
  const bot = db.users[CB_NOTIFICATIONS_BOT_UID];
  if (!recipient || !bot || recipientUid === CB_NOTIFICATIONS_BOT_UID) return null;
  const sorted = [CB_NOTIFICATIONS_BOT_UID, recipientUid].sort();
  const chatId = `chat_${sorted[0]}_${sorted[1]}`;
  const now = Date.now();
  const formattedText = title ? `${title}
${body}` : body;
  let chat = db.chats[chatId];
  if (!chat) {
    chat = {
      chatId,
      participants: sorted,
      createdAt: now,
      lastMessage: formattedText.slice(0, 120),
      lastMessageType: "text",
      lastMessageSenderId: CB_NOTIFICATIONS_BOT_UID,
      lastMessageAt: now,
      unreadCounts: { [CB_NOTIFICATIONS_BOT_UID]: 0, [recipientUid]: 0 },
      pinnedBy: {},
      archivedBy: {},
      mutedBy: {},
      clearedAt: {},
      deletedFor: {},
      pinnedMessageId: null
    };
    db.chats[chatId] = chat;
  }
  const msg = {
    messageId: generateId("msg"),
    chatId,
    senderId: CB_NOTIFICATIONS_BOT_UID,
    type: "text",
    text: formattedText,
    imageURL: "",
    replyTo: null,
    forwardedFrom: null,
    reactions: {},
    readBy: [CB_NOTIFICATIONS_BOT_UID],
    createdAt: now,
    editedAt: null,
    deletedAt: null,
    deletedFor: []
  };
  if (!db.messages[chatId]) db.messages[chatId] = [];
  db.messages[chatId].push(msg);
  chat.lastMessage = formattedText.replace(/\s+/g, " ").slice(0, 120);
  chat.lastMessageType = "text";
  chat.lastMessageSenderId = CB_NOTIFICATIONS_BOT_UID;
  chat.lastMessageAt = now;
  chat.unreadCounts[recipientUid] = (chat.unreadCounts[recipientUid] || 0) + 1;
  delete chat.deletedFor[recipientUid];
  return {
    chatId,
    chat: { ...chat, otherUser: toPublicUser(bot, recipientUid) },
    message: msg
  };
}
function pruneAllExpiredStories(now = Date.now()) {
  if (!db.stories) {
    db.stories = {};
    return false;
  }
  let changed = false;
  for (const authorId of Object.keys(db.stories)) {
    const list = db.stories[authorId];
    if (!Array.isArray(list)) {
      delete db.stories[authorId];
      changed = true;
      continue;
    }
    const active = list.filter((s) => s && typeof s.expiresAt === "number" && s.expiresAt > now);
    if (active.length !== list.length) {
      changed = true;
    }
    if (active.length === 0) {
      delete db.stories[authorId];
    } else if (active.length !== list.length) {
      db.stories[authorId] = active.sort((a, b) => a.createdAt - b.createdAt);
    }
  }
  return changed;
}
function getActiveStoriesForUser(authorId, now = Date.now()) {
  if (!db.stories) db.stories = {};
  const list = db.stories[authorId];
  if (!Array.isArray(list) || list.length === 0) return [];
  const active = list.filter((s) => s && typeof s.expiresAt === "number" && s.expiresAt > now).sort((a, b) => a.createdAt - b.createdAt);
  if (active.length !== list.length) {
    if (active.length === 0) {
      delete db.stories[authorId];
    } else {
      db.stories[authorId] = active;
    }
  }
  return active;
}

// server/ws.ts
import { WebSocketServer, WebSocket } from "ws";
import crypto2 from "node:crypto";

// server/bots.ts
import dns from "node:dns/promises";
import net from "node:net";
import path from "node:path";
import multer from "multer";
var BOT_TOKEN_FORMAT_RE = /^(\d{6,16}):([A-Za-z0-9_-]{10,64})$/;
var BOT_ROUTE_RE = /^\/bot(\d{6,16}:[A-Za-z0-9_-]{10,64})\/([A-Za-z0-9_]+)\/?$/;
var BOT_USERNAME_RE = /^[A-Za-z0-9_]{6,24}$/;
var RESERVED_BOT_USERNAMES = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype", "botmother", "cbnoti"]);
var MAX_BOT_PHOTO_BYTES = 5 * 1024 * 1024;
var ALLOWED_IMAGE_MIMES = /* @__PURE__ */ new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
var EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif"
};
var botPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BOT_PHOTO_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || "").toLowerCase();
    if (ALLOWED_IMAGE_MIMES.has(mime)) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported image format. Please send a JPEG, PNG, WebP, or GIF image."));
    }
  }
});
var pollWaiters = /* @__PURE__ */ new Map();
function notifyPollWaiters(botUid) {
  const waiters = pollWaiters.get(botUid);
  if (!waiters || waiters.size === 0) return;
  for (const fn of Array.from(waiters)) {
    fn();
  }
  waiters.clear();
}
function waitForBotUpdate(botUid, timeoutMs) {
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
    if (!pollWaiters.has(botUid)) pollWaiters.set(botUid, /* @__PURE__ */ new Set());
    pollWaiters.get(botUid).add(finish);
  });
}
function isPrivateIpAddress(ip) {
  const normalized = ip.trim().toLowerCase();
  if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1" || normalized === "::") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:")) return true;
  const v4Mapped = normalized.startsWith("::ffff:") ? normalized.slice(7) : normalized;
  if (net.isIPv4(v4Mapped)) {
    const parts = v4Mapped.split(".").map(Number);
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
async function validateSafeExternalUrl(rawUrl, opts = {}) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || trimmed.length > 1024) {
    return { ok: false, error: "URL must be between 1 and 1024 characters." };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }
  const protocol = parsed.protocol.toLowerCase();
  const allowedProtocols = opts.allowHttp !== false ? ["https:", "http:"] : ["https:"];
  if (!allowedProtocols.includes(protocol)) {
    return { ok: false, error: opts.allowHttp === false ? "Webhook URL must use HTTPS." : "Only HTTP and HTTPS URLs are allowed." };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, error: "Private or local addresses are not allowed." };
  }
  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      return { ok: false, error: "Private or loopback IP addresses are not allowed." };
    }
    return { ok: true, url: parsed };
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIpAddress(r.address))) {
      return { ok: false, error: "Target host resolves to a restricted network address." };
    }
  } catch {
    return { ok: false, error: "Could not resolve target hostname." };
  }
  return { ok: true, url: parsed };
}
function sanitizeButtonUrl(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (/^\/(b|u|c|g|docs|app|chats|groups|channels)(\/|$|\?)/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}
function sanitizeReplyMarkup(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw;
  if (obj.remove_keyboard === true) {
    return { remove_keyboard: true };
  }
  if (Array.isArray(obj.inline_keyboard)) {
    const rows = [];
    for (const rawRow of obj.inline_keyboard.slice(0, 12)) {
      if (!Array.isArray(rawRow)) continue;
      const row = [];
      for (const rawBtn of rawRow.slice(0, 8)) {
        if (!rawBtn || typeof rawBtn !== "object") continue;
        const b = rawBtn;
        const text = String(b.text || "").trim().slice(0, 64);
        if (!text) continue;
        const btn = { text };
        const safeUrl = sanitizeButtonUrl(b.url);
        if (safeUrl) {
          btn.url = safeUrl;
        } else if (b.copy_text) {
          const copyVal = typeof b.copy_text === "string" ? b.copy_text : typeof b.copy_text.text === "string" ? b.copy_text.text : "";
          if (copyVal.trim()) btn.copy_text = { text: copyVal.trim().slice(0, 256) };
        } else if (typeof b.callback_data === "string" && b.callback_data.trim()) {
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
    const rows = [];
    for (const rawRow of obj.keyboard.slice(0, 12)) {
      if (!Array.isArray(rawRow)) continue;
      const row = [];
      for (const rawBtn of rawRow.slice(0, 8)) {
        if (typeof rawBtn === "string") {
          const text = rawBtn.trim().slice(0, 64);
          if (text) row.push({ text });
        } else if (rawBtn && typeof rawBtn === "object") {
          const b = rawBtn;
          const text = String(b.text || "").trim().slice(0, 64);
          if (!text) continue;
          const btn = { text };
          if (b.request_contact === true) btn.request_contact = true;
          if (b.request_location === true) btn.request_location = true;
          row.push(btn);
        }
      }
      if (row.length > 0) rows.push(row);
    }
    if (rows.length === 0) return null;
    const markup = {
      keyboard: rows,
      resize_keyboard: obj.resize_keyboard !== false,
      one_time_keyboard: obj.one_time_keyboard === true
    };
    if (typeof obj.input_field_placeholder === "string" && obj.input_field_placeholder.trim()) {
      markup.input_field_placeholder = obj.input_field_placeholder.trim().slice(0, 64);
    }
    return markup;
  }
  return null;
}
function parseCommandsText(raw) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "/empty" || trimmed.toLowerCase() === "none") {
    return { ok: true, commands: [] };
  }
  const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length > 50) {
    return { ok: false, error: "You can define up to 50 commands." };
  }
  const commands = [];
  const seen = /* @__PURE__ */ new Set();
  for (const line of lines) {
    const match = /^\/?([a-z0-9_]{1,32})\s*[-:]\s*(.{1,120})$/i.exec(line);
    if (!match) {
      return {
        ok: false,
        error: `Invalid format on line: "${line.slice(0, 40)}".
Use: command - Description`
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
function sanitizeCommandArray(raw) {
  if (!Array.isArray(raw)) return { ok: false, error: "commands must be an array of { command, description }." };
  if (raw.length > 50) return { ok: false, error: "Maximum 50 commands allowed." };
  const commands = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    const command = String(obj.command || "").trim().replace(/^\//, "").toLowerCase();
    const description = String(obj.description || "").trim();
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
async function uploadBufferToImgbbOrFallback(buffer, mimeType, ownerUid, context = "chat", originalName = "bot_photo.jpg") {
  const imageId = generateId("img");
  const mime = (mimeType || "image/jpeg").toLowerCase();
  const apiKey = process.env.IMGBB_API_KEY || "";
  let url = "";
  let thumbUrl = "";
  let deleteUrl = "";
  if (apiKey) {
    try {
      const form = new URLSearchParams();
      form.append("image", buffer.toString("base64"));
      form.append("name", `chatboat_bot_${Date.now()}`);
      const imgbbRes = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(1e4)
      });
      const payload = await imgbbRes.json();
      if (imgbbRes.ok && payload.success && payload.data?.url) {
        url = payload.data.display_url || payload.data.url;
        thumbUrl = payload.data.thumb?.url || url;
        deleteUrl = payload.data.delete_url || "";
      }
    } catch {
    }
  }
  if (!url) {
    const extFromName = path.extname(originalName).replace(".", "").toLowerCase();
    const ext = EXT_BY_MIME[mime] || (extFromName && ["jpg", "jpeg", "png", "webp", "gif"].includes(extFromName) ? extFromName : "jpg");
    const normalizedMime = mime === "image/jpg" ? "image/jpeg" : `image/${ext === "jpg" ? "jpeg" : ext}`;
    const filename = `${imageId}.${ext}`;
    const status = await pushRtdbUpload(imageId, {
      ext,
      mimeType: normalizedMime,
      base64: buffer.toString("base64"),
      sizeBytes: buffer.length,
      createdAt: Date.now()
    });
    if (status !== "ok") {
      throw new Error("Could not persist bot photo to Firebase storage. Please retry.");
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
    mimeType: mime === "image/jpg" ? "image/jpeg" : mime,
    createdAt: Date.now()
  };
  return { url, thumbUrl, imageId };
}
function enqueueBotUpdate(botUid, partial) {
  const botMeta = db.bots?.[botUid];
  const botUser = db.users?.[botUid];
  if (!botMeta || !botUser || botUser.isBanned || botUid === CB_BOTMOTHER_UID) return null;
  botMeta.lastUpdateId = (botMeta.lastUpdateId || 0) + 1;
  const update = {
    update_id: botMeta.lastUpdateId,
    ...partial
  };
  if (!Array.isArray(botMeta.updates)) botMeta.updates = [];
  botMeta.updates.push(update);
  if (botMeta.updates.length > 200) {
    botMeta.updates = botMeta.updates.slice(-200);
  }
  botMeta.updatedAt = Date.now();
  notifyPollWaiters(botUid);
  if (botMeta.webhookUrl) {
    const webhookUrl = botMeta.webhookUrl;
    const webhookSecret = botMeta.webhookSecret || "";
    void dispatchWebhook(webhookUrl, webhookSecret, update);
  }
  return update;
}
async function dispatchWebhook(webhookUrl, webhookSecret, update) {
  try {
    const safe = await validateSafeExternalUrl(webhookUrl, { allowHttp: true });
    if (!safe.ok) return;
    await fetch(safe.url.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "ChatBoatBotAPI/1.0",
        ...webhookSecret ? { "X-ChatBoat-Bot-Api-Secret-Token": webhookSecret } : {}
      },
      body: JSON.stringify(update),
      signal: AbortSignal.timeout(8e3)
    });
  } catch {
  }
}
function buildBotMessageUpdate(params) {
  const m = params.message;
  const photos = (m.imageURLs?.length ? m.imageURLs : m.imageURL ? [m.imageURL] : []).map((url, idx) => ({
    url,
    file_id: `${m.messageId}_photo_${idx}`
  }));
  return {
    message: {
      message_id: m.messageId,
      date: Math.floor((m.createdAt || Date.now()) / 1e3),
      ...m.type === "image" ? m.text ? { caption: m.text } : {} : { text: m.text },
      ...photos.length > 0 ? { photo: photos } : {},
      from: {
        id: params.sender.userId || params.sender.uid,
        is_bot: Boolean(params.sender.isBot),
        first_name: params.sender.displayName,
        username: params.sender.username,
        is_verified: Boolean(params.sender.isVerified),
        is_official: Boolean(params.sender.isOfficial),
        photo_url: params.sender.photoURL || "",
        phone_number: params.sender.privacyPrefs?.showPhoneNumber !== false && params.sender.phoneNumber ? `${params.sender.phoneCountryCode || ""}${params.sender.phoneNumber}` : ""
      },
      chat: {
        id: params.chatId,
        type: params.chatType,
        ...params.chatTitle ? { title: params.chatTitle } : {},
        ...params.chatUsername ? { username: params.chatUsername } : {}
      },
      ...m.replyTo ? {
        reply_to_message: {
          message_id: m.replyTo.messageId,
          text: m.replyTo.text
        }
      } : {}
    }
  };
}
function shouldBotReceiveGroupMessage(botUid, _text) {
  const botMeta = db.bots?.[botUid];
  const botUser = db.users?.[botUid];
  if (!botMeta || !botUser || botUser.isBanned || botUid === CB_BOTMOTHER_UID) return false;
  return true;
}
function getOrCreatePrivateChat(uidA, uidB) {
  const sorted = [uidA, uidB].sort();
  const chatId = `chat_${sorted[0]}_${sorted[1]}`;
  let chat = db.chats[chatId];
  if (!chat) {
    const now = Date.now();
    chat = {
      chatId,
      participants: sorted,
      createdAt: now,
      lastMessage: "",
      lastMessageType: "none",
      lastMessageSenderId: null,
      lastMessageAt: now,
      unreadCounts: { [uidA]: 0, [uidB]: 0 },
      pinnedBy: {},
      archivedBy: {},
      mutedBy: {},
      clearedAt: {},
      deletedFor: {},
      pinnedMessageId: null
    };
    db.chats[chatId] = chat;
    db.messages[chatId] = [];
  }
  return chat;
}
function sendBotPrivateMessage(botUser, recipientUid, params, callbacks) {
  const chat = getOrCreatePrivateChat(botUser.uid, recipientUid);
  const now = Date.now();
  const type = params.imageURL || params.imageURLs?.length ? "image" : "text";
  const images = type === "image" ? params.imageURLs?.length ? params.imageURLs : params.imageURL ? [params.imageURL] : [] : [];
  const text = String(params.text || "").trim();
  let replySnapshot = null;
  if (params.replyToId) {
    const targetMsg = (db.messages[chat.chatId] || []).find((m) => m.messageId === params.replyToId && !m.deletedAt);
    if (targetMsg) {
      const s = db.users[targetMsg.senderId];
      replySnapshot = {
        messageId: targetMsg.messageId,
        senderId: targetMsg.senderId,
        senderName: s?.displayName || "User",
        type: targetMsg.type,
        text: targetMsg.type === "image" && !targetMsg.text ? "Photo" : targetMsg.text.slice(0, 140)
      };
    }
  }
  let messageReplyMarkup = null;
  if (params.replyMarkup) {
    if ("remove_keyboard" in params.replyMarkup) {
      chat.activeReplyKeyboard = null;
    } else if ("keyboard" in params.replyMarkup) {
      chat.activeReplyKeyboard = params.replyMarkup;
    } else if ("inline_keyboard" in params.replyMarkup) {
      messageReplyMarkup = params.replyMarkup;
    }
  }
  const msg = {
    messageId: generateId("msg"),
    chatId: chat.chatId,
    senderId: botUser.uid,
    type,
    text,
    imageURL: images[0] || "",
    imageURLs: images,
    replyTo: replySnapshot,
    forwardedFrom: null,
    reactions: {},
    readBy: [botUser.uid],
    ...messageReplyMarkup ? { replyMarkup: messageReplyMarkup } : {},
    createdAt: now,
    editedAt: null,
    deletedAt: null,
    deletedFor: []
  };
  if (!db.messages[chat.chatId]) db.messages[chat.chatId] = [];
  db.messages[chat.chatId].push(msg);
  const photoLabel = images.length > 1 ? `${images.length} Photos` : "Photo";
  chat.lastMessage = type === "image" ? text ? `${photoLabel}: ${text}` : photoLabel : text.replace(/\s+/g, " ").slice(0, 120);
  chat.lastMessageType = type;
  chat.lastMessageSenderId = botUser.uid;
  chat.lastMessageAt = now;
  chat.unreadCounts[recipientUid] = (chat.unreadCounts[recipientUid] || 0) + 1;
  delete chat.deletedFor[recipientUid];
  const hydratedChat = { ...chat, otherUser: toPublicUser(botUser, recipientUid) };
  callbacks.emitToUser(recipientUid, "chat:message", { chatId: chat.chatId, message: msg, chat: hydratedChat });
  return msg;
}
function editBotPrivateMessage(chatId, messageId, text, replyMarkup, recipientUid, callbacks) {
  const list = db.messages[chatId] || [];
  const msg = list.find((m) => m.messageId === messageId && !m.deletedAt);
  if (!msg) return null;
  msg.text = text;
  msg.editedAt = Date.now();
  if (replyMarkup !== void 0) {
    if (replyMarkup && "inline_keyboard" in replyMarkup) {
      msg.replyMarkup = replyMarkup;
    } else if (replyMarkup === null) {
      delete msg.replyMarkup;
    }
  }
  const chat = db.chats[chatId];
  if (chat && list[list.length - 1]?.messageId === msg.messageId) {
    chat.lastMessage = text.replace(/\s+/g, " ").slice(0, 120);
  }
  callbacks.emitToUser(recipientUid, "chat:message:update", { chatId, message: msg });
  return msg;
}
function getUserOwnedBots(ownerUid) {
  return Object.values(db.bots || {}).filter((b) => b.ownerUid === ownerUid && db.users[b.botUid]).sort((a, b) => a.createdAt - b.createdAt);
}
function buildBotMotherWelcomeText() {
  return `I can help you create and manage **ChatBoat bots**. If you're new to the Bot API, read the documentation at /docs/bots.

You can control me using these commands:

/newbot - create a new bot
/mybots - edit and manage your bots

**Edit Bots**
/setname - change a bot's name
/setabouttext - change bot about info
/setdescription - change bot welcome description
/setuserpic - change bot profile photo
/setcommands - change the list of commands
/deletebot - delete a bot

**Bot Settings**
/token - view bot API token
/revoke - revoke bot API token
/setwebhook - configure or remove webhook URL
/cancel - cancel current operation`;
}
function buildBotMotherHomeMarkup() {
  return {
    inline_keyboard: [
      [
        { text: "\u2795 Create New Bot", callback_data: "bm:newbot" },
        { text: "\u{1F916} My Bots", callback_data: "bm:mybots" }
      ],
      [
        { text: "\u{1F4D6} Bot API Docs", url: "/docs/bots" }
      ]
    ]
  };
}
function buildMyBotsMarkup(ownerUid) {
  const bots = getUserOwnedBots(ownerUid);
  if (bots.length === 0) {
    return {
      text: `You currently have no bots.

Tap **Create New Bot** or send /newbot to create your first ChatBoat bot!`,
      markup: {
        inline_keyboard: [[{ text: "\u2795 Create New Bot", callback_data: "bm:newbot" }]]
      }
    };
  }
  const rows = [];
  for (let i = 0; i < bots.length; i += 2) {
    const row = bots.slice(i, i + 2).map((b) => ({
      text: `@${b.username}`,
      callback_data: `bm:bot:${b.botUid}`
    }));
    rows.push(row);
  }
  rows.push([{ text: "\u2795 Create New Bot", callback_data: "bm:newbot" }]);
  return {
    text: `Choose a bot from the list below:`,
    markup: { inline_keyboard: rows }
  };
}
function buildBotDetailPanel(bot) {
  const botUser = db.users[bot.botUid];
  const name = botUser?.displayName || bot.username;
  const webhookLabel = bot.webhookUrl ? "Active" : "Not set (Polling)";
  const text = `What do you want to do with **${name}** (@${bot.username})?

Bot ID: \`${bot.botId}\`
Link: /b/${bot.username}
Commands: ${bot.commands.length}
Webhook: ${webhookLabel}`;
  const markup = {
    inline_keyboard: [
      [
        { text: "\u{1F511} API Token", callback_data: `bm:token:${bot.botUid}` },
        { text: "\u267B\uFE0F Revoke Token", callback_data: `bm:revoke_ask:${bot.botUid}` }
      ],
      [
        { text: "Edit Name", callback_data: `bm:edit:name:${bot.botUid}` },
        { text: "Edit About", callback_data: `bm:edit:about:${bot.botUid}` }
      ],
      [
        { text: "Edit Description", callback_data: `bm:edit:desc:${bot.botUid}` },
        { text: "Edit Botpic", callback_data: `bm:edit:pic:${bot.botUid}` }
      ],
      [
        { text: "Edit Commands", callback_data: `bm:edit:cmds:${bot.botUid}` },
        { text: "Webhook", callback_data: `bm:edit:webhook:${bot.botUid}` }
      ],
      [
        { text: `Open @${bot.username}`, url: `/b/${bot.username}` },
        { text: "\u{1F5D1} Delete Bot", callback_data: `bm:del_ask:${bot.botUid}` }
      ],
      [{ text: "\xAB Back to Bot List", callback_data: "bm:mybots" }]
    ]
  };
  return { text, markup };
}
function buildBotPickerPrompt(ownerUid, actionPrefix, heading) {
  const bots = getUserOwnedBots(ownerUid);
  if (bots.length === 0) {
    return {
      text: `You don't have any bots yet. Send /newbot to create one first.`,
      markup: { inline_keyboard: [[{ text: "\u2795 Create New Bot", callback_data: "bm:newbot" }]] }
    };
  }
  const rows = [];
  for (let i = 0; i < bots.length; i += 2) {
    rows.push(
      bots.slice(i, i + 2).map((b) => ({
        text: `@${b.username}`,
        callback_data: `${actionPrefix}:${b.botUid}`
      }))
    );
  }
  return { text: heading, markup: { inline_keyboard: rows } };
}
function createNewUserBot(ownerUid, displayName, username) {
  const now = Date.now();
  const botUid = generateId("bot");
  const botId = generateUniqueTenDigitEntityId();
  const usernameLower = username.toLowerCase();
  const token = generateBotApiToken(botId);
  const tokenHash = hashBotToken(token);
  const botUser = {
    uid: botUid,
    userId: botId,
    displayName: displayName.trim().slice(0, 48),
    username,
    usernameLowercase: usernameLower,
    email: `${botUid}@bot.chatboat.internal`,
    emailLowercase: `${botUid}@bot.chatboat.internal`,
    phoneCountryCode: "",
    phoneNumber: "",
    phoneNormalized: "",
    passwordHash: "",
    emailVerified: true,
    profileSetupComplete: true,
    photoURL: "",
    bio: "",
    isVerified: false,
    isOfficial: false,
    isBanned: false,
    isOwner: false,
    isBot: true,
    isNonRepliable: false,
    isOnline: false,
    lastSeen: 0,
    themePreference: "system",
    language: "en",
    notificationPrefs: defaultNotificationPrefs(),
    privacyPrefs: { ...defaultPrivacyPrefs(), showPhoneNumber: false, showLastSeen: false },
    chatCategories: [],
    createdAt: now,
    updatedAt: now
  };
  const botMeta = {
    botUid,
    botId,
    ownerUid,
    username,
    token,
    tokenHash,
    about: "",
    description: "",
    commands: [],
    allowGroups: true,
    privacyMode: true,
    webhookUrl: "",
    webhookSecret: "",
    lastUpdateId: 0,
    updates: [],
    createdAt: now,
    updatedAt: now
  };
  db.users[botUid] = botUser;
  db.usernameRegistry[usernameLower] = botUid;
  db.userIdRegistry[botId] = botUid;
  db.bots[botUid] = botMeta;
  db.botTokenIndex[botId] = botUid;
  return { botUser, botMeta };
}
function permanentlyDeleteBot(botUid) {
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
async function handleBotMotherMessage(senderUser, userMessage, callbacks) {
  const bmUser = db.users[CB_BOTMOTHER_UID];
  if (!bmUser) return [];
  const ownerUid = senderUser.uid;
  const text = String(userMessage.text || "").trim();
  const cmdWord = text.startsWith("/") ? text.split(/\s+/)[0].toLowerCase().split("@")[0] : "";
  const botMessages = [];
  const reply = (outText, replyMarkup) => {
    botMessages.push(sendBotPrivateMessage(bmUser, ownerUid, { text: outText, replyMarkup }, callbacks));
  };
  const execute = async () => {
    if (cmdWord === "/cancel") {
      if (db.botMotherSessions[ownerUid]) {
        delete db.botMotherSessions[ownerUid];
        await persistDb();
        reply("The current operation has been cancelled. Send /mybots or /newbot anytime.");
      } else {
        reply("No active command to cancel. I wasn't doing anything anyway!");
      }
      return;
    }
    if (cmdWord === "/start" || cmdWord === "/help") {
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      reply(buildBotMotherWelcomeText(), buildBotMotherHomeMarkup());
      return;
    }
    if (cmdWord === "/newbot") {
      db.botMotherSessions[ownerUid] = { step: "awaiting_newbot_name", updatedAt: Date.now() };
      await persistDb();
      reply(
        `Alright, a new bot! How are we going to call it? Please choose a **name** for your bot.

Send /cancel to abort.`
      );
      return;
    }
    if (cmdWord === "/mybots") {
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      const view = buildMyBotsMarkup(ownerUid);
      reply(view.text, view.markup);
      return;
    }
    const pickerMap = {
      "/token": { prefix: "bm:token", prompt: "Choose a bot to view its API token:" },
      "/revoke": { prefix: "bm:revoke_ask", prompt: "Choose a bot to revoke its API token:" },
      "/setname": { prefix: "bm:edit:name", prompt: "Choose a bot to change its name:" },
      "/setabouttext": { prefix: "bm:edit:about", prompt: "Choose a bot to change its about text:" },
      "/setdescription": { prefix: "bm:edit:desc", prompt: "Choose a bot to change its description:" },
      "/setuserpic": { prefix: "bm:edit:pic", prompt: "Choose a bot to change its profile photo:" },
      "/setcommands": { prefix: "bm:edit:cmds", prompt: "Choose a bot to update its commands list:" },
      "/setwebhook": { prefix: "bm:edit:webhook", prompt: "Choose a bot to configure or remove its webhook:" },
      "/deletebot": { prefix: "bm:del_ask", prompt: "Choose a bot to delete permanently:" }
    };
    if (pickerMap[cmdWord]) {
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      const spec = pickerMap[cmdWord];
      const view = buildBotPickerPrompt(ownerUid, spec.prefix, spec.prompt);
      reply(view.text, view.markup);
      return;
    }
    const session = db.botMotherSessions[ownerUid];
    if (!session) {
      reply(
        `Sorry, I didn't understand that command.
Send /help to see all commands or tap a button below.`,
        buildBotMotherHomeMarkup()
      );
      return;
    }
    if (session.step === "awaiting_newbot_name") {
      if (!text || text.length > 48) {
        reply("Please send a valid bot name (1\u201348 characters).");
        return;
      }
      session.step = "awaiting_newbot_username";
      session.tempName = text;
      session.updatedAt = Date.now();
      await persistDb();
      reply(
        `Good. Now let's choose a **username** for your bot.
It must end in \`bot\` or \`_bot\`. Like this, for example: \`weather_bot\` or \`NewsBot\`.

Use 6\u201324 characters (letters, numbers, underscores).`
      );
      return;
    }
    if (session.step === "awaiting_newbot_username") {
      const candidate = text.replace(/^@/, "").trim();
      if (!BOT_USERNAME_RE.test(candidate)) {
        reply("Sorry, that username is invalid. Use 6\u201324 characters containing only letters, numbers, and underscores.");
        return;
      }
      if (!/bot$/i.test(candidate)) {
        reply("Sorry, the username must end in `bot` or `_bot`. For example: `my_helper_bot` or `HelperBot`.");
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
        `Done! Congratulations on your new bot **${botName}**.
You will find it at /b/${botMeta.username} (@${botMeta.username}).

Use this token to access the ChatBoat HTTP Bot API:
\`${botMeta.token}\`

Keep your token **secure** and store it safely \u2014 anyone with this token can control your bot.

For full API docs & examples, visit /docs/bots.`,
        {
          inline_keyboard: [
            [
              { text: `Open @${botMeta.username}`, url: `/b/${botMeta.username}` },
              { text: "\u2699\uFE0F Manage Bot", callback_data: `bm:bot:${botMeta.botUid}` }
            ],
            [{ text: "\u{1F4D6} Bot API Docs", url: "/docs/bots" }]
          ]
        }
      );
      return;
    }
    const targetBot = session.targetBotUid ? db.bots[session.targetBotUid] : void 0;
    const targetUser = session.targetBotUid ? db.users[session.targetBotUid] : void 0;
    if (!targetBot || !targetUser || targetBot.ownerUid !== ownerUid) {
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      reply("That bot could not be found. Send /mybots to try again.");
      return;
    }
    if (session.step === "awaiting_setname") {
      if (!text || text.length > 48) {
        reply("Please send a valid name (1\u201348 characters).");
        return;
      }
      targetUser.displayName = text;
      targetUser.updatedAt = Date.now();
      targetBot.updatedAt = Date.now();
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      callbacks.emitToUser(ownerUid, "user:updated", { user: toPublicUser(targetUser, ownerUid) });
      reply(`Success! Bot name updated to **${text}** (@${targetBot.username}).`, {
        inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${targetBot.botUid}` }]]
      });
      return;
    }
    if (session.step === "awaiting_setabout") {
      const newAbout = text.toLowerCase() === "/empty" ? "" : text.slice(0, 140);
      targetBot.about = newAbout;
      targetUser.bio = newAbout;
      targetUser.updatedAt = Date.now();
      targetBot.updatedAt = Date.now();
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      callbacks.emitToUser(ownerUid, "user:updated", { user: toPublicUser(targetUser, ownerUid) });
      reply(`Success! About text updated for @${targetBot.username}.`, {
        inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${targetBot.botUid}` }]]
      });
      return;
    }
    if (session.step === "awaiting_setdescription") {
      const newDesc = text.toLowerCase() === "/empty" ? "" : text.slice(0, 512);
      targetBot.description = newDesc;
      targetBot.updatedAt = Date.now();
      targetUser.updatedAt = Date.now();
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      callbacks.emitToUser(ownerUid, "user:updated", { user: toPublicUser(targetUser, ownerUid) });
      reply(`Success! Welcome description updated for @${targetBot.username}.`, {
        inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${targetBot.botUid}` }]]
      });
      return;
    }
    if (session.step === "awaiting_setuserpic") {
      const photoUrl = userMessage.type === "image" ? userMessage.imageURL : "";
      if (!photoUrl) {
        reply(`Please send a **photo** to set as @${targetBot.username}'s profile picture, or send /cancel.`);
        return;
      }
      targetUser.photoURL = photoUrl;
      targetUser.updatedAt = Date.now();
      targetBot.updatedAt = Date.now();
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      callbacks.emitToUser(ownerUid, "user:updated", { user: toPublicUser(targetUser, ownerUid) });
      reply(`Success! Profile photo updated for @${targetBot.username}.`, {
        inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${targetBot.botUid}` }]]
      });
      return;
    }
    if (session.step === "awaiting_setcommands") {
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
      callbacks.emitToUser(ownerUid, "user:updated", { user: toPublicUser(targetUser, ownerUid) });
      reply(
        parsed.commands.length === 0 ? `Success! Command list cleared for @${targetBot.username}.` : `Success! Updated **${parsed.commands.length}** command(s) for @${targetBot.username}.`,
        { inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${targetBot.botUid}` }]] }
      );
      return;
    }
    if (session.step === "awaiting_setwebhook") {
      if (text.toLowerCase() === "/empty" || text.toLowerCase() === "remove" || text.toLowerCase() === "off") {
        targetBot.webhookUrl = "";
        targetBot.webhookSecret = "";
        targetBot.updatedAt = Date.now();
        delete db.botMotherSessions[ownerUid];
        await persistDb();
        reply(`Webhook removed for @${targetBot.username}. Use \`getUpdates\` long polling to receive updates.`, {
          inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${targetBot.botUid}` }]]
        });
        return;
      }
      const check = await validateSafeExternalUrl(text, { allowHttp: true });
      if (!check.ok) {
        reply(`Invalid webhook URL: ${check.error}
Send a public HTTPS/HTTP URL, or send /empty to remove the webhook.`);
        return;
      }
      targetBot.webhookUrl = check.url.toString();
      targetBot.updatedAt = Date.now();
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      reply(`Success! Webhook set for @${targetBot.username}:
\`${targetBot.webhookUrl}\``, {
        inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${targetBot.botUid}` }]]
      });
    }
  };
  await execute();
  if (botMessages.length > 0) {
    await persistDb();
  }
  return botMessages;
}
async function handleBotMotherCallback(user, chatId, messageId, data, callbacks) {
  const ownerUid = user.uid;
  const bmUser = db.users[CB_BOTMOTHER_UID];
  const botMessages = [];
  let updatedMessage = null;
  if (!bmUser) return { text: "BotMother unavailable.", botMessages, updatedMessage };
  const editPanel = (text, markup) => {
    const edited = editBotPrivateMessage(chatId, messageId, text, markup ?? null, ownerUid, callbacks);
    if (edited) updatedMessage = edited;
  };
  const sendPrompt = (text, markup) => {
    botMessages.push(sendBotPrivateMessage(bmUser, ownerUid, { text, replyMarkup: markup ?? null }, callbacks));
  };
  const execute = async () => {
    if (data === "bm:newbot") {
      db.botMotherSessions[ownerUid] = { step: "awaiting_newbot_name", updatedAt: Date.now() };
      await persistDb();
      sendPrompt(`Alright, a new bot! How are we going to call it? Please choose a **name** for your bot.

Send /cancel to abort.`);
      return {};
    }
    if (data === "bm:mybots") {
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      const view = buildMyBotsMarkup(ownerUid);
      editPanel(view.text, view.markup);
      return {};
    }
    const parts = data.split(":");
    if (parts[1] === "bot" && parts[2]) {
      const bot = db.bots[parts[2]];
      if (!bot || bot.ownerUid !== ownerUid) return { text: "Bot not found.", show_alert: true };
      delete db.botMotherSessions[ownerUid];
      await persistDb();
      const panel = buildBotDetailPanel(bot);
      editPanel(panel.text, panel.markup);
      return {};
    }
    if (parts[1] === "token" && parts[2]) {
      const bot = db.bots[parts[2]];
      if (!bot || bot.ownerUid !== ownerUid) return { text: "Bot not found.", show_alert: true };
      editPanel(
        `Here is the API token for **@${bot.username}** (tap to copy):

\`${bot.token}\`

Keep it secret!`,
        {
          inline_keyboard: [
            [{ text: "\u267B\uFE0F Revoke Token", callback_data: `bm:revoke_ask:${bot.botUid}` }],
            [{ text: "\xAB Back to Bot", callback_data: `bm:bot:${bot.botUid}` }]
          ]
        }
      );
      return {};
    }
    if (parts[1] === "revoke_ask" && parts[2]) {
      const bot = db.bots[parts[2]];
      if (!bot || bot.ownerUid !== ownerUid) return { text: "Bot not found.", show_alert: true };
      editPanel(
        `Are you sure you want to revoke the API token for **@${bot.username}**?
The old token will stop working immediately.`,
        {
          inline_keyboard: [
            [
              { text: "Yes, revoke token", callback_data: `bm:revoke_ok:${bot.botUid}` },
              { text: "Cancel", callback_data: `bm:bot:${bot.botUid}` }
            ]
          ]
        }
      );
      return {};
    }
    if (parts[1] === "revoke_ok" && parts[2]) {
      const bot = db.bots[parts[2]];
      if (!bot || bot.ownerUid !== ownerUid) return { text: "Bot not found.", show_alert: true };
      const nextToken = generateBotApiToken(bot.botId);
      bot.token = nextToken;
      bot.tokenHash = hashBotToken(nextToken);
      bot.updatedAt = Date.now();
      await persistDb();
      editPanel(
        `Your token for **@${bot.username}** has been replaced. The old token is now invalid.

New API Token (tap to copy):
\`${nextToken}\``,
        {
          inline_keyboard: [[{ text: "\xAB Back to Bot", callback_data: `bm:bot:${bot.botUid}` }]]
        }
      );
      return { text: "New token generated!" };
    }
    if (parts[1] === "edit" && parts[2] && parts[3]) {
      const field = parts[2];
      const bot = db.bots[parts[3]];
      if (!bot || bot.ownerUid !== ownerUid) return { text: "Bot not found.", show_alert: true };
      const stepMap = {
        name: {
          step: "awaiting_setname",
          prompt: `OK. Send me the new **name** for @${bot.username}.
Send /cancel to abort.`
        },
        about: {
          step: "awaiting_setabout",
          prompt: `OK. Send me the new **about text** for @${bot.username} (max 140 chars).
Send /empty to clear or /cancel to abort.`
        },
        desc: {
          step: "awaiting_setdescription",
          prompt: `OK. Send me the new **welcome description** for @${bot.username} (shown before starting the bot).
Send /empty to clear or /cancel to abort.`
        },
        pic: {
          step: "awaiting_setuserpic",
          prompt: `OK. Send me a **photo** to set as the profile picture for @${bot.username}.
Send /cancel to abort.`
        },
        cmds: {
          step: "awaiting_setcommands",
          prompt: `OK. Send me a list of commands for @${bot.username}.
Please use this format:

\`start - Start the bot\`
\`help - Show help menu\`

Send /empty to clear or /cancel to abort.`
        },
        webhook: {
          step: "awaiting_setwebhook",
          prompt: `OK. Send me the **Webhook URL** (HTTPS/HTTP) for @${bot.username}.
` + (bot.webhookUrl ? `Current: \`${bot.webhookUrl}\`

` : "\n") + `Send /empty to remove the webhook, or /cancel to abort.`
        }
      };
      const spec = stepMap[field];
      if (!spec) return {};
      db.botMotherSessions[ownerUid] = {
        step: spec.step,
        targetBotUid: bot.botUid,
        updatedAt: Date.now()
      };
      await persistDb();
      sendPrompt(spec.prompt);
      return {};
    }
    if (parts[1] === "del_ask" && parts[2]) {
      const bot = db.bots[parts[2]];
      if (!bot || bot.ownerUid !== ownerUid) return { text: "Bot not found.", show_alert: true };
      editPanel(
        `\u26A0\uFE0F Are you sure you want to permanently delete **@${bot.username}**?
This will revoke its token and remove the bot.`,
        {
          inline_keyboard: [
            [
              { text: "Yes, delete bot", callback_data: `bm:del_ok:${bot.botUid}` },
              { text: "Cancel", callback_data: `bm:bot:${bot.botUid}` }
            ]
          ]
        }
      );
      return {};
    }
    if (parts[1] === "del_ok" && parts[2]) {
      const bot = db.bots[parts[2]];
      if (!bot || bot.ownerUid !== ownerUid) return { text: "Bot not found.", show_alert: true };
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
        callbacks.emitToUsers(affectedUids, "user:updated", { user: toDeletedPublicUser(bot.botUid) });
      }
      const view = buildMyBotsMarkup(ownerUid);
      editPanel(`Bot @${removedUsername} has been deleted.

${view.text}`, view.markup);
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
function authenticateBotToken(token) {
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
function resolveChatTarget(botUser, rawChatId) {
  const raw = String(rawChatId ?? "").trim();
  if (!raw) return { kind: "error", status: 400, description: "Bad Request: chat_id is empty" };
  if (raw.startsWith("chat_") && db.chats[raw]) {
    const chat = db.chats[raw];
    if (!chat.participants.includes(botUser.uid)) {
      return { kind: "error", status: 403, description: "Forbidden: bot is not a participant in this chat" };
    }
    const otherUid = chat.participants.find((p) => p !== botUser.uid);
    if (!otherUid || !db.users[otherUid]) {
      return { kind: "error", status: 404, description: "Bad Request: chat recipient not found" };
    }
    return { kind: "private", chat, recipientUid: otherUid };
  }
  if (raw.startsWith("grp_") && db.groups[raw]) {
    return { kind: "group", groupId: raw };
  }
  if (raw.startsWith("chn_") && db.channels[raw]) {
    return { kind: "channel", channelId: raw };
  }
  const cleanHandle = raw.replace(/^@+/, "").toLowerCase();
  if (db.usernameRegistry[cleanHandle]) {
    const targetUid = db.usernameRegistry[cleanHandle];
    const targetUser = db.users[targetUid];
    if (targetUser && !targetUser.isBanned && targetUid !== botUser.uid) {
      const chat = getOrCreatePrivateChat(botUser.uid, targetUid);
      return { kind: "private", chat, recipientUid: targetUid };
    }
  }
  if (db.groupUsernameRegistry[cleanHandle]) {
    return { kind: "group", groupId: db.groupUsernameRegistry[cleanHandle] };
  }
  if (db.channelUsernameRegistry[cleanHandle]) {
    return { kind: "channel", channelId: db.channelUsernameRegistry[cleanHandle] };
  }
  if (/^\d{8,10}$/.test(raw)) {
    const targetUid = db.userIdRegistry[raw];
    if (targetUid && db.users[targetUid] && !db.users[targetUid].isBanned && targetUid !== botUser.uid) {
      const chat = getOrCreatePrivateChat(botUser.uid, targetUid);
      return { kind: "private", chat, recipientUid: targetUid };
    }
    const group = Object.values(db.groups).find((g) => g.userId === raw);
    if (group) return { kind: "group", groupId: group.groupId };
    const channel = Object.values(db.channels).find((c) => c.userId === raw);
    if (channel) return { kind: "channel", channelId: channel.channelId };
  }
  return { kind: "error", status: 400, description: "Bad Request: chat not found" };
}
function serializeBotMessageResponse(msg, chatId) {
  return {
    message_id: msg.messageId,
    chat: { id: chatId },
    date: Math.floor(msg.createdAt / 1e3),
    ...msg.type === "image" ? { caption: msg.text || "", photo: msg.imageURLs || [msg.imageURL] } : { text: msg.text },
    ...msg.replyMarkup ? { reply_markup: msg.replyMarkup } : {}
  };
}
var pendingCallbacks = /* @__PURE__ */ new Map();
function registerCallbackOrigin(callbackId, userUid, botUid) {
  pendingCallbacks.set(callbackId, { userUid, botUid, createdAt: Date.now() });
  if (pendingCallbacks.size > 500) {
    const cutoff = Date.now() - 5 * 60 * 1e3;
    for (const [k, v] of pendingCallbacks.entries()) {
      if (v.createdAt < cutoff) pendingCallbacks.delete(k);
    }
  }
}
function createBotApiMiddleware(callbacks) {
  return async (req, res, next) => {
    const match = BOT_ROUTE_RE.exec(req.path);
    if (!match) {
      next();
      return;
    }
    const token = match[1];
    const method = match[2];
    const auth = authenticateBotToken(token);
    if (!auth) {
      res.status(401).json({ ok: false, error_code: 401, description: "Unauthorized: invalid or revoked bot token" });
      return;
    }
    const { botMeta, botUser } = auth;
    if (!checkRateLimit(`botapi:${botMeta.botUid}`, 120, 60 * 1e3)) {
      res.status(429).json({ ok: false, error_code: 429, description: "Too Many Requests: rate limit exceeded" });
      return;
    }
    const handleMethod = async () => {
      const params = {
        ...req.query,
        ...req.body && typeof req.body === "object" ? req.body : {}
      };
      const ok = (result) => res.json({ ok: true, result });
      const fail = (status, description) => res.status(status).json({ ok: false, error_code: status, description });
      try {
        switch (method) {
          case "getMe": {
            ok({
              id: botMeta.botId,
              uid: botMeta.botUid,
              is_bot: true,
              first_name: botUser.displayName,
              username: botUser.username,
              about: botMeta.about,
              description: botMeta.description,
              supports_inline_queries: false
            });
            return;
          }
          case "getChat": {
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === "error") return fail(target.status, target.description);
            if (target.kind === "private") {
              const other = db.users[target.recipientUid];
              const showPhonePublicly = other?.privacyPrefs?.showPhoneNumber !== false && Boolean(other?.phoneNumber);
              ok({
                id: target.chat.chatId,
                type: "private",
                username: other?.username || "",
                first_name: other?.displayName || "",
                user_id: other?.userId || "",
                is_verified: Boolean(other?.isVerified),
                is_official: Boolean(other?.isOfficial),
                photo_url: other?.photoURL || "",
                phone_number: showPhonePublicly ? `${other?.phoneCountryCode || ""}${other?.phoneNumber || ""}` : ""
              });
              return;
            }
            if (target.kind === "group") {
              const group = db.groups[target.groupId];
              ok({ id: group.groupId, type: "group", title: group.name, username: group.username });
              return;
            }
            const channel = db.channels[target.channelId];
            ok({ id: channel.channelId, type: "channel", title: channel.name, username: channel.username });
            return;
          }
          case "sendMessage": {
            const text = String(params.text || "").trim();
            if (!text || text.length > 4e3) {
              return fail(400, "Bad Request: message text must be 1\u20134000 characters");
            }
            let replyMarkup = null;
            if (params.reply_markup) {
              const rawMarkup = typeof params.reply_markup === "string" ? JSON.parse(params.reply_markup) : params.reply_markup;
              replyMarkup = sanitizeReplyMarkup(rawMarkup);
            }
            const replyToId = params.reply_to_message_id ? String(params.reply_to_message_id) : null;
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === "error") return fail(target.status, target.description);
            if (target.kind === "private") {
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
            if (target.kind === "group") {
              const group = db.groups[target.groupId];
              if (!group || group.isBanned) return fail(403, "Forbidden: group is unavailable or banned");
              const members = db.groupMembers[target.groupId] || [];
              const botMember = members.find((m) => m.uid === botUser.uid);
              if (!botMember) return fail(403, "Forbidden: bot is not a member of this group");
              if (botMember.role === "member" && (!group.allowMemberMessages || !botMember.canSendMessages)) {
                return fail(403, "Forbidden: bot does not have permission to send messages in this group");
              }
              const now = Date.now();
              const msg = {
                messageId: generateId("gmsg"),
                groupId: target.groupId,
                senderId: botUser.uid,
                type: "text",
                text,
                imageURL: "",
                imageURLs: [],
                replyTo: null,
                reactions: {},
                ...replyMarkup && "inline_keyboard" in replyMarkup ? { replyMarkup } : {},
                createdAt: now,
                editedAt: null,
                deletedAt: null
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
                "group:message",
                { groupId: target.groupId, message: hydrated, group }
              );
              ok(serializeBotMessageResponse(msg, target.groupId));
              return;
            }
            if (target.kind === "channel") {
              const channel = db.channels[target.channelId];
              if (!channel || channel.isBanned) return fail(403, "Forbidden: channel is unavailable or banned");
              if (channel.ownerId !== botUser.uid && !channel.admins.includes(botUser.uid)) {
                return fail(403, "Forbidden: bot is not an admin of this channel");
              }
              const now = Date.now();
              const post = {
                postId: generateId("post"),
                channelId: channel.channelId,
                authorId: botUser.uid,
                type: "text",
                text,
                imageURL: "",
                imageURLs: [],
                reactions: {},
                views: 1,
                viewedBy: [],
                createdAt: now,
                editedAt: null,
                deletedAt: null
              };
              if (!db.channelPosts[channel.channelId]) db.channelPosts[channel.channelId] = [];
              db.channelPosts[channel.channelId].push(post);
              channel.lastPostText = text.slice(0, 100);
              channel.lastPostAt = now;
              channel.updatedAt = now;
              await persistDb();
              const subs = db.channelSubscribers[channel.channelId] || [];
              callbacks.emitToUsers(subs, "channel:post", {
                channelId: channel.channelId,
                post: { ...post, author: toPublicUser(botUser) },
                channel
              });
              ok({ message_id: post.postId, chat: { id: channel.channelId }, date: Math.floor(now / 1e3), text });
              return;
            }
            return;
          }
          case "sendPhoto": {
            const caption = String(params.caption || params.text || "").trim().slice(0, 1e3);
            let replyMarkup = null;
            if (params.reply_markup) {
              const rawMarkup = typeof params.reply_markup === "string" ? JSON.parse(params.reply_markup) : params.reply_markup;
              replyMarkup = sanitizeReplyMarkup(rawMarkup);
            }
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === "error") return fail(target.status, target.description);
            let uploadedUrl = "";
            if (req.file?.buffer) {
              const up = await uploadBufferToImgbbOrFallback(
                req.file.buffer,
                req.file.mimetype || "image/jpeg",
                botUser.uid,
                target.kind === "group" ? "group_chat" : target.kind === "channel" ? "channel_post" : "chat",
                req.file.originalname || "bot_photo.jpg"
              );
              uploadedUrl = up.url;
            } else if (typeof params.photo === "string" && params.photo.trim()) {
              const rawPhoto = params.photo.trim();
              if (rawPhoto.startsWith("data:image/")) {
                const dm = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(rawPhoto);
                if (!dm) return fail(400, "Bad Request: invalid base64 image data URL");
                const buf = Buffer.from(dm[2], "base64");
                if (buf.length > MAX_BOT_PHOTO_BYTES) return fail(400, "Bad Request: image exceeds 5MB limit");
                const up = await uploadBufferToImgbbOrFallback(buf, dm[1], botUser.uid);
                uploadedUrl = up.url;
              } else if (rawPhoto.startsWith("/api/uploads/")) {
                uploadedUrl = rawPhoto;
              } else {
                const safeUrl = await validateSafeExternalUrl(rawPhoto, { allowHttp: true });
                if (!safeUrl.ok) return fail(400, `Bad Request: invalid photo URL (${safeUrl.error})`);
                const fetchRes = await fetch(safeUrl.url.toString(), { signal: AbortSignal.timeout(1e4) });
                if (!fetchRes.ok) return fail(400, "Bad Request: could not download photo from URL");
                const contentType = (fetchRes.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
                if (!ALLOWED_IMAGE_MIMES.has(contentType)) {
                  return fail(400, "Bad Request: URL did not return a supported image");
                }
                const arrBuf = await fetchRes.arrayBuffer();
                if (arrBuf.byteLength > MAX_BOT_PHOTO_BYTES) return fail(400, "Bad Request: photo exceeds 5MB limit");
                const up = await uploadBufferToImgbbOrFallback(Buffer.from(arrBuf), contentType, botUser.uid);
                uploadedUrl = up.url;
              }
            } else {
              return fail(400, "Bad Request: photo is required (file upload, base64 data URL, or public image URL)");
            }
            if (target.kind === "private") {
              const msg = sendBotPrivateMessage(
                botUser,
                target.recipientUid,
                {
                  text: caption,
                  imageURL: uploadedUrl,
                  imageURLs: [uploadedUrl],
                  replyMarkup,
                  replyToId: params.reply_to_message_id ? String(params.reply_to_message_id) : null
                },
                callbacks
              );
              await persistDb();
              ok(serializeBotMessageResponse(msg, target.chat.chatId));
              return;
            }
            if (target.kind === "group") {
              const group = db.groups[target.groupId];
              if (!group || group.isBanned) return fail(403, "Forbidden: group is unavailable or banned");
              const members = db.groupMembers[target.groupId] || [];
              const botMember = members.find((m) => m.uid === botUser.uid);
              if (!botMember) return fail(403, "Forbidden: bot is not a member of this group");
              const now = Date.now();
              const msg = {
                messageId: generateId("gmsg"),
                groupId: target.groupId,
                senderId: botUser.uid,
                type: "image",
                text: caption,
                imageURL: uploadedUrl,
                imageURLs: [uploadedUrl],
                replyTo: null,
                reactions: {},
                ...replyMarkup && "inline_keyboard" in replyMarkup ? { replyMarkup } : {},
                createdAt: now,
                editedAt: null,
                deletedAt: null
              };
              if (!db.groupMessages[target.groupId]) db.groupMessages[target.groupId] = [];
              db.groupMessages[target.groupId].push(msg);
              group.lastMessage = `${botUser.displayName}: ${caption ? `Photo: ${caption}` : "Photo"}`;
              group.lastMessageAt = now;
              group.updatedAt = now;
              await persistDb();
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                "group:message",
                { groupId: target.groupId, message: { ...msg, sender: toPublicUser(botUser) }, group }
              );
              ok(serializeBotMessageResponse(msg, target.groupId));
              return;
            }
            if (target.kind === "channel") {
              const channel = db.channels[target.channelId];
              if (!channel || channel.isBanned) return fail(403, "Forbidden: channel is unavailable or banned");
              if (channel.ownerId !== botUser.uid && !channel.admins.includes(botUser.uid)) {
                return fail(403, "Forbidden: bot is not an admin of this channel");
              }
              const now = Date.now();
              const post = {
                postId: generateId("post"),
                channelId: channel.channelId,
                authorId: botUser.uid,
                type: "image",
                text: caption,
                imageURL: uploadedUrl,
                imageURLs: [uploadedUrl],
                reactions: {},
                views: 1,
                viewedBy: [],
                createdAt: now,
                editedAt: null,
                deletedAt: null
              };
              if (!db.channelPosts[channel.channelId]) db.channelPosts[channel.channelId] = [];
              db.channelPosts[channel.channelId].push(post);
              channel.lastPostText = caption || "Photo";
              channel.lastPostAt = now;
              channel.updatedAt = now;
              await persistDb();
              const subs = db.channelSubscribers[channel.channelId] || [];
              callbacks.emitToUsers(subs, "channel:post", {
                channelId: channel.channelId,
                post: { ...post, author: toPublicUser(botUser) },
                channel
              });
              ok({ message_id: post.postId, chat: { id: channel.channelId }, date: Math.floor(now / 1e3), caption, photo: [uploadedUrl] });
              return;
            }
            return;
          }
          case "editMessageText": {
            const messageId = String(params.message_id || "").trim();
            const text = String(params.text || "").trim();
            if (!messageId || !text || text.length > 4e3) {
              return fail(400, "Bad Request: message_id and text (1\u20134000 chars) are required");
            }
            let replyMarkup = void 0;
            if (params.reply_markup !== void 0) {
              const rawMarkup = typeof params.reply_markup === "string" ? JSON.parse(params.reply_markup) : params.reply_markup;
              replyMarkup = sanitizeReplyMarkup(rawMarkup);
            }
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === "error") return fail(target.status, target.description);
            if (target.kind === "private") {
              const existing = (db.messages[target.chat.chatId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, "Bad Request: message not found");
              if (existing.senderId !== botUser.uid) return fail(403, "Forbidden: bot can only edit its own messages");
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
            if (target.kind === "group") {
              const existing = (db.groupMessages[target.groupId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, "Bad Request: message not found");
              if (existing.senderId !== botUser.uid) return fail(403, "Forbidden: bot can only edit its own messages");
              existing.text = text;
              existing.editedAt = Date.now();
              if (replyMarkup !== void 0) {
                if (replyMarkup && "inline_keyboard" in replyMarkup) existing.replyMarkup = replyMarkup;
                else delete existing.replyMarkup;
              }
              await persistDb();
              const members = db.groupMembers[target.groupId] || [];
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                "group:message:update",
                { groupId: target.groupId, message: { ...existing, sender: toPublicUser(botUser) } }
              );
              ok(serializeBotMessageResponse(existing, target.groupId));
              return;
            }
            return fail(400, "Bad Request: editing channel posts via editMessageText is not supported");
          }
          case "editMessageReplyMarkup": {
            const messageId = String(params.message_id || "").trim();
            if (!messageId) return fail(400, "Bad Request: message_id is required");
            const rawMarkup = params.reply_markup ? typeof params.reply_markup === "string" ? JSON.parse(params.reply_markup) : params.reply_markup : null;
            const replyMarkup = sanitizeReplyMarkup(rawMarkup);
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === "error") return fail(target.status, target.description);
            if (target.kind === "private") {
              const existing = (db.messages[target.chat.chatId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, "Bad Request: message not found");
              if (existing.senderId !== botUser.uid) return fail(403, "Forbidden: bot can only edit its own messages");
              if (replyMarkup && "inline_keyboard" in replyMarkup) existing.replyMarkup = replyMarkup;
              else delete existing.replyMarkup;
              existing.editedAt = Date.now();
              await persistDb();
              callbacks.emitToUser(target.recipientUid, "chat:message:update", {
                chatId: target.chat.chatId,
                message: existing
              });
              ok(serializeBotMessageResponse(existing, target.chat.chatId));
              return;
            }
            if (target.kind === "group") {
              const existing = (db.groupMessages[target.groupId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
              if (!existing) return fail(404, "Bad Request: message not found");
              if (existing.senderId !== botUser.uid) return fail(403, "Forbidden: bot can only edit its own messages");
              if (replyMarkup && "inline_keyboard" in replyMarkup) existing.replyMarkup = replyMarkup;
              else delete existing.replyMarkup;
              existing.editedAt = Date.now();
              await persistDb();
              const members = db.groupMembers[target.groupId] || [];
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                "group:message:update",
                { groupId: target.groupId, message: { ...existing, sender: toPublicUser(botUser) } }
              );
              ok(serializeBotMessageResponse(existing, target.groupId));
              return;
            }
            return fail(400, "Bad Request: unsupported chat type");
          }
          case "deleteMessage": {
            const messageId = String(params.message_id || "").trim();
            if (!messageId) return fail(400, "Bad Request: message_id is required");
            const target = resolveChatTarget(botUser, params.chat_id);
            if (target.kind === "error") return fail(target.status, target.description);
            if (target.kind === "private") {
              const list = db.messages[target.chat.chatId] || [];
              const idx = list.findIndex((m) => m.messageId === messageId);
              if (idx === -1) return fail(404, "Bad Request: message not found");
              const existing = list[idx];
              if (existing.senderId !== botUser.uid) return fail(403, "Forbidden: bot can only delete its own messages");
              list.splice(idx, 1);
              await persistDb();
              callbacks.emitToUser(target.recipientUid, "chat:message:deleted", {
                chatId: target.chat.chatId,
                messageIds: [messageId],
                scope: "both"
              });
              ok(true);
              return;
            }
            if (target.kind === "group") {
              const list = db.groupMessages[target.groupId] || [];
              const idx = list.findIndex((m) => m.messageId === messageId);
              if (idx === -1) return fail(404, "Bad Request: message not found");
              const existing = list[idx];
              if (existing.senderId !== botUser.uid) return fail(403, "Forbidden: bot can only delete its own messages");
              list.splice(idx, 1);
              await persistDb();
              const members = db.groupMembers[target.groupId] || [];
              callbacks.emitToUsers(
                members.map((m) => m.uid),
                "group:message:deleted",
                { groupId: target.groupId, messageIds: [messageId] }
              );
              ok(true);
              return;
            }
            return fail(400, "Bad Request: unsupported chat type");
          }
          case "answerCallbackQuery": {
            const callbackQueryId = String(params.callback_query_id || "").trim();
            if (!callbackQueryId) return fail(400, "Bad Request: callback_query_id is required");
            const origin = pendingCallbacks.get(callbackQueryId);
            if (origin && origin.botUid === botMeta.botUid) {
              callbacks.emitToUser(origin.userUid, "bot:callback_answer", {
                callback_query_id: callbackQueryId,
                text: String(params.text || "").slice(0, 200),
                show_alert: Boolean(params.show_alert)
              });
              pendingCallbacks.delete(callbackQueryId);
            }
            ok(true);
            return;
          }
          case "getUpdates": {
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
              const deadline = Date.now() + timeoutSec * 1e3;
              while (result.length === 0) {
                const remaining = deadline - Date.now();
                if (remaining <= 0) break;
                await waitForBotUpdate(botUid, Math.min(1e3, remaining));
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
          case "setWebhook": {
            const rawUrl = String(params.url || "").trim();
            if (!rawUrl) {
              botMeta.webhookUrl = "";
              botMeta.webhookSecret = "";
              if (params.drop_pending_updates) botMeta.updates = [];
              botMeta.updatedAt = Date.now();
              await persistDb();
              ok(true);
              return;
            }
            const safe = await validateSafeExternalUrl(rawUrl, { allowHttp: true });
            if (!safe.ok) return fail(400, `Bad Request: invalid webhook URL (${safe.error})`);
            botMeta.webhookUrl = safe.url.toString();
            botMeta.webhookSecret = params.secret_token ? String(params.secret_token).slice(0, 128) : "";
            if (params.drop_pending_updates) botMeta.updates = [];
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }
          case "deleteWebhook": {
            botMeta.webhookUrl = "";
            botMeta.webhookSecret = "";
            if (params.drop_pending_updates) botMeta.updates = [];
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }
          case "getWebhookInfo": {
            ok({
              url: botMeta.webhookUrl || "",
              has_secret_token: Boolean(botMeta.webhookSecret),
              pending_update_count: Array.isArray(botMeta.updates) ? botMeta.updates.length : 0
            });
            return;
          }
          case "setMyCommands": {
            const rawCmds = typeof params.commands === "string" ? JSON.parse(params.commands) : params.commands;
            const parsed = sanitizeCommandArray(rawCmds);
            if (!parsed.ok) return fail(400, parsed.error);
            botMeta.commands = parsed.commands;
            botMeta.updatedAt = Date.now();
            botUser.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }
          case "getMyCommands": {
            ok(botMeta.commands || []);
            return;
          }
          case "deleteMyCommands": {
            botMeta.commands = [];
            botMeta.updatedAt = Date.now();
            botUser.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }
          case "setMyName": {
            const name = String(params.name || "").trim();
            if (!name || name.length > 48) return fail(400, "Bad Request: name must be 1\u201348 characters");
            botUser.displayName = name;
            botUser.updatedAt = Date.now();
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }
          case "getMyName": {
            ok({ name: botUser.displayName });
            return;
          }
          case "setMyDescription": {
            botMeta.description = String(params.description || "").trim().slice(0, 512);
            botMeta.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }
          case "getMyDescription": {
            ok({ description: botMeta.description || "" });
            return;
          }
          case "setMyShortDescription": {
            const shortDesc = String(params.short_description || "").trim().slice(0, 140);
            botMeta.about = shortDesc;
            botUser.bio = shortDesc;
            botMeta.updatedAt = Date.now();
            botUser.updatedAt = Date.now();
            await persistDb();
            ok(true);
            return;
          }
          case "getMyShortDescription": {
            ok({ short_description: botMeta.about || "" });
            return;
          }
          default:
            fail(404, `Not Found: unknown method '${method}'`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unexpected Bot API error";
        fail(400, msg);
      }
    };
    if (method === "sendPhoto" && (req.headers["content-type"] || "").includes("multipart/form-data")) {
      botPhotoUpload.single("photo")(req, res, (err) => {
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
function getPublicBotApiSpec(origin) {
  return {
    name: "ChatBoat Bot API",
    version: "1.0.0",
    botMother: "@botmother",
    baseUrl: `${origin}/bot<TOKEN>/<METHOD>`,
    tokenFormat: "[bot_id]:[26_chars_A-Za-z0-9]",
    deepLinkFormat: `${origin}/b/<bot_username>?start=<payload>`,
    methods: [
      "getMe",
      "getChat",
      "sendMessage",
      "sendPhoto",
      "editMessageText",
      "editMessageReplyMarkup",
      "deleteMessage",
      "answerCallbackQuery",
      "getUpdates",
      "setWebhook",
      "deleteWebhook",
      "getWebhookInfo",
      "setMyCommands",
      "getMyCommands",
      "deleteMyCommands",
      "setMyName",
      "getMyName",
      "setMyDescription",
      "getMyDescription",
      "setMyShortDescription",
      "getMyShortDescription"
    ],
    botMotherCommands: BOTMOTHER_COMMANDS
  };
}

// server/messaging.ts
function isTrustedHostedImageUrl(url) {
  if (!url) return true;
  return Object.values(db.imageMetadata).some((meta) => meta.url === url);
}
function canUserMessageRecipient(senderUid, recipientUid) {
  const recipient = db.users[recipientUid];
  if (!recipient) return { allowed: true };
  const isRecipientOwner = recipient.isOwner || recipient.emailLowercase === OWNER_EMAIL;
  if (!isRecipientOwner) return { allowed: true };
  const sender = db.users[senderUid];
  if (!sender) return { allowed: false, error: "Sender account not found." };
  if (sender.isOwner || senderUid === recipientUid) return { allowed: true };
  const setting = db.ownerMessageSetting || "everyone";
  if (setting === "verified_only") {
    if (sender.isVerified || sender.isOfficial) return { allowed: true };
    return { allowed: false, error: "The owner only accepts messages from verified users." };
  }
  if (setting === "selected_only") {
    const allowedList = db.ownerAllowedUsernames || [];
    if (allowedList.includes(sender.usernameLowercase)) return { allowed: true };
    return { allowed: false, error: "The owner only accepts messages from selected usernames." };
  }
  return { allowed: true };
}
async function sendPrivateMessageCore(senderUser, params, callbacks) {
  const uid = senderUser.uid;
  const chatId = String(params.chatId || "");
  const chat = db.chats[chatId];
  if (!chat || !chat.participants.includes(uid)) {
    return { ok: false, status: 403, error: "You are not a participant in this conversation." };
  }
  const otherUid = chat.participants.find((p) => p !== uid);
  const otherUser = db.users[otherUid];
  if (!otherUser) {
    return { ok: false, status: 403, error: "Cannot send messages to a deleted account." };
  }
  if (otherUser.isBanned) {
    return { ok: false, status: 403, error: "Recipient account is unavailable." };
  }
  if (otherUser.isNonRepliable || otherUid === CB_NOTIFICATIONS_BOT_UID) {
    return { ok: false, status: 403, error: "CB Notifications is a non-repliable bot. Replies are disabled." };
  }
  if (isUserBlockedEitherWay(uid, otherUid)) {
    return { ok: false, status: 403, error: "Messaging is disabled because one participant blocked the other." };
  }
  const permission = canUserMessageRecipient(uid, otherUid);
  if (!permission.allowed) {
    return { ok: false, status: 403, error: permission.error || "You are not permitted to message the owner." };
  }
  const type = params.type === "image" ? "image" : "text";
  const text = String(params.text || "").trim();
  const singleImageUrl = String(params.imageURL || "").trim();
  const normalizedImages = type === "image" ? Array.isArray(params.imageURLs) && params.imageURLs.length > 0 ? params.imageURLs.map((u) => String(u || "").trim()).filter(Boolean) : singleImageUrl ? [singleImageUrl] : [] : [];
  const replyToId = params.replyToId ? String(params.replyToId) : null;
  const forwardedFrom = params.forwardedFrom || null;
  if (type === "text" && (!text || text.length > 4e3)) {
    return { ok: false, status: 400, error: "Message text must be between 1 and 4000 characters." };
  }
  if (type === "image") {
    if (normalizedImages.length === 0 || normalizedImages.length > 10 || !normalizedImages.every(isTrustedHostedImageUrl)) {
      return { ok: false, status: 400, error: "Images must be uploaded through ChatBoat hosting (max 10 photos)." };
    }
    if (text.length > 1e3) {
      return { ok: false, status: 400, error: "Image caption cannot exceed 1000 characters." };
    }
  }
  let replySnapshot = null;
  if (replyToId) {
    const targetMsg = (db.messages[chatId] || []).find((m) => m.messageId === replyToId && !m.deletedAt);
    if (targetMsg) {
      const sender = db.users[targetMsg.senderId];
      const photoCount = targetMsg.imageURLs?.length || (targetMsg.imageURL ? 1 : 0);
      replySnapshot = {
        messageId: targetMsg.messageId,
        senderId: targetMsg.senderId,
        senderName: sender?.displayName || "User",
        type: targetMsg.type,
        text: targetMsg.type === "image" && !targetMsg.text ? photoCount > 1 ? `${photoCount} Photos` : "Photo" : targetMsg.text.slice(0, 140)
      };
    }
  }
  const now = Date.now();
  const msg = {
    messageId: generateId("msg"),
    chatId,
    senderId: uid,
    type,
    text,
    imageURL: type === "image" ? normalizedImages[0] : "",
    imageURLs: type === "image" ? normalizedImages : [],
    replyTo: replySnapshot,
    forwardedFrom: forwardedFrom && typeof forwardedFrom.name === "string" ? { name: String(forwardedFrom.name).slice(0, 64), username: forwardedFrom.username } : null,
    reactions: {},
    readBy: [uid],
    createdAt: now,
    editedAt: null,
    deletedAt: null,
    deletedFor: []
  };
  if (!db.messages[chatId]) db.messages[chatId] = [];
  db.messages[chatId].push(msg);
  const photoLabel = normalizedImages.length > 1 ? `${normalizedImages.length} Photos` : "Photo";
  chat.lastMessage = type === "image" ? text ? `${photoLabel}: ${text}` : photoLabel : text.slice(0, 120);
  chat.lastMessageType = type;
  chat.lastMessageSenderId = uid;
  chat.lastMessageAt = now;
  chat.unreadCounts[otherUid] = (chat.unreadCounts[otherUid] || 0) + 1;
  delete chat.deletedFor[uid];
  delete chat.deletedFor[otherUid];
  if (!chat.mutedBy[otherUid]) {
    const notif = addNotification({
      recipientId: otherUid,
      type: "private_message",
      title: senderUser.displayName,
      body: chat.lastMessage,
      senderId: uid,
      referenceId: chatId,
      referenceType: "chat"
    });
    if (notif) callbacks.emitToUser(otherUid, "notification:new", notif);
  }
  await persistDb();
  callbacks.emitToUsers(chat.participants, "chat:message", { chatId, message: msg, chat });
  if (otherUid === CB_BOTMOTHER_UID) {
    void handleBotMotherMessage(senderUser, msg, callbacks);
  } else if (otherUser.isBot && !otherUser.isNonRepliable) {
    enqueueBotUpdate(
      otherUid,
      buildBotMessageUpdate({
        message: msg,
        sender: senderUser,
        chatType: "private",
        chatId
      })
    );
    void persistDb();
  }
  return { ok: true, message: msg, chat };
}
async function sendGroupMessageCore(senderUser, params, callbacks) {
  const uid = senderUser.uid;
  const groupId = String(params.groupId || "");
  const group = db.groups[groupId];
  if (!group || group.isBanned) {
    return { ok: false, status: 403, error: "This group is unavailable for messaging." };
  }
  const members = db.groupMembers[groupId] || [];
  const me = members.find((m) => m.uid === uid);
  if (!me) {
    return { ok: false, status: 403, error: "You must be a member to send messages." };
  }
  if (me.role === "member" && (!group.allowMemberMessages || !me.canSendMessages)) {
    return { ok: false, status: 403, error: "Only administrators or permitted members can send messages in this group." };
  }
  const type = params.type === "image" ? "image" : "text";
  const text = String(params.text || "").trim();
  const singleImageUrl = String(params.imageURL || "").trim();
  const normalizedImages = type === "image" ? Array.isArray(params.imageURLs) && params.imageURLs.length > 0 ? params.imageURLs.map((u) => String(u || "").trim()).filter(Boolean) : singleImageUrl ? [singleImageUrl] : [] : [];
  const replyToId = params.replyToId ? String(params.replyToId) : null;
  if (type === "text" && (!text || text.length > 4e3)) {
    return { ok: false, status: 400, error: "Message text must be 1\u20134000 characters." };
  }
  if (type === "image" && (normalizedImages.length === 0 || normalizedImages.length > 10 || !normalizedImages.every(isTrustedHostedImageUrl))) {
    return { ok: false, status: 400, error: "Images must be uploaded through ChatBoat hosting (max 10 photos)." };
  }
  let replySnapshot = null;
  if (replyToId) {
    const targetMsg = (db.groupMessages[groupId] || []).find((m) => m.messageId === replyToId && !m.deletedAt);
    if (targetMsg) {
      const sender = db.users[targetMsg.senderId];
      const photoCount = targetMsg.imageURLs?.length || (targetMsg.imageURL ? 1 : 0);
      replySnapshot = {
        messageId: targetMsg.messageId,
        senderId: targetMsg.senderId,
        senderName: sender?.displayName || "Member",
        type: targetMsg.type === "image" ? "image" : "text",
        text: targetMsg.type === "image" && !targetMsg.text ? photoCount > 1 ? `${photoCount} Photos` : "Photo" : targetMsg.text.slice(0, 140)
      };
    }
  }
  const forwardedFrom = params.forwardedFrom && params.forwardedFrom.name ? {
    name: String(params.forwardedFrom.name).slice(0, 80),
    ...params.forwardedFrom.username ? { username: String(params.forwardedFrom.username).slice(0, 40) } : {}
  } : null;
  const now = Date.now();
  const msg = {
    messageId: generateId("gmsg"),
    groupId,
    senderId: uid,
    type,
    text,
    imageURL: type === "image" ? normalizedImages[0] : "",
    imageURLs: type === "image" ? normalizedImages : [],
    replyTo: replySnapshot,
    forwardedFrom,
    reactions: {},
    createdAt: now,
    editedAt: null,
    deletedAt: null
  };
  if (!db.groupMessages[groupId]) db.groupMessages[groupId] = [];
  db.groupMessages[groupId].push(msg);
  const photoLabel = normalizedImages.length > 1 ? `${normalizedImages.length} Photos` : "Photo";
  group.lastMessage = `${senderUser.displayName}: ${type === "image" ? photoLabel : text.slice(0, 80)}`;
  group.lastMessageAt = now;
  group.updatedAt = now;
  const hydrated = { ...msg, sender: toPublicUser(senderUser, uid) };
  const memberUids = members.map((m) => m.uid);
  for (const m of members) {
    if (m.uid !== uid && !m.muted) {
      const notif = addNotification({
        recipientId: m.uid,
        type: "group_message",
        title: group.name,
        body: `${senderUser.displayName}: ${type === "image" ? normalizedImages.length > 1 ? `Sent ${normalizedImages.length} photos` : "Sent a photo" : text.slice(0, 90)}`,
        senderId: uid,
        referenceId: groupId,
        referenceType: "group"
      });
      if (notif) callbacks.emitToUser(m.uid, "notification:new", notif);
    }
  }
  await persistDb();
  callbacks.emitToUsers(memberUids, "group:message", { groupId, message: hydrated, group });
  let dispatchedBotUpdate = false;
  for (const m of members) {
    if (m.uid === uid) continue;
    const mUser = db.users[m.uid];
    if (mUser?.isBot && !mUser.isBanned && shouldBotReceiveGroupMessage(m.uid, text)) {
      enqueueBotUpdate(
        m.uid,
        buildBotMessageUpdate({
          message: msg,
          sender: senderUser,
          chatType: "group",
          chatId: groupId,
          chatTitle: group.name,
          chatUsername: group.username
        })
      );
      dispatchedBotUpdate = true;
    }
  }
  if (dispatchedBotUpdate) {
    void persistDb();
  }
  return { ok: true, message: hydrated, group };
}

// server/ws.ts
var clientsByUid = /* @__PURE__ */ new Map();
var SESSION_SECRET = process.env.SESSION_SECRET || "chatboat-dev-session-secret-change-in-prod";
function signSessionId(sessionId) {
  const sig = crypto2.createHmac("sha256", SESSION_SECRET).update(sessionId).digest("hex");
  return `${sessionId}.${sig}`;
}
function verifySignedSessionCookie(cookieValue) {
  if (!cookieValue) return null;
  const idx = cookieValue.lastIndexOf(".");
  if (idx <= 0) return null;
  const sessionId = cookieValue.slice(0, idx);
  const sig = cookieValue.slice(idx + 1);
  const expected = crypto2.createHmac("sha256", SESSION_SECRET).update(sessionId).digest("hex");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto2.timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}
function parseCookieHeader(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = decodeURIComponent(part.slice(eq + 1).trim());
      out[k] = v;
    }
  }
  return out;
}
function emitToUser(uid, event, payload) {
  const set = clientsByUid.get(uid);
  if (!set || set.size === 0) return;
  const data = JSON.stringify({ event, payload });
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(data);
    }
  }
}
function emitToUsers(uids, event, payload) {
  const unique = new Set(uids);
  for (const uid of unique) {
    emitToUser(uid, event, payload);
  }
}
function disconnectUserSockets(uid, reason = "ACCOUNT_BANNED") {
  const set = clientsByUid.get(uid);
  if (!set) return;
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ event: "account:banned", payload: { reason } }));
      client.ws.close(4003, reason);
    }
  }
  clientsByUid.delete(uid);
}
function setupWebSocketServer(server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (ws, req) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    let queryToken;
    if (req.url) {
      try {
        const parsedUrl = new URL(req.url, "http://localhost");
        queryToken = parsedUrl.searchParams.get("token") || void 0;
      } catch {
      }
    }
    const sessionId = verifySignedSessionCookie(cookies.cb_session || queryToken);
    if (!sessionId) {
      ws.close(4001, "Unauthorized");
      return;
    }
    const session = db.sessions[sessionId];
    if (!session) {
      ws.close(4001, "Session expired");
      return;
    }
    const user = db.users[session.uid];
    if (!user || user.isBanned) {
      ws.close(4003, "Forbidden");
      return;
    }
    const client = { ws, uid: user.uid, sessionId };
    if (!clientsByUid.has(user.uid)) {
      clientsByUid.set(user.uid, /* @__PURE__ */ new Set());
    }
    clientsByUid.get(user.uid).add(client);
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
    broadcastPresence(user.uid, true, user.lastSeen);
    ws.on("message", async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.event === "typing" && msg.payload) {
          const { targetType, targetId, isTyping } = msg.payload;
          if (!targetId) return;
          if (targetType === "chat") {
            const chat = db.chats[targetId];
            if (chat && chat.participants.includes(user.uid)) {
              const others = chat.participants.filter((p) => p !== user.uid);
              emitToUsers(others, "typing", {
                targetType: "chat",
                targetId,
                uid: user.uid,
                displayName: user.displayName,
                isTyping: Boolean(isTyping)
              });
            }
          } else if (targetType === "group") {
            const members = db.groupMembers[targetId] || [];
            if (members.some((m) => m.uid === user.uid)) {
              const others = members.filter((m) => m.uid !== user.uid).map((m) => m.uid);
              emitToUsers(others, "typing", {
                targetType: "group",
                targetId,
                uid: user.uid,
                displayName: user.displayName,
                isTyping: Boolean(isTyping)
              });
            }
          }
        } else if (msg.event === "chat:send" && msg.payload) {
          const requestId = String(msg.payload.requestId || "");
          await ensureRtdbReady();
          await syncLatestFromRtdbIfStale(0);
          const currentUser = db.users[user.uid];
          const result = currentUser && !currentUser.isBanned ? await sendPrivateMessageCore(
            currentUser,
            {
              chatId: String(msg.payload.chatId || ""),
              type: msg.payload.type ? String(msg.payload.type) : "text",
              text: msg.payload.text ? String(msg.payload.text) : "",
              imageURL: msg.payload.imageURL ? String(msg.payload.imageURL) : "",
              imageURLs: Array.isArray(msg.payload.imageURLs) ? msg.payload.imageURLs.map(String) : void 0,
              replyToId: msg.payload.replyToId ? String(msg.payload.replyToId) : null,
              forwardedFrom: msg.payload.forwardedFrom && typeof msg.payload.forwardedFrom === "object" ? msg.payload.forwardedFrom : null
            },
            { emitToUser, emitToUsers }
          ) : { ok: false, status: 403, error: "Account is suspended or unavailable." };
          if (ws.readyState === WebSocket.OPEN && requestId) {
            ws.send(JSON.stringify({ event: "ws:ack", payload: { requestId, ...result } }));
          }
        } else if (msg.event === "group:send" && msg.payload) {
          const requestId = String(msg.payload.requestId || "");
          await ensureRtdbReady();
          await syncLatestFromRtdbIfStale(0);
          const currentUser = db.users[user.uid];
          const result = currentUser && !currentUser.isBanned ? await sendGroupMessageCore(
            currentUser,
            {
              groupId: String(msg.payload.groupId || ""),
              type: msg.payload.type ? String(msg.payload.type) : "text",
              text: msg.payload.text ? String(msg.payload.text) : "",
              imageURL: msg.payload.imageURL ? String(msg.payload.imageURL) : "",
              imageURLs: Array.isArray(msg.payload.imageURLs) ? msg.payload.imageURLs.map(String) : void 0,
              replyToId: msg.payload.replyToId ? String(msg.payload.replyToId) : null,
              forwardedFrom: msg.payload.forwardedFrom && typeof msg.payload.forwardedFrom === "object" ? msg.payload.forwardedFrom : null
            },
            { emitToUser, emitToUsers }
          ) : { ok: false, status: 403, error: "Account is suspended or unavailable." };
          if (ws.readyState === WebSocket.OPEN && requestId) {
            ws.send(JSON.stringify({ event: "ws:ack", payload: { requestId, ...result } }));
          }
        } else if (msg.event === "presence" && msg.payload) {
          const online = msg.payload.online !== false;
          const currentUser = db.users[user.uid];
          if (currentUser) {
            const now2 = Date.now();
            if (db.sessions[sessionId]) {
              db.sessions[sessionId].isOnline = online;
              if (online) {
                db.sessions[sessionId].lastActiveAt = now2;
              }
            }
            const hasActiveOtherSession = Object.values(db.sessions).some(
              (s) => s.sessionId !== sessionId && s.uid === user.uid && s.isOnline === true && now2 - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
            );
            const nextOnline = online || hasActiveOtherSession;
            const wasOnline = currentUser.isOnline;
            if (online) {
              currentUser.isOnline = true;
              currentUser.lastSeen = now2;
            } else if (!hasActiveOtherSession) {
              currentUser.isOnline = false;
              currentUser.lastSeen = now2;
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
                  (s) => s.sessionId !== sessionId && s.uid === user.uid && s.isOnline === true && ts - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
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
        } else if (msg.event === "ping") {
          const currentUser = db.users[user.uid];
          const now2 = Date.now();
          if (currentUser?.isOnline) {
            currentUser.lastSeen = now2;
            if (db.sessions[sessionId]) {
              db.sessions[sessionId].lastActiveAt = now2;
            }
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: "pong", payload: { ts: now2 } }));
          }
        }
      } catch {
      }
    });
    ws.on("close", () => {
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
            const now2 = Date.now();
            const hasActiveOtherSession = Object.values(db.sessions).some(
              (s) => s.sessionId !== sessionId && s.uid === user.uid && s.isOnline === true && now2 - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
            );
            if (!hasActiveOtherSession) {
              currentUser.isOnline = false;
              currentUser.lastSeen = now2;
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
                  (s) => s.sessionId !== sessionId && s.uid === user.uid && s.isOnline === true && ts - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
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
function broadcastPresence(uid, isOnline, lastSeen) {
  const user = db.users[uid];
  if (!user || !user.privacyPrefs.showOnlineStatus) return;
  const interestedUids = /* @__PURE__ */ new Set();
  for (const chat of Object.values(db.chats)) {
    if (chat.participants.includes(uid)) {
      for (const p of chat.participants) {
        if (p !== uid) interestedUids.add(p);
      }
    }
  }
  emitToUsers(Array.from(interestedUids), "presence:update", {
    uid,
    isOnline,
    lastSeen: user.privacyPrefs.showLastSeen ? lastSeen : 0
  });
}

// server/middleware.ts
var rateBuckets = /* @__PURE__ */ new Map();
function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}
function attachAuth(req, _res, next) {
  const authHeader = String(req.headers.authorization || "");
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : void 0;
  const rawCookie = req.cookies?.cb_session || bearerToken;
  const sessionId = verifySignedSessionCookie(rawCookie);
  if (sessionId && db.sessions[sessionId]) {
    const session = db.sessions[sessionId];
    const user = db.users[session.uid];
    if (user) {
      if (syncOwnerPrivilege(user)) {
        void persistDb();
      }
      session.lastActiveAt = Date.now();
      req.user = user;
      req.sessionId = sessionId;
    }
  }
  next();
}
function requireAuth(allowBanned = false) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required", code: "UNAUTHENTICATED" });
      return;
    }
    if (!allowBanned && req.user.isBanned) {
      res.status(403).json({
        error: "Your ChatBoat account has been suspended by a platform administrator.",
        code: "ACCOUNT_BANNED"
      });
      return;
    }
    next();
  };
}
function requireVerified(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required", code: "UNAUTHENTICATED" });
    return;
  }
  if (req.user.isBanned) {
    res.status(403).json({
      error: "Your ChatBoat account has been suspended by a platform administrator.",
      code: "ACCOUNT_BANNED"
    });
    return;
  }
  next();
}
function requireOwner(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required", code: "UNAUTHENTICATED" });
    return;
  }
  if (req.user.isBanned || !req.user.isOwner) {
    res.status(403).json({
      error: "Owner privileges are required to access this resource.",
      code: "FORBIDDEN_OWNER_ONLY"
    });
    return;
  }
  next();
}

// server/routes.ts
import { Router } from "express";
import path2 from "node:path";
import multer2 from "multer";
var ALLOWED_IMAGE_MIMES2 = /* @__PURE__ */ new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
var ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;
var MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
var upload = multer2({
  storage: multer2.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || "").toLowerCase();
    if (ALLOWED_IMAGE_MIMES2.has(mime) || !mime && ALLOWED_IMAGE_EXT_RE.test(file.originalname || "")) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported image format. Please upload a JPEG, PNG, WebP, or GIF image."));
    }
  }
});
function setSessionCookie(req, res, sessionId) {
  const signed = signSessionId(sessionId);
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  const isHttps = req.secure || proto === "https";
  res.cookie("cb_session", signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    maxAge: 30 * 24 * 60 * 60 * 1e3,
    path: "/"
  });
}
function isTrustedHostedImageUrl2(url) {
  if (!url) return true;
  return Object.values(db.imageMetadata).some((meta) => meta.url === url);
}
function createApiRouter() {
  const router = Router();
  function sendOfficialMessage(recipientUid, title, body) {
    const delivered = deliverOfficialBotMessage(recipientUid, title, body);
    if (delivered) {
      emitToUser(recipientUid, "chat:message", {
        chatId: delivered.chatId,
        message: delivered.message,
        chat: delivered.chat
      });
    }
  }
  function serializeChannelPost(post, viewerUid) {
    const { viewedBy: _viewedBy, ...rest } = post;
    const commentsCount = (db.channelComments?.[post.postId] || []).filter((c) => !c.deletedAt).length;
    return {
      ...rest,
      views: post.views || post.viewedBy?.length || 1,
      commentsCount,
      author: db.users[post.authorId] ? toPublicUser(db.users[post.authorId], viewerUid) : null
    };
  }
  function serializeChannelComment(comment, viewerUid) {
    return {
      ...comment,
      author: db.users[comment.authorId] ? toPublicUser(db.users[comment.authorId], viewerUid) : null
    };
  }
  router.get("/health", (_req, res) => {
    res.json({ ok: true, service: "ChatBoat", serverless: IS_SERVERLESS, timestamp: Date.now() });
  });
  router.get("/stats/public", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const users = Object.values(db.users).filter((u) => !u.isBanned && !u.isBot);
    const groups = Object.values(db.groups).filter((g) => !g.isBanned && !g.isPrivate);
    const channels = Object.values(db.channels).filter((c) => !c.isBanned);
    const msgCount = Object.values(db.messages).reduce((sum, list) => sum + list.length, 0) + Object.values(db.groupMessages).reduce((sum, list) => sum + list.length, 0) + Object.values(db.channelPosts).reduce((sum, list) => sum + list.length, 0);
    res.json({
      usersCount: users.length,
      publicGroupsCount: groups.length,
      channelsCount: channels.length,
      messagesCount: msgCount,
      apkDownloadUrl: db.apkDownloadUrl || "",
      appUpdateVersion: db.appUpdateVersion || "",
      appUpdateSize: db.appUpdateSize || "",
      featuredChannels: channels.sort((a, b) => b.subscriberCount - a.subscriberCount).slice(0, 4)
    });
  });
  router.get("/app/download", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const raw = typeof db.apkDownloadUrl === "string" ? db.apkDownloadUrl.trim() : "";
    if (!raw) {
      res.status(404).json({ error: "App download link is not available yet." });
      return;
    }
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        res.status(404).json({ error: "App download link is invalid." });
        return;
      }
      res.redirect(302, parsed.toString());
    } catch {
      res.status(404).json({ error: "App download link is invalid." });
    }
  });
  router.get("/users/check-username", (req, res) => {
    const username = String(req.query.username || "").trim();
    const emailParam = String(req.query.email || "").trim().toLowerCase();
    const allowOwnerRule = Boolean(req.user?.isOwner || emailParam && emailParam === OWNER_EMAIL);
    if (!isValidUsernameForUser(username, allowOwnerRule)) {
      res.json({
        valid: false,
        available: false,
        reason: allowOwnerRule ? "Owner username must be 4\u201332 characters using only letters, numbers, and underscores (_)." : "Username must be 6 characters using only letters, numbers, and underscores (_)."
      });
      return;
    }
    const lower = username.toLowerCase();
    const ownerUid = db.usernameRegistry[lower];
    const taken = Boolean(ownerUid && ownerUid !== req.user?.uid);
    res.json({
      valid: true,
      available: !taken,
      usernameLowercase: lower,
      reason: taken ? "This username is already taken." : null
    });
  });
  function getOwnerUids() {
    return Object.values(db.users).filter((u) => u.isOwner && !u.isBanned).map((u) => u.uid);
  }
  function findMatchingActiveOtp(phoneNormalized, otpCode, purpose) {
    const cleanCode = String(otpCode || "").trim();
    if (!/^\d{6}$/.test(cleanCode)) return null;
    const now = Date.now();
    const candidates = Object.values(db.unknownNumberOtps || {}).filter(
      (rec) => rec.phoneNormalized === phoneNormalized && !rec.used && rec.expiresAt > now && (!purpose || rec.purpose === purpose)
    ).sort((a, b) => b.createdAt - a.createdAt);
    for (const rec of candidates) {
      if (rec.code === cleanCode) {
        return rec;
      }
    }
    return null;
  }
  router.post("/auth/request-phone-otp", async (req, res) => {
    const ip = req.ip || "unknown";
    if (!checkRateLimit(`otp_req:${ip}`, 15, 15 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many OTP requests. Please wait a few minutes." });
      return;
    }
    ensureUserIdentityMigrations();
    const countryCode = String(req.body?.countryCode || "").trim();
    const phoneNumberRaw = String(req.body?.phoneNumber || "").trim();
    const purpose = req.body?.purpose === "settings" ? "settings" : "register";
    const emailInput = String(req.body?.email || "").trim().toLowerCase();
    const usernameInput = String(req.body?.username || "").trim().toLowerCase();
    const displayNameInput = String(req.body?.displayName || "").trim();
    if (purpose === "settings" && !req.user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const parsed = parsePhoneInput(countryCode, phoneNumberRaw);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    if (!parsed.isUnknownCountry) {
      res.json({ otpRequired: false, valid: true, formattedNumber: parsed.formatted });
      return;
    }
    const isOwnerCaller = Boolean(req.user?.isOwner) || purpose === "register" && emailInput === OWNER_EMAIL;
    if (parsed.normalized === OWNER_PHONE_NORMALIZED) {
      if (isOwnerCaller) {
        res.json({
          otpRequired: false,
          ownerReserved: true,
          formattedNumber: OWNER_PHONE_FORMATTED
        });
        return;
      }
      res.status(403).json({ error: "The number +888 000 000 is reserved for the ChatBoat owner." });
      return;
    }
    const existingOwnerUid = db.phoneRegistry[parsed.normalized];
    if (existingOwnerUid && existingOwnerUid !== req.user?.uid) {
      res.status(409).json({ error: "This phone number is already associated with an account." });
      return;
    }
    if (purpose === "register") {
      if (emailInput && db.emailRegistry[emailInput]) {
        res.status(409).json({ error: "An account with this email address already exists." });
        return;
      }
      if (usernameInput && db.usernameRegistry[usernameInput]) {
        res.status(409).json({ error: "That username is already reserved. Please choose another." });
        return;
      }
    }
    const vNum = db.virtualNumbers[parsed.normalized];
    if (!vNum || vNum.status !== "available") {
      res.status(400).json({
        error: "This Unknown Country (+888) number is not valid or has already been used. Request an active +888 number from the ChatBoat Admin."
      });
      return;
    }
    if (!checkRateLimit(`otp_num:${parsed.normalized}`, 6, 10 * 60 * 1e3)) {
      res.status(429).json({ error: "OTP already requested recently for this number. Please wait a moment." });
      return;
    }
    const now = Date.now();
    for (const old of Object.values(db.unknownNumberOtps)) {
      if (old.phoneNormalized === parsed.normalized && old.purpose === purpose && !old.used) {
        old.used = true;
      }
    }
    const otpId = generateId("otp");
    const code = generateSixDigitOtp();
    const requesterParts = [];
    if (req.user) {
      requesterParts.push(`${req.user.displayName} (@${req.user.username})`);
    } else {
      if (displayNameInput) requesterParts.push(displayNameInput);
      if (usernameInput) requesterParts.push(`@${usernameInput}`);
      if (emailInput) requesterParts.push(emailInput);
    }
    const otpRecord = {
      otpId,
      code,
      phoneNormalized: parsed.normalized,
      formattedNumber: parsed.formatted,
      purpose,
      requestedByUid: req.user?.uid || null,
      requestedByLabel: requesterParts.join(" \xB7 ") || "New Account Registration",
      createdAt: now,
      expiresAt: now + 15 * 60 * 1e3,
      used: false
    };
    db.unknownNumberOtps[otpId] = otpRecord;
    await persistDb();
    const ownerUids = getOwnerUids();
    if (ownerUids.length > 0) {
      emitToUsers(ownerUids, "admin:otp", { otp: otpRecord });
    }
    res.json({
      otpRequired: true,
      otpSent: true,
      formattedNumber: parsed.formatted,
      expiresInMinutes: 15,
      message: "A 6-digit OTP has been sent to the ChatBoat Admin Panel. Ask the admin for your verification code."
    });
  });
  router.post("/auth/register", async (req, res) => {
    const ip = req.ip || "unknown";
    if (!checkRateLimit(`reg:${ip}`, 15, 60 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many registration attempts. Please try again later." });
      return;
    }
    ensureUserIdentityMigrations();
    const displayName = String(req.body?.displayName || "").trim();
    const email = String(req.body?.email || "").trim();
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "");
    const confirmPassword = String(req.body?.confirmPassword || "");
    const countryCode = String(req.body?.countryCode || "").trim();
    const phoneNumberRaw = String(req.body?.phoneNumber || "").trim();
    const otpCode = String(req.body?.otpCode || "").trim();
    if (displayName.length < 2 || displayName.length > 64) {
      res.status(400).json({ error: "Display name must be between 2 and 64 characters." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const emailLowercase = email.toLowerCase();
    const usernameLowercase = username.toLowerCase();
    const isOwnerEmail = emailLowercase === OWNER_EMAIL;
    if (!isValidUsernameForUser(username, isOwnerEmail)) {
      res.status(400).json({
        error: isOwnerEmail ? "Owner username must be 4\u201332 characters using only letters, numbers, and underscores (_)." : "Username must be 6 characters using only letters, numbers, and underscores (_)."
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 8 and 128 characters." });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: "Passwords do not match." });
      return;
    }
    if (db.emailRegistry[emailLowercase]) {
      res.status(409).json({ error: "An account with this email address already exists." });
      return;
    }
    if (db.usernameRegistry[usernameLowercase]) {
      res.status(409).json({ error: "That username is already reserved. Please choose another." });
      return;
    }
    let finalCountryCode = "";
    let finalPhoneFormatted = "";
    let finalPhoneNormalized = "";
    let matchedOtp = null;
    let matchedVirtualNumber = null;
    if (phoneNumberRaw || countryCode) {
      const parsedPhone = parsePhoneInput(countryCode || "+880", phoneNumberRaw);
      if (!parsedPhone.ok) {
        res.status(400).json({ error: parsedPhone.error });
        return;
      }
      if (db.phoneRegistry[parsedPhone.normalized]) {
        res.status(409).json({ error: "An account with this phone number already exists." });
        return;
      }
      if (parsedPhone.isUnknownCountry) {
        if (parsedPhone.normalized === OWNER_PHONE_NORMALIZED) {
          if (!isOwnerEmail) {
            res.status(403).json({ error: "The number +888 000 000 is reserved for the ChatBoat owner." });
            return;
          }
        } else {
          const vNum = db.virtualNumbers[parsedPhone.normalized];
          if (!vNum || vNum.status !== "available") {
            res.status(400).json({
              error: "This Unknown Country (+888) number is not valid or has already been used. Ask the admin to issue a +888 number."
            });
            return;
          }
          if (!checkRateLimit(`otp_try:${parsedPhone.normalized}`, 10, 15 * 60 * 1e3)) {
            res.status(429).json({ error: "Too many invalid OTP attempts. Please request a new OTP." });
            return;
          }
          matchedOtp = findMatchingActiveOtp(parsedPhone.normalized, otpCode, "register");
          if (!matchedOtp) {
            res.status(400).json({
              error: "Invalid or expired 6-digit OTP. Request a fresh OTP and get the code from the Admin Panel.",
              code: "OTP_INVALID"
            });
            return;
          }
          matchedVirtualNumber = vNum;
        }
      }
      finalCountryCode = parsedPhone.countryCode;
      finalPhoneFormatted = parsedPhone.formatted;
      finalPhoneNormalized = parsedPhone.normalized;
    } else if (isOwnerEmail && !db.phoneRegistry[OWNER_PHONE_NORMALIZED]) {
      finalCountryCode = UNKNOWN_COUNTRY_CODE;
      finalPhoneFormatted = OWNER_PHONE_FORMATTED;
      finalPhoneNormalized = OWNER_PHONE_NORMALIZED;
    } else {
      res.status(400).json({ error: "Please enter a valid phone number." });
      return;
    }
    const uid = generateId("usr");
    const assignedUserId = isOwnerEmail ? OWNER_USER_ID : generateUniqueEightDigitUserId();
    const now = Date.now();
    const newUser = {
      uid,
      userId: assignedUserId,
      displayName,
      username: usernameLowercase,
      usernameLowercase,
      email,
      emailLowercase,
      phoneCountryCode: finalCountryCode,
      phoneNumber: finalPhoneFormatted,
      phoneNormalized: finalPhoneNormalized,
      passwordHash: hashPassword(password),
      emailVerified: true,
      profileSetupComplete: false,
      photoURL: "",
      bio: "",
      isVerified: false,
      isOfficial: false,
      isBanned: false,
      isOwner: false,
      isOnline: true,
      lastSeen: now,
      themePreference: "system",
      language: "en",
      notificationPrefs: defaultNotificationPrefs(),
      privacyPrefs: defaultPrivacyPrefs(),
      chatCategories: [],
      createdAt: now,
      updatedAt: now
    };
    db.users[uid] = newUser;
    db.usernameRegistry[usernameLowercase] = uid;
    db.emailRegistry[emailLowercase] = uid;
    db.userIdRegistry[assignedUserId] = uid;
    if (finalPhoneNormalized) {
      db.phoneRegistry[finalPhoneNormalized] = uid;
    }
    if (matchedOtp) {
      matchedOtp.used = true;
    }
    if (matchedVirtualNumber) {
      matchedVirtualNumber.status = "used";
      matchedVirtualNumber.assignedToUid = uid;
      matchedVirtualNumber.assignedUsername = usernameLowercase;
      matchedVirtualNumber.assignedAt = now;
    }
    const elevated = syncOwnerPrivilege(newUser);
    const sessionId = generateId("sess");
    db.sessions[sessionId] = {
      sessionId,
      uid,
      userAgent: String(req.headers["user-agent"] || "Web Browser").slice(0, 140),
      ip: String(req.ip || "127.0.0.1"),
      createdAt: now,
      lastActiveAt: now,
      isOnline: true
    };
    ensureNotificationBotChat(newUser.uid);
    const cbNewsChannel = ensureOfficialNewsChannel();
    const cbNewsSubs = db.channelSubscribers[cbNewsChannel.channelId] || [];
    if (!cbNewsSubs.includes(newUser.uid)) {
      cbNewsSubs.push(newUser.uid);
      db.channelSubscribers[cbNewsChannel.channelId] = cbNewsSubs;
      cbNewsChannel.subscriberCount = cbNewsSubs.length;
    }
    sendOfficialMessage(
      newUser.uid,
      "Welcome to ChatBoat",
      `Your account @${newUser.username} (ID: ${newUser.userId}) is ready. Official security alerts and system notices will appear in this chat.`
    );
    if (elevated) {
      recordAdminLog({
        actorId: newUser.uid,
        actorUsername: newUser.username,
        action: "OWNER_BOOTSTRAP",
        targetType: "user",
        targetId: newUser.uid,
        targetLabel: `@${newUser.username}`,
        details: `Server bootstrapped owner privileges for ${OWNER_EMAIL}`
      });
      sendOfficialMessage(
        newUser.uid,
        "Owner Privileges Activated",
        `Owner administration access has been enabled for ${OWNER_EMAIL}.`
      );
    }
    await persistDb();
    setSessionCookie(req, res, sessionId);
    res.status(201).json({
      user: toPrivateUser(newUser),
      sessionToken: signSessionId(sessionId)
    });
  });
  router.post("/auth/login", async (req, res) => {
    const ip = req.ip || "unknown";
    if (!checkRateLimit(`login:${ip}`, 30, 15 * 60 * 1e3)) {
      res.status(429).json({ error: "Too many login attempts. Please wait a few minutes." });
      return;
    }
    ensureUserIdentityMigrations();
    const rawIdentifier = String(req.body?.identifier || req.body?.email || "").trim();
    const identifier = rawIdentifier.toLowerCase();
    const cleanUsernameIdentifier = identifier.replace(/^@+/, "");
    const password = String(req.body?.password || "");
    if (!identifier || !password) {
      res.status(400).json({ error: "Email, username, or phone number and password are required." });
      return;
    }
    let uid = db.emailRegistry[identifier] || db.usernameRegistry[cleanUsernameIdentifier];
    if (!uid) {
      const phoneCandidates = extractPhoneCandidatesForLogin(rawIdentifier);
      for (const cand of phoneCandidates) {
        if (db.phoneRegistry[cand]) {
          uid = db.phoneRegistry[cand];
          break;
        }
      }
    }
    const user = uid ? db.users[uid] : void 0;
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: "Invalid credentials. Please check your email/username/phone and password." });
      return;
    }
    if (user.isBanned) {
      res.status(403).json({
        error: "This account has been suspended by the ChatBoat administration.",
        code: "ACCOUNT_BANNED"
      });
      return;
    }
    const now = Date.now();
    user.emailVerified = true;
    user.isOnline = true;
    user.lastSeen = now;
    syncOwnerPrivilege(user);
    const sessionId = generateId("sess");
    db.sessions[sessionId] = {
      sessionId,
      uid: user.uid,
      userAgent: String(req.headers["user-agent"] || "Web Browser").slice(0, 140),
      ip: String(req.ip || "127.0.0.1"),
      createdAt: now,
      lastActiveAt: now,
      isOnline: true
    };
    await persistDb();
    setSessionCookie(req, res, sessionId);
    res.json({ user: toPrivateUser(user), sessionToken: signSessionId(sessionId) });
  });
  router.post("/auth/logout", async (req, res) => {
    if (req.sessionId && db.sessions[req.sessionId]) {
      delete db.sessions[req.sessionId];
    }
    if (req.user) {
      const now = Date.now();
      const hasActiveOtherSession = Object.values(db.sessions).some(
        (s) => s.uid === req.user.uid && s.isOnline === true && now - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
      );
      if (!hasActiveOtherSession) {
        req.user.isOnline = false;
        req.user.lastSeen = now;
        broadcastPresence(req.user.uid, false, now);
      }
    }
    await persistDb();
    res.clearCookie("cb_session", { path: "/" });
    res.json({ ok: true });
  });
  router.post("/users/me/presence", requireAuth(false), async (req, res) => {
    const user = req.user;
    const online = req.body?.online !== false;
    const now = Date.now();
    const wasOnline = isUserEffectivelyOnline(user, now);
    if (req.sessionId && db.sessions[req.sessionId]) {
      db.sessions[req.sessionId].isOnline = online;
      if (online) {
        db.sessions[req.sessionId].lastActiveAt = now;
      }
    }
    const hasActiveOtherSession = Object.values(db.sessions).some(
      (s) => s.sessionId !== req.sessionId && s.uid === user.uid && s.isOnline === true && now - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
    );
    const nextOnline = online || hasActiveOtherSession;
    if (online) {
      user.isOnline = true;
      user.lastSeen = now;
    } else if (!hasActiveOtherSession) {
      user.isOnline = false;
      user.lastSeen = now;
    }
    await persistDb();
    if (wasOnline !== nextOnline) {
      broadcastPresence(user.uid, nextOnline, user.lastSeen);
    }
    res.json({
      ok: true,
      isOnline: nextOnline,
      lastSeen: user.lastSeen
    });
  });
  router.get("/auth/me", (req, res) => {
    if (!req.user) {
      res.status(401).json({ user: null });
      return;
    }
    res.json({
      user: toPrivateUser(req.user),
      sessionToken: req.sessionId ? signSessionId(req.sessionId) : void 0
    });
  });
  router.post("/auth/change-password", requireAuth(false), async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    if (!verifyPassword(currentPassword, req.user.passwordHash)) {
      res.status(400).json({ error: "Current password is incorrect." });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: "New password must be between 8 and 128 characters." });
      return;
    }
    req.user.passwordHash = hashPassword(newPassword);
    req.user.updatedAt = Date.now();
    sendOfficialMessage(
      req.user.uid,
      "Security Alert: Password Changed",
      "Your ChatBoat account password was just changed. If this was not you, terminate unrecognized sessions from Settings immediately."
    );
    await persistDb();
    res.json({ ok: true });
  });
  router.post("/auth/change-email", requireAuth(false), async (req, res) => {
    const newEmail = String(req.body?.newEmail || "").trim();
    const currentPassword = String(req.body?.currentPassword || "");
    if (!verifyPassword(currentPassword, req.user.passwordHash)) {
      res.status(400).json({ error: "Password verification failed." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    const lower = newEmail.toLowerCase();
    if (lower === req.user.emailLowercase) {
      res.status(400).json({ error: "This is already your current email address." });
      return;
    }
    if (db.emailRegistry[lower]) {
      res.status(409).json({ error: "That email address is already associated with an account." });
      return;
    }
    delete db.emailRegistry[req.user.emailLowercase];
    req.user.email = lower;
    req.user.emailLowercase = lower;
    req.user.emailVerified = true;
    req.user.isOwner = lower === OWNER_EMAIL;
    req.user.updatedAt = Date.now();
    db.emailRegistry[lower] = req.user.uid;
    sendOfficialMessage(
      req.user.uid,
      "Security Alert: Email Updated",
      `Your primary ChatBoat email address was changed to ${lower}.`
    );
    await persistDb();
    res.json({ ok: true, user: toPrivateUser(req.user) });
  });
  router.get("/auth/sessions", requireAuth(false), (req, res) => {
    const list = Object.values(db.sessions).filter((s) => s.uid === req.user.uid).sort((a, b) => b.lastActiveAt - a.lastActiveAt).map((s) => ({ ...s, isCurrent: s.sessionId === req.sessionId }));
    res.json({ sessions: list });
  });
  router.delete("/auth/sessions/:sessionId", requireAuth(false), async (req, res) => {
    const targetId = String(req.params.sessionId || "");
    const sess = db.sessions[targetId];
    if (!sess || sess.uid !== req.user.uid) {
      res.status(404).json({ error: "Session not found." });
      return;
    }
    delete db.sessions[targetId];
    const now = Date.now();
    const hasActiveOtherSession = Object.values(db.sessions).some(
      (s) => s.uid === req.user.uid && s.isOnline === true && now - (s.lastActiveAt || 0) <= PRESENCE_ONLINE_TTL_MS
    );
    if (!hasActiveOtherSession) {
      req.user.isOnline = false;
      req.user.lastSeen = now;
      broadcastPresence(req.user.uid, false, now);
    }
    await persistDb();
    res.json({ ok: true });
  });
  router.delete("/auth/account", requireAuth(false), async (req, res) => {
    const password = String(req.body?.password || "");
    if (!verifyPassword(password, req.user.passwordHash)) {
      res.status(400).json({ error: "Incorrect password." });
      return;
    }
    const uid = req.user.uid;
    const affectedUids = collectAffectedParticipantUids(uid);
    delete db.usernameRegistry[req.user.usernameLowercase];
    delete db.emailRegistry[req.user.emailLowercase];
    if (req.user.userId && db.userIdRegistry[req.user.userId] === uid) {
      delete db.userIdRegistry[req.user.userId];
    }
    if (req.user.phoneNormalized && db.phoneRegistry[req.user.phoneNormalized] === uid) {
      delete db.phoneRegistry[req.user.phoneNormalized];
    }
    for (const [sid, sess] of Object.entries(db.sessions)) {
      if (sess.uid === uid) delete db.sessions[sid];
    }
    delete db.notifications[uid];
    delete db.userBlocks[uid];
    delete db.stories?.[uid];
    delete db.users[uid];
    disconnectUserSockets(uid);
    await persistDb();
    if (affectedUids.length > 0) {
      emitToUsers(affectedUids, "user:updated", { user: toDeletedPublicUser(uid) });
    }
    res.clearCookie("cb_session", { path: "/" });
    res.json({ ok: true });
  });
  const EXT_BY_MIME2 = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif"
  };
  const MIME_BY_EXT = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif"
  };
  router.get("/uploads/:filename", async (req, res) => {
    const filename = String(req.params.filename || "");
    const match = /^([a-zA-Z0-9_-]+)\.(jpg|jpeg|png|webp|gif)$/.exec(filename);
    if (!match) {
      res.status(400).json({ error: "Invalid upload filename." });
      return;
    }
    const imageId = match[1];
    const ext = match[2].toLowerCase();
    const remote = await fetchRtdbUpload(imageId);
    if (!remote) {
      res.status(404).json({ error: "Uploaded image not found." });
      return;
    }
    const buf = Buffer.from(remote.base64, "base64");
    res.setHeader("Content-Type", remote.mimeType || MIME_BY_EXT[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    if (req.query.download === "1") {
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    }
    res.send(buf);
  });
  router.post("/upload/image", requireVerified, (req, res) => {
    if (!checkRateLimit(`img:${req.user.uid}`, 30, 10 * 60 * 1e3)) {
      res.status(429).json({ error: "Image upload rate limit exceeded. Please wait a few minutes." });
      return;
    }
    upload.single("image")(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message || "Image validation failed." });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "No image file provided." });
        return;
      }
      const context = String(req.body?.context || "chat");
      const validContexts = /* @__PURE__ */ new Set(["avatar", "group", "channel", "chat", "group_chat", "channel_post", "story"]);
      if (!validContexts.has(context)) {
        res.status(400).json({ error: "Invalid image context." });
        return;
      }
      const apiKey = process.env.IMGBB_API_KEY || "83e7cc7a0214a7c3af1c30917f45a7a7";
      const imageId = generateId("img");
      const mime = (req.file.mimetype || "image/jpeg").toLowerCase();
      let url = "";
      let thumbUrl = "";
      let deleteUrl = "";
      let width = null;
      let height = null;
      try {
        const base64 = req.file.buffer.toString("base64");
        const form = new URLSearchParams();
        form.append("image", base64);
        form.append("name", `chatboat_${context}_${Date.now()}`);
        const imgbbRes = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            ...typeof window === "undefined" ? { "User-Agent": "ChatBoat/1.0" } : {}
          },
          body: form.toString(),
          signal: AbortSignal.timeout(5e3)
        });
        const payload = await imgbbRes.json();
        if (imgbbRes.ok && payload.success && payload.data?.url) {
          url = payload.data.display_url || payload.data.url;
          thumbUrl = payload.data.thumb?.url || url;
          deleteUrl = payload.data.delete_url || "";
          width = payload.data.width || null;
          height = payload.data.height || null;
        }
      } catch {
      }
      if (!url) {
        try {
          const extFromName = path2.extname(req.file.originalname || "").replace(".", "").toLowerCase();
          const ext = EXT_BY_MIME2[mime] || (MIME_BY_EXT[extFromName] ? extFromName : "jpg");
          const normalizedMime = mime === "image/jpg" ? "image/jpeg" : MIME_BY_EXT[ext] || "image/jpeg";
          const filename = `${imageId}.${ext}`;
          const rtdbUploadStatus = await pushRtdbUpload(imageId, {
            ext,
            mimeType: normalizedMime,
            base64: req.file.buffer.toString("base64"),
            sizeBytes: req.file.size,
            createdAt: Date.now()
          });
          if (rtdbUploadStatus !== "ok") {
            res.status(502).json({ error: "Could not persist uploaded image to Firebase storage. Please retry." });
            return;
          }
          url = `/api/uploads/${filename}`;
          thumbUrl = url;
        } catch (rtdbErr) {
          console.error("Firebase RTDB image upload failed:", rtdbErr);
          res.status(502).json({ error: "Could not save uploaded image to Firebase. Please retry." });
          return;
        }
      }
      db.imageMetadata[imageId] = {
        imageId,
        ownerId: req.user.uid,
        context,
        url,
        thumbUrl,
        deleteUrl,
        sizeBytes: req.file.size,
        mimeType: mime === "image/jpg" ? "image/jpeg" : mime,
        createdAt: Date.now()
      };
      await persistDb();
      res.status(201).json({
        imageId,
        url,
        thumbUrl,
        width,
        height
      });
    });
  });
  router.patch("/users/me", requireAuth(false), async (req, res) => {
    const user = req.user;
    const {
      displayName,
      username,
      bio,
      photoURL,
      profileSetupComplete,
      themePreference,
      language,
      notificationPrefs,
      privacyPrefs,
      chatCategories
    } = req.body || {};
    if (username !== void 0) {
      const cleanUsername = String(username).trim().replace(/^@/, "");
      const lower = cleanUsername.toLowerCase();
      if (lower !== user.usernameLowercase) {
        const allowOwnerRule = Boolean(user.isOwner);
        if (!isValidUsernameForUser(cleanUsername, allowOwnerRule)) {
          res.status(400).json({
            error: allowOwnerRule ? "Owner username must be 4\u201332 characters using only letters, numbers, and underscores (_)." : "Username must be exactly 6 characters using only letters, numbers, and underscores (_)."
          });
          return;
        }
        if (db.usernameRegistry[lower] && db.usernameRegistry[lower] !== user.uid) {
          res.status(409).json({ error: "That username is already taken." });
          return;
        }
        delete db.usernameRegistry[user.usernameLowercase];
        db.usernameRegistry[lower] = user.uid;
        user.username = lower;
        user.usernameLowercase = lower;
      }
    }
    if (displayName !== void 0) {
      const clean = String(displayName).trim();
      if (clean.length < 2 || clean.length > 64) {
        res.status(400).json({ error: "Display name must be between 2 and 64 characters." });
        return;
      }
      user.displayName = clean;
    }
    if (bio !== void 0) {
      const cleanBio = String(bio).trim();
      if (cleanBio.length > 280) {
        res.status(400).json({ error: "Bio cannot exceed 280 characters." });
        return;
      }
      user.bio = cleanBio;
    }
    if (photoURL !== void 0) {
      const cleanUrl = String(photoURL).trim();
      if (cleanUrl && !isTrustedHostedImageUrl2(cleanUrl)) {
        res.status(400).json({ error: "Profile pictures must be uploaded through ChatBoat image hosting." });
        return;
      }
      user.photoURL = cleanUrl;
    }
    if (typeof profileSetupComplete === "boolean") {
      user.profileSetupComplete = profileSetupComplete;
    }
    if (themePreference && ["light", "dark", "system"].includes(themePreference)) {
      user.themePreference = themePreference;
    }
    if (typeof language === "string" && language.length >= 2 && language.length <= 12) {
      user.language = language;
    }
    if (notificationPrefs && typeof notificationPrefs === "object") {
      user.notificationPrefs = { ...user.notificationPrefs, ...notificationPrefs };
    }
    if (privacyPrefs && typeof privacyPrefs === "object") {
      user.privacyPrefs = { ...defaultPrivacyPrefs(), ...user.privacyPrefs, ...privacyPrefs };
    }
    if (chatCategories !== void 0) {
      if (!Array.isArray(chatCategories)) {
        res.status(400).json({ error: "chatCategories must be an array." });
        return;
      }
      const allowedKinds = /* @__PURE__ */ new Set(["unread", "users", "private", "groups", "channels", "bots", "archived", "custom"]);
      const sanitized = [];
      const seenIds = /* @__PURE__ */ new Set();
      for (const raw of chatCategories.slice(0, 15)) {
        if (!raw || typeof raw !== "object") continue;
        const rawObj = raw;
        const id = String(rawObj.id || "").trim().slice(0, 64);
        const name = String(rawObj.name || "").trim().slice(0, 24);
        const kind = String(rawObj.kind || "").trim();
        if (!id || !name || !allowedKinds.has(kind) || seenIds.has(id)) continue;
        seenIds.add(id);
        if (kind === "custom") {
          const rawIds = Array.isArray(rawObj.includedIds) ? rawObj.includedIds : [];
          const includedIds = Array.from(
            new Set(
              rawIds.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 200)
            )
          );
          sanitized.push({
            id,
            name,
            kind: "custom",
            includeChats: Boolean(rawObj.includeChats),
            includeGroups: Boolean(rawObj.includeGroups),
            includeChannels: Boolean(rawObj.includeChannels),
            includeBots: Boolean(rawObj.includeBots),
            onlyUnread: Boolean(rawObj.onlyUnread),
            includedIds
          });
        } else {
          sanitized.push({
            id,
            name,
            kind
          });
        }
      }
      user.chatCategories = sanitized;
    }
    user.updatedAt = Date.now();
    await persistDb();
    emitToUsers(Object.keys(db.users), "user:updated", {
      user: toPublicUser(user)
    });
    res.json({ user: toPrivateUser(user) });
  });
  router.post("/users/me/phone", requireAuth(false), async (req, res) => {
    ensureUserIdentityMigrations();
    const user = req.user;
    const countryCode = String(req.body?.countryCode || "").trim();
    const phoneNumberRaw = String(req.body?.phoneNumber || "").trim();
    const otpCode = String(req.body?.otpCode || "").trim();
    const parsed = parsePhoneInput(countryCode, phoneNumberRaw);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    if (user.phoneNormalized === parsed.normalized) {
      user.phoneCountryCode = parsed.countryCode;
      user.phoneNumber = parsed.formatted;
      user.updatedAt = Date.now();
      await persistDb();
      res.json({ user: toPrivateUser(user) });
      return;
    }
    const existingOwnerUid = db.phoneRegistry[parsed.normalized];
    if (existingOwnerUid && existingOwnerUid !== user.uid) {
      res.status(409).json({ error: "This phone number is already used by another ChatBoat account." });
      return;
    }
    let matchedOtp = null;
    let matchedVirtualNumber = null;
    if (parsed.isUnknownCountry) {
      if (parsed.normalized === OWNER_PHONE_NORMALIZED) {
        if (!user.isOwner) {
          res.status(403).json({ error: "The number +888 000 000 is reserved for the ChatBoat owner." });
          return;
        }
      } else {
        const vNum = db.virtualNumbers[parsed.normalized];
        if (!vNum || vNum.status !== "available") {
          res.status(400).json({
            error: "This Unknown Country (+888) number is not valid or has already been claimed. Request an active +888 number from the ChatBoat Admin."
          });
          return;
        }
        if (!checkRateLimit(`otp_try:${parsed.normalized}`, 10, 15 * 60 * 1e3)) {
          res.status(429).json({ error: "Too many invalid OTP attempts. Please request a fresh OTP." });
          return;
        }
        matchedOtp = findMatchingActiveOtp(parsed.normalized, otpCode, "settings");
        if (!matchedOtp) {
          res.status(400).json({
            error: "Invalid or expired 6-digit OTP. Request an OTP and get the code from the Admin Panel.",
            code: "OTP_INVALID"
          });
          return;
        }
        matchedVirtualNumber = vNum;
      }
    }
    if (user.phoneNormalized && db.phoneRegistry[user.phoneNormalized] === user.uid) {
      delete db.phoneRegistry[user.phoneNormalized];
    }
    const now = Date.now();
    user.phoneCountryCode = parsed.countryCode;
    user.phoneNumber = parsed.formatted;
    user.phoneNormalized = parsed.normalized;
    user.updatedAt = now;
    db.phoneRegistry[parsed.normalized] = user.uid;
    if (matchedOtp) {
      matchedOtp.used = true;
    }
    if (matchedVirtualNumber) {
      matchedVirtualNumber.status = "used";
      matchedVirtualNumber.assignedToUid = user.uid;
      matchedVirtualNumber.assignedUsername = user.usernameLowercase;
      matchedVirtualNumber.assignedAt = now;
    }
    await persistDb();
    emitToUsers(Object.keys(db.users), "user:updated", {
      user: toPublicUser(user)
    });
    res.json({ user: toPrivateUser(user) });
  });
  router.get("/users/me/blocks", requireAuth(false), (req, res) => {
    const blockedIds = db.userBlocks[req.user.uid] || [];
    const users = blockedIds.map((id) => db.users[id]).filter(Boolean).map((u) => toPublicUser(u, req.user.uid));
    res.json({ blockedUsers: users });
  });
  router.post("/users/:uid/block", requireAuth(false), async (req, res) => {
    const targetUid = String(req.params.uid || "");
    if (targetUid === req.user.uid) {
      res.status(400).json({ error: "You cannot block yourself." });
      return;
    }
    if (targetUid === CB_NOTIFICATIONS_BOT_UID) {
      res.status(400).json({ error: "CB Notifications is a system bot and cannot be blocked." });
      return;
    }
    if (!db.users[targetUid]) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if (!db.userBlocks[req.user.uid]) db.userBlocks[req.user.uid] = [];
    if (!db.userBlocks[req.user.uid].includes(targetUid)) {
      db.userBlocks[req.user.uid].push(targetUid);
    }
    await persistDb();
    res.json({ ok: true, blocked: true });
  });
  router.delete("/users/:uid/block", requireAuth(false), async (req, res) => {
    const targetUid = String(req.params.uid || "");
    db.userBlocks[req.user.uid] = (db.userBlocks[req.user.uid] || []).filter((id) => id !== targetUid);
    await persistDb();
    res.json({ ok: true, blocked: false });
  });
  router.post("/users/resolve-mentions", (req, res) => {
    const rawList = Array.isArray(req.body?.usernames) ? req.body.usernames : [];
    const validMentions = {};
    const seen = /* @__PURE__ */ new Set();
    for (const item of rawList) {
      if (typeof item !== "string") continue;
      const lower = item.trim().replace(/^@+/, "").toLowerCase();
      if (!lower || seen.has(lower) || !/^[a-z0-9_]{1,32}$/.test(lower)) continue;
      seen.add(lower);
      if (seen.size > 100) break;
      const uid = db.usernameRegistry[lower];
      const user = uid ? db.users[uid] : void 0;
      if (user) {
        validMentions[lower] = {
          type: "user",
          username: user.username,
          path: `/u/${encodeURIComponent(user.username)}`
        };
        continue;
      }
      const channelId = db.channelUsernameRegistry[lower];
      const channel = channelId ? db.channels[channelId] : void 0;
      if (channel && !channel.isBanned) {
        validMentions[lower] = {
          type: "channel",
          username: channel.username,
          path: `/c/${encodeURIComponent(channel.username)}`
        };
        continue;
      }
      const groupId = db.groupUsernameRegistry[lower];
      const group = groupId ? db.groups[groupId] : void 0;
      if (group && !group.isBanned && !group.isPrivate) {
        validMentions[lower] = {
          type: "group",
          username: group.username,
          path: `/g/${encodeURIComponent(group.username)}`
        };
      }
    }
    res.json({ validMentions });
  });
  router.get("/users/by-username/:username", (req, res) => {
    const lower = String(req.params.username || "").trim().toLowerCase();
    const uid = db.usernameRegistry[lower];
    const user = uid ? db.users[uid] : void 0;
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const viewerUid = req.user?.uid;
    const isBlockedByMe = viewerUid ? (db.userBlocks[viewerUid] || []).includes(user.uid) : false;
    res.json({ user: toPublicUser(user, viewerUid), isBlockedByMe });
  });
  router.get("/users/:uid", (req, res) => {
    const rawId = String(req.params.uid || "").trim();
    const resolvedUid = /^(?:\d{8}|\d{10})$/.test(rawId) && db.userIdRegistry[rawId] ? db.userIdRegistry[rawId] : rawId;
    const user = db.users[resolvedUid];
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const viewerUid = req.user?.uid;
    const isBlockedByMe = viewerUid ? (db.userBlocks[viewerUid] || []).includes(user.uid) : false;
    res.json({ user: toPublicUser(user, viewerUid), isBlockedByMe });
  });
  router.get("/chats", requireAuth(false), async (req, res) => {
    const uid = req.user.uid;
    if (ensureNotificationBotChat(uid)) {
      await persistDb();
    }
    const list = Object.values(db.chats).filter((c) => {
      if (!c.participants.includes(uid)) return false;
      const deletedAt = c.deletedFor[uid] || 0;
      if (deletedAt > 0 && c.lastMessageAt <= deletedAt) return false;
      return true;
    }).map((c) => {
      const otherUid = c.participants.find((p) => p !== uid) || uid;
      const other = db.users[otherUid];
      const clearedAt = c.clearedAt[uid] || 0;
      const allMsgs = db.messages[c.chatId] || [];
      const visibleMsgs = allMsgs.filter((m) => !m.deletedAt && m.createdAt > clearedAt && !m.deletedFor.includes(uid));
      const latestVisible = visibleMsgs[visibleMsgs.length - 1];
      const lastMessage = latestVisible ? latestVisible.type === "image" ? latestVisible.text ? `Photo: ${latestVisible.text}` : "Photo" : latestVisible.text.slice(0, 120) : allMsgs.length > 0 ? "No messages" : c.lastMessage;
      const lastMessageAt = latestVisible ? latestVisible.createdAt : clearedAt > 0 ? clearedAt : c.lastMessageAt;
      return {
        ...c,
        lastMessage,
        lastMessageAt,
        otherUser: other ? toPublicUser(other, uid) : toDeletedPublicUser(otherUid)
      };
    }).sort((a, b) => {
      const pinA = a.pinnedBy[uid] ? 1 : 0;
      const pinB = b.pinnedBy[uid] ? 1 : 0;
      if (pinA !== pinB) return pinB - pinA;
      return b.lastMessageAt - a.lastMessageAt;
    });
    res.json({ chats: list });
  });
  function canUserMessageRecipient2(senderUid, recipientUid) {
    const recipient = db.users[recipientUid];
    if (!recipient) return { allowed: true };
    const isRecipientOwner = recipient.isOwner || recipient.emailLowercase === OWNER_EMAIL;
    if (!isRecipientOwner) return { allowed: true };
    const sender = db.users[senderUid];
    if (!sender) return { allowed: false, error: "Sender account not found." };
    if (sender.isOwner || senderUid === recipientUid) return { allowed: true };
    const setting = db.ownerMessageSetting || "everyone";
    if (setting === "everyone") {
      return { allowed: true };
    }
    if (setting === "verified_only") {
      if (sender.isVerified || sender.isOfficial) {
        return { allowed: true };
      }
      return { allowed: false, error: "The owner only accepts messages from verified users." };
    }
    if (setting === "selected_only") {
      const allowedList = db.ownerAllowedUsernames || [];
      const senderUname = sender.usernameLowercase;
      if (allowedList.includes(senderUname)) {
        return { allowed: true };
      }
      return { allowed: false, error: "The owner only accepts messages from selected usernames." };
    }
    return { allowed: true };
  }
  router.post("/chats", requireVerified, async (req, res) => {
    const targetUid = String(req.body?.targetUid || "");
    const uid = req.user.uid;
    if (!targetUid || targetUid === uid) {
      res.status(400).json({ error: "Invalid conversation recipient." });
      return;
    }
    const target = db.users[targetUid];
    if (!target || target.isBanned) {
      res.status(404).json({ error: "Recipient user is unavailable." });
      return;
    }
    if (isUserBlockedEitherWay(uid, targetUid)) {
      res.status(403).json({ error: "Cannot start conversation due to user block settings." });
      return;
    }
    const permission = canUserMessageRecipient2(uid, targetUid);
    if (!permission.allowed) {
      res.status(403).json({ error: permission.error || "You are not permitted to message the owner." });
      return;
    }
    const sorted = [uid, targetUid].sort();
    const chatId = `chat_${sorted[0]}_${sorted[1]}`;
    let chat = db.chats[chatId];
    if (!chat) {
      const now = Date.now();
      chat = {
        chatId,
        participants: sorted,
        createdAt: now,
        lastMessage: "",
        lastMessageType: "none",
        lastMessageSenderId: null,
        lastMessageAt: now,
        unreadCounts: { [uid]: 0, [targetUid]: 0 },
        pinnedBy: {},
        archivedBy: {},
        mutedBy: {},
        clearedAt: {},
        deletedFor: {},
        pinnedMessageId: null
      };
      db.chats[chatId] = chat;
      db.messages[chatId] = [];
      await persistDb();
    }
    res.json({ chat: { ...chat, otherUser: toPublicUser(target, uid) } });
  });
  router.get("/chats/:chatId/messages", requireAuth(false), (req, res) => {
    const chatId = String(req.params.chatId || "");
    const chat = db.chats[chatId];
    const uid = req.user.uid;
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied to this conversation." });
      return;
    }
    const clearedAt = chat.clearedAt[uid] || 0;
    const before = Number(req.query.before || 0);
    const limit = Math.min(Number(req.query.limit || 40), 100);
    const q = String(req.query.q || "").trim().toLowerCase();
    let all = (db.messages[chatId] || []).filter((m) => {
      if (m.deletedAt) return false;
      if (m.createdAt <= clearedAt) return false;
      if (m.deletedFor.includes(uid)) return false;
      if (q && !m.text.toLowerCase().includes(q)) return false;
      return true;
    });
    const total = all.length;
    if (before > 0) {
      all = all.filter((m) => m.createdAt < before);
    }
    const slice = all.slice(-limit);
    const hasMore = all.length > slice.length;
    const otherUid = chat.participants.find((p) => p !== uid) || uid;
    const other = db.users[otherUid];
    res.json({
      chat: { ...chat, otherUser: other ? toPublicUser(other, uid) : toDeletedPublicUser(otherUid) },
      messages: slice,
      hasMore,
      total,
      isBlocked: isUserBlockedEitherWay(uid, otherUid),
      blockedByMe: (db.userBlocks[uid] || []).includes(otherUid)
    });
  });
  router.post("/chats/:chatId/messages", requireVerified, async (req, res) => {
    const uid = req.user.uid;
    if (!checkRateLimit(`msg:${uid}`, 60, 60 * 1e3)) {
      res.status(429).json({ error: "Slow down \u2014 message rate limit reached." });
      return;
    }
    const chatId = String(req.params.chatId || "");
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "You are not a participant in this conversation." });
      return;
    }
    const otherUid = chat.participants.find((p) => p !== uid);
    const otherUser = db.users[otherUid];
    if (!otherUser) {
      res.status(403).json({ error: "Cannot send messages to a deleted account." });
      return;
    }
    if (otherUser.isBanned) {
      res.status(403).json({ error: "Recipient account is unavailable." });
      return;
    }
    if (otherUser.isNonRepliable || otherUid === CB_NOTIFICATIONS_BOT_UID) {
      res.status(403).json({ error: "CB Notifications is a non-repliable bot. Replies are disabled." });
      return;
    }
    if (isUserBlockedEitherWay(uid, otherUid)) {
      res.status(403).json({ error: "Messaging is disabled because one participant blocked the other." });
      return;
    }
    const permission = canUserMessageRecipient2(uid, otherUid);
    if (!permission.allowed) {
      res.status(403).json({ error: permission.error || "You are not permitted to message the owner." });
      return;
    }
    const type = req.body?.type === "image" ? "image" : "text";
    const text = String(req.body?.text || "").trim();
    const imageURL = String(req.body?.imageURL || "").trim();
    const rawUrls = Array.isArray(req.body?.imageURLs) ? req.body.imageURLs : [];
    const normalizedImages = type === "image" ? rawUrls.length > 0 ? rawUrls.map((u) => String(u || "").trim()).filter(Boolean) : imageURL ? [imageURL] : [] : [];
    const replyToId = req.body?.replyToId ? String(req.body.replyToId) : null;
    const forwardedFrom = req.body?.forwardedFrom || null;
    if (type === "text" && (!text || text.length > 4e3)) {
      res.status(400).json({ error: "Message text must be between 1 and 4000 characters." });
      return;
    }
    if (type === "image") {
      if (normalizedImages.length === 0 || normalizedImages.length > 10 || !normalizedImages.every(isTrustedHostedImageUrl2)) {
        res.status(400).json({ error: "Images must be uploaded through ChatBoat hosting (max 10 photos)." });
        return;
      }
      if (text.length > 1e3) {
        res.status(400).json({ error: "Image caption cannot exceed 1000 characters." });
        return;
      }
    }
    let replySnapshot = null;
    if (replyToId) {
      const targetMsg = (db.messages[chatId] || []).find((m) => m.messageId === replyToId && !m.deletedAt);
      if (targetMsg) {
        const sender = db.users[targetMsg.senderId];
        const photoCount = targetMsg.imageURLs?.length || (targetMsg.imageURL ? 1 : 0);
        replySnapshot = {
          messageId: targetMsg.messageId,
          senderId: targetMsg.senderId,
          senderName: sender?.displayName || "User",
          type: targetMsg.type,
          text: targetMsg.type === "image" && !targetMsg.text ? photoCount > 1 ? `${photoCount} Photos` : "Photo" : targetMsg.text.slice(0, 140)
        };
      }
    }
    const now = Date.now();
    const msg = {
      messageId: generateId("msg"),
      chatId,
      senderId: uid,
      type,
      text,
      imageURL: type === "image" ? normalizedImages[0] : "",
      imageURLs: type === "image" ? normalizedImages : [],
      replyTo: replySnapshot,
      forwardedFrom: forwardedFrom && typeof forwardedFrom.name === "string" ? { name: String(forwardedFrom.name).slice(0, 64), username: forwardedFrom.username } : null,
      reactions: {},
      readBy: [uid],
      createdAt: now,
      editedAt: null,
      deletedAt: null,
      deletedFor: []
    };
    if (!db.messages[chatId]) db.messages[chatId] = [];
    db.messages[chatId].push(msg);
    const photoLabel = normalizedImages.length > 1 ? `${normalizedImages.length} Photos` : "Photo";
    chat.lastMessage = type === "image" ? text ? `${photoLabel}: ${text}` : photoLabel : text.slice(0, 120);
    chat.lastMessageType = type;
    chat.lastMessageSenderId = uid;
    chat.lastMessageAt = now;
    chat.unreadCounts[otherUid] = (chat.unreadCounts[otherUid] || 0) + 1;
    delete chat.deletedFor[uid];
    delete chat.deletedFor[otherUid];
    if (!chat.mutedBy[otherUid]) {
      const notif = addNotification({
        recipientId: otherUid,
        type: "private_message",
        title: req.user.displayName,
        body: chat.lastMessage,
        senderId: uid,
        referenceId: chatId,
        referenceType: "chat"
      });
      if (notif) emitToUser(otherUid, "notification:new", notif);
    }
    await persistDb();
    emitToUsers(chat.participants, "chat:message", { chatId, message: msg, chat });
    let botMessages = [];
    if (otherUid === CB_BOTMOTHER_UID) {
      botMessages = await handleBotMotherMessage(req.user, msg, { emitToUser, emitToUsers });
    } else if (otherUser.isBot && !otherUser.isNonRepliable) {
      enqueueBotUpdate(
        otherUid,
        buildBotMessageUpdate({
          message: msg,
          sender: req.user,
          chatType: "private",
          chatId
        })
      );
      await persistDb();
    }
    res.status(201).json({ message: msg, chat: db.chats[chatId] || chat, botMessages });
  });
  router.post("/chats/:chatId/messages/:messageId/callback", requireVerified, async (req, res) => {
    const uid = req.user.uid;
    const chatId = String(req.params.chatId || "");
    const messageId = String(req.params.messageId || "");
    const data = String(req.body?.data || "").trim().slice(0, 128);
    if (!data) {
      res.status(400).json({ error: "Callback data is required." });
      return;
    }
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const msg = (db.messages[chatId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
    if (!msg) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    const botUid = msg.senderId;
    const botUser = db.users[botUid];
    if (!botUser || !botUser.isBot) {
      res.status(400).json({ error: "Callback buttons are only supported on bot messages." });
      return;
    }
    if (botUid === CB_BOTMOTHER_UID) {
      const result = await handleBotMotherCallback(req.user, chatId, messageId, data, { emitToUser, emitToUsers });
      const { botMessages, updatedMessage, ...answer } = result;
      res.json({ ok: true, answer, botMessages, updatedMessage });
      return;
    }
    const callbackId = generateId("cbq");
    registerCallbackOrigin(callbackId, uid, botUid);
    enqueueBotUpdate(botUid, {
      callback_query: {
        id: callbackId,
        from: {
          id: req.user.userId || uid,
          is_bot: Boolean(req.user.isBot),
          first_name: req.user.displayName,
          username: req.user.username
        },
        message: {
          message_id: msg.messageId,
          date: Math.floor(msg.createdAt / 1e3),
          text: msg.text,
          chat: { id: chatId, type: "private" }
        },
        data
      }
    });
    await persistDb();
    res.json({ ok: true, callback_query_id: callbackId });
  });
  router.post("/chats/:chatId/keyboard/dismiss", requireAuth(false), async (req, res) => {
    const uid = req.user.uid;
    const chatId = String(req.params.chatId || "");
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    chat.activeReplyKeyboard = null;
    await persistDb();
    res.json({ ok: true });
  });
  router.patch("/chats/:chatId/messages/:messageId", requireVerified, async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const messageId = String(req.params.messageId || "");
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(req.user.uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const list = db.messages[chatId] || [];
    const msg = list.find((m) => m.messageId === messageId);
    if (!msg || msg.deletedAt) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    if (msg.senderId !== req.user.uid || msg.type !== "text") {
      res.status(403).json({ error: "Only your own text messages can be edited." });
      return;
    }
    const text = String(req.body?.text || "").trim();
    if (!text || text.length > 4e3) {
      res.status(400).json({ error: "Message text must be between 1 and 4000 characters." });
      return;
    }
    msg.text = text;
    msg.editedAt = Date.now();
    if (list[list.length - 1]?.messageId === msg.messageId) {
      chat.lastMessage = text.slice(0, 120);
    }
    await persistDb();
    emitToUsers(chat.participants, "chat:message:update", { chatId, message: msg });
    res.json({ message: msg });
  });
  router.delete("/chats/:chatId/messages/:messageId", requireVerified, async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const messageId = String(req.params.messageId || "");
    const scope = req.query.scope === "both" ? "both" : "me";
    const chat = db.chats[chatId];
    const uid = req.user.uid;
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const list = db.messages[chatId] || [];
    const msg = list.find((m) => m.messageId === messageId);
    if (!msg) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    if (scope === "both") {
      if (msg.senderId !== uid && !req.user.isOwner) {
        res.status(403).json({ error: "You can only delete your own messages for everyone." });
        return;
      }
      db.messages[chatId] = list.filter((m) => m.messageId !== messageId);
      if (chat.pinnedMessageId === messageId) chat.pinnedMessageId = null;
      const remaining = db.messages[chatId] || [];
      const latest = remaining[remaining.length - 1];
      chat.lastMessage = latest ? latest.type === "image" ? latest.text ? `Photo: ${latest.text}` : "Photo" : latest.text.slice(0, 120) : "";
      chat.lastMessageType = latest ? latest.type : "none";
      chat.lastMessageSenderId = latest ? latest.senderId : null;
      chat.lastMessageAt = latest ? latest.createdAt : chat.createdAt;
      await persistDb();
      emitToUsers(chat.participants, "chat:message:deleted", { chatId, messageId });
      res.json({ ok: true, messageId });
    } else {
      if (!msg.deletedFor.includes(uid)) msg.deletedFor.push(uid);
      await persistDb();
      res.json({ ok: true, messageId });
    }
  });
  router.post("/chats/:chatId/messages/:messageId/react", requireVerified, async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const messageId = String(req.params.messageId || "");
    const emoji = String(req.body?.emoji || "").trim();
    const uid = req.user.uid;
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    if (!emoji || emoji.length > 12) {
      res.status(400).json({ error: "Invalid reaction." });
      return;
    }
    const msg = (db.messages[chatId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
    if (!msg) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    const alreadyReacted = (msg.reactions[emoji] || []).includes(uid);
    for (const [key, uids] of Object.entries(msg.reactions)) {
      const next = uids.filter((id) => id !== uid);
      if (next.length === 0) {
        delete msg.reactions[key];
      } else {
        msg.reactions[key] = next;
      }
    }
    if (!alreadyReacted) {
      msg.reactions[emoji] = [...msg.reactions[emoji] || [], uid];
    }
    await persistDb();
    emitToUsers(chat.participants, "chat:message:update", { chatId, message: msg });
    res.json({ message: msg });
  });
  router.post("/chats/:chatId/read", requireAuth(false), async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const uid = req.user.uid;
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    chat.unreadCounts[uid] = 0;
    const list = db.messages[chatId] || [];
    let changed = false;
    for (const m of list) {
      if (!m.readBy.includes(uid)) {
        m.readBy.push(uid);
        changed = true;
      }
    }
    await persistDb();
    if (changed) {
      emitToUsers(chat.participants, "chat:read", { chatId, uid });
    }
    res.json({ ok: true });
  });
  router.patch("/chats/:chatId/preferences", requireAuth(false), async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const uid = req.user.uid;
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const { pinned, archived, muted } = req.body || {};
    if (typeof pinned === "boolean") chat.pinnedBy[uid] = pinned;
    if (typeof archived === "boolean") chat.archivedBy[uid] = archived;
    if (typeof muted === "boolean") chat.mutedBy[uid] = muted;
    await persistDb();
    res.json({ chat });
  });
  router.post("/chats/:chatId/pin", requireVerified, async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const uid = req.user.uid;
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    chat.pinnedMessageId = req.body?.messageId ? String(req.body.messageId) : null;
    await persistDb();
    emitToUsers(chat.participants, "chat:pin", { chatId, pinnedMessageId: chat.pinnedMessageId });
    res.json({ chat });
  });
  router.post("/chats/:chatId/clear", requireAuth(false), async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const uid = req.user.uid;
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    chat.clearedAt[uid] = Date.now();
    chat.unreadCounts[uid] = 0;
    await persistDb();
    res.json({ ok: true });
  });
  router.delete("/chats/:chatId", requireAuth(false), async (req, res) => {
    const chatId = String(req.params.chatId || "");
    const scope = req.query.scope === "both" ? "both" : "me";
    const uid = req.user.uid;
    const chat = db.chats[chatId];
    if (!chat || !chat.participants.includes(uid)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const isBotChat = chat.participants.includes(CB_NOTIFICATIONS_BOT_UID);
    const otherUid = chat.participants.find((p) => p !== uid);
    const isOtherDeleted = Boolean(otherUid && !db.users[otherUid]);
    if (scope === "both" && !isBotChat) {
      const participants = [...chat.participants];
      delete db.messages[chatId];
      delete db.chats[chatId];
      await persistDb();
      emitToUsers(participants, "chat:deleted", { chatId, scope: "both" });
      res.json({ ok: true, scope: "both" });
      return;
    }
    if (isOtherDeleted) {
      delete db.messages[chatId];
      delete db.chats[chatId];
      await persistDb();
      emitToUser(uid, "chat:deleted", { chatId, scope: "me" });
      res.json({ ok: true, scope: "me" });
      return;
    }
    const now = Date.now();
    chat.deletedFor[uid] = now;
    chat.clearedAt[uid] = now;
    chat.unreadCounts[uid] = 0;
    await persistDb();
    emitToUser(uid, "chat:deleted", { chatId, scope: "me" });
    res.json({ ok: true, scope: "me" });
  });
  function decorateGroupForViewer(group, uid) {
    const members = db.groupMembers[group.groupId] || [];
    const me = uid ? members.find((m) => m.uid === uid) : void 0;
    return {
      ...group,
      inviteCode: me ? group.inviteCode : "",
      isMember: Boolean(me),
      myRole: me?.role || null,
      isMuted: me?.muted || false
    };
  }
  router.get("/groups", requireAuth(false), (req, res) => {
    const uid = req.user.uid;
    const myGroups = [];
    for (const group of Object.values(db.groups)) {
      const members = db.groupMembers[group.groupId] || [];
      if (members.some((m) => m.uid === uid) || group.ownerId === uid) {
        myGroups.push(decorateGroupForViewer(group, uid));
      }
    }
    myGroups.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    res.json({ groups: myGroups });
  });
  router.post("/groups", requireVerified, async (req, res) => {
    const uid = req.user.uid;
    const name = String(req.body?.name || "").trim();
    const username = String(req.body?.username || "").trim();
    const description = String(req.body?.description || "").trim();
    const photoURL = String(req.body?.photoURL || "").trim();
    const isPrivate = Boolean(req.body?.isPrivate);
    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: "Group name must be between 2 and 80 characters." });
      return;
    }
    const allowOwnerRule = Boolean(req.user.isOwner);
    let lower = "";
    if (!isPrivate) {
      if (!isValidEntityUsername(username, allowOwnerRule)) {
        res.status(400).json({
          error: allowOwnerRule ? "Public group username must be 4\u201324 characters using only letters, numbers, and underscores (_)." : "Public group username must be 6\u201324 characters using only letters, numbers, and underscores (_)."
        });
        return;
      }
      lower = username.toLowerCase();
      if (db.groupUsernameRegistry[lower]) {
        res.status(409).json({ error: "That group username is already taken." });
        return;
      }
    }
    if (photoURL && !isTrustedHostedImageUrl2(photoURL)) {
      res.status(400).json({ error: "Group pictures must be uploaded through ChatBoat hosting." });
      return;
    }
    const now = Date.now();
    const groupId = generateId("grp");
    const group = {
      groupId,
      userId: generateUniqueTenDigitEntityId(),
      name,
      username: lower,
      usernameLowercase: lower,
      description: description.slice(0, 400),
      photoURL,
      ownerId: uid,
      admins: [uid],
      membersCount: 1,
      isPrivate,
      inviteCode: generateId("inv"),
      isVerified: false,
      isOfficial: false,
      isBanned: false,
      pinnedMessageId: null,
      allowMemberMessages: true,
      allowMemberInvites: !isPrivate,
      lastMessage: `${req.user.displayName} created the group`,
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now
    };
    const ownerMember = {
      id: `${groupId}_${uid}`,
      groupId,
      uid,
      role: "owner",
      canSendMessages: true,
      canInvite: true,
      muted: false,
      joinedAt: now
    };
    db.groups[groupId] = group;
    if (!isPrivate && lower) {
      db.groupUsernameRegistry[lower] = groupId;
    }
    db.groupMembers[groupId] = [ownerMember];
    db.groupMessages[groupId] = [
      {
        messageId: generateId("gmsg"),
        groupId,
        senderId: uid,
        type: "system",
        text: `${req.user.displayName} created ${name}`,
        imageURL: "",
        replyTo: null,
        reactions: {},
        createdAt: now,
        editedAt: null,
        deletedAt: null
      }
    ];
    await persistDb();
    res.status(201).json({ group: decorateGroupForViewer(group, uid) });
  });
  router.get("/groups/invite/:inviteCode", requireAuth(false), (req, res) => {
    const code = String(req.params.inviteCode || "");
    const group = Object.values(db.groups).find((g) => g.inviteCode === code);
    if (!group || group.isBanned && !req.user.isOwner) {
      res.status(404).json({ error: "Invite link is invalid or expired." });
      return;
    }
    res.json({ group: decorateGroupForViewer(group, req.user.uid) });
  });
  router.post("/groups/invite/:inviteCode/join", requireVerified, async (req, res) => {
    const code = String(req.params.inviteCode || "");
    const uid = req.user.uid;
    const group = Object.values(db.groups).find((g) => g.inviteCode === code);
    if (!group || group.isBanned) {
      res.status(404).json({ error: "Invite link is invalid or this group is unavailable." });
      return;
    }
    const members = db.groupMembers[group.groupId] || [];
    if (!members.some((m) => m.uid === uid)) {
      members.push({
        id: `${group.groupId}_${uid}`,
        groupId: group.groupId,
        uid,
        role: "member",
        canSendMessages: true,
        canInvite: group.allowMemberInvites,
        muted: false,
        joinedAt: Date.now()
      });
      group.membersCount = members.length;
      group.updatedAt = Date.now();
      await persistDb();
    }
    res.json({ group: decorateGroupForViewer(group, uid) });
  });
  router.get("/groups/by-username/:username", (req, res) => {
    const lower = String(req.params.username || "").trim().toLowerCase();
    const groupId = lower ? db.groupUsernameRegistry[lower] : void 0;
    const group = groupId ? db.groups[groupId] : void 0;
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.isBanned && group.ownerId !== req.user?.uid && !req.user?.isOwner) {
      res.status(403).json({
        error: "This group can't be displayed because it violated ChatBoat's Terms of Service.",
        code: "ENTITY_BANNED",
        entityType: "group",
        entityId: group.groupId,
        entityName: group.name
      });
      return;
    }
    const members = db.groupMembers[group.groupId] || [];
    const viewerUid = req.user?.uid;
    const isMember = viewerUid ? members.some((m) => m.uid === viewerUid) : false;
    if (group.isPrivate && !isMember && !req.user?.isOwner) {
      res.status(403).json({ error: "This private group is only accessible to its members." });
      return;
    }
    res.json({ group: decorateGroupForViewer(group, viewerUid) });
  });
  router.get("/groups/:groupId", (req, res) => {
    const groupId = String(req.params.groupId || "");
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.isBanned && group.ownerId !== req.user?.uid && !req.user?.isOwner) {
      res.status(403).json({
        error: "This group can't be displayed because it violated ChatBoat's Terms of Service.",
        code: "ENTITY_BANNED",
        entityType: "group",
        entityId: group.groupId,
        entityName: group.name
      });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    const viewerUid = req.user?.uid;
    const isMember = viewerUid ? members.some((m) => m.uid === viewerUid) : false;
    if (group.isPrivate && !isMember && !req.user?.isOwner) {
      res.status(403).json({ error: "Private group information is restricted to members." });
      return;
    }
    res.json({ group: decorateGroupForViewer(group, viewerUid) });
  });
  router.post("/groups/:groupId/join", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group || group.isBanned) {
      res.status(404).json({ error: "Group not found or unavailable." });
      return;
    }
    if (group.isPrivate) {
      res.status(403).json({ error: "Private groups require an invitation link or admin invite." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    if (!members.some((m) => m.uid === uid)) {
      members.push({
        id: `${groupId}_${uid}`,
        groupId,
        uid,
        role: "member",
        canSendMessages: true,
        canInvite: group.allowMemberInvites,
        muted: false,
        joinedAt: Date.now()
      });
      group.membersCount = members.length;
      group.updatedAt = Date.now();
      await persistDb();
    }
    res.json({ group: decorateGroupForViewer(group, uid) });
  });
  router.post("/groups/:groupId/leave", requireAuth(false), async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    const remaining = members.filter((m) => m.uid !== uid);
    if (group.ownerId === uid) {
      if (remaining.length === 0) {
        if (group.usernameLowercase) {
          delete db.groupUsernameRegistry[group.usernameLowercase];
        }
        delete db.groups[groupId];
        delete db.groupMembers[groupId];
        delete db.groupMessages[groupId];
        await persistDb();
        res.json({ ok: true, deleted: true });
        return;
      }
      const nextOwner = remaining.find((m) => m.role === "admin") || remaining[0];
      nextOwner.role = "owner";
      nextOwner.canSendMessages = true;
      nextOwner.canInvite = true;
      group.ownerId = nextOwner.uid;
      if (!group.admins.includes(nextOwner.uid)) group.admins.push(nextOwner.uid);
    }
    group.admins = group.admins.filter((a) => a !== uid);
    db.groupMembers[groupId] = remaining;
    group.membersCount = remaining.length;
    group.updatedAt = Date.now();
    await persistDb();
    res.json({ ok: true });
  });
  router.patch("/groups/:groupId", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group || group.isBanned) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (!group.admins.includes(uid) && group.ownerId !== uid) {
      res.status(403).json({ error: "Only group administrators can edit group settings." });
      return;
    }
    const { name, username, description, photoURL, isPrivate, allowMemberMessages, allowMemberInvites } = req.body || {};
    const nextPrivate = typeof isPrivate === "boolean" ? isPrivate : group.isPrivate;
    if (name !== void 0) {
      const clean = String(name).trim();
      if (clean.length < 2 || clean.length > 80) {
        res.status(400).json({ error: "Group name must be 2\u201380 characters." });
        return;
      }
      group.name = clean;
    }
    if (nextPrivate) {
      if (group.usernameLowercase) {
        delete db.groupUsernameRegistry[group.usernameLowercase];
      }
      group.username = "";
      group.usernameLowercase = "";
      if (!group.inviteCode) {
        group.inviteCode = generateId("inv");
      }
    } else {
      const candidateUsername = username !== void 0 ? String(username).trim().replace(/^@/, "") : group.username;
      const lower = candidateUsername.toLowerCase();
      if (!lower || lower !== group.usernameLowercase) {
        const allowOwnerRule = Boolean(req.user.isOwner);
        if (!isValidEntityUsername(candidateUsername, allowOwnerRule)) {
          res.status(400).json({
            error: allowOwnerRule ? "Public group username must be 4\u201324 characters using only letters, numbers, and underscores (_)." : "Public group username must be 6\u201324 characters using only letters, numbers, and underscores (_)."
          });
          return;
        }
        if (db.groupUsernameRegistry[lower] && db.groupUsernameRegistry[lower] !== groupId) {
          res.status(409).json({ error: "That group username is already taken." });
          return;
        }
        if (group.usernameLowercase) {
          delete db.groupUsernameRegistry[group.usernameLowercase];
        }
        db.groupUsernameRegistry[lower] = groupId;
        group.username = lower;
        group.usernameLowercase = lower;
      }
    }
    if (description !== void 0) group.description = String(description).trim().slice(0, 400);
    if (photoURL !== void 0) {
      const clean = String(photoURL).trim();
      if (clean && !isTrustedHostedImageUrl2(clean)) {
        res.status(400).json({ error: "Group image must use ChatBoat hosting." });
        return;
      }
      group.photoURL = clean;
    }
    if (typeof isPrivate === "boolean") group.isPrivate = isPrivate;
    if (typeof allowMemberMessages === "boolean") group.allowMemberMessages = allowMemberMessages;
    if (typeof allowMemberInvites === "boolean") group.allowMemberInvites = allowMemberInvites;
    group.updatedAt = Date.now();
    await persistDb();
    const memberUids = (db.groupMembers[groupId] || []).map((m) => m.uid);
    emitToUsers(memberUids, "group:updated", {
      groupId,
      name: group.name,
      username: group.username,
      description: group.description,
      photoURL: group.photoURL,
      isPrivate: group.isPrivate,
      allowMemberMessages: group.allowMemberMessages,
      allowMemberInvites: group.allowMemberInvites,
      updatedAt: group.updatedAt
    });
    res.json({ group: decorateGroupForViewer(group, uid) });
  });
  router.delete("/groups/:groupId", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.ownerId !== uid && !req.user.isOwner) {
      res.status(403).json({ error: "Only the group owner can delete this group." });
      return;
    }
    const memberUids = (db.groupMembers[groupId] || []).map((m) => m.uid);
    if (group.usernameLowercase) {
      delete db.groupUsernameRegistry[group.usernameLowercase];
    }
    delete db.groups[groupId];
    delete db.groupMembers[groupId];
    delete db.groupMessages[groupId];
    await persistDb();
    emitToUsers(memberUids, "group:deleted", { groupId });
    res.json({ ok: true });
  });
  router.get("/groups/:groupId/members", requireAuth(false), (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.isBanned && group.ownerId !== uid && !req.user.isOwner) {
      res.status(403).json({
        error: "This group can't be displayed because it violated ChatBoat's Terms of Service.",
        code: "ENTITY_BANNED",
        entityType: "group",
        entityId: group.groupId,
        entityName: group.name
      });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    const isMember = members.some((m) => m.uid === uid);
    if (group.isPrivate && !isMember && !req.user.isOwner) {
      res.status(403).json({ error: "Members list is private." });
      return;
    }
    const hydrated = members.map((m) => ({
      ...m,
      user: db.users[m.uid] ? toPublicUser(db.users[m.uid], uid) : toDeletedPublicUser(m.uid)
    }));
    res.json({ members: hydrated });
  });
  router.post("/groups/:groupId/members", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group || group.isBanned) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    const actor = members.find((m) => m.uid === uid);
    if (!actor || actor.role === "member" && !actor.canInvite && !group.allowMemberInvites) {
      res.status(403).json({ error: "You do not have permission to add members to this group." });
      return;
    }
    const usernameOrUid = String(req.body?.username || req.body?.uid || "").trim().toLowerCase();
    const targetUid = db.usernameRegistry[usernameOrUid] || (db.users[usernameOrUid] ? usernameOrUid : "");
    const targetUser = targetUid ? db.users[targetUid] : void 0;
    if (!targetUser || targetUser.isBanned) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if (targetUser.isBot) {
      if (targetUser.uid === CB_BOTMOTHER_UID || targetUser.uid === CB_NOTIFICATIONS_BOT_UID) {
        res.status(403).json({ error: `@${targetUser.username} cannot be added to groups.` });
        return;
      }
    }
    if (!targetUser.isBot && !targetUser.privacyPrefs.allowGroupInvites && actor.role === "member") {
      res.status(403).json({ error: "This user restricts group invitations." });
      return;
    }
    if (members.some((m) => m.uid === targetUser.uid)) {
      res.status(409).json({ error: "User is already a member of this group." });
      return;
    }
    const newMember = {
      id: `${groupId}_${targetUser.uid}`,
      groupId,
      uid: targetUser.uid,
      role: "member",
      canSendMessages: true,
      canInvite: group.allowMemberInvites,
      muted: false,
      joinedAt: Date.now()
    };
    members.push(newMember);
    group.membersCount = members.length;
    group.updatedAt = Date.now();
    sendOfficialMessage(
      targetUser.uid,
      `Added to Group: ${group.name}`,
      `${req.user.displayName} (@${req.user.username}) added you to ${group.username ? `@${group.username}` : group.name}.`
    );
    await persistDb();
    res.status(201).json({
      member: { ...newMember, user: toPublicUser(targetUser, uid) },
      membersCount: group.membersCount
    });
  });
  router.patch("/groups/:groupId/members/:memberUid", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const memberUid = String(req.params.memberUid || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group || group.isBanned) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.ownerId !== uid && !group.admins.includes(uid)) {
      res.status(403).json({ error: "Only group administrators can update member roles." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    const target = members.find((m) => m.uid === memberUid);
    if (!target || target.role === "owner") {
      res.status(404).json({ error: "Target member cannot be modified." });
      return;
    }
    const { role, canSendMessages, canInvite } = req.body || {};
    if (role && (role === "admin" || role === "member")) {
      if (group.ownerId !== uid) {
        res.status(403).json({ error: "Only the group owner can promote or demote administrators." });
        return;
      }
      target.role = role;
      if (role === "admin") {
        if (!group.admins.includes(memberUid)) group.admins.push(memberUid);
        target.canSendMessages = true;
        target.canInvite = true;
      } else {
        group.admins = group.admins.filter((a) => a !== memberUid);
      }
      const groupLabel = group.username ? `@${group.username}` : group.name;
      sendOfficialMessage(
        memberUid,
        `Group Role Updated: ${group.name}`,
        role === "admin" ? `You were promoted to administrator in ${groupLabel}.` : `Your administrator role in ${groupLabel} was changed to member.`
      );
    }
    if (typeof canSendMessages === "boolean") target.canSendMessages = canSendMessages;
    if (typeof canInvite === "boolean") target.canInvite = canInvite;
    await persistDb();
    res.json({ member: { ...target, user: db.users[memberUid] ? toPublicUser(db.users[memberUid], uid) : null } });
  });
  router.delete("/groups/:groupId/members/:memberUid", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const memberUid = String(req.params.memberUid || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.isBanned) {
      res.status(403).json({ error: "Members cannot be removed from a banned group." });
      return;
    }
    if (group.ownerId !== uid && !group.admins.includes(uid)) {
      res.status(403).json({ error: "Only administrators can remove members." });
      return;
    }
    if (memberUid === group.ownerId) {
      res.status(403).json({ error: "Cannot remove the group owner." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    db.groupMembers[groupId] = members.filter((m) => m.uid !== memberUid);
    group.admins = group.admins.filter((a) => a !== memberUid);
    group.membersCount = db.groupMembers[groupId].length;
    await persistDb();
    res.json({ ok: true, membersCount: group.membersCount });
  });
  router.patch("/groups/:groupId/mute", requireAuth(false), async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const members = db.groupMembers[groupId] || [];
    const me = members.find((m) => m.uid === uid);
    if (!me) {
      res.status(403).json({ error: "You are not a member of this group." });
      return;
    }
    me.muted = Boolean(req.body?.muted);
    await persistDb();
    res.json({ muted: me.muted });
  });
  router.get("/groups/:groupId/messages", requireAuth(false), (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.isBanned && group.ownerId !== uid) {
      res.status(403).json({
        error: "This group can't be displayed because it violated ChatBoat's Terms of Service.",
        code: "ENTITY_BANNED",
        entityType: "group",
        entityId: group.groupId,
        entityName: group.name
      });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    const isMember = members.some((m) => m.uid === uid);
    if (!isMember && !req.user.isOwner) {
      res.status(403).json({ error: "Join this group to view messages." });
      return;
    }
    const before = Number(req.query.before || 0);
    const limit = Math.min(Number(req.query.limit || 40), 100);
    const q = String(req.query.q || "").trim().toLowerCase();
    let all = (db.groupMessages[groupId] || []).filter((m) => {
      if (m.deletedAt) return false;
      if (q && !m.text.toLowerCase().includes(q)) return false;
      return true;
    });
    if (before > 0) all = all.filter((m) => m.createdAt < before);
    const slice = all.slice(-limit).map((m) => ({
      ...m,
      sender: db.users[m.senderId] ? toPublicUser(db.users[m.senderId], uid) : toDeletedPublicUser(m.senderId)
    }));
    res.json({
      group: decorateGroupForViewer(group, uid),
      messages: slice,
      hasMore: all.length > slice.length
    });
  });
  router.post("/groups/:groupId/messages", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group || group.isBanned) {
      res.status(403).json({ error: "This group is unavailable for messaging." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    const me = members.find((m) => m.uid === uid);
    if (!me) {
      res.status(403).json({ error: "You must be a member to send messages." });
      return;
    }
    if (me.role === "member" && (!group.allowMemberMessages || !me.canSendMessages)) {
      res.status(403).json({ error: "Only administrators or permitted members can send messages in this group." });
      return;
    }
    const type = req.body?.type === "image" ? "image" : "text";
    const text = String(req.body?.text || "").trim();
    const imageURL = String(req.body?.imageURL || "").trim();
    const rawUrls = Array.isArray(req.body?.imageURLs) ? req.body.imageURLs : [];
    const normalizedImages = type === "image" ? rawUrls.length > 0 ? rawUrls.map((u) => String(u || "").trim()).filter(Boolean) : imageURL ? [imageURL] : [] : [];
    const replyToId = req.body?.replyToId ? String(req.body.replyToId) : null;
    if (type === "text" && (!text || text.length > 4e3)) {
      res.status(400).json({ error: "Message text must be 1\u20134000 characters." });
      return;
    }
    if (type === "image" && (normalizedImages.length === 0 || normalizedImages.length > 10 || !normalizedImages.every(isTrustedHostedImageUrl2))) {
      res.status(400).json({ error: "Images must be uploaded through ChatBoat hosting (max 10 photos)." });
      return;
    }
    let replySnapshot = null;
    if (replyToId) {
      const targetMsg = (db.groupMessages[groupId] || []).find((m) => m.messageId === replyToId && !m.deletedAt);
      if (targetMsg) {
        const sender = db.users[targetMsg.senderId];
        const photoCount = targetMsg.imageURLs?.length || (targetMsg.imageURL ? 1 : 0);
        replySnapshot = {
          messageId: targetMsg.messageId,
          senderId: targetMsg.senderId,
          senderName: sender?.displayName || "Member",
          type: targetMsg.type === "image" ? "image" : "text",
          text: targetMsg.type === "image" && !targetMsg.text ? photoCount > 1 ? `${photoCount} Photos` : "Photo" : targetMsg.text.slice(0, 140)
        };
      }
    }
    const forwardedFrom = req.body?.forwardedFrom && typeof req.body.forwardedFrom === "object" && req.body.forwardedFrom.name ? {
      name: String(req.body.forwardedFrom.name).slice(0, 80),
      ...req.body.forwardedFrom.username ? { username: String(req.body.forwardedFrom.username).slice(0, 40) } : {}
    } : null;
    const now = Date.now();
    const msg = {
      messageId: generateId("gmsg"),
      groupId,
      senderId: uid,
      type,
      text,
      imageURL: type === "image" ? normalizedImages[0] : "",
      imageURLs: type === "image" ? normalizedImages : [],
      replyTo: replySnapshot,
      forwardedFrom,
      reactions: {},
      createdAt: now,
      editedAt: null,
      deletedAt: null
    };
    if (!db.groupMessages[groupId]) db.groupMessages[groupId] = [];
    db.groupMessages[groupId].push(msg);
    const photoLabel = normalizedImages.length > 1 ? `${normalizedImages.length} Photos` : "Photo";
    group.lastMessage = `${req.user.displayName}: ${type === "image" ? photoLabel : text.slice(0, 80)}`;
    group.lastMessageAt = now;
    group.updatedAt = now;
    const hydrated = { ...msg, sender: toPublicUser(req.user, uid) };
    const memberUids = members.map((m) => m.uid);
    for (const m of members) {
      if (m.uid !== uid && !m.muted) {
        const notif = addNotification({
          recipientId: m.uid,
          type: "group_message",
          title: group.name,
          body: `${req.user.displayName}: ${type === "image" ? normalizedImages.length > 1 ? `Sent ${normalizedImages.length} photos` : "Sent a photo" : text.slice(0, 90)}`,
          senderId: uid,
          referenceId: groupId,
          referenceType: "group"
        });
        if (notif) emitToUser(m.uid, "notification:new", notif);
      }
    }
    await persistDb();
    emitToUsers(memberUids, "group:message", { groupId, message: hydrated, group });
    let dispatchedBotUpdate = false;
    for (const m of members) {
      if (m.uid === uid) continue;
      const mUser = db.users[m.uid];
      if (mUser?.isBot && !mUser.isBanned && shouldBotReceiveGroupMessage(m.uid, text)) {
        enqueueBotUpdate(
          m.uid,
          buildBotMessageUpdate({
            message: msg,
            sender: req.user,
            chatType: "group",
            chatId: groupId,
            chatTitle: group.name,
            chatUsername: group.username
          })
        );
        dispatchedBotUpdate = true;
      }
    }
    if (dispatchedBotUpdate) {
      await persistDb();
    }
    res.status(201).json({ message: hydrated, group });
  });
  router.post("/groups/:groupId/messages/:messageId/callback", requireVerified, async (req, res) => {
    const uid = req.user.uid;
    const groupId = String(req.params.groupId || "");
    const messageId = String(req.params.messageId || "");
    const data = String(req.body?.data || "").trim().slice(0, 128);
    if (!data) {
      res.status(400).json({ error: "Callback data is required." });
      return;
    }
    const group = db.groups[groupId];
    if (!group || group.isBanned) {
      res.status(404).json({ error: "Group not found or unavailable." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    if (!members.some((m) => m.uid === uid)) {
      res.status(403).json({ error: "Only group members can interact with bot buttons." });
      return;
    }
    const msg = (db.groupMessages[groupId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
    if (!msg) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    const botUser = db.users[msg.senderId];
    if (!botUser || !botUser.isBot) {
      res.status(400).json({ error: "Callback buttons are only supported on bot messages." });
      return;
    }
    const callbackId = generateId("cbq");
    registerCallbackOrigin(callbackId, uid, botUser.uid);
    enqueueBotUpdate(botUser.uid, {
      callback_query: {
        id: callbackId,
        from: {
          id: req.user.userId || uid,
          is_bot: Boolean(req.user.isBot),
          first_name: req.user.displayName,
          username: req.user.username
        },
        message: {
          message_id: msg.messageId,
          date: Math.floor(msg.createdAt / 1e3),
          text: msg.text,
          chat: { id: groupId, type: "group", title: group.name, username: group.username }
        },
        data
      }
    });
    await persistDb();
    res.json({ ok: true, callback_query_id: callbackId });
  });
  function syncGroupLastMessage(groupId) {
    const group = db.groups[groupId];
    if (!group) return;
    const msgs = (db.groupMessages[groupId] || []).filter((m) => !m.deletedAt);
    const latest = msgs[msgs.length - 1];
    if (!latest) {
      group.lastMessage = "No messages yet";
      group.lastMessageAt = group.createdAt;
      return;
    }
    const senderName = db.users[latest.senderId]?.displayName || "Member";
    if (latest.type === "system") {
      group.lastMessage = latest.text.slice(0, 100);
    } else {
      group.lastMessage = `${senderName}: ${latest.type === "image" ? "Photo" : latest.text.slice(0, 80)}`;
    }
    group.lastMessageAt = latest.createdAt;
  }
  router.patch("/groups/:groupId/messages/:messageId", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const messageId = String(req.params.messageId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.isBanned) {
      res.status(403).json({ error: "Messages cannot be edited in a banned group." });
      return;
    }
    const msg = (db.groupMessages[groupId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
    if (!msg) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    if (msg.senderId !== uid || msg.type !== "text") {
      res.status(403).json({ error: "Only your own text messages can be edited." });
      return;
    }
    const text = String(req.body?.text || "").trim();
    if (!text || text.length > 4e3) {
      res.status(400).json({ error: "Message text must be 1\u20134000 characters." });
      return;
    }
    msg.text = text;
    msg.editedAt = Date.now();
    syncGroupLastMessage(groupId);
    await persistDb();
    const hydrated = {
      ...msg,
      sender: db.users[msg.senderId] ? toPublicUser(db.users[msg.senderId], uid) : toDeletedPublicUser(msg.senderId)
    };
    const memberUids = (db.groupMembers[groupId] || []).map((m) => m.uid);
    emitToUsers(memberUids, "group:message:update", { groupId, message: hydrated });
    res.json({ message: hydrated });
  });
  router.delete("/groups/:groupId/messages/:messageId", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const messageId = String(req.params.messageId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    if (group.isBanned) {
      res.status(403).json({ error: "Messages cannot be deleted in a banned group." });
      return;
    }
    const msg = (db.groupMessages[groupId] || []).find((m) => m.messageId === messageId);
    if (!msg) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    const isAdmin = group.ownerId === uid || group.admins.includes(uid);
    if (msg.senderId !== uid && !isAdmin) {
      res.status(403).json({ error: "Not authorized to delete this message." });
      return;
    }
    const list = db.groupMessages[groupId] || [];
    db.groupMessages[groupId] = list.filter((m) => m.messageId !== messageId);
    if (group.pinnedMessageId === messageId) group.pinnedMessageId = null;
    syncGroupLastMessage(groupId);
    await persistDb();
    const memberUids = (db.groupMembers[groupId] || []).map((m) => m.uid);
    emitToUsers(memberUids, "group:message:deleted", { groupId, messageId });
    res.json({ ok: true, messageId });
  });
  router.post("/groups/:groupId/messages/:messageId/react", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const messageId = String(req.params.messageId || "");
    const emoji = String(req.body?.emoji || "").trim();
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group || group.isBanned) {
      res.status(403).json({ error: "Reactions are disabled in a banned group." });
      return;
    }
    const members = db.groupMembers[groupId] || [];
    if (!members.some((m) => m.uid === uid)) {
      res.status(403).json({ error: "Members only." });
      return;
    }
    const msg = (db.groupMessages[groupId] || []).find((m) => m.messageId === messageId && !m.deletedAt);
    if (!msg || !emoji || emoji.length > 12) {
      res.status(400).json({ error: "Invalid message or reaction." });
      return;
    }
    const alreadyReacted = (msg.reactions[emoji] || []).includes(uid);
    for (const [key, uids] of Object.entries(msg.reactions)) {
      const next = uids.filter((id) => id !== uid);
      if (next.length === 0) {
        delete msg.reactions[key];
      } else {
        msg.reactions[key] = next;
      }
    }
    if (!alreadyReacted) {
      msg.reactions[emoji] = [...msg.reactions[emoji] || [], uid];
    }
    await persistDb();
    const hydrated = {
      ...msg,
      sender: db.users[msg.senderId] ? toPublicUser(db.users[msg.senderId], uid) : toDeletedPublicUser(msg.senderId)
    };
    emitToUsers(members.map((m) => m.uid), "group:message:update", { groupId, message: hydrated });
    res.json({ message: hydrated });
  });
  router.post("/groups/:groupId/pin", requireVerified, async (req, res) => {
    const groupId = String(req.params.groupId || "");
    const uid = req.user.uid;
    const group = db.groups[groupId];
    if (!group || group.ownerId !== uid && !group.admins.includes(uid)) {
      res.status(403).json({ error: "Only group administrators can pin messages." });
      return;
    }
    if (group.isBanned) {
      res.status(403).json({ error: "Messages cannot be pinned in a banned group." });
      return;
    }
    group.pinnedMessageId = req.body?.messageId ? String(req.body.messageId) : null;
    await persistDb();
    const memberUids = (db.groupMembers[groupId] || []).map((m) => m.uid);
    emitToUsers(memberUids, "group:pin", { groupId, pinnedMessageId: group.pinnedMessageId });
    res.json({ group: decorateGroupForViewer(group, uid) });
  });
  function syncChannelLastPost(channelId) {
    const channel = db.channels[channelId];
    if (!channel) return;
    const allPosts = db.channelPosts[channelId] || [];
    if (allPosts.length === 0) return;
    const active = allPosts.filter((p) => !p.deletedAt);
    const latest = active[active.length - 1];
    if (latest) {
      channel.lastPostText = latest.type === "image" ? latest.text ? `Photo: ${latest.text}` : "Photo post" : latest.text.slice(0, 100);
      channel.lastPostAt = latest.createdAt;
    } else {
      channel.lastPostText = "No broadcasts yet";
      channel.lastPostAt = channel.createdAt;
    }
  }
  function decorateChannelForViewer(channel, uid) {
    syncChannelLastPost(channel.channelId);
    const subs = db.channelSubscribers[channel.channelId] || [];
    const role = uid ? channel.ownerId === uid ? "owner" : channel.admins.includes(uid) ? "admin" : null : null;
    return {
      ...channel,
      isSubscribed: uid ? subs.includes(uid) : false,
      myRole: role
    };
  }
  router.get("/channels", (req, res) => {
    const uid = req.user?.uid;
    const isOwner = req.user?.isOwner;
    const list = Object.values(db.channels).filter((c) => {
      if (!c.isBanned || isOwner) return true;
      if (!uid) return false;
      const subs = db.channelSubscribers[c.channelId] || [];
      return subs.includes(uid) || c.ownerId === uid || c.admins.includes(uid);
    }).map((c) => decorateChannelForViewer(c, uid)).sort((a, b) => b.lastPostAt - a.lastPostAt);
    res.json({ channels: list });
  });
  router.post("/channels", requireVerified, async (req, res) => {
    const uid = req.user.uid;
    const name = String(req.body?.name || "").trim();
    const username = String(req.body?.username || "").trim();
    const description = String(req.body?.description || "").trim();
    const photoURL = String(req.body?.photoURL || "").trim();
    if (req.body?.isPrivate === true) {
      res.status(400).json({ error: "Private channels are not supported. All ChatBoat channels are public." });
      return;
    }
    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: "Channel name must be between 2 and 80 characters." });
      return;
    }
    const allowOwnerRule = Boolean(req.user.isOwner);
    if (!isValidEntityUsername(username, allowOwnerRule)) {
      res.status(400).json({
        error: allowOwnerRule ? "Channel username must be 4\u201324 characters using only letters, numbers, and underscores (_)." : "Channel username must be 6\u201324 characters using only letters, numbers, and underscores (_)."
      });
      return;
    }
    const lower = username.toLowerCase();
    if (db.channelUsernameRegistry[lower]) {
      res.status(409).json({ error: "That channel username is already taken." });
      return;
    }
    if (photoURL && !isTrustedHostedImageUrl2(photoURL)) {
      res.status(400).json({ error: "Channel pictures must use ChatBoat hosting." });
      return;
    }
    const now = Date.now();
    const channelId = generateId("chn");
    const channel = {
      channelId,
      userId: generateUniqueTenDigitEntityId(),
      name,
      username: lower,
      usernameLowercase: lower,
      description: description.slice(0, 400),
      photoURL,
      ownerId: uid,
      admins: [uid],
      subscriberCount: 1,
      isVerified: false,
      isOfficial: false,
      isBanned: false,
      pinnedPostId: null,
      lastPostText: "Channel created",
      lastPostAt: now,
      createdAt: now,
      updatedAt: now
    };
    db.channels[channelId] = channel;
    db.channelUsernameRegistry[lower] = channelId;
    db.channelSubscribers[channelId] = [uid];
    db.channelPosts[channelId] = [];
    await persistDb();
    res.status(201).json({ channel: decorateChannelForViewer(channel, uid) });
  });
  router.get("/channels/by-username/:username", (req, res) => {
    const lower = String(req.params.username || "").trim().toLowerCase();
    const channelId = db.channelUsernameRegistry[lower];
    const channel = channelId ? db.channels[channelId] : void 0;
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    if (channel.isBanned && channel.ownerId !== req.user?.uid && !req.user?.isOwner) {
      res.status(403).json({
        error: "This channel can't be displayed because it violated ChatBoat's Terms of Service.",
        code: "ENTITY_BANNED",
        entityType: "channel",
        entityId: channel.channelId,
        entityName: channel.name
      });
      return;
    }
    res.json({ channel: decorateChannelForViewer(channel, req.user?.uid) });
  });
  router.get("/channels/:channelId", (req, res) => {
    const channelId = String(req.params.channelId || "");
    const channel = db.channels[channelId];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    if (channel.isBanned && channel.ownerId !== req.user?.uid && !req.user?.isOwner) {
      res.status(403).json({
        error: "This channel can't be displayed because it violated ChatBoat's Terms of Service.",
        code: "ENTITY_BANNED",
        entityType: "channel",
        entityId: channel.channelId,
        entityName: channel.name
      });
      return;
    }
    res.json({ channel: decorateChannelForViewer(channel, req.user?.uid) });
  });
  router.patch("/channels/:channelId", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.isBanned) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    if (channel.ownerId !== uid && !channel.admins.includes(uid) && !req.user.isOwner) {
      res.status(403).json({ error: "Only channel administrators can update settings." });
      return;
    }
    const { name, username, description, photoURL } = req.body || {};
    if (name !== void 0) {
      const clean = String(name).trim();
      if (clean.length < 2 || clean.length > 80) {
        res.status(400).json({ error: "Channel name must be 2\u201380 characters." });
        return;
      }
      channel.name = clean;
    }
    if (username !== void 0) {
      const cleanUsername = String(username).trim().replace(/^@/, "");
      const lower = cleanUsername.toLowerCase();
      if (lower !== channel.usernameLowercase) {
        const allowOwnerRule = Boolean(req.user.isOwner);
        if (!isValidEntityUsername(cleanUsername, allowOwnerRule)) {
          res.status(400).json({
            error: allowOwnerRule ? "Channel username must be 4\u201324 characters using only letters, numbers, and underscores (_)." : "Channel username must be 6\u201324 characters using only letters, numbers, and underscores (_)."
          });
          return;
        }
        if (db.channelUsernameRegistry[lower] && db.channelUsernameRegistry[lower] !== channelId) {
          res.status(409).json({ error: "That channel username is already taken." });
          return;
        }
        delete db.channelUsernameRegistry[channel.usernameLowercase];
        db.channelUsernameRegistry[lower] = channelId;
        channel.username = lower;
        channel.usernameLowercase = lower;
      }
    }
    if (description !== void 0) channel.description = String(description).trim().slice(0, 400);
    if (photoURL !== void 0) {
      const clean = String(photoURL).trim();
      if (clean && !isTrustedHostedImageUrl2(clean)) {
        res.status(400).json({ error: "Channel pictures must use ChatBoat hosting." });
        return;
      }
      channel.photoURL = clean;
    }
    if (req.user.isOwner && req.body.isOfficial !== void 0) {
      channel.isOfficial = Boolean(req.body.isOfficial);
    }
    if (req.user.isOwner && req.body.isVerified !== void 0) {
      channel.isVerified = Boolean(req.body.isVerified);
    }
    channel.updatedAt = Date.now();
    await persistDb();
    const subs = db.channelSubscribers[channelId] || [];
    emitToUsers(subs, "channel:updated", {
      channelId,
      name: channel.name,
      username: channel.username,
      description: channel.description,
      photoURL: channel.photoURL,
      updatedAt: channel.updatedAt
    });
    res.json({ channel: decorateChannelForViewer(channel, uid) });
  });
  router.delete("/channels/:channelId", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    if (channel.ownerId !== uid && !req.user.isOwner) {
      res.status(403).json({ error: "Only the channel owner can delete this channel." });
      return;
    }
    const subs = [...db.channelSubscribers[channelId] || []];
    const channelPosts = db.channelPosts[channelId] || [];
    for (const p of channelPosts) {
      if (db.channelComments?.[p.postId]) {
        delete db.channelComments[p.postId];
      }
    }
    delete db.channelUsernameRegistry[channel.usernameLowercase];
    delete db.channels[channelId];
    delete db.channelSubscribers[channelId];
    delete db.channelPosts[channelId];
    await persistDb();
    emitToUsers(subs, "channel:deleted", { channelId });
    res.json({ ok: true });
  });
  router.post("/channels/:channelId/subscribe", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.isBanned) {
      res.status(404).json({ error: "Channel not found or unavailable." });
      return;
    }
    const subs = db.channelSubscribers[channelId] || [];
    if (!subs.includes(uid)) {
      subs.push(uid);
      db.channelSubscribers[channelId] = subs;
      channel.subscriberCount = subs.length;
      if (channel.ownerId !== uid) {
        const notif = addNotification({
          recipientId: channel.ownerId,
          type: "new_subscriber",
          title: channel.name,
          body: `${req.user.displayName} (@${req.user.username}) subscribed to your channel.`,
          senderId: uid,
          referenceId: channelId,
          referenceType: "channel"
        });
        if (notif) emitToUser(channel.ownerId, "notification:new", notif);
      }
      await persistDb();
    }
    res.json({ channel: decorateChannelForViewer(channel, uid) });
  });
  router.delete("/channels/:channelId/subscribe", requireAuth(false), async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    if (channel.ownerId === uid) {
      res.status(400).json({ error: "Channel owners remain subscribed to their own channel." });
      return;
    }
    const subs = (db.channelSubscribers[channelId] || []).filter((id) => id !== uid);
    db.channelSubscribers[channelId] = subs;
    channel.admins = channel.admins.filter((id) => id !== uid);
    channel.subscriberCount = subs.length;
    await persistDb();
    res.json({ channel: decorateChannelForViewer(channel, uid) });
  });
  router.get("/channels/:channelId/subscribers", requireAuth(false), (req, res) => {
    const channelId = String(req.params.channelId || "");
    const channel = db.channels[channelId];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    const uid = req.user.uid;
    const isAllowed = channel.ownerId === uid || channel.admins.includes(uid) || Boolean(req.user?.isOwner);
    if (!isAllowed) {
      res.status(403).json({ error: "Only channel owners and administrators can view subscribers." });
      return;
    }
    const subUids = db.channelSubscribers[channelId] || [];
    const subscribers = subUids.map((id) => db.users[id]).filter((u) => Boolean(u && !u.isBanned)).map((u) => ({
      ...toPublicUser(u, uid),
      isChannelOwner: u.uid === channel.ownerId,
      isChannelAdmin: channel.admins.includes(u.uid)
    })).sort((a, b) => {
      if (a.isChannelOwner !== b.isChannelOwner) return a.isChannelOwner ? -1 : 1;
      if (a.isChannelAdmin !== b.isChannelAdmin) return a.isChannelAdmin ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
    res.json({ subscribers, total: subscribers.length });
  });
  router.get("/channels/:channelId/admins", requireAuth(false), (req, res) => {
    const channelId = String(req.params.channelId || "");
    const channel = db.channels[channelId];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    const admins = channel.admins.map((id) => db.users[id]).filter(Boolean).map((u) => ({
      ...toPublicUser(u, req.user.uid),
      isChannelOwner: u.uid === channel.ownerId
    }));
    res.json({ admins });
  });
  router.post("/channels/:channelId/admins", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.ownerId !== uid) {
      res.status(403).json({ error: "Only the channel owner can add administrators." });
      return;
    }
    if (channel.isBanned) {
      res.status(403).json({ error: "Administrators cannot be modified in a banned channel." });
      return;
    }
    const username = String(req.body?.username || "").trim().toLowerCase();
    const targetUid = db.usernameRegistry[username];
    const target = targetUid ? db.users[targetUid] : void 0;
    if (!target || target.isBanned) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    if (!channel.admins.includes(target.uid)) {
      channel.admins.push(target.uid);
      const subs = db.channelSubscribers[channelId] || [];
      if (!subs.includes(target.uid)) {
        subs.push(target.uid);
        db.channelSubscribers[channelId] = subs;
        channel.subscriberCount = subs.length;
      }
      await persistDb();
    }
    res.json({ ok: true, admins: channel.admins });
  });
  router.delete("/channels/:channelId/admins/:adminUid", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const adminUid = String(req.params.adminUid || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.ownerId !== uid) {
      res.status(403).json({ error: "Only the channel owner can remove administrators." });
      return;
    }
    if (channel.isBanned) {
      res.status(403).json({ error: "Administrators cannot be modified in a banned channel." });
      return;
    }
    if (adminUid === channel.ownerId) {
      res.status(400).json({ error: "Cannot remove channel owner." });
      return;
    }
    channel.admins = channel.admins.filter((a) => a !== adminUid);
    await persistDb();
    res.json({ ok: true, admins: channel.admins });
  });
  router.get("/channels/:channelId/posts", (req, res) => {
    const channelId = String(req.params.channelId || "");
    const channel = db.channels[channelId];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    if (channel.isBanned && channel.ownerId !== req.user?.uid) {
      res.status(403).json({
        error: "This channel can't be displayed because it violated ChatBoat's Terms of Service.",
        code: "ENTITY_BANNED",
        entityType: "channel",
        entityId: channel.channelId,
        entityName: channel.name
      });
      return;
    }
    const before = Number(req.query.before || 0);
    const limit = Math.min(Number(req.query.limit || 30), 100);
    const q = String(req.query.q || "").trim().toLowerCase();
    let all = (db.channelPosts[channelId] || []).filter((p) => {
      if (p.deletedAt) return false;
      if (q && !p.text.toLowerCase().includes(q)) return false;
      return true;
    });
    if (before > 0) all = all.filter((p) => p.createdAt < before);
    const slice = all.slice(-limit).map((p) => serializeChannelPost(p, req.user?.uid));
    res.json({
      channel: decorateChannelForViewer(channel, req.user?.uid),
      posts: slice,
      hasMore: all.length > slice.length
    });
  });
  router.post("/channels/:channelId/posts/view", async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const channel = db.channels[channelId];
    if (!channel || channel.isBanned) {
      res.json({ viewCounts: {} });
      return;
    }
    const postIds = Array.isArray(req.body?.postIds) ? req.body.postIds.map((id) => String(id)).slice(0, 50) : [];
    if (postIds.length === 0) {
      res.json({ viewCounts: {} });
      return;
    }
    const viewerKey = req.user?.uid ? `u:${req.user.uid}` : `ip:${String(req.ip || "anon")}`;
    const posts = db.channelPosts[channelId] || [];
    const viewCounts = {};
    let changed = false;
    for (const post of posts) {
      if (post.deletedAt || !postIds.includes(post.postId)) continue;
      if (!post.viewedBy) {
        post.viewedBy = post.authorId ? [`u:${post.authorId}`] : [];
      }
      if (!post.viewedBy.includes(viewerKey)) {
        post.viewedBy.push(viewerKey);
        post.views = Math.max(post.views || 1, post.viewedBy.length);
        changed = true;
      } else if (!post.views) {
        post.views = post.viewedBy.length;
      }
      viewCounts[post.postId] = post.views;
    }
    if (changed) {
      await persistDb();
      const subs = db.channelSubscribers[channelId] || [];
      emitToUsers(subs, "channel:posts:views", { channelId, viewCounts });
    }
    res.json({ viewCounts });
  });
  router.post("/channels/:channelId/posts", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.isBanned) {
      res.status(404).json({ error: "Channel unavailable." });
      return;
    }
    if (channel.ownerId !== uid && !channel.admins.includes(uid)) {
      res.status(403).json({ error: "Only channel owners and administrators can publish posts." });
      return;
    }
    const type = req.body?.type === "image" ? "image" : "text";
    const text = String(req.body?.text || "").trim();
    const imageURL = String(req.body?.imageURL || "").trim();
    const rawUrls = Array.isArray(req.body?.imageURLs) ? req.body.imageURLs : [];
    const normalizedImages = type === "image" ? rawUrls.length > 0 ? rawUrls.map((u) => String(u || "").trim()).filter(Boolean) : imageURL ? [imageURL] : [] : [];
    if (type === "text" && (!text || text.length > 4e3)) {
      res.status(400).json({ error: "Post text must be 1\u20134000 characters." });
      return;
    }
    if (type === "image" && (normalizedImages.length === 0 || normalizedImages.length > 10 || !normalizedImages.every(isTrustedHostedImageUrl2))) {
      res.status(400).json({ error: "Images must use ChatBoat hosting (max 10 photos)." });
      return;
    }
    const now = Date.now();
    const post = {
      postId: generateId("post"),
      channelId,
      authorId: uid,
      type,
      text,
      imageURL: type === "image" ? normalizedImages[0] : "",
      imageURLs: type === "image" ? normalizedImages : [],
      reactions: {},
      views: 1,
      viewedBy: [`u:${uid}`],
      createdAt: now,
      editedAt: null,
      deletedAt: null
    };
    if (!db.channelPosts[channelId]) db.channelPosts[channelId] = [];
    db.channelPosts[channelId].push(post);
    const photoLabel = normalizedImages.length > 1 ? `${normalizedImages.length} Photos` : "Photo";
    channel.lastPostText = type === "image" ? text ? `${photoLabel}: ${text}` : `${photoLabel} post` : text.slice(0, 100);
    channel.lastPostAt = now;
    channel.updatedAt = now;
    const subs = db.channelSubscribers[channelId] || [];
    for (const subUid of subs) {
      if (subUid !== uid) {
        const notif = addNotification({
          recipientId: subUid,
          type: "channel_post",
          title: channel.name,
          body: channel.lastPostText,
          senderId: uid,
          referenceId: channelId,
          referenceType: "channel"
        });
        if (notif) emitToUser(subUid, "notification:new", notif);
      }
    }
    await persistDb();
    const hydrated = serializeChannelPost(post, uid);
    emitToUsers(subs, "channel:post", { channelId, post: hydrated, channel });
    res.status(201).json({ post: hydrated, channel });
  });
  router.patch("/channels/:channelId/posts/:postId", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const postId = String(req.params.postId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.ownerId !== uid && !channel.admins.includes(uid)) {
      res.status(403).json({ error: "Only channel administrators can edit posts." });
      return;
    }
    if (channel.isBanned) {
      res.status(403).json({ error: "Posts cannot be edited in a banned channel." });
      return;
    }
    const post = (db.channelPosts[channelId] || []).find((p) => p.postId === postId && !p.deletedAt);
    if (!post) {
      res.status(404).json({ error: "Post not found." });
      return;
    }
    const text = String(req.body?.text || "").trim();
    if (!text && post.type === "text") {
      res.status(400).json({ error: "Post text cannot be empty." });
      return;
    }
    post.text = text.slice(0, 4e3);
    post.editedAt = Date.now();
    syncChannelLastPost(channelId);
    channel.updatedAt = Date.now();
    await persistDb();
    const subs = db.channelSubscribers[channelId] || [];
    const hydrated = serializeChannelPost(post, uid);
    emitToUsers(subs, "channel:post:update", { channelId, post: hydrated });
    res.json({ post: hydrated });
  });
  router.delete("/channels/:channelId/posts/:postId", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const postId = String(req.params.postId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.ownerId !== uid && !channel.admins.includes(uid)) {
      res.status(403).json({ error: "Only channel administrators can delete posts." });
      return;
    }
    if (channel.isBanned) {
      res.status(403).json({ error: "Posts cannot be deleted in a banned channel." });
      return;
    }
    const post = (db.channelPosts[channelId] || []).find((p) => p.postId === postId);
    if (!post) {
      res.status(404).json({ error: "Post not found." });
      return;
    }
    post.deletedAt = Date.now();
    if (db.channelComments?.[postId]) {
      delete db.channelComments[postId];
    }
    if (channel.pinnedPostId === postId) channel.pinnedPostId = null;
    syncChannelLastPost(channelId);
    channel.updatedAt = Date.now();
    await persistDb();
    const subs = db.channelSubscribers[channelId] || [];
    emitToUsers(subs, "channel:post:delete", { channelId, postId });
    res.json({ ok: true });
  });
  router.post("/channels/:channelId/posts/:postId/react", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const postId = String(req.params.postId || "");
    const emoji = String(req.body?.emoji || "").trim();
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.isBanned) {
      res.status(403).json({ error: "Reactions are disabled in a banned channel." });
      return;
    }
    const post = (db.channelPosts[channelId] || []).find((p) => p.postId === postId && !p.deletedAt);
    if (!post || !emoji || emoji.length > 12) {
      res.status(400).json({ error: "Invalid post or emoji." });
      return;
    }
    const alreadyReacted = (post.reactions[emoji] || []).includes(uid);
    for (const [key, uids] of Object.entries(post.reactions)) {
      const next = uids.filter((id) => id !== uid);
      if (next.length === 0) {
        delete post.reactions[key];
      } else {
        post.reactions[key] = next;
      }
    }
    if (!alreadyReacted) {
      post.reactions[emoji] = [...post.reactions[emoji] || [], uid];
    }
    await persistDb();
    const subs = db.channelSubscribers[channelId] || [];
    const hydrated = serializeChannelPost(post, uid);
    emitToUsers(subs, "channel:post:update", { channelId, post: hydrated });
    res.json({ post: hydrated });
  });
  router.get("/channels/:channelId/posts/:postId/comments", (req, res) => {
    const channelId = String(req.params.channelId || "");
    const postId = String(req.params.postId || "");
    const channel = db.channels[channelId];
    if (!channel || channel.isBanned && channel.ownerId !== req.user?.uid && !req.user?.isOwner) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    const post = (db.channelPosts[channelId] || []).find((p) => p.postId === postId && !p.deletedAt);
    if (!post) {
      res.status(404).json({ error: "Post not found." });
      return;
    }
    const comments = (db.channelComments?.[postId] || []).filter((c) => !c.deletedAt).map((c) => serializeChannelComment(c, req.user?.uid));
    res.json({ comments });
  });
  router.post("/channels/:channelId/posts/:postId/comments", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const postId = String(req.params.postId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.isBanned) {
      res.status(404).json({ error: "Channel unavailable." });
      return;
    }
    const post = (db.channelPosts[channelId] || []).find((p) => p.postId === postId && !p.deletedAt);
    if (!post) {
      res.status(404).json({ error: "Post not found." });
      return;
    }
    const text = String(req.body?.text || "").trim();
    if (!text || text.length > 2e3) {
      res.status(400).json({ error: "Comment must be 1\u20132000 characters." });
      return;
    }
    if (!db.channelComments) db.channelComments = {};
    if (!db.channelComments[postId]) db.channelComments[postId] = [];
    const replyToId = req.body?.replyToId ? String(req.body.replyToId) : null;
    let replySnapshot = null;
    let repliedCommentAuthorUid = null;
    if (replyToId) {
      const parentComment = db.channelComments[postId].find((c) => c.commentId === replyToId && !c.deletedAt);
      if (parentComment) {
        const parentAuthor = db.users[parentComment.authorId];
        repliedCommentAuthorUid = parentComment.authorId;
        replySnapshot = {
          commentId: parentComment.commentId,
          authorId: parentComment.authorId,
          authorName: parentAuthor?.displayName || "User",
          text: parentComment.text.slice(0, 140)
        };
      }
    }
    const now = Date.now();
    const comment = {
      commentId: generateId("cmt"),
      postId,
      channelId,
      authorId: uid,
      text,
      replyTo: replySnapshot,
      createdAt: now,
      editedAt: null,
      deletedAt: null
    };
    db.channelComments[postId].push(comment);
    await persistDb();
    const hydratedComment = serializeChannelComment(comment, uid);
    const hydratedPost = serializeChannelPost(post, uid);
    const audience = Array.from(
      /* @__PURE__ */ new Set([
        ...db.channelSubscribers[channelId] || [],
        channel.ownerId,
        ...channel.admins,
        post.authorId,
        uid,
        ...(db.channelComments[postId] || []).map((c) => c.authorId)
      ])
    );
    if (repliedCommentAuthorUid && repliedCommentAuthorUid !== uid) {
      const notif = addNotification({
        recipientId: repliedCommentAuthorUid,
        type: "channel_post",
        title: `${req.user.displayName} replied to your comment`,
        body: `${channel.name}: ${text.slice(0, 100)}`,
        senderId: uid,
        referenceId: channelId,
        referenceType: "channel"
      });
      if (notif) emitToUser(repliedCommentAuthorUid, "notification:new", notif);
    }
    emitToUsers(audience, "channel:comment", { channelId, postId, comment: hydratedComment, commentsCount: hydratedPost.commentsCount });
    emitToUsers(audience, "channel:post:update", { channelId, post: hydratedPost });
    res.status(201).json({ comment: hydratedComment, post: hydratedPost });
  });
  router.delete("/channels/:channelId/posts/:postId/comments/:commentId", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const postId = String(req.params.postId || "");
    const commentId = String(req.params.commentId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    if (channel.isBanned) {
      res.status(403).json({ error: "Comments cannot be deleted in a banned channel." });
      return;
    }
    const post = (db.channelPosts[channelId] || []).find((p) => p.postId === postId && !p.deletedAt);
    if (!post) {
      res.status(404).json({ error: "Post not found." });
      return;
    }
    const list = db.channelComments?.[postId] || [];
    const comment = list.find((c) => c.commentId === commentId && !c.deletedAt);
    if (!comment) {
      res.status(404).json({ error: "Comment not found." });
      return;
    }
    const canDelete = comment.authorId === uid || channel.ownerId === uid || channel.admins.includes(uid) || Boolean(req.user?.isOwner);
    if (!canDelete) {
      res.status(403).json({ error: "You do not have permission to delete this comment." });
      return;
    }
    comment.deletedAt = Date.now();
    await persistDb();
    const hydratedPost = serializeChannelPost(post, uid);
    const audience = Array.from(
      /* @__PURE__ */ new Set([
        ...db.channelSubscribers[channelId] || [],
        channel.ownerId,
        ...channel.admins,
        post.authorId,
        uid,
        ...list.map((c) => c.authorId)
      ])
    );
    emitToUsers(audience, "channel:comment:delete", { channelId, postId, commentId, commentsCount: hydratedPost.commentsCount });
    emitToUsers(audience, "channel:post:update", { channelId, post: hydratedPost });
    res.json({ ok: true, commentsCount: hydratedPost.commentsCount });
  });
  router.post("/channels/:channelId/pin", requireVerified, async (req, res) => {
    const channelId = String(req.params.channelId || "");
    const uid = req.user.uid;
    const channel = db.channels[channelId];
    if (!channel || channel.ownerId !== uid && !channel.admins.includes(uid)) {
      res.status(403).json({ error: "Only channel administrators can pin posts." });
      return;
    }
    if (channel.isBanned) {
      res.status(403).json({ error: "Posts cannot be pinned in a banned channel." });
      return;
    }
    channel.pinnedPostId = req.body?.postId ? String(req.body.postId) : null;
    await persistDb();
    res.json({ channel: decorateChannelForViewer(channel, uid) });
  });
  router.get("/search", (req, res) => {
    const rawQ = String(req.query.q || "").trim().toLowerCase().replace(/^@+/, "");
    const category = String(req.query.category || "all").toLowerCase();
    const viewerUid = req.user?.uid;
    if (!rawQ) {
      return res.json({ people: [], groups: [], channels: [] });
    }
    const people = category === "all" || category === "people" ? Object.values(db.users).filter((u) => {
      if (u.isBanned) return false;
      if (viewerUid && u.uid === viewerUid) return false;
      return u.usernameLowercase.includes(rawQ) || u.displayName.toLowerCase().includes(rawQ) || u.uid.toLowerCase() === rawQ || u.userId && u.userId === rawQ;
    }).sort((a, b) => {
      const aExact = a.usernameLowercase === rawQ || a.userId === rawQ ? 1 : 0;
      const bExact = b.usernameLowercase === rawQ || b.userId === rawQ ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return Number(b.isVerified) - Number(a.isVerified);
    }).slice(0, 25).map((u) => toPublicUser(u, viewerUid)) : [];
    const groups = category === "all" || category === "groups" ? Object.values(db.groups).filter((g) => {
      if (g.isBanned || g.isPrivate) return false;
      return g.usernameLowercase.includes(rawQ) || g.name.toLowerCase().includes(rawQ) || g.groupId.toLowerCase() === rawQ || g.userId && g.userId === rawQ;
    }).sort((a, b) => {
      const aExact = a.usernameLowercase === rawQ || a.userId === rawQ ? 1 : 0;
      const bExact = b.usernameLowercase === rawQ || b.userId === rawQ ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return b.membersCount - a.membersCount;
    }).slice(0, 25).map((g) => decorateGroupForViewer(g, viewerUid)) : [];
    const channels = category === "all" || category === "channels" ? Object.values(db.channels).filter((c) => {
      if (c.isBanned) return false;
      return c.usernameLowercase.includes(rawQ) || c.name.toLowerCase().includes(rawQ) || c.channelId.toLowerCase() === rawQ || c.userId && c.userId === rawQ;
    }).sort((a, b) => {
      const aExact = a.usernameLowercase === rawQ || a.userId === rawQ ? 1 : 0;
      const bExact = b.usernameLowercase === rawQ || b.userId === rawQ ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return b.subscriberCount - a.subscriberCount;
    }).slice(0, 25).map((c) => decorateChannelForViewer(c, viewerUid)) : [];
    res.json({ people, groups, channels });
  });
  router.get("/notifications", requireAuth(false), (req, res) => {
    const list = db.notifications[req.user.uid] || [];
    const unreadCount = list.filter((n) => !n.read).length;
    res.json({ notifications: list, unreadCount });
  });
  router.post("/notifications/:notificationId/read", requireAuth(false), async (req, res) => {
    const list = db.notifications[req.user.uid] || [];
    const target = list.find((n) => n.notificationId === req.params.notificationId);
    if (target) {
      target.read = true;
      await persistDb();
    }
    res.json({ ok: true });
  });
  router.post("/notifications/read-all", requireAuth(false), async (req, res) => {
    const list = db.notifications[req.user.uid] || [];
    for (const n of list) n.read = true;
    await persistDb();
    res.json({ ok: true });
  });
  router.delete("/notifications", requireAuth(false), async (req, res) => {
    db.notifications[req.user.uid] = [];
    await persistDb();
    res.json({ ok: true });
  });
  router.post("/reports", requireVerified, async (req, res) => {
    if (!checkRateLimit(`rep:${req.user.uid}`, 10, 60 * 60 * 1e3)) {
      res.status(429).json({ error: "Report rate limit reached." });
      return;
    }
    const targetType = req.body?.targetType;
    const targetId = String(req.body?.targetId || "");
    const reason = String(req.body?.reason || "").trim();
    const details = String(req.body?.details || "").trim();
    if (!["user", "group", "channel"].includes(targetType) || !targetId || !reason) {
      res.status(400).json({ error: "Report type, target, and reason are required." });
      return;
    }
    let targetLabel = targetId;
    if (targetType === "user" && db.users[targetId]) targetLabel = `@${db.users[targetId].username}`;
    if (targetType === "group" && db.groups[targetId]) {
      const g = db.groups[targetId];
      targetLabel = g.username ? `@${g.username}` : g.name;
    }
    if (targetType === "channel" && db.channels[targetId]) targetLabel = `@${db.channels[targetId].username}`;
    db.reports.unshift({
      reportId: generateId("rep"),
      reporterId: req.user.uid,
      targetType,
      targetId,
      targetLabel,
      reason: reason.slice(0, 120),
      details: details.slice(0, 500),
      status: "open",
      createdAt: Date.now()
    });
    await persistDb();
    res.status(201).json({ ok: true });
  });
  router.get("/admin/stats", requireOwner, (_req, res) => {
    const users = Object.values(db.users);
    const groups = Object.values(db.groups);
    const channels = Object.values(db.channels);
    const totalMessages = Object.values(db.messages).reduce((s, l) => s + l.length, 0) + Object.values(db.groupMessages).reduce((s, l) => s + l.length, 0) + Object.values(db.channelPosts).reduce((s, l) => s + l.length, 0);
    const now = Date.now();
    const virtualNumbersCount = Object.values(db.virtualNumbers || {}).filter((v) => v.status !== "revoked").length;
    const activeOtpsCount = Object.values(db.unknownNumberOtps || {}).filter(
      (o) => !o.used && o.expiresAt > now
    ).length;
    res.json({
      stats: {
        totalUsers: users.length,
        activeUsers: users.filter((u) => !u.isBanned).length,
        totalGroups: groups.length,
        totalChannels: channels.length,
        totalMessages,
        bannedUsers: users.filter((u) => u.isBanned).length,
        bannedGroupsAndChannels: groups.filter((g) => g.isBanned).length + channels.filter((c) => c.isBanned).length,
        openReports: db.reports.filter((r) => r.status === "open").length,
        apkDownloadUrl: db.apkDownloadUrl || "",
        appUpdateVersion: db.appUpdateVersion || "",
        appUpdateSize: db.appUpdateSize || "",
        virtualNumbersCount,
        activeOtpsCount,
        totalBots: users.filter((u) => u.isBot).length
      }
    });
  });
  router.get("/admin/virtual-numbers", requireOwner, (_req, res) => {
    ensureUserIdentityMigrations();
    const now = Date.now();
    const virtualNumbers = Object.values(db.virtualNumbers || {}).filter((v) => v.status !== "revoked").sort((a, b) => b.createdAt - a.createdAt);
    const otps = Object.values(db.unknownNumberOtps || {}).filter((o) => now - o.createdAt <= 24 * 60 * 60 * 1e3).sort((a, b) => b.createdAt - a.createdAt);
    res.json({
      ownerNumber: OWNER_PHONE_FORMATTED,
      virtualNumbers,
      otps
    });
  });
  router.post("/admin/virtual-numbers", requireOwner, async (req, res) => {
    ensureUserIdentityMigrations();
    const rawLocalDigits = String(req.body?.localDigits || "").replace(/\D/g, "");
    const note = String(req.body?.note || "").trim().slice(0, 80);
    const randomMode = Boolean(req.body?.random) || !rawLocalDigits;
    const count = randomMode ? Math.min(Math.max(Number(req.body?.count) || 1, 1), 10) : 1;
    const created = [];
    const now = Date.now();
    if (!randomMode) {
      const parsed = parsePhoneInput(UNKNOWN_COUNTRY_CODE, rawLocalDigits);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      if (parsed.normalized === OWNER_PHONE_NORMALIZED) {
        res.status(400).json({ error: "+888 000 000 is already permanently reserved for the Owner." });
        return;
      }
      if (db.phoneRegistry[parsed.normalized]) {
        res.status(409).json({ error: `${parsed.formatted} is already claimed by an existing user.` });
        return;
      }
      const existing = db.virtualNumbers[parsed.normalized];
      if (existing && existing.status !== "revoked") {
        res.status(409).json({ error: `${parsed.formatted} already exists (${existing.status}).` });
        return;
      }
      const rec = {
        numberNormalized: parsed.normalized,
        formattedNumber: parsed.formatted,
        note,
        status: "available",
        createdBy: req.user.uid,
        createdAt: now,
        assignedToUid: null,
        assignedAt: null
      };
      db.virtualNumbers[parsed.normalized] = rec;
      created.push(rec);
    } else {
      for (let i = 0; i < count; i += 1) {
        let local = "";
        for (let attempt = 0; attempt < 200; attempt += 1) {
          const code = generateSixDigitOtp();
          const norm2 = `${UNKNOWN_COUNTRY_CODE}${code}`;
          if (norm2 !== OWNER_PHONE_NORMALIZED && !db.phoneRegistry[norm2] && (!db.virtualNumbers[norm2] || db.virtualNumbers[norm2].status === "revoked")) {
            local = code;
            break;
          }
        }
        if (!local) continue;
        const norm = `${UNKNOWN_COUNTRY_CODE}${local}`;
        const formatted = `${UNKNOWN_COUNTRY_CODE} ${formatUnknownLocalDigits(local)}`;
        const rec = {
          numberNormalized: norm,
          formattedNumber: formatted,
          note,
          status: "available",
          createdBy: req.user.uid,
          createdAt: now + i,
          assignedToUid: null,
          assignedAt: null
        };
        db.virtualNumbers[norm] = rec;
        created.push(rec);
      }
    }
    if (created.length === 0) {
      res.status(500).json({ error: "Could not generate a unique +888 number. Please retry." });
      return;
    }
    recordAdminLog({
      actorId: req.user.uid,
      actorUsername: req.user.username,
      action: "VIRTUAL_NUMBER_CREATED",
      targetType: "system",
      targetId: created.map((c) => c.numberNormalized).join(","),
      targetLabel: created.map((c) => c.formattedNumber).join(", "),
      details: `Issued ${created.length} Unknown Country (+888) number(s)${note ? ` (${note})` : ""}`
    });
    await persistDb();
    res.status(201).json({ created });
  });
  router.delete("/admin/virtual-numbers/:numberNormalized", requireOwner, async (req, res) => {
    const key = decodeURIComponent(String(req.params.numberNormalized || ""));
    const rec = db.virtualNumbers[key];
    if (!rec) {
      res.status(404).json({ error: "Number not found." });
      return;
    }
    const now = Date.now();
    const affectedUid = rec.assignedToUid || (db.phoneRegistry[key] === key ? null : db.phoneRegistry[key]) || null;
    const affectedUser = affectedUid ? db.users[affectedUid] : void 0;
    const wasUsed = rec.status === "used" || Boolean(affectedUser);
    const formatted = rec.formattedNumber;
    if (db.phoneRegistry[key]) {
      delete db.phoneRegistry[key];
    }
    let removedFromUsername = rec.assignedUsername || null;
    if (affectedUser) {
      removedFromUsername = affectedUser.username;
      if (affectedUser.phoneNormalized === key) {
        affectedUser.phoneCountryCode = "";
        affectedUser.phoneNumber = "";
        affectedUser.phoneNormalized = "";
        affectedUser.updatedAt = now;
      }
      const noticeTitle = "Unknown Country (+888) Number Removed";
      const noticeBody = `Your Unknown Country number ${formatted} has been deleted by the ChatBoat administrator and removed from your account. You can add a new phone number anytime in Settings.`;
      sendOfficialMessage(affectedUser.uid, noticeTitle, noticeBody);
      const notif = addNotification({
        recipientId: affectedUser.uid,
        type: "admin_notice",
        title: noticeTitle,
        body: noticeBody,
        senderId: CB_NOTIFICATIONS_BOT_UID,
        referenceId: affectedUser.uid,
        referenceType: "profile"
      });
      if (notif) {
        emitToUser(affectedUser.uid, "notification:new", notif);
      }
      emitToUsers(Object.keys(db.users), "user:updated", {
        user: toPublicUser(affectedUser)
      });
    }
    for (const otp of Object.values(db.unknownNumberOtps || {})) {
      if (otp.phoneNormalized === key && !otp.used) {
        otp.used = true;
      }
    }
    delete db.virtualNumbers[key];
    recordAdminLog({
      actorId: req.user.uid,
      actorUsername: req.user.username,
      action: "VIRTUAL_NUMBER_DELETED",
      targetType: affectedUser ? "user" : "system",
      targetId: affectedUser ? affectedUser.uid : key,
      targetLabel: formatted,
      details: affectedUser ? `Deleted used +888 number ${formatted} and removed it from @${affectedUser.username}` : `Deleted unused +888 number ${formatted}`
    });
    await persistDb();
    res.json({
      ok: true,
      wasUsed,
      removedFromUsername
    });
  });
  router.delete("/admin/virtual-numbers/otps/:otpId", requireOwner, async (req, res) => {
    const otpId = String(req.params.otpId || "");
    if (db.unknownNumberOtps?.[otpId]) {
      delete db.unknownNumberOtps[otpId];
      await persistDb();
    }
    res.json({ ok: true });
  });
  router.patch("/admin/apk-link", requireOwner, async (req, res) => {
    const raw = typeof req.body?.apkDownloadUrl === "string" ? req.body.apkDownloadUrl.trim() : "";
    if (raw.length > 0) {
      let parsed;
      try {
        parsed = new URL(raw);
      } catch {
        res.status(400).json({ error: "Please enter a valid http:// or https:// APK link." });
        return;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        res.status(400).json({ error: "APK download link must start with http:// or https://." });
        return;
      }
    }
    const previous = db.apkDownloadUrl || "";
    if (raw !== previous) {
      db.apkDownloadUrl = raw;
      recordAdminLog({
        actorId: req.user.uid,
        actorUsername: req.user.username,
        action: "APK_LINK_UPDATED",
        targetType: "system",
        targetId: "apk_download",
        targetLabel: "APK Download Link",
        details: raw ? `Set APK download URL to ${raw}` : "Cleared APK download URL"
      });
      await persistDb();
      emitToUsers(Object.keys(db.users), "app:update", {
        appUpdateVersion: db.appUpdateVersion || "",
        appUpdateSize: db.appUpdateSize || "",
        apkDownloadUrl: db.apkDownloadUrl || ""
      });
    }
    res.json({ apkDownloadUrl: db.apkDownloadUrl || "" });
  });
  router.patch("/admin/app-update", requireOwner, async (req, res) => {
    const rawVersion = String(req.body?.appUpdateVersion ?? req.body?.version ?? "").trim().replace(/^v/i, "");
    const rawSize = String(req.body?.appUpdateSize ?? req.body?.size ?? "").trim().slice(0, 32);
    const rawDownloadUrl = typeof req.body?.apkDownloadUrl === "string" ? req.body.apkDownloadUrl.trim() : typeof req.body?.downloadUrl === "string" ? req.body.downloadUrl.trim() : "";
    if (!rawVersion || !/^\d+(\.\d+){1,3}$/.test(rawVersion)) {
      res.status(400).json({ error: "Please enter a valid version number (e.g. 1.1.4)." });
      return;
    }
    if (!rawSize) {
      res.status(400).json({ error: "Please enter the app size (e.g. 18.5MB)." });
      return;
    }
    if (rawDownloadUrl.length > 0) {
      let parsed;
      try {
        parsed = new URL(rawDownloadUrl);
      } catch {
        res.status(400).json({ error: "Please enter a valid http:// or https:// app download link." });
        return;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        res.status(400).json({ error: "App download link must start with http:// or https://." });
        return;
      }
    }
    const prevVersion = db.appUpdateVersion || "";
    const prevSize = db.appUpdateSize || "";
    const prevUrl = db.apkDownloadUrl || "";
    const nextUrl = rawDownloadUrl.length > 0 ? rawDownloadUrl : prevUrl;
    if (rawVersion !== prevVersion || rawSize !== prevSize || nextUrl !== prevUrl) {
      db.appUpdateVersion = rawVersion;
      db.appUpdateSize = rawSize;
      db.apkDownloadUrl = nextUrl;
      recordAdminLog({
        actorId: req.user.uid,
        actorUsername: req.user.username,
        action: "APP_UPDATE_UPDATED",
        targetType: "system",
        targetId: "app_update",
        targetLabel: `v${rawVersion}`,
        details: `Set app update notification to v${rawVersion} (${rawSize})${nextUrl ? ` \xB7 ${nextUrl}` : ""}`
      });
      await persistDb();
      emitToUsers(Object.keys(db.users), "app:update", {
        appUpdateVersion: db.appUpdateVersion || "",
        appUpdateSize: db.appUpdateSize || "",
        apkDownloadUrl: db.apkDownloadUrl || ""
      });
    }
    res.json({
      appUpdateVersion: db.appUpdateVersion || "",
      appUpdateSize: db.appUpdateSize || "",
      apkDownloadUrl: db.apkDownloadUrl || ""
    });
  });
  router.get("/admin/owner-messaging", requireOwner, (_req, res) => {
    res.json({
      ownerMessageSetting: db.ownerMessageSetting || "everyone",
      ownerAllowedUsernames: db.ownerAllowedUsernames || []
    });
  });
  router.patch("/admin/owner-messaging", requireOwner, async (req, res) => {
    const { ownerMessageSetting, ownerAllowedUsernames } = req.body || {};
    if (ownerMessageSetting && ["everyone", "verified_only", "selected_only"].includes(ownerMessageSetting)) {
      db.ownerMessageSetting = ownerMessageSetting;
    }
    if (Array.isArray(ownerAllowedUsernames)) {
      db.ownerAllowedUsernames = ownerAllowedUsernames.map((u) => String(u || "").trim().toLowerCase().replace(/^@+/, "")).filter((u) => u.length > 0);
    }
    recordAdminLog({
      actorId: req.user.uid,
      actorUsername: req.user.username,
      action: "OWNER_MESSAGING_SETTING_UPDATED",
      targetType: "system",
      targetId: "owner_messaging",
      targetLabel: "Owner Messaging Settings",
      details: `Setting: ${db.ownerMessageSetting}, Allowed users: ${(db.ownerAllowedUsernames || []).join(", ") || "none"}`
    });
    await persistDb();
    res.json({
      ownerMessageSetting: db.ownerMessageSetting || "everyone",
      ownerAllowedUsernames: db.ownerAllowedUsernames || []
    });
  });
  router.get("/admin/users", requireOwner, (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase().replace(/^@/, "");
    const list = Object.values(db.users).filter(
      (u) => !q || u.usernameLowercase.includes(q) || u.displayName.toLowerCase().includes(q) || u.emailLowercase.includes(q) || u.userId && u.userId.includes(q) || u.phoneNumber && u.phoneNumber.toLowerCase().includes(q)
    ).sort((a, b) => b.createdAt - a.createdAt).map((u) => toPrivateUser(u));
    res.json({ users: list });
  });
  router.patch("/admin/users/:uid", requireOwner, async (req, res) => {
    const targetUid = String(req.params.uid || "");
    const target = db.users[targetUid];
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const { isBanned, isVerified, isOfficial, username, displayName, bio, photoURL, botDescription } = req.body || {};
    const changes = [];
    if (!target.isBot && (displayName !== void 0 || bio !== void 0 || photoURL !== void 0 || botDescription !== void 0)) {
      res.status(403).json({ error: "Only official bot information can be edited from this endpoint." });
      return;
    }
    const botMeta = target.isBot ? db.bots?.[target.uid] : void 0;
    if (target.isBot) {
      if (displayName !== void 0) {
        const cleanName = String(displayName).trim();
        if (cleanName.length < 2 || cleanName.length > 60) {
          res.status(400).json({ error: "Bot name must be 2\u201360 characters." });
          return;
        }
        if (cleanName !== target.displayName) {
          target.displayName = cleanName;
          changes.push(`updated bot name to "${cleanName}"`);
        }
      }
      if (bio !== void 0) {
        const cleanBio = String(bio).trim().slice(0, 240);
        if (cleanBio !== target.bio) {
          target.bio = cleanBio;
          if (botMeta) {
            botMeta.about = cleanBio;
            botMeta.updatedAt = Date.now();
          }
          changes.push("updated bot bio");
        }
      }
      if (botDescription !== void 0 && botMeta) {
        const cleanDesc = String(botDescription).trim().slice(0, 512);
        if (cleanDesc !== botMeta.description) {
          botMeta.description = cleanDesc;
          botMeta.updatedAt = Date.now();
          changes.push("updated bot welcome description");
        }
      }
      if (photoURL !== void 0) {
        const cleanPhoto = String(photoURL).trim();
        if (cleanPhoto && !isTrustedHostedImageUrl2(cleanPhoto)) {
          res.status(400).json({ error: "Bot picture must use ChatBoat hosting." });
          return;
        }
        if (cleanPhoto !== target.photoURL) {
          target.photoURL = cleanPhoto;
          changes.push(cleanPhoto ? "updated bot picture" : "removed bot picture");
        }
      }
    }
    if (username !== void 0) {
      const cleanUsername = String(username).trim().replace(/^@/, "");
      const lower = cleanUsername.toLowerCase();
      if (lower !== target.usernameLowercase) {
        if (target.isBot) {
          res.status(403).json({ error: "Bot usernames cannot be changed once created." });
          return;
        }
        if (!isValidOwnerUsername(cleanUsername)) {
          res.status(400).json({
            error: "Username must be 4\u201332 characters using only letters, numbers, and underscores (_)."
          });
          return;
        }
        if (db.usernameRegistry[lower] && db.usernameRegistry[lower] !== target.uid) {
          res.status(409).json({ error: "That username is already taken." });
          return;
        }
        const prev = target.username;
        delete db.usernameRegistry[target.usernameLowercase];
        db.usernameRegistry[lower] = target.uid;
        target.username = lower;
        target.usernameLowercase = lower;
        if (botMeta) {
          botMeta.username = lower;
          botMeta.updatedAt = Date.now();
        }
        changes.push(`changed username @${prev} -> @${lower}`);
        if (!target.isBot && target.uid !== req.user.uid) {
          sendOfficialMessage(
            target.uid,
            "Username Updated",
            `The platform owner updated your username to @${lower}.`
          );
        }
      }
    }
    if (typeof isBanned === "boolean" && isBanned !== target.isBanned) {
      if (target.uid === CB_BOTMOTHER_UID || target.uid === CB_NOTIFICATIONS_BOT_UID) {
        res.status(400).json({ error: "Official system bots cannot be banned." });
        return;
      }
      if (target.uid === req.user.uid) {
        res.status(400).json({ error: "Owner cannot ban their own account." });
        return;
      }
      target.isBanned = isBanned;
      changes.push(isBanned ? "banned account" : "unbanned account");
      if (isBanned) {
        target.isOnline = false;
        disconnectUserSockets(target.uid, "ACCOUNT_BANNED");
      } else {
        sendOfficialMessage(
          target.uid,
          "Account Reinstated",
          "Your ChatBoat account access has been restored by an administrator."
        );
      }
    }
    if (typeof isVerified === "boolean" && isVerified !== target.isVerified) {
      target.isVerified = isVerified;
      changes.push(isVerified ? "granted Verified badge" : "removed Verified badge");
      if (!target.isBot) {
        sendOfficialMessage(
          target.uid,
          isVerified ? "Verified Badge Granted" : "Verified Badge Updated",
          isVerified ? "Congratulations! Your profile has been verified on ChatBoat." : "Your verified badge status was updated by an administrator."
        );
      }
    }
    if (typeof isOfficial === "boolean" && isOfficial !== target.isOfficial) {
      target.isOfficial = isOfficial;
      changes.push(isOfficial ? "granted Official badge" : "removed Official badge");
      if (!target.isBot) {
        sendOfficialMessage(
          target.uid,
          isOfficial ? "Official Status Granted" : "Official Status Updated",
          isOfficial ? "Your account now carries the Official ChatBoat designation." : "Your official designation was updated by an administrator."
        );
      }
    }
    if (changes.length > 0) {
      target.updatedAt = Date.now();
      recordAdminLog({
        actorId: req.user.uid,
        actorUsername: req.user.username,
        action: target.isBot ? "BOT_MODERATION" : "USER_MODERATION",
        targetType: "user",
        targetId: target.uid,
        targetLabel: `@${target.username}`,
        details: changes.join(", ")
      });
      await persistDb();
      emitToUsers(Object.keys(db.users), "user:updated", {
        user: toPublicUser(target)
      });
    }
    res.json({ user: toPrivateUser(target), publicUser: toPublicUser(target, req.user.uid) });
  });
  router.get("/admin/bots", requireOwner, (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase().replace(/^@/, "");
    const list = Object.values(db.users).filter((u) => u.isBot).filter((u) => {
      if (!q) return true;
      const botMeta = db.bots?.[u.uid];
      const ownerUser = botMeta?.ownerUid ? db.users[botMeta.ownerUid] : void 0;
      return u.usernameLowercase.includes(q) || u.displayName.toLowerCase().includes(q) || u.userId && u.userId.includes(q) || (ownerUser?.usernameLowercase?.includes(q) ?? false) || (ownerUser?.displayName?.toLowerCase().includes(q) ?? false);
    }).sort((a, b) => {
      const aSys = a.uid === CB_BOTMOTHER_UID || a.uid === CB_NOTIFICATIONS_BOT_UID ? 0 : 1;
      const bSys = b.uid === CB_BOTMOTHER_UID || b.uid === CB_NOTIFICATIONS_BOT_UID ? 0 : 1;
      if (aSys !== bSys) return aSys - bSys;
      return b.createdAt - a.createdAt;
    }).map((u) => {
      const botMeta = db.bots?.[u.uid];
      const isSystemBot = u.uid === CB_BOTMOTHER_UID || u.uid === CB_NOTIFICATIONS_BOT_UID;
      const ownerUser = botMeta?.ownerUid && botMeta.ownerUid !== "system" ? db.users[botMeta.ownerUid] : void 0;
      return {
        ...toPrivateUser(u),
        botId: botMeta?.botId || u.userId || "",
        ownerUid: botMeta?.ownerUid || (isSystemBot ? "system" : ""),
        ownerUsername: isSystemBot ? "system" : ownerUser?.username || "",
        ownerDisplayName: isSystemBot ? "ChatBoat System" : ownerUser?.displayName || "Unknown Owner",
        isSystemBot,
        commandsCount: Array.isArray(botMeta?.commands) ? botMeta.commands.length : 0,
        webhookActive: Boolean(botMeta?.webhookUrl),
        webhookUrl: botMeta?.webhookUrl || "",
        pendingUpdatesCount: Array.isArray(botMeta?.updates) ? botMeta.updates.length : 0
      };
    });
    res.json({ bots: list });
  });
  router.delete("/admin/bots/:botUid", requireOwner, async (req, res) => {
    const botUid = String(req.params.botUid || "");
    if (botUid === CB_BOTMOTHER_UID || botUid === CB_NOTIFICATIONS_BOT_UID) {
      res.status(400).json({ error: "Official system bots cannot be deleted." });
      return;
    }
    const botUser = db.users[botUid];
    const botMeta = db.bots?.[botUid];
    if (!botUser || !botUser.isBot) {
      res.status(404).json({ error: "Bot not found." });
      return;
    }
    const label = `@${botUser.username}`;
    const affectedUids = collectAffectedParticipantUids(botUid);
    for (const chat of Object.values(db.chats || {})) {
      if (chat.participants.includes(botUid)) {
        chat.activeReplyKeyboard = null;
      }
    }
    if (botMeta?.tokenHash) {
      delete db.botTokenIndex[botMeta.tokenHash];
    }
    delete db.bots[botUid];
    delete db.usernameRegistry[botUser.usernameLowercase];
    if (botUser.userId) delete db.userIdRegistry[botUser.userId];
    delete db.users[botUid];
    for (const [ownerUid, sess] of Object.entries(db.botMotherSessions || {})) {
      if (sess.targetBotUid === botUid) {
        delete db.botMotherSessions[ownerUid];
      }
    }
    recordAdminLog({
      actorId: req.user.uid,
      actorUsername: req.user.username,
      action: "BOT_DELETED",
      targetType: "user",
      targetId: botUid,
      targetLabel: label,
      details: `permanently deleted bot ${label}`
    });
    await persistDb();
    if (affectedUids.length > 0) {
      emitToUsers(affectedUids, "user:updated", { user: toDeletedPublicUser(botUid) });
    }
    res.json({ deleted: true, botUid });
  });
  router.get("/admin/groups", requireOwner, (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase().replace(/^@/, "");
    const list = Object.values(db.groups).filter(
      (g) => !q || g.usernameLowercase.includes(q) || g.name.toLowerCase().includes(q) || g.userId && g.userId.includes(q)
    ).sort((a, b) => b.createdAt - a.createdAt).map((g) => ({
      ...g,
      owner: db.users[g.ownerId] ? toPublicUser(db.users[g.ownerId], req.user.uid) : null
    }));
    res.json({ groups: list });
  });
  router.patch("/admin/groups/:groupId", requireOwner, async (req, res) => {
    const group = db.groups[String(req.params.groupId || "")];
    if (!group) {
      res.status(404).json({ error: "Group not found." });
      return;
    }
    const { isBanned, isVerified, isOfficial } = req.body || {};
    const changes = [];
    const justBanned = typeof isBanned === "boolean" && isBanned && !group.isBanned;
    if (typeof isBanned === "boolean" && isBanned !== group.isBanned) {
      group.isBanned = isBanned;
      changes.push(isBanned ? "banned group" : "unbanned group");
    }
    if (typeof isVerified === "boolean" && isVerified !== group.isVerified) {
      group.isVerified = isVerified;
      changes.push(isVerified ? "granted Verified badge" : "removed Verified badge");
    }
    if (typeof isOfficial === "boolean" && isOfficial !== group.isOfficial) {
      group.isOfficial = isOfficial;
      changes.push(isOfficial ? "granted Official badge" : "removed Official badge");
    }
    if (changes.length > 0) {
      group.updatedAt = Date.now();
      const groupLabel = group.username ? `@${group.username}` : group.name;
      const publicGroupId = group.userId || group.groupId;
      if (justBanned) {
        sendOfficialMessage(
          group.ownerId,
          `Group Suspended: ${group.name}`,
          `Your group ${groupLabel} (ID: ${publicGroupId}) has been banned because it violated ChatBoat's Terms of Service.

If you have any doubts about this ban or believe it was a mistake by the authority, please contact @support using this command:
\`/appeal grp ${publicGroupId}\``
        );
      } else {
        sendOfficialMessage(
          group.ownerId,
          `Group Moderation: ${group.name}`,
          `Platform administration updated ${groupLabel}: ${changes.join(", ")}.`
        );
      }
      recordAdminLog({
        actorId: req.user.uid,
        actorUsername: req.user.username,
        action: "GROUP_MODERATION",
        targetType: "group",
        targetId: group.groupId,
        targetLabel: groupLabel,
        details: changes.join(", ")
      });
      await persistDb();
      const recipients = Array.from(
        /* @__PURE__ */ new Set([
          ...(db.groupMembers[group.groupId] || []).map((m) => m.uid),
          group.ownerId,
          req.user.uid
        ])
      );
      emitToUsers(recipients, "group:updated", {
        groupId: group.groupId,
        name: group.name,
        username: group.username,
        description: group.description,
        photoURL: group.photoURL,
        isOfficial: group.isOfficial,
        isVerified: group.isVerified,
        isBanned: group.isBanned,
        updatedAt: group.updatedAt
      });
    }
    res.json({ group });
  });
  router.get("/admin/channels", requireOwner, (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase().replace(/^@/, "");
    const list = Object.values(db.channels).filter(
      (c) => !q || c.usernameLowercase.includes(q) || c.name.toLowerCase().includes(q) || c.userId && c.userId.includes(q)
    ).sort((a, b) => b.createdAt - a.createdAt).map((c) => ({
      ...c,
      owner: db.users[c.ownerId] ? toPublicUser(db.users[c.ownerId], req.user.uid) : null
    }));
    res.json({ channels: list });
  });
  router.patch("/admin/channels/:channelId", requireOwner, async (req, res) => {
    const channel = db.channels[String(req.params.channelId || "")];
    if (!channel) {
      res.status(404).json({ error: "Channel not found." });
      return;
    }
    const { isBanned, isVerified, isOfficial } = req.body || {};
    const changes = [];
    const justBanned = typeof isBanned === "boolean" && isBanned && !channel.isBanned;
    const justUnbanned = typeof isBanned === "boolean" && !isBanned && channel.isBanned;
    if (typeof isBanned === "boolean" && isBanned !== channel.isBanned) {
      channel.isBanned = isBanned;
      changes.push(isBanned ? "banned channel" : "unbanned channel");
    }
    if (typeof isVerified === "boolean" && isVerified !== channel.isVerified) {
      channel.isVerified = isVerified;
      changes.push(isVerified ? "granted Verified badge" : "removed Verified badge");
    }
    if (typeof isOfficial === "boolean" && isOfficial !== channel.isOfficial) {
      channel.isOfficial = isOfficial;
      changes.push(isOfficial ? "granted Official badge" : "removed Official badge");
    }
    if (changes.length > 0) {
      channel.updatedAt = Date.now();
      const publicChannelId = channel.userId || channel.channelId;
      if (justBanned) {
        sendOfficialMessage(
          channel.ownerId,
          `Channel Suspended: ${channel.name}`,
          `Your channel @${channel.username} (ID: ${publicChannelId}) has been banned because it violated ChatBoat's Terms of Service.

If you have any doubts about this ban or believe it was a mistake by the authority, please contact @support using this command:
\`/appeal cnl ${publicChannelId}\``
        );
      } else if (justUnbanned) {
        const extraChanges = changes.filter((c) => c !== "unbanned channel");
        const extraNote = extraChanges.length > 0 ? `

Additional updates: ${extraChanges.join(", ")}.` : "";
        sendOfficialMessage(
          channel.ownerId,
          `Channel Restored: ${channel.name}`,
          `
Good news! Your channel @${channel.username} (ID: ${publicChannelId}) has been reviewed and is no longer banned.

Access has been fully restored for you, your admins, and all subscribers. You can now publish posts and manage your channel again as usual.

Thank you for your patience. Please continue following ChatBoat's Terms of Service.${extraNote}`
        );
      } else {
        sendOfficialMessage(
          channel.ownerId,
          `Channel Moderation: ${channel.name}`,
          `Platform administration updated @${channel.username}: ${changes.join(", ")}.`
        );
      }
      recordAdminLog({
        actorId: req.user.uid,
        actorUsername: req.user.username,
        action: "CHANNEL_MODERATION",
        targetType: "channel",
        targetId: channel.channelId,
        targetLabel: `@${channel.username}`,
        details: changes.join(", ")
      });
      await persistDb();
      const recipients = Array.from(
        /* @__PURE__ */ new Set([...db.channelSubscribers[channel.channelId] || [], channel.ownerId, req.user.uid])
      );
      emitToUsers(recipients, "channel:updated", {
        channelId: channel.channelId,
        name: channel.name,
        username: channel.username,
        description: channel.description,
        photoURL: channel.photoURL,
        isOfficial: channel.isOfficial,
        isVerified: channel.isVerified,
        isBanned: channel.isBanned,
        updatedAt: channel.updatedAt
      });
    }
    res.json({ channel });
  });
  router.get("/admin/reports", requireOwner, (_req, res) => {
    const enrichedReports = db.reports.map((r) => {
      const reporter = db.users[r.reporterId];
      return {
        ...r,
        reporterName: reporter?.displayName || "Unknown User",
        reporterUsername: reporter?.username || r.reporterId
      };
    });
    const groupedMap = /* @__PURE__ */ new Map();
    for (const rep of enrichedReports) {
      if (rep.targetType !== "user") continue;
      let group = groupedMap.get(rep.targetId);
      if (!group) {
        const targetUser = db.users[rep.targetId];
        group = {
          targetId: rep.targetId,
          user: targetUser ? toPublicUser(targetUser) : null,
          targetLabel: targetUser ? `@${targetUser.username}` : rep.targetLabel,
          isBanned: Boolean(targetUser?.isBanned),
          totalReports: 0,
          openReports: 0,
          latestReportAt: rep.createdAt,
          reasonMap: /* @__PURE__ */ new Map(),
          reports: []
        };
        groupedMap.set(rep.targetId, group);
      }
      group.totalReports += 1;
      if (rep.status === "open") group.openReports += 1;
      if (rep.createdAt > group.latestReportAt) group.latestReportAt = rep.createdAt;
      group.reasonMap.set(rep.reason, (group.reasonMap.get(rep.reason) || 0) + 1);
      group.reports.push(rep);
    }
    const reportedUsers = Array.from(groupedMap.values()).map(({ reasonMap, reports, ...rest }) => ({
      ...rest,
      reports: reports.sort((a, b) => b.createdAt - a.createdAt),
      reasonCounts: Array.from(reasonMap.entries()).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count)
    })).sort((a, b) => {
      if (b.openReports !== a.openReports) return b.openReports - a.openReports;
      return b.latestReportAt - a.latestReportAt;
    });
    res.json({ reports: enrichedReports, reportedUsers });
  });
  router.patch("/admin/reports/:reportId", requireOwner, async (req, res) => {
    const report = db.reports.find((r) => r.reportId === req.params.reportId);
    if (!report) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    const status = req.body?.status;
    if (["open", "reviewed", "dismissed"].includes(status)) {
      report.status = status;
      recordAdminLog({
        actorId: req.user.uid,
        actorUsername: req.user.username,
        action: "REPORT_UPDATE",
        targetType: report.targetType,
        targetId: report.targetId,
        targetLabel: report.targetLabel,
        details: `Marked report as ${status}`
      });
      await persistDb();
    }
    res.json({ report });
  });
  router.get("/admin/logs", requireOwner, (_req, res) => {
    res.json({ logs: db.adminLogs });
  });
  function serializeStory(story, viewerUid) {
    const viewerIds = Object.keys(story.viewedBy || {}).filter((id) => id !== story.authorId);
    const viewedByMe = story.authorId === viewerUid ? true : Boolean(story.viewedBy && story.viewedBy[viewerUid]);
    const likerIds = Object.keys(story.likedBy || {});
    const likedByMe = Boolean(story.likedBy && story.likedBy[viewerUid]);
    return {
      storyId: story.storyId,
      authorId: story.authorId,
      imageURL: story.imageURL,
      caption: story.caption,
      createdAt: story.createdAt,
      expiresAt: story.expiresAt,
      viewsCount: viewerIds.length,
      viewedByMe,
      likesCount: likerIds.length,
      likedByMe
    };
  }
  function findActiveStoryById(storyId, now = Date.now()) {
    if (!db.stories) db.stories = {};
    for (const authorId of Object.keys(db.stories)) {
      const list = getActiveStoriesForUser(authorId, now);
      const found = list.find((s) => s.storyId === storyId);
      if (found) return found;
    }
    return null;
  }
  router.get("/stories", requireAuth(false), async (req, res) => {
    const uid = req.user.uid;
    const now = Date.now();
    const pruned = pruneAllExpiredStories(now);
    if (pruned) {
      await persistDb();
    }
    const myRaw = getActiveStoriesForUser(uid, now);
    const myStories = myRaw.map((s) => serializeStory(s, uid));
    const contactUids = /* @__PURE__ */ new Set();
    for (const chat of Object.values(db.chats)) {
      if (chat.participants.includes(uid) && !chat.deletedFor[uid]) {
        for (const p of chat.participants) {
          if (p !== uid) contactUids.add(p);
        }
      }
    }
    const feed = [];
    for (const authorId of Object.keys(db.stories || {})) {
      if (authorId === uid) continue;
      if (!contactUids.has(authorId)) continue;
      const author = db.users[authorId];
      if (!author || author.isBanned || author.isBot || author.isNonRepliable) continue;
      if (isUserBlockedEitherWay(uid, authorId)) continue;
      const rawList = getActiveStoriesForUser(authorId, now);
      if (rawList.length === 0) continue;
      const stories = rawList.map((s) => serializeStory(s, uid));
      const hasUnviewed = stories.some((s) => !s.viewedByMe);
      const latestAt = stories[stories.length - 1].createdAt;
      feed.push({
        authorId,
        author: toPublicUser(author, uid),
        stories,
        hasUnviewed,
        latestAt
      });
    }
    feed.sort((a, b) => {
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return b.latestAt - a.latestAt;
    });
    res.json({ myStories, feed });
  });
  router.get("/users/:uid/stories", requireAuth(false), async (req, res) => {
    const viewerUid = req.user.uid;
    const targetUid = String(req.params.uid || "").trim();
    const target = db.users[targetUid];
    if (!target || target.isBanned || target.isBot || target.isNonRepliable) {
      res.json({ stories: [] });
      return;
    }
    if (viewerUid !== targetUid && isUserBlockedEitherWay(viewerUid, targetUid)) {
      res.json({ stories: [] });
      return;
    }
    const stories = getActiveStoriesForUser(targetUid, Date.now()).map(
      (s) => serializeStory(s, viewerUid)
    );
    res.json({ stories, author: toPublicUser(target, viewerUid) });
  });
  router.post("/stories", requireVerified, async (req, res) => {
    const uid = req.user.uid;
    const imageURL = typeof req.body?.imageURL === "string" ? req.body.imageURL.trim() : "";
    const caption = typeof req.body?.caption === "string" ? req.body.caption.trim().slice(0, 500) : "";
    if (!imageURL) {
      res.status(400).json({ error: "Please select a photo for your story." });
      return;
    }
    if (!isTrustedHostedImageUrl2(imageURL)) {
      res.status(400).json({ error: "Invalid uploaded story photo URL." });
      return;
    }
    const now = Date.now();
    pruneAllExpiredStories(now);
    const story = {
      storyId: generateId("sty"),
      authorId: uid,
      imageURL,
      caption,
      createdAt: now,
      expiresAt: now + STORY_TTL_MS,
      viewedBy: {},
      likedBy: {}
    };
    if (!db.stories) db.stories = {};
    if (!db.stories[uid]) db.stories[uid] = [];
    db.stories[uid].push(story);
    await persistDb();
    const recipients = Object.values(db.users).filter((u) => !u.isBanned && !u.isBot && !isUserBlockedEitherWay(uid, u.uid)).map((u) => u.uid);
    emitToUsers(recipients, "story:updated", { authorId: uid, storyId: story.storyId });
    res.status(201).json({ story: serializeStory(story, uid) });
  });
  router.post("/stories/:storyId/view", requireAuth(false), async (req, res) => {
    const viewerUid = req.user.uid;
    const story = findActiveStoryById(String(req.params.storyId || ""));
    if (!story) {
      res.status(404).json({ error: "Story not found or expired." });
      return;
    }
    if (viewerUid !== story.authorId && isUserBlockedEitherWay(viewerUid, story.authorId)) {
      res.status(403).json({ error: "Cannot view this story." });
      return;
    }
    if (!story.viewedBy) story.viewedBy = {};
    let recordedNewView = false;
    if (viewerUid !== story.authorId && !story.viewedBy[viewerUid]) {
      story.viewedBy[viewerUid] = Date.now();
      recordedNewView = true;
      await persistDb();
      emitToUser(story.authorId, "story:updated", {
        authorId: story.authorId,
        storyId: story.storyId
      });
    }
    const viewsCount = Object.keys(story.viewedBy).filter((id) => id !== story.authorId).length;
    res.json({ viewsCount, viewedByMe: true, recordedNewView });
  });
  router.post("/stories/:storyId/like", requireAuth(false), async (req, res) => {
    const viewerUid = req.user.uid;
    const story = findActiveStoryById(String(req.params.storyId || ""));
    if (!story) {
      res.status(404).json({ error: "Story not found or expired." });
      return;
    }
    if (viewerUid !== story.authorId && isUserBlockedEitherWay(viewerUid, story.authorId)) {
      res.status(403).json({ error: "Cannot react to this story." });
      return;
    }
    if (!story.likedBy) story.likedBy = {};
    let likedByMe = false;
    if (story.likedBy[viewerUid]) {
      delete story.likedBy[viewerUid];
      likedByMe = false;
    } else {
      story.likedBy[viewerUid] = Date.now();
      likedByMe = true;
    }
    await persistDb();
    emitToUsers([story.authorId, viewerUid], "story:updated", {
      authorId: story.authorId,
      storyId: story.storyId
    });
    res.json({
      likesCount: Object.keys(story.likedBy).length,
      likedByMe
    });
  });
  router.post("/stories/:storyId/comment", requireVerified, async (req, res) => {
    const uid = req.user.uid;
    const story = findActiveStoryById(String(req.params.storyId || ""));
    if (!story) {
      res.status(404).json({ error: "Story not found or expired." });
      return;
    }
    if (story.authorId === uid) {
      res.status(400).json({ error: "You cannot send a story reply to yourself." });
      return;
    }
    const author = db.users[story.authorId];
    if (!author || author.isBanned || author.isNonRepliable) {
      res.status(404).json({ error: "Story author is unavailable." });
      return;
    }
    if (isUserBlockedEitherWay(uid, story.authorId)) {
      res.status(403).json({ error: "Messaging is disabled because one participant blocked the other." });
      return;
    }
    const permission = canUserMessageRecipient2(uid, story.authorId);
    if (!permission.allowed) {
      res.status(403).json({ error: permission.error || "You are not permitted to message this user." });
      return;
    }
    const text = String(req.body?.text || "").trim();
    if (!text || text.length > 1e3) {
      res.status(400).json({ error: "Reply text must be between 1 and 1000 characters." });
      return;
    }
    const sorted = [uid, story.authorId].sort();
    const chatId = `chat_${sorted[0]}_${sorted[1]}`;
    const now = Date.now();
    let chat = db.chats[chatId];
    if (!chat) {
      chat = {
        chatId,
        participants: sorted,
        createdAt: now,
        lastMessage: "",
        lastMessageType: "none",
        lastMessageSenderId: null,
        lastMessageAt: now,
        unreadCounts: { [uid]: 0, [story.authorId]: 0 },
        pinnedBy: {},
        archivedBy: {},
        mutedBy: {},
        clearedAt: {},
        deletedFor: {},
        pinnedMessageId: null
      };
      db.chats[chatId] = chat;
      db.messages[chatId] = [];
    }
    const msg = {
      messageId: generateId("msg"),
      chatId,
      senderId: uid,
      type: "text",
      text,
      imageURL: "",
      imageURLs: [],
      replyTo: {
        messageId: story.storyId,
        senderId: story.authorId,
        senderName: `${author.displayName}'s story`,
        type: "image",
        text: story.caption ? story.caption.slice(0, 140) : "Photo story",
        storyId: story.storyId,
        storyImageURL: story.imageURL,
        storyCaption: story.caption
      },
      forwardedFrom: null,
      reactions: {},
      readBy: [uid],
      createdAt: now,
      editedAt: null,
      deletedAt: null,
      deletedFor: []
    };
    if (!db.messages[chatId]) db.messages[chatId] = [];
    db.messages[chatId].push(msg);
    chat.lastMessage = text.slice(0, 120);
    chat.lastMessageType = "text";
    chat.lastMessageSenderId = uid;
    chat.lastMessageAt = now;
    chat.unreadCounts[story.authorId] = (chat.unreadCounts[story.authorId] || 0) + 1;
    delete chat.deletedFor[uid];
    delete chat.deletedFor[story.authorId];
    if (!chat.mutedBy[story.authorId]) {
      const notif = addNotification({
        recipientId: story.authorId,
        type: "private_message",
        title: `${req.user.displayName} replied to your story`,
        body: text,
        senderId: uid,
        referenceId: chatId,
        referenceType: "chat"
      });
      if (notif) emitToUser(story.authorId, "notification:new", notif);
    }
    await persistDb();
    const sender = db.users[uid];
    emitToUser(story.authorId, "chat:message", {
      chatId,
      message: msg,
      chat: { ...chat, otherUser: toPublicUser(sender, story.authorId) }
    });
    emitToUser(uid, "chat:message", {
      chatId,
      message: msg,
      chat: { ...chat, otherUser: toPublicUser(author, uid) }
    });
    res.status(201).json({ chatId, message: msg });
  });
  router.get("/stories/:storyId/viewers", requireAuth(false), (req, res) => {
    const uid = req.user.uid;
    const story = findActiveStoryById(String(req.params.storyId || ""));
    if (!story) {
      res.status(404).json({ error: "Story not found or expired." });
      return;
    }
    if (story.authorId !== uid && !req.user.isOwner) {
      res.status(403).json({ error: "Only the story author can view the viewers list." });
      return;
    }
    const viewers = Object.entries(story.viewedBy || {}).filter(([viewerId]) => viewerId !== story.authorId).map(([viewerId, viewedAt]) => {
      const viewerUser = db.users[viewerId];
      return {
        uid: viewerId,
        user: viewerUser ? toPublicUser(viewerUser, uid) : null,
        viewedAt: Number(viewedAt) || story.createdAt,
        liked: Boolean(story.likedBy?.[viewerId])
      };
    }).sort((a, b) => b.viewedAt - a.viewedAt);
    res.json({ viewers, viewsCount: viewers.length });
  });
  router.delete("/stories/:storyId", requireAuth(false), async (req, res) => {
    const uid = req.user.uid;
    const storyId = String(req.params.storyId || "");
    const story = findActiveStoryById(storyId);
    if (!story) {
      res.status(404).json({ error: "Story not found or already expired." });
      return;
    }
    if (story.authorId !== uid && !req.user.isOwner) {
      res.status(403).json({ error: "You do not have permission to delete this story." });
      return;
    }
    const list = db.stories?.[story.authorId] || [];
    const remaining = list.filter((s) => s.storyId !== storyId);
    if (remaining.length === 0) {
      delete db.stories[story.authorId];
    } else {
      db.stories[story.authorId] = remaining;
    }
    await persistDb();
    const recipients = Object.values(db.users).filter((u) => !u.isBanned && !u.isBot).map((u) => u.uid);
    emitToUsers(recipients, "story:updated", { authorId: story.authorId, storyId, deleted: true });
    res.json({ deleted: true, storyId });
  });
  router.get("/bot-link/:username", (req, res) => {
    const lower = String(req.params.username || "").trim().replace(/^@+/, "").toLowerCase();
    const botUid = db.usernameRegistry[lower];
    const botUser = botUid ? db.users[botUid] : void 0;
    if (!botUser || !botUser.isBot || botUser.isBanned) {
      res.status(404).json({ error: "Bot not found." });
      return;
    }
    const botMeta = db.bots?.[botUid];
    const startParam = typeof req.query.start === "string" ? req.query.start.trim().slice(0, 64) : "";
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] || req.get("host") || "localhost:3000").split(",")[0].trim();
    const origin = `${proto}://${host}`;
    res.json({
      bot: toPublicUser(botUser),
      startParam,
      deepLink: `${origin}/b/${botUser.username}${startParam ? `?start=${encodeURIComponent(startParam)}` : ""}`,
      commands: botMeta?.commands || [],
      description: botMeta?.description || botUser.bio || ""
    });
  });
  router.get("/docs/bots", (req, res) => {
    const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const host = String(req.headers["x-forwarded-host"] || req.get("host") || "localhost:3000").split(",")[0].trim();
    res.json(getPublicBotApiSpec(`${proto}://${host}`));
  });
  return router;
}

// server/app.ts
var BOT_API_PATH_RE = /^\/bot\d{6,16}:[A-Za-z0-9_-]{10,64}\/[A-Za-z0-9_]+\/?$/;
function createExpressApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use((req, _res, next) => {
    if (/^\/bot\/\d{6,16}:/.test(req.url)) {
      req.url = req.url.replace(/^\/bot\//, "/bot");
    }
    next();
  });
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Requested-With, X-ChatBoat-Bot-Api-Secret-Token"
      );
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
      res.setHeader("Access-Control-Max-Age", "86400");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "5mb" }));
  app.use(cookieParser());
  app.use("/api", async (req, _res, next) => {
    if (req.path !== "/health") {
      await ensureRtdbReady();
      if (!req.path.startsWith("/uploads/")) {
        const isRead = req.method === "GET" || req.method === "HEAD";
        await syncLatestFromRtdbIfStale(isRead ? 600 : 0);
      }
    }
    next();
  });
  const botApiMiddleware = createBotApiMiddleware({ emitToUser, emitToUsers });
  app.use(async (req, res, next) => {
    if (BOT_API_PATH_RE.test(req.path)) {
      await ensureRtdbReady();
      await syncLatestFromRtdbIfStale(0);
      botApiMiddleware(req, res, next);
      return;
    }
    next();
  });
  app.get(["/bot", "/bot/"], (_req, res) => {
    res.redirect(302, "/docs/bots");
  });
  app.get("/bot/:username", (req, res) => {
    res.redirect(301, `/b/${encodeURIComponent(req.params.username)}`);
  });
  app.get(["/api", "/api/"], (_req, res) => {
    res.json({
      ok: true,
      service: "ChatBoat API",
      health: "/api/health",
      botApi: "/bot<TOKEN>/<METHOD>",
      docs: "/docs/bots",
      status: "online"
    });
  });
  app.use(attachAuth);
  app.use("/api", createApiRouter());
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app.use("/api", (err, _req, res, _next) => {
    const status = typeof err?.status === "number" ? err.status : 500;
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    res.status(status).json({ error: message });
  });
  return app;
}

// server/prodEntry.ts
function resolveStaticDistDir() {
  const currentDir = path3.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path3.resolve(process.cwd(), "dist"),
    path3.resolve(currentDir, "dist"),
    currentDir
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path3.join(dir, "index.html"))) {
      return dir;
    }
  }
  return path3.resolve(process.cwd(), "dist");
}
async function startProductionServer() {
  void ensureRtdbReady().catch((err) => {
    console.error("Initial RTDB hydration warning:", err);
  });
  const app = createExpressApp();
  const port = Number(process.env.PORT || 3e3);
  const httpServer = http.createServer(app);
  setupWebSocketServer(httpServer);
  const distDir = resolveStaticDistDir();
  if (fs.existsSync(path3.join(distDir, "index.html"))) {
    app.use(express2.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distDir, "index.html"));
    });
  } else {
    app.get("/", (_req, res) => {
      res.json({
        ok: true,
        service: "ChatBoat Backend",
        message: "API & Bot API endpoints are running. Build frontend into dist/ to serve web UI."
      });
    });
  }
  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`ChatBoat backend running on http://0.0.0.0:${port} (serving ${distDir})`);
  });
}
startProductionServer().catch((err) => {
  console.error("Failed to start ChatBoat backend:", err);
  process.exit(1);
});

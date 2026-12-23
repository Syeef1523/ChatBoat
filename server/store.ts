import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  fetchRtdbState,
  fetchRtdbStateTimestamp,
  pushRtdbState,
  pushRtdbUpload,
} from './rtdb.ts';
import {
  OWNER_PHONE_FORMATTED,
  OWNER_PHONE_NORMALIZED,
  OWNER_USER_ID,
  UNKNOWN_COUNTRY_CODE,
} from '../src/lib/phone.ts';
import type {
  AdminLog,
  BotCommand,
  BotUpdate,
  Channel,
  ChannelComment,
  ChannelPost,
  Chat,
  ChatCategory,
  Group,
  GroupMember,
  GroupMessage,
  ImageMetadata,
  Message,
  NotificationItem,
  NotificationPrefs,
  PrivacyPrefs,
  ReportItem,
  SessionInfo,
  ThemePreference,
  UnknownNumberOtpRecord,
  UserPrivate,
  UserPublic,
  VirtualNumberRecord,
} from '../src/types/chatboat.ts';

export interface StoredUser {
  uid: string;
  userId: string;
  displayName: string;
  username: string;
  usernameLowercase: string;
  email: string;
  emailLowercase: string;
  phoneCountryCode: string;
  phoneNumber: string;
  phoneNormalized: string;
  passwordHash: string;
  emailVerified: boolean;
  profileSetupComplete: boolean;
  photoURL: string;
  bio: string;
  isVerified: boolean;
  isOfficial: boolean;
  isBanned: boolean;
  isOwner: boolean;
  isBot?: boolean;
  isNonRepliable?: boolean;
  isOnline: boolean;
  lastSeen: number;
  themePreference: ThemePreference;
  language: string;
  notificationPrefs: NotificationPrefs;
  privacyPrefs: PrivacyPrefs;
  chatCategories?: ChatCategory[];
  createdAt: number;
  updatedAt: number;
}

export type StoredChannelPost = ChannelPost & {
  viewedBy?: string[];
};

export const STORY_TTL_MS = 24 * 60 * 60 * 1000;

export interface StoredStory {
  storyId: string;
  authorId: string;
  imageURL: string;
  caption: string;
  createdAt: number;
  expiresAt: number;
  viewedBy: Record<string, number>;
  likedBy?: Record<string, number>;
}

export interface VerificationTokenRecord {
  token: string;
  code: string;
  uid: string;
  email: string;
  type: 'verify_email' | 'change_email';
  expiresAt: number;
}

export interface StoredBotMeta {
  botUid: string;
  botId: string;
  ownerUid: string;
  username: string;
  token: string;
  tokenHash: string;
  about: string;
  description: string;
  commands: BotCommand[];
  allowGroups: boolean;
  privacyMode: boolean;
  webhookUrl: string;
  webhookSecret: string;
  lastUpdateId: number;
  updates: BotUpdate[];
  createdAt: number;
  updatedAt: number;
}

export interface BotMotherSession {
  step:
    | 'awaiting_newbot_name'
    | 'awaiting_newbot_username'
    | 'awaiting_setname'
    | 'awaiting_setabout'
    | 'awaiting_setdescription'
    | 'awaiting_setuserpic'
    | 'awaiting_setcommands'
    | 'awaiting_setwebhook';
  targetBotUid?: string;
  tempName?: string;
  updatedAt: number;
}

export interface DatabaseState {
  meta?: {
    updatedAt: number;
    revision: number;
  };
  users: Record<string, StoredUser>;
  usernameRegistry: Record<string, string>;
  emailRegistry: Record<string, string>;
  phoneRegistry: Record<string, string>;
  userIdRegistry: Record<string, string>;
  virtualNumbers: Record<string, VirtualNumberRecord>;
  unknownNumberOtps: Record<string, UnknownNumberOtpRecord>;
  sessions: Record<string, SessionInfo>;
  verificationTokens: Record<string, VerificationTokenRecord>;
  chats: Record<string, Chat>;
  messages: Record<string, Message[]>;
  groups: Record<string, Group>;
  groupUsernameRegistry: Record<string, string>;
  groupMembers: Record<string, GroupMember[]>;
  groupMessages: Record<string, GroupMessage[]>;
  channels: Record<string, Channel>;
  channelUsernameRegistry: Record<string, string>;
  channelSubscribers: Record<string, string[]>;
  channelPosts: Record<string, StoredChannelPost[]>;
  channelComments: Record<string, ChannelComment[]>;
  notifications: Record<string, NotificationItem[]>;
  userBlocks: Record<string, string[]>;
  reports: ReportItem[];
  adminLogs: AdminLog[];
  imageMetadata: Record<string, ImageMetadata>;
  stories: Record<string, StoredStory[]>;
  bots: Record<string, StoredBotMeta>;
  botTokenIndex: Record<string, string>;
  botMotherSessions: Record<string, BotMotherSession>;
  apkDownloadUrl?: string;
  appUpdateVersion?: string;
  appUpdateSize?: string;
  ownerMessageSetting?: 'everyone' | 'verified_only' | 'selected_only';
  ownerAllowedUsernames?: string[];
}

export const IS_SERVERLESS = Boolean(
  typeof window !== 'undefined' ||
    (typeof process !== 'undefined' &&
      (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL))
);

export const DATA_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), 'chatboat-data')
  : path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'chatboat.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const EMPTY_STATE: DatabaseState = {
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
  apkDownloadUrl: '',
  appUpdateVersion: '',
  appUpdateSize: '',
  ownerMessageSetting: 'everyone',
  ownerAllowedUsernames: [],
};

function loadInitialState(): DatabaseState {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const state: DatabaseState = {
        ...EMPTY_STATE,
        ...parsed,
      };
      for (const [chatId, list] of Object.entries(state.messages || {})) {
        if (!Array.isArray(list)) continue;
        state.messages[chatId] = list.filter(
          (m) => !m.deletedAt && m.text !== 'This message was deleted.'
        );
        const chat = state.chats?.[chatId];
        if (chat && chat.lastMessage === 'This message was deleted.') {
          const latest = state.messages[chatId][state.messages[chatId].length - 1];
          chat.lastMessage = latest
            ? latest.type === 'image'
              ? latest.text
                ? `Photo: ${latest.text}`
                : 'Photo'
              : latest.text.slice(0, 120)
            : '';
          chat.lastMessageType = latest ? latest.type : 'none';
          chat.lastMessageSenderId = latest ? latest.senderId : null;
          chat.lastMessageAt = latest ? latest.createdAt : chat.createdAt;
        }
      }
      for (const [groupId, list] of Object.entries(state.groupMessages || {})) {
        if (!Array.isArray(list)) continue;
        state.groupMessages[groupId] = list.filter(
          (m) => !m.deletedAt && m.text !== 'This message was deleted.'
        );
        const group = state.groups?.[groupId];
        if (group && group.lastMessage.endsWith('This message was deleted.')) {
          const latest = state.groupMessages[groupId][state.groupMessages[groupId].length - 1];
          if (!latest) {
            group.lastMessage = 'No messages yet';
            group.lastMessageAt = group.createdAt;
          } else {
            const senderName = state.users?.[latest.senderId]?.displayName || 'Member';
            group.lastMessage =
              latest.type === 'system'
                ? latest.text.slice(0, 100)
                : `${senderName}: ${latest.type === 'image' ? 'Photo' : latest.text.slice(0, 80)}`;
            group.lastMessageAt = latest.createdAt;
          }
        }
      }
      return state;
    }
  } catch (err) {
    console.error('Failed to load ChatBoat database, initializing fresh store:', err);
  }
  return structuredClone(EMPTY_STATE);
}

export const db: DatabaseState = loadInitialState();

export const CB_NOTIFICATIONS_BOT_UID = 'bot_cb_notifications';
export const CB_NOTIFICATIONS_BOT_USERNAME = 'cbnoti';

export const CB_BOTMOTHER_UID = 'bot_cb_botmother';
export const CB_BOTMOTHER_USERNAME = 'botmother';

export const BOTMOTHER_COMMANDS: BotCommand[] = [
  { command: 'newbot', description: 'Create a new bot' },
  { command: 'mybots', description: 'Edit and manage your bots' },
  { command: 'setname', description: 'Change a bot\'s display name' },
  { command: 'setabouttext', description: 'Change bot about info' },
  { command: 'setdescription', description: 'Change bot welcome description' },
  { command: 'setuserpic', description: 'Change bot profile photo' },
  { command: 'setcommands', description: 'Change the list of commands' },
  { command: 'setwebhook', description: 'Configure or remove webhook URL' },
  { command: 'token', description: 'View or copy bot API token' },
  { command: 'revoke', description: 'Revoke and regenerate API token' },
  { command: 'deletebot', description: 'Delete a bot permanently' },
  { command: 'cancel', description: 'Cancel the current operation' },
  { command: 'help', description: 'Show all available commands' },
];

export function generateBotApiToken(botId: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let secret = '';
  for (let i = 0; i < 26; i += 1) {
    secret += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `${botId}:${secret}`;
}

export function hashBotToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyBotTokenConstantTime(token: string, expectedHash: string): boolean {
  if (!token || !expectedHash) return false;
  const actual = Buffer.from(hashBotToken(token), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function ensureSystemBots(): void {
  if (!db.bots || typeof db.bots !== 'object') db.bots = {};
  if (!db.botTokenIndex || typeof db.botTokenIndex !== 'object') db.botTokenIndex = {};
  if (!db.botMotherSessions || typeof db.botMotherSessions !== 'object') db.botMotherSessions = {};

  const now = Date.now();
  const existing = db.users[CB_NOTIFICATIONS_BOT_UID];
  const botUsername = existing?.username || CB_NOTIFICATIONS_BOT_USERNAME;
  const botUsernameLower = botUsername.toLowerCase();
  const botUserId =
    existing?.userId && /^\d{10}$/.test(existing.userId)
      ? existing.userId
      : generateUniqueTenDigitEntityId();
  db.users[CB_NOTIFICATIONS_BOT_UID] = {
    uid: CB_NOTIFICATIONS_BOT_UID,
    userId: botUserId,
    displayName: existing?.displayName || 'CB Notifications',
    username: botUsername,
    usernameLowercase: botUsernameLower,
    email: 'notifications@chatboat.internal',
    emailLowercase: 'notifications@chatboat.internal',
    phoneCountryCode: existing?.phoneCountryCode || '',
    phoneNumber: existing?.phoneNumber || '',
    phoneNormalized: existing?.phoneNormalized || '',
    passwordHash: '',
    emailVerified: true,
    profileSetupComplete: true,
    photoURL: existing?.photoURL || '',
    bio:
      existing?.bio !== undefined
        ? existing.bio
        : 'Official non-repliable notification bot for ChatBoat system messages, security updates, and account notices.',
    isVerified: existing ? Boolean(existing.isVerified) : true,
    isOfficial: existing ? Boolean(existing.isOfficial) : false,
    isBanned: false,
    isOwner: false,
    isBot: true,
    isNonRepliable: true,
    isOnline: false,
    lastSeen: 0,
    themePreference: 'system',
    language: 'en',
    notificationPrefs: {
      privateMessages: true,
      groupMessages: true,
      channelPosts: true,
      groupInvites: true,
      newSubscribers: true,
      adminNotices: true,
      browserPush: false,
    },
    privacyPrefs: {
      showLastSeen: false,
      showOnlineStatus: false,
      allowGroupInvites: false,
      showPhoneNumber: false,
    },
    chatCategories: Array.isArray(existing?.chatCategories) ? existing.chatCategories : [],
    createdAt: existing?.createdAt || now,
    updatedAt: existing?.updatedAt || now,
  };
  db.usernameRegistry[botUsernameLower] = CB_NOTIFICATIONS_BOT_UID;

  // Ensure Official BotMother (@botmother)
  const existingBm = db.users[CB_BOTMOTHER_UID];
  const bmUsername = existingBm?.username || CB_BOTMOTHER_USERNAME;
  const bmUsernameLower = bmUsername.toLowerCase();
  const bmUserId =
    existingBm?.userId && /^\d{10}$/.test(existingBm.userId)
      ? existingBm.userId
      : generateUniqueTenDigitEntityId(new Set([botUserId]));
  db.users[CB_BOTMOTHER_UID] = {
    uid: CB_BOTMOTHER_UID,
    userId: bmUserId,
    displayName: existingBm?.displayName || 'BotMother',
    username: bmUsername,
    usernameLowercase: bmUsernameLower,
    email: 'botmother@chatboat.internal',
    emailLowercase: 'botmother@chatboat.internal',
    phoneCountryCode: '',
    phoneNumber: '',
    phoneNormalized: '',
    passwordHash: '',
    emailVerified: true,
    profileSetupComplete: true,
    photoURL: existingBm?.photoURL || '',
    bio:
      existingBm?.bio !== undefined
        ? existingBm.bio
        : 'BotMother is the official bot to create and manage ChatBoat bots. Send /newbot to begin.',
    isVerified: existingBm ? Boolean(existingBm.isVerified) : true,
    isOfficial: existingBm ? Boolean(existingBm.isOfficial) : false,
    isBanned: false,
    isOwner: false,
    isBot: true,
    isNonRepliable: false,
    isOnline: false,
    lastSeen: 0,
    themePreference: 'system',
    language: 'en',
    notificationPrefs: {
      privateMessages: true,
      groupMessages: true,
      channelPosts: true,
      groupInvites: true,
      newSubscribers: true,
      adminNotices: true,
      browserPush: false,
    },
    privacyPrefs: {
      showLastSeen: false,
      showOnlineStatus: false,
      allowGroupInvites: false,
      showPhoneNumber: false,
    },
    chatCategories: Array.isArray(existingBm?.chatCategories) ? existingBm.chatCategories : [],
    createdAt: existingBm?.createdAt || now,
    updatedAt: existingBm?.updatedAt || now,
  };
  db.usernameRegistry[bmUsernameLower] = CB_BOTMOTHER_UID;
  if (!db.bots[CB_BOTMOTHER_UID]) {
    db.bots[CB_BOTMOTHER_UID] = {
      botUid: CB_BOTMOTHER_UID,
      botId: bmUserId,
      ownerUid: 'system',
      username: bmUsername,
      token: '',
      tokenHash: '',
      about: 'Official ChatBoat bot creator & manager.',
      description:
        'I can help you create and manage ChatBoat bots.\n\nIf you are new to the ChatBoat Bot API, check the documentation at /docs/bots.',
      commands: BOTMOTHER_COMMANDS,
      allowGroups: false,
      privacyMode: true,
      webhookUrl: '',
      webhookSecret: '',
      lastUpdateId: 0,
      updates: [],
      createdAt: now,
      updatedAt: now,
    };
  } else {
    db.bots[CB_BOTMOTHER_UID].botId = bmUserId;
    db.bots[CB_BOTMOTHER_UID].username = bmUsername;
    db.bots[CB_BOTMOTHER_UID].commands = BOTMOTHER_COMMANDS;
    db.bots[CB_BOTMOTHER_UID].allowGroups = false;
  }
}

export const CB_NEWS_CHANNEL_ID = 'chn_cbnews';
export const CB_NEWS_USERNAME = 'cbnews';

export function ensureOfficialNewsChannel(): Channel {
  if (!db.channels || typeof db.channels !== 'object') db.channels = {};
  if (!db.channelUsernameRegistry || typeof db.channelUsernameRegistry !== 'object') db.channelUsernameRegistry = {};
  if (!db.channelSubscribers || typeof db.channelSubscribers !== 'object') db.channelSubscribers = {};
  if (!db.channelPosts || typeof db.channelPosts !== 'object') db.channelPosts = {};
  if (!db.channelComments || typeof db.channelComments !== 'object') db.channelComments = {};

  const now = Date.now();
  const ownerUser = Object.values(db.users || {}).find((u) => u.isOwner && !u.isBanned) || null;
  const fallbackOwnerUid = ownerUser?.uid || CB_NOTIFICATIONS_BOT_UID;

  const existingId =
    db.channelUsernameRegistry[CB_NEWS_USERNAME] ||
    (db.channels[CB_NEWS_CHANNEL_ID] ? CB_NEWS_CHANNEL_ID : '');
  let channel = existingId ? db.channels[existingId] : undefined;

  if (!channel) {
    const welcomePostId = 'post_cbnews_welcome';
    const welcomeText =
      'Welcome to @cbnews — the official ChatBoat channel for platform announcements, feature releases, and important updates.';
    const initialSubs = ownerUser ? [ownerUser.uid] : [];
    const initialAdmins = ownerUser ? [ownerUser.uid] : [];

    channel = {
      channelId: CB_NEWS_CHANNEL_ID,
      userId: generateUniqueTenDigitEntityId(),
      name: 'ChatBoat News',
      username: CB_NEWS_USERNAME,
      usernameLowercase: CB_NEWS_USERNAME,
      description: 'Official ChatBoat announcements, feature releases, and community news.',
      photoURL: '',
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
      updatedAt: now,
    };

    db.channels[CB_NEWS_CHANNEL_ID] = channel;
    db.channelUsernameRegistry[CB_NEWS_USERNAME] = CB_NEWS_CHANNEL_ID;
    db.channelSubscribers[CB_NEWS_CHANNEL_ID] = initialSubs;
    db.channelPosts[CB_NEWS_CHANNEL_ID] = [
      {
        postId: welcomePostId,
        channelId: CB_NEWS_CHANNEL_ID,
        authorId: fallbackOwnerUid,
        type: 'text',
        text: welcomeText,
        imageURL: '',
        imageURLs: [],
        reactions: {},
        views: Math.max(1, initialSubs.length),
        viewedBy: ownerUser ? [`u:${ownerUser.uid}`] : [],
        createdAt: now,
        editedAt: null,
        deletedAt: null,
      },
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

let writePending = false;
let writing = false;
let rtdbHydrated = false;
let rtdbDeniedWarned = false;
let hasLocalWrites = false;
let lastRtdbCheckAt = 0;

function getMaxDbTimestamp(state: Partial<DatabaseState>): number {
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

function applyRemoteStateInPlace(remoteDb: Partial<DatabaseState>): void {
  const merged = structuredClone(EMPTY_STATE);
  Object.assign(merged, remoteDb);
  for (const key of Object.keys(db) as (keyof DatabaseState)[]) {
    delete db[key];
  }
  Object.assign(db, merged);
  ensureSystemBots();
  ensureUserIdentityMigrations();
  ensureOfficialNewsChannel();
}

async function writeLocalCache(serialized: string): Promise<void> {
  try {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmpFile, serialized, 'utf-8');
    await fs.promises.rename(tmpFile, DATA_FILE);
  } catch {
    // Best-effort cache; cloud persistence via RTDB remains authoritative
  }
}

async function syncPendingLocalUploadsToRtdb(): Promise<void> {
  for (const meta of Object.values(db.imageMetadata || {})) {
    if (!meta.url.startsWith('/api/uploads/')) continue;
    const filename = path.basename(meta.url);
    const filePath = path.join(UPLOADS_DIR, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const buf = await fs.promises.readFile(filePath);
      const ext = path.extname(filename).replace('.', '').toLowerCase() || 'jpg';
      await pushRtdbUpload(meta.imageId, {
        ext,
        mimeType: meta.mimeType || 'image/jpeg',
        base64: buf.toString('base64'),
        sizeBytes: buf.length,
        createdAt: meta.createdAt || Date.now(),
      });
    } catch {
      // ignore individual file errors
    }
  }
}

export async function hydrateDbFromRtdb(): Promise<void> {
  const res = await fetchRtdbState();
  lastRtdbCheckAt = Date.now();
  if (res.status === 'denied') {
    if (!rtdbDeniedWarned) {
      rtdbDeniedWarned = true;
      console.warn('Firebase RTDB permission denied — update Realtime Database rules to enable cloud persistence.');
    }
    return;
  }
  if (res.status === 'error') {
    return;
  }

  rtdbDeniedWarned = false;
  if (res.data && res.data.payload) {
    try {
      const remoteDb = JSON.parse(res.data.payload) as Partial<DatabaseState>;
      const remoteUpdatedAt = res.data.updatedAt || remoteDb.meta?.updatedAt || 0;
      const localUpdatedAt = db.meta?.updatedAt || 0;
      if (!hasLocalWrites && (remoteUpdatedAt > localUpdatedAt || (res.data.revision || 0) > (db.meta?.revision || 0))) {
        applyRemoteStateInPlace(remoteDb);
        await writeLocalCache(JSON.stringify(db, null, 2));
        rtdbHydrated = true;
        return;
      }
    } catch (err) {
      console.error('Failed to parse Firebase RTDB state:', err);
    }
  }

  // RTDB is empty or local state is strictly newer — seed/sync RTDB
  const now = Date.now();
  db.meta = {
    updatedAt: Math.max(now, getMaxDbTimestamp(db)),
    revision: Math.max(1, (db.meta?.revision || 0) + 1),
  };
  const serialized = JSON.stringify(db);
  const pushStatus = await pushRtdbState({
    updatedAt: db.meta.updatedAt,
    revision: db.meta.revision,
    payload: serialized,
  });
  if (pushStatus === 'ok') {
    rtdbHydrated = true;
    await writeLocalCache(JSON.stringify(db, null, 2));
    await syncPendingLocalUploadsToRtdb();
  }
}

let hydratePromise: Promise<void> | null = null;

export async function ensureRtdbReady(): Promise<void> {
  if (rtdbHydrated) return;
  if (!hydratePromise) {
    hydratePromise = hydrateDbFromRtdb().finally(() => {
      hydratePromise = null;
    });
  }
  await hydratePromise;
}

export async function syncLatestFromRtdbIfStale(maxAgeMs = IS_SERVERLESS ? 1500 : 8000): Promise<void> {
  if (writing) return;
  const now = Date.now();
  if (now - lastRtdbCheckAt < maxAgeMs) return;
  lastRtdbCheckAt = now;

  if (!rtdbHydrated) {
    await ensureRtdbReady();
    return;
  }

  const tsRes = await fetchRtdbStateTimestamp();
  if (tsRes.status !== 'ok' || tsRes.data === null) return;
  if (tsRes.data <= (db.meta?.updatedAt || 0)) return;

  const fullRes = await fetchRtdbState();
  if (fullRes.status === 'ok' && fullRes.data?.payload) {
    try {
      const remoteDb = JSON.parse(fullRes.data.payload) as Partial<DatabaseState>;
      applyRemoteStateInPlace(remoteDb);
      await writeLocalCache(JSON.stringify(db, null, 2));
    } catch {
      // ignore malformed remote payload
    }
  }
}

export async function persistDb(): Promise<void> {
  hasLocalWrites = true;
  if (writing) {
    writePending = true;
    return;
  }
  writing = true;
  try {
    db.meta = {
      updatedAt: Date.now(),
      revision: (db.meta?.revision || 0) + 1,
    };
    const pretty = JSON.stringify(db, null, 2);
    await writeLocalCache(pretty);

    const status = await pushRtdbState({
      updatedAt: db.meta.updatedAt,
      revision: db.meta.revision,
      payload: JSON.stringify(db),
    });
    if (status === 'ok') {
      if (!rtdbHydrated) {
        rtdbHydrated = true;
        rtdbDeniedWarned = false;
        void syncPendingLocalUploadsToRtdb();
      }
    } else if (status === 'denied' && !rtdbDeniedWarned) {
      rtdbDeniedWarned = true;
      console.warn('Firebase RTDB write denied — update Realtime Database rules to enable cloud persistence.');
    }
  } catch (err) {
    console.error('Error persisting ChatBoat store:', err);
  } finally {
    writing = false;
    if (writePending) {
      writePending = false;
      await persistDb();
    }
  }
}

export function generateId(prefix = ''): string {
  const raw = crypto.randomBytes(10).toString('hex');
  return prefix ? `${prefix}_${raw}` : raw;
}

function deterministicEightDigitFallback(uid: string, usedIds: Set<string>): string {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let candidateNum = (hash >>> 0) % 100000000;
  for (let attempt = 0; attempt < 10000; attempt += 1) {
    const id = candidateNum.toString().padStart(8, '0');
    if (id !== OWNER_USER_ID && !usedIds.has(id)) {
      return id;
    }
    candidateNum = (candidateNum + 7919) % 100000000;
  }
  return generateUniqueEightDigitUserId();
}

export function generateUniqueEightDigitUserId(): string {
  for (let i = 0; i < 200; i += 1) {
    const buf = crypto.randomBytes(4);
    const num = (((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]) >>> 0) % 100000000;
    const candidate = num.toString().padStart(8, '0');
    if (candidate !== OWNER_USER_ID && !db.userIdRegistry[candidate]) {
      return candidate;
    }
  }
  for (let n = 10000002; n < 99999999; n += 1) {
    const candidate = n.toString().padStart(8, '0');
    if (candidate !== OWNER_USER_ID && !db.userIdRegistry[candidate]) {
      return candidate;
    }
  }
  return '99999999';
}

export function collectUsedTenDigitEntityIds(extraUsed?: Set<string>): Set<string> {
  const used = new Set<string>(extraUsed || []);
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

export function generateUniqueTenDigitEntityId(extraUsed?: Set<string>): string {
  const used = collectUsedTenDigitEntityIds(extraUsed);
  for (let i = 0; i < 400; i += 1) {
    const buf = crypto.randomBytes(6);
    const high = ((buf[0] << 8) | buf[1]) >>> 0;
    const low = ((buf[2] << 24) | (buf[3] << 16) | (buf[4] << 8) | buf[5]) >>> 0;
    const combined = high * 4294967296 + low;
    const num = 1000000000 + (combined % 9000000000);
    const candidate = String(num);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  for (let n = 1000000000; n <= 9999999999; n += 1) {
    const candidate = String(n);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return '9999999999';
}

export function generateSixDigitOtp(): string {
  const buf = crypto.randomBytes(4);
  const num = 100000 + ((((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]) >>> 0) % 900000);
  return num.toString();
}

export function ensureUserIdentityMigrations(): void {
  if (!db.userIdRegistry || typeof db.userIdRegistry !== 'object') db.userIdRegistry = {};
  if (!db.phoneRegistry || typeof db.phoneRegistry !== 'object') db.phoneRegistry = {};
  if (!db.virtualNumbers || typeof db.virtualNumbers !== 'object') db.virtualNumbers = {};
  if (!db.unknownNumberOtps || typeof db.unknownNumberOtps !== 'object') db.unknownNumberOtps = {};

  const nextUserIdRegistry: Record<string, string> = {};
  const nextPhoneRegistry: Record<string, string> = {};
  const usedEightDigitIds = new Set<string>([OWNER_USER_ID]);
  const usedTenDigitIds = new Set<string>();

  const ownerEmail = (process.env.OWNER_EMAIL || 'syeef021@gmail.com').trim().toLowerCase();
  const sortedUsers = Object.values(db.users || {}).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  for (const u of sortedUsers) {
    if (!u.privacyPrefs) {
      u.privacyPrefs = defaultPrivacyPrefs();
    } else if (typeof u.privacyPrefs.showPhoneNumber !== 'boolean') {
      u.privacyPrefs.showPhoneNumber = !u.isBot;
    }
    if (!Array.isArray(u.chatCategories)) {
      u.chatCategories = [];
    }

    if (typeof u.phoneCountryCode !== 'string') u.phoneCountryCode = '';
    if (typeof u.phoneNumber !== 'string') u.phoneNumber = '';
    if (typeof u.phoneNormalized !== 'string') u.phoneNormalized = '';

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

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function defaultNotificationPrefs(): NotificationPrefs {
  return {
    privateMessages: true,
    groupMessages: true,
    channelPosts: true,
    groupInvites: true,
    newSubscribers: true,
    adminNotices: true,
    browserPush: false,
  };
}

export function defaultPrivacyPrefs(): PrivacyPrefs {
  return {
    showLastSeen: true,
    showOnlineStatus: true,
    allowGroupInvites: true,
    showPhoneNumber: true,
  };
}

export const PRESENCE_ONLINE_TTL_MS = 45_000;

export function isUserEffectivelyOnline(user: StoredUser, now = Date.now()): boolean {
  if (user.isBot) return false;
  if (user.isBanned) return false;
  if (!user.isOnline) return false;
  const lastActive = Number(user.lastSeen || 0);
  if (!lastActive) return false;
  return now - lastActive <= PRESENCE_ONLINE_TTL_MS;
}

export function toPublicUser(user: StoredUser, viewerUid?: string): UserPublic {
  const isSelfOrOwner = viewerUid === user.uid || (viewerUid ? db.users[viewerUid]?.isOwner : false);
  const showPhonePublicly = user.privacyPrefs?.showPhoneNumber !== false && Boolean(user.phoneNumber);
  const canSeeOnline = isSelfOrOwner || user.privacyPrefs.showOnlineStatus;
  const canSeeLastSeen = isSelfOrOwner || user.privacyPrefs.showLastSeen;
  const effectivelyOnline = isUserEffectivelyOnline(user);
  const blocked =
    Boolean(viewerUid && viewerUid !== user.uid && isUserBlockedEitherWay(viewerUid, user.uid));
  const activeStories =
    user.isBot || user.isNonRepliable || user.isBanned || blocked
      ? []
      : getActiveStoriesForUser(user.uid);
  const storyCount = activeStories.length;
  const hasUnviewedStories =
    storyCount > 0
      ? viewerUid && viewerUid !== user.uid
        ? activeStories.some((s) => !s.viewedBy?.[viewerUid])
        : true
      : false;
  const botMeta = user.isBot ? db.bots?.[user.uid] : undefined;
  return {
    uid: user.uid,
    userId: user.userId || '',
    displayName: user.displayName,
    username: user.username,
    usernameLowercase: user.usernameLowercase,
    phoneNumber: showPhonePublicly ? user.phoneNumber : '',
    phoneCountryCode: showPhonePublicly ? user.phoneCountryCode : '',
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
    ...(botMeta
      ? {
          botCommands: Array.isArray(botMeta.commands) ? botMeta.commands : [],
          botDescription: botMeta.description || '',
        }
      : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function toDeletedPublicUser(uid: string): UserPublic {
  return {
    uid,
    userId: '',
    displayName: 'Deleted User',
    username: '',
    usernameLowercase: '',
    phoneNumber: '',
    phoneCountryCode: '',
    photoURL: '',
    bio: '',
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
    updatedAt: 0,
  };
}

export function collectAffectedParticipantUids(targetUid: string): string[] {
  const uids = new Set<string>();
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

export function toPrivateUser(user: StoredUser): UserPrivate {
  const showPhonePublicly = user.privacyPrefs?.showPhoneNumber !== false && Boolean(user.phoneNumber);
  const effectivelyOnline = isUserEffectivelyOnline(user);
  const activeStories =
    user.isBot || user.isNonRepliable || user.isBanned
      ? []
      : getActiveStoriesForUser(user.uid);
  const storyCount = activeStories.length;
  const botMeta = user.isBot ? db.bots?.[user.uid] : undefined;
  return {
    uid: user.uid,
    userId: user.userId || '',
    displayName: user.displayName,
    username: user.username,
    usernameLowercase: user.usernameLowercase,
    email: user.email,
    emailVerified: user.emailVerified,
    profileSetupComplete: user.profileSetupComplete,
    phoneNumber: showPhonePublicly ? user.phoneNumber : '',
    phoneCountryCode: showPhonePublicly ? user.phoneCountryCode : '',
    ownPhoneNumber: user.phoneNumber || '',
    ownPhoneCountryCode: user.phoneCountryCode || '',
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
    ...(botMeta
      ? {
          botCommands: Array.isArray(botMeta.commands) ? botMeta.commands : [],
          botDescription: botMeta.description || '',
        }
      : {}),
    themePreference: user.themePreference,
    language: user.language,
    notificationPrefs: user.notificationPrefs,
    privacyPrefs: {
      ...defaultPrivacyPrefs(),
      ...user.privacyPrefs,
    },
    chatCategories: Array.isArray(user.chatCategories) ? user.chatCategories : [],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'syeef021@gmail.com').trim().toLowerCase();

export function syncOwnerPrivilege(user: StoredUser): boolean {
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

export function isUserBlockedEitherWay(uidA: string, uidB: string): boolean {
  const aBlocks = db.userBlocks[uidA] || [];
  const bBlocks = db.userBlocks[uidB] || [];
  return aBlocks.includes(uidB) || bBlocks.includes(uidA);
}

const RESERVED_USERNAMES = new Set(['__proto__', 'constructor', 'prototype']);

export function isValidSixLetterUsername(username: string): boolean {
  return /^[A-Za-z0-9_]{6}$/.test(username) && !RESERVED_USERNAMES.has(username.toLowerCase());
}

export function isValidOwnerUsername(username: string): boolean {
  return /^[A-Za-z0-9_]{4,32}$/.test(username) && !RESERVED_USERNAMES.has(username.toLowerCase());
}

export function isValidUsernameForUser(username: string, allowOwnerRule: boolean): boolean {
  return allowOwnerRule ? isValidOwnerUsername(username) : isValidSixLetterUsername(username);
}

export function isValidEntityUsername(username: string, allowOwnerRule = false): boolean {
  const pattern = allowOwnerRule ? /^[a-zA-Z0-9_]{4,24}$/ : /^[a-zA-Z0-9_]{6,24}$/;
  return pattern.test(username) && !RESERVED_USERNAMES.has(username.toLowerCase());
}

export function addNotification(params: {
  recipientId: string;
  type: NotificationItem['type'];
  title: string;
  body: string;
  senderId: string | null;
  referenceId: string;
  referenceType: NotificationItem['referenceType'];
}): NotificationItem | null {
  const recipient = db.users[params.recipientId];
  if (!recipient || recipient.isBanned) return null;

  const prefs = recipient.notificationPrefs;
  if (params.type === 'private_message' && !prefs.privateMessages) return null;
  if (params.type === 'group_message' && !prefs.groupMessages) return null;
  if (params.type === 'channel_post' && !prefs.channelPosts) return null;
  if (params.type === 'group_invite' && !prefs.groupInvites) return null;
  if (params.type === 'new_subscriber' && !prefs.newSubscribers) return null;
  if (params.type === 'admin_notice' && !prefs.adminNotices) return null;

  const item: NotificationItem = {
    notificationId: generateId('notif'),
    recipientId: params.recipientId,
    type: params.type,
    title: params.title,
    body: params.body.slice(0, 180),
    senderId: params.senderId,
    referenceId: params.referenceId,
    referenceType: params.referenceType,
    read: false,
    createdAt: Date.now(),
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

export function recordAdminLog(params: {
  actorId: string;
  actorUsername: string;
  action: string;
  targetType: AdminLog['targetType'];
  targetId: string;
  targetLabel: string;
  details: string;
}): AdminLog {
  const log: AdminLog = {
    logId: generateId('alog'),
    actorId: params.actorId,
    actorUsername: params.actorUsername,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    targetLabel: params.targetLabel,
    details: params.details,
    createdAt: Date.now(),
  };
  db.adminLogs.unshift(log);
  if (db.adminLogs.length > 500) {
    db.adminLogs = db.adminLogs.slice(0, 500);
  }
  return log;
}

export function ensureNotificationBotChat(recipientUid: string): boolean {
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
  const title = 'ChatBoat Official Notifications';
  const body =
    'Official account updates, verification notices, security alerts, and system announcements will be delivered here. Replies are disabled for this bot.';
  const formattedText = `${title}\n${body}`;

  db.chats[chatId] = {
    chatId,
    participants: sorted,
    createdAt: now,
    lastMessage: formattedText.replace(/\s+/g, ' ').slice(0, 120),
    lastMessageType: 'text',
    lastMessageSenderId: CB_NOTIFICATIONS_BOT_UID,
    lastMessageAt: now,
    unreadCounts: { [CB_NOTIFICATIONS_BOT_UID]: 0, [recipientUid]: 1 },
    pinnedBy: {},
    archivedBy: {},
    mutedBy: {},
    clearedAt: {},
    deletedFor: {},
    pinnedMessageId: null,
  };

  db.messages[chatId] = [
    {
      messageId: generateId('msg'),
      chatId,
      senderId: CB_NOTIFICATIONS_BOT_UID,
      type: 'text',
      text: formattedText,
      imageURL: '',
      replyTo: null,
      forwardedFrom: null,
      reactions: {},
      readBy: [CB_NOTIFICATIONS_BOT_UID],
      createdAt: now,
      editedAt: null,
      deletedAt: null,
      deletedFor: [],
    },
  ];

  return true;
}

export function deliverOfficialBotMessage(
  recipientUid: string,
  title: string,
  body: string
): { chatId: string; chat: Chat; message: Message } | null {
  ensureSystemBots();
  const recipient = db.users[recipientUid];
  const bot = db.users[CB_NOTIFICATIONS_BOT_UID];
  if (!recipient || !bot || recipientUid === CB_NOTIFICATIONS_BOT_UID) return null;

  const sorted = [CB_NOTIFICATIONS_BOT_UID, recipientUid].sort();
  const chatId = `chat_${sorted[0]}_${sorted[1]}`;
  const now = Date.now();
  const formattedText = title ? `${title}\n${body}` : body;

  let chat = db.chats[chatId];
  if (!chat) {
    chat = {
      chatId,
      participants: sorted,
      createdAt: now,
      lastMessage: formattedText.slice(0, 120),
      lastMessageType: 'text',
      lastMessageSenderId: CB_NOTIFICATIONS_BOT_UID,
      lastMessageAt: now,
      unreadCounts: { [CB_NOTIFICATIONS_BOT_UID]: 0, [recipientUid]: 0 },
      pinnedBy: {},
      archivedBy: {},
      mutedBy: {},
      clearedAt: {},
      deletedFor: {},
      pinnedMessageId: null,
    };
    db.chats[chatId] = chat;
  }

  const msg: Message = {
    messageId: generateId('msg'),
    chatId,
    senderId: CB_NOTIFICATIONS_BOT_UID,
    type: 'text',
    text: formattedText,
    imageURL: '',
    replyTo: null,
    forwardedFrom: null,
    reactions: {},
    readBy: [CB_NOTIFICATIONS_BOT_UID],
    createdAt: now,
    editedAt: null,
    deletedAt: null,
    deletedFor: [],
  };

  if (!db.messages[chatId]) db.messages[chatId] = [];
  db.messages[chatId].push(msg);

  chat.lastMessage = formattedText.replace(/\s+/g, ' ').slice(0, 120);
  chat.lastMessageType = 'text';
  chat.lastMessageSenderId = CB_NOTIFICATIONS_BOT_UID;
  chat.lastMessageAt = now;
  chat.unreadCounts[recipientUid] = (chat.unreadCounts[recipientUid] || 0) + 1;
  delete chat.deletedFor[recipientUid];

  return {
    chatId,
    chat: { ...chat, otherUser: toPublicUser(bot, recipientUid) },
    message: msg,
  };
}

export function pruneAllExpiredStories(now = Date.now()): boolean {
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
    const active = list.filter((s) => s && typeof s.expiresAt === 'number' && s.expiresAt > now);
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

export function getActiveStoriesForUser(authorId: string, now = Date.now()): StoredStory[] {
  if (!db.stories) db.stories = {};
  const list = db.stories[authorId];
  if (!Array.isArray(list) || list.length === 0) return [];
  const active = list
    .filter((s) => s && typeof s.expiresAt === 'number' && s.expiresAt > now)
    .sort((a, b) => a.createdAt - b.createdAt);
  if (active.length !== list.length) {
    if (active.length === 0) {
      delete db.stories[authorId];
    } else {
      db.stories[authorId] = active;
    }
  }
  return active;
}

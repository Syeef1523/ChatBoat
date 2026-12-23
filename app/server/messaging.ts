import {
  addNotification,
  CB_BOTMOTHER_UID,
  CB_NOTIFICATIONS_BOT_UID,
  db,
  generateId,
  isUserBlockedEitherWay,
  OWNER_EMAIL,
  persistDb,
  toPublicUser,
  type StoredUser,
} from './store.ts';
import {
  buildBotMessageUpdate,
  enqueueBotUpdate,
  handleBotMotherMessage,
  shouldBotReceiveGroupMessage,
} from './bots.ts';
import type { Chat, Group, GroupMessage, Message } from '../src/types/chatboat.ts';

function isTrustedHostedImageUrl(url: string): boolean {
  if (!url) return true;
  return Object.values(db.imageMetadata).some((meta) => meta.url === url);
}

function canUserMessageRecipient(senderUid: string, recipientUid: string): { allowed: boolean; error?: string } {
  const recipient = db.users[recipientUid];
  if (!recipient) return { allowed: true };
  const isRecipientOwner = recipient.isOwner || recipient.emailLowercase === OWNER_EMAIL;
  if (!isRecipientOwner) return { allowed: true };

  const sender = db.users[senderUid];
  if (!sender) return { allowed: false, error: 'Sender account not found.' };
  if (sender.isOwner || senderUid === recipientUid) return { allowed: true };

  const setting = db.ownerMessageSetting || 'everyone';
  if (setting === 'verified_only') {
    if (sender.isVerified || sender.isOfficial) return { allowed: true };
    return { allowed: false, error: 'The owner only accepts messages from verified users.' };
  }
  if (setting === 'selected_only') {
    const allowedList = db.ownerAllowedUsernames || [];
    if (allowedList.includes(sender.usernameLowercase)) return { allowed: true };
    return { allowed: false, error: 'The owner only accepts messages from selected usernames.' };
  }
  return { allowed: true };
}

export async function sendPrivateMessageCore(
  senderUser: StoredUser,
  params: {
    chatId: string;
    type?: string;
    text?: string;
    imageURL?: string;
    imageURLs?: string[];
    replyToId?: string | null;
    forwardedFrom?: { name?: string; username?: string } | null;
  },
  callbacks: {
    emitToUser: (uid: string, event: string, payload: unknown) => void;
    emitToUsers: (uids: string[], event: string, payload: unknown) => void;
  }
): Promise<{ ok: true; message: Message; chat: Chat } | { ok: false; status: number; error: string }> {
  const uid = senderUser.uid;
  const chatId = String(params.chatId || '');
  const chat = db.chats[chatId];
  if (!chat || !chat.participants.includes(uid)) {
    return { ok: false, status: 403, error: 'You are not a participant in this conversation.' };
  }

  const otherUid = chat.participants.find((p) => p !== uid)!;
  const otherUser = db.users[otherUid];
  if (!otherUser) {
    return { ok: false, status: 403, error: 'Cannot send messages to a deleted account.' };
  }
  if (otherUser.isBanned) {
    return { ok: false, status: 403, error: 'Recipient account is unavailable.' };
  }
  if (otherUser.isNonRepliable || otherUid === CB_NOTIFICATIONS_BOT_UID) {
    return { ok: false, status: 403, error: 'CB Notifications is a non-repliable bot. Replies are disabled.' };
  }
  if (isUserBlockedEitherWay(uid, otherUid)) {
    return { ok: false, status: 403, error: 'Messaging is disabled because one participant blocked the other.' };
  }

  const permission = canUserMessageRecipient(uid, otherUid);
  if (!permission.allowed) {
    return { ok: false, status: 403, error: permission.error || 'You are not permitted to message the owner.' };
  }

  const type = params.type === 'image' ? 'image' : 'text';
  const text = String(params.text || '').trim();
  const singleImageUrl = String(params.imageURL || '').trim();
  const normalizedImages =
    type === 'image'
      ? (Array.isArray(params.imageURLs) && params.imageURLs.length > 0
          ? params.imageURLs.map((u) => String(u || '').trim()).filter(Boolean)
          : singleImageUrl
            ? [singleImageUrl]
            : [])
      : [];
  const replyToId = params.replyToId ? String(params.replyToId) : null;
  const forwardedFrom = params.forwardedFrom || null;

  if (type === 'text' && (!text || text.length > 4000)) {
    return { ok: false, status: 400, error: 'Message text must be between 1 and 4000 characters.' };
  }
  if (type === 'image') {
    if (normalizedImages.length === 0 || normalizedImages.length > 10 || !normalizedImages.every(isTrustedHostedImageUrl)) {
      return { ok: false, status: 400, error: 'Images must be uploaded through ChatBoat hosting (max 10 photos).' };
    }
    if (text.length > 1000) {
      return { ok: false, status: 400, error: 'Image caption cannot exceed 1000 characters.' };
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
        senderName: sender?.displayName || 'User',
        type: targetMsg.type,
        text: targetMsg.type === 'image' && !targetMsg.text ? (photoCount > 1 ? `${photoCount} Photos` : 'Photo') : targetMsg.text.slice(0, 140),
      };
    }
  }

  const now = Date.now();
  const msg: Message = {
    messageId: generateId('msg'),
    chatId,
    senderId: uid,
    type,
    text,
    imageURL: type === 'image' ? normalizedImages[0] : '',
    imageURLs: type === 'image' ? normalizedImages : [],
    replyTo: replySnapshot,
    forwardedFrom:
      forwardedFrom && typeof forwardedFrom.name === 'string'
        ? { name: String(forwardedFrom.name).slice(0, 64), username: forwardedFrom.username }
        : null,
    reactions: {},
    readBy: [uid],
    createdAt: now,
    editedAt: null,
    deletedAt: null,
    deletedFor: [],
  };

  if (!db.messages[chatId]) db.messages[chatId] = [];
  db.messages[chatId].push(msg);

  const photoLabel = normalizedImages.length > 1 ? `${normalizedImages.length} Photos` : 'Photo';
  chat.lastMessage = type === 'image' ? (text ? `${photoLabel}: ${text}` : photoLabel) : text.slice(0, 120);
  chat.lastMessageType = type;
  chat.lastMessageSenderId = uid;
  chat.lastMessageAt = now;
  chat.unreadCounts[otherUid] = (chat.unreadCounts[otherUid] || 0) + 1;
  delete chat.deletedFor[uid];
  delete chat.deletedFor[otherUid];

  if (!chat.mutedBy[otherUid]) {
    const notif = addNotification({
      recipientId: otherUid,
      type: 'private_message',
      title: senderUser.displayName,
      body: chat.lastMessage,
      senderId: uid,
      referenceId: chatId,
      referenceType: 'chat',
    });
    if (notif) callbacks.emitToUser(otherUid, 'notification:new', notif);
  }

  await persistDb();
  callbacks.emitToUsers(chat.participants, 'chat:message', { chatId, message: msg, chat });

  // Dispatch to BotMother or custom bot if recipient is a bot
  if (otherUid === CB_BOTMOTHER_UID) {
    void handleBotMotherMessage(senderUser, msg, callbacks);
  } else if (otherUser.isBot && !otherUser.isNonRepliable) {
    enqueueBotUpdate(
      otherUid,
      buildBotMessageUpdate({
        message: msg,
        sender: senderUser,
        chatType: 'private',
        chatId,
      })
    );
    void persistDb();
  }

  return { ok: true, message: msg, chat };
}

export async function sendGroupMessageCore(
  senderUser: StoredUser,
  params: {
    groupId: string;
    type?: string;
    text?: string;
    imageURL?: string;
    imageURLs?: string[];
    replyToId?: string | null;
    forwardedFrom?: { name?: string; username?: string } | null;
  },
  callbacks: {
    emitToUser: (uid: string, event: string, payload: unknown) => void;
    emitToUsers: (uids: string[], event: string, payload: unknown) => void;
  }
): Promise<{ ok: true; message: GroupMessage; group: Group } | { ok: false; status: number; error: string }> {
  const uid = senderUser.uid;
  const groupId = String(params.groupId || '');
  const group = db.groups[groupId];
  if (!group || group.isBanned) {
    return { ok: false, status: 403, error: 'This group is unavailable for messaging.' };
  }
  const members = db.groupMembers[groupId] || [];
  const me = members.find((m) => m.uid === uid);
  if (!me) {
    return { ok: false, status: 403, error: 'You must be a member to send messages.' };
  }
  if (me.role === 'member' && (!group.allowMemberMessages || !me.canSendMessages)) {
    return { ok: false, status: 403, error: 'Only administrators or permitted members can send messages in this group.' };
  }

  const type = params.type === 'image' ? 'image' : 'text';
  const text = String(params.text || '').trim();
  const singleImageUrl = String(params.imageURL || '').trim();
  const normalizedImages =
    type === 'image'
      ? (Array.isArray(params.imageURLs) && params.imageURLs.length > 0
          ? params.imageURLs.map((u) => String(u || '').trim()).filter(Boolean)
          : singleImageUrl
            ? [singleImageUrl]
            : [])
      : [];
  const replyToId = params.replyToId ? String(params.replyToId) : null;

  if (type === 'text' && (!text || text.length > 4000)) {
    return { ok: false, status: 400, error: 'Message text must be 1–4000 characters.' };
  }
  if (type === 'image' && (normalizedImages.length === 0 || normalizedImages.length > 10 || !normalizedImages.every(isTrustedHostedImageUrl))) {
    return { ok: false, status: 400, error: 'Images must be uploaded through ChatBoat hosting (max 10 photos).' };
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
        senderName: sender?.displayName || 'Member',
        type: targetMsg.type === 'image' ? ('image' as const) : ('text' as const),
        text: targetMsg.type === 'image' && !targetMsg.text ? (photoCount > 1 ? `${photoCount} Photos` : 'Photo') : targetMsg.text.slice(0, 140),
      };
    }
  }

  const forwardedFrom =
    params.forwardedFrom && params.forwardedFrom.name
      ? {
          name: String(params.forwardedFrom.name).slice(0, 80),
          ...(params.forwardedFrom.username ? { username: String(params.forwardedFrom.username).slice(0, 40) } : {}),
        }
      : null;

  const now = Date.now();
  const msg: GroupMessage = {
    messageId: generateId('gmsg'),
    groupId,
    senderId: uid,
    type,
    text,
    imageURL: type === 'image' ? normalizedImages[0] : '',
    imageURLs: type === 'image' ? normalizedImages : [],
    replyTo: replySnapshot,
    forwardedFrom,
    reactions: {},
    createdAt: now,
    editedAt: null,
    deletedAt: null,
  };

  if (!db.groupMessages[groupId]) db.groupMessages[groupId] = [];
  db.groupMessages[groupId].push(msg);

  const photoLabel = normalizedImages.length > 1 ? `${normalizedImages.length} Photos` : 'Photo';
  group.lastMessage = `${senderUser.displayName}: ${type === 'image' ? photoLabel : text.slice(0, 80)}`;
  group.lastMessageAt = now;
  group.updatedAt = now;

  const hydrated = { ...msg, sender: toPublicUser(senderUser, uid) };
  const memberUids = members.map((m) => m.uid);
  for (const m of members) {
    if (m.uid !== uid && !m.muted) {
      const notif = addNotification({
        recipientId: m.uid,
        type: 'group_message',
        title: group.name,
        body: `${senderUser.displayName}: ${type === 'image' ? (normalizedImages.length > 1 ? `Sent ${normalizedImages.length} photos` : 'Sent a photo') : text.slice(0, 90)}`,
        senderId: uid,
        referenceId: groupId,
        referenceType: 'group',
      });
      if (notif) callbacks.emitToUser(m.uid, 'notification:new', notif);
    }
  }

  await persistDb();
  callbacks.emitToUsers(memberUids, 'group:message', { groupId, message: hydrated, group });

  // Dispatch group message to any bot members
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
          chatType: 'group',
          chatId: groupId,
          chatTitle: group.name,
          chatUsername: group.username,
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

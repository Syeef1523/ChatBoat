import type { BuiltinCategoryKind, Channel, Chat, ChatCategory, Group } from '../types/chatboat';

export interface PresetCategoryMeta {
  id: BuiltinCategoryKind;
  name: string;
  kind: BuiltinCategoryKind;
  description: string;
}

export const PRESET_CATEGORIES: PresetCategoryMeta[] = [
  { id: 'unread', name: 'Unread', kind: 'unread', description: 'Unread private conversations' },
  { id: 'users', name: 'Users', kind: 'users', description: 'Direct 1-on-1 chats with users' },
  { id: 'private', name: 'Private', kind: 'private', description: 'All direct 1-on-1 conversations' },
  { id: 'groups', name: 'Groups', kind: 'groups', description: 'All joined and created groups' },
  { id: 'channels', name: 'Channels', kind: 'channels', description: 'Subscribed broadcast channels' },
  { id: 'bots', name: 'Bots', kind: 'bots', description: 'Conversations with bots' },
  { id: 'archived', name: 'Archived', kind: 'archived', description: 'Archived private conversations' },
];

export type UnifiedConversationItem =
  | {
      kind: 'chat';
      id: string;
      sortTs: number;
      pinned: boolean;
      unread: number;
      archived: boolean;
      muted: boolean;
      data: Chat;
    }
  | {
      kind: 'group';
      id: string;
      sortTs: number;
      pinned: boolean;
      unread: number;
      archived: boolean;
      muted: boolean;
      data: Group;
    }
  | {
      kind: 'channel';
      id: string;
      sortTs: number;
      pinned: boolean;
      unread: number;
      archived: boolean;
      muted: boolean;
      data: Channel;
    };

export function filterConversationsByCategory({
  chats,
  groups,
  channels,
  uid,
  activeCategoryId,
  categories,
  searchQuery,
}: {
  chats: Chat[];
  groups: Group[];
  channels: Channel[];
  uid: string;
  activeCategoryId: string;
  categories: ChatCategory[];
  searchQuery: string;
}): UnifiedConversationItem[] {
  const q = searchQuery.trim().toLowerCase();
  const activeCat =
    activeCategoryId !== 'all' ? categories.find((c) => c.id === activeCategoryId) || null : null;

  const items: UnifiedConversationItem[] = [];

  for (const c of chats) {
    const archived = Boolean(c.archivedBy[uid]);
    const unread = c.unreadCounts[uid] || 0;
    const isBot = Boolean(c.otherUser?.isBot);

    if (activeCat) {
      if (activeCat.kind === 'archived') {
        if (!archived) continue;
      } else {
        if (archived) continue;
        if (activeCat.kind === 'unread' && unread === 0) continue;
        if (activeCat.kind === 'users' && isBot) continue;
        if (activeCat.kind === 'bots' && !isBot) continue;
        if (activeCat.kind === 'groups' || activeCat.kind === 'channels') continue;
        if (activeCat.kind === 'custom') {
          const matchesId = Boolean(activeCat.includedIds?.includes(c.chatId));
          const matchesType = isBot ? Boolean(activeCat.includeBots) : Boolean(activeCat.includeChats);
          if (!matchesId && !matchesType) continue;
          if (activeCat.onlyUnread && unread === 0) continue;
        }
      }
    } else {
      if (archived) continue;
    }

    if (
      q &&
      !c.otherUser?.displayName.toLowerCase().includes(q) &&
      !c.otherUser?.username.toLowerCase().includes(q) &&
      !c.lastMessage.toLowerCase().includes(q)
    ) {
      continue;
    }

    items.push({
      kind: 'chat',
      id: c.chatId,
      sortTs: c.lastMessageAt,
      pinned: Boolean(c.pinnedBy[uid]),
      unread,
      archived,
      muted: Boolean(c.mutedBy[uid]),
      data: c,
    });
  }

  for (const g of groups) {
    if (activeCat) {
      if (
        activeCat.kind === 'unread' ||
        activeCat.kind === 'users' ||
        activeCat.kind === 'private' ||
        activeCat.kind === 'channels' ||
        activeCat.kind === 'bots' ||
        activeCat.kind === 'archived'
      ) {
        continue;
      }
      if (activeCat.kind === 'custom') {
        const matchesId = Boolean(activeCat.includedIds?.includes(g.groupId));
        if ((!matchesId && !activeCat.includeGroups) || activeCat.onlyUnread) continue;
      }
    }

    if (q && !g.name.toLowerCase().includes(q) && !g.username.toLowerCase().includes(q)) continue;

    items.push({
      kind: 'group',
      id: g.groupId,
      sortTs: g.lastMessageAt,
      pinned: false,
      unread: 0,
      archived: false,
      muted: Boolean(g.isMuted),
      data: g,
    });
  }

  for (const ch of channels) {
    if (activeCat) {
      if (
        activeCat.kind === 'unread' ||
        activeCat.kind === 'users' ||
        activeCat.kind === 'private' ||
        activeCat.kind === 'groups' ||
        activeCat.kind === 'bots' ||
        activeCat.kind === 'archived'
      ) {
        continue;
      }
      if (activeCat.kind === 'custom') {
        const matchesId = Boolean(activeCat.includedIds?.includes(ch.channelId));
        if ((!matchesId && !activeCat.includeChannels) || activeCat.onlyUnread) continue;
      }
    }

    if (q && !ch.name.toLowerCase().includes(q) && !ch.username.toLowerCase().includes(q)) continue;

    items.push({
      kind: 'channel',
      id: ch.channelId,
      sortTs: ch.lastPostAt,
      pinned: false,
      unread: 0,
      archived: false,
      muted: false,
      data: ch,
    });
  }

  return items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.sortTs - a.sortTs;
  });
}

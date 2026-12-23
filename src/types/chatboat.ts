export type ThemePreference = 'light' | 'dark' | 'system';

export interface NotificationPrefs {
  privateMessages: boolean;
  groupMessages: boolean;
  channelPosts: boolean;
  groupInvites: boolean;
  newSubscribers: boolean;
  adminNotices: boolean;
  browserPush: boolean;
}

export interface PrivacyPrefs {
  showLastSeen: boolean;
  showOnlineStatus: boolean;
  allowGroupInvites: boolean;
  showPhoneNumber: boolean;
}

export type BuiltinCategoryKind = 'unread' | 'users' | 'private' | 'groups' | 'channels' | 'bots' | 'archived';

export interface ChatCategory {
  id: string;
  name: string;
  kind: BuiltinCategoryKind | 'custom';
  includeChats?: boolean;
  includeGroups?: boolean;
  includeChannels?: boolean;
  includeBots?: boolean;
  onlyUnread?: boolean;
  includedIds?: string[];
}

export interface UserPublic {
  uid: string;
  userId: string;
  displayName: string;
  username: string;
  usernameLowercase: string;
  phoneNumber?: string;
  phoneCountryCode?: string;
  photoURL: string;
  bio: string;
  isVerified: boolean;
  isOfficial: boolean;
  isBanned: boolean;
  isOwner: boolean;
  isBot?: boolean;
  isNonRepliable?: boolean;
  isDeleted?: boolean;
  isOnline: boolean;
  lastSeen: number;
  storyCount?: number;
  hasUnviewedStories?: boolean;
  botCommands?: BotCommand[];
  botDescription?: string;
  createdAt: number;
  updatedAt: number;
}

export interface UserPrivate extends UserPublic {
  email: string;
  emailVerified: boolean;
  profileSetupComplete: boolean;
  ownPhoneNumber?: string;
  ownPhoneCountryCode?: string;
  themePreference: ThemePreference;
  language: string;
  notificationPrefs: NotificationPrefs;
  privacyPrefs: PrivacyPrefs;
  chatCategories?: ChatCategory[];
}

export interface MessageReplySnapshot {
  messageId: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'image';
  text: string;
  storyId?: string;
  storyImageURL?: string;
  storyCaption?: string;
}

export interface Message {
  messageId: string;
  chatId: string;
  senderId: string;
  type: 'text' | 'image';
  text: string;
  imageURL: string;
  imageURLs?: string[];
  replyTo: MessageReplySnapshot | null;
  forwardedFrom: { name: string; username?: string } | null;
  reactions: Record<string, string[]>;
  readBy: string[];
  replyMarkup?: BotReplyMarkup | null;
  isBotCommand?: boolean;
  createdAt: number;
  editedAt: number | null;
  deletedAt: number | null;
  deletedFor: string[];
}

export interface Chat {
  chatId: string;
  participants: string[];
  createdAt: number;
  lastMessage: string;
  lastMessageType: 'text' | 'image' | 'none';
  lastMessageSenderId: string | null;
  lastMessageAt: number;
  unreadCounts: Record<string, number>;
  pinnedBy: Record<string, boolean>;
  archivedBy: Record<string, boolean>;
  mutedBy: Record<string, boolean>;
  clearedAt: Record<string, number>;
  deletedFor: Record<string, number>;
  pinnedMessageId: string | null;
  activeReplyKeyboard?: BotReplyKeyboardMarkup | null;
  otherUser?: UserPublic | null;
}

export interface Group {
  groupId: string;
  userId?: string;
  name: string;
  username: string;
  usernameLowercase: string;
  description: string;
  photoURL: string;
  ownerId: string;
  admins: string[];
  membersCount: number;
  isPrivate: boolean;
  inviteCode: string;
  isVerified: boolean;
  isOfficial: boolean;
  isBanned: boolean;
  pinnedMessageId: string | null;
  allowMemberMessages: boolean;
  allowMemberInvites: boolean;
  lastMessage: string;
  lastMessageAt: number;
  createdAt: number;
  updatedAt: number;
  isMember?: boolean;
  myRole?: 'owner' | 'admin' | 'member' | null;
  isMuted?: boolean;
}

export interface GroupMember {
  id: string;
  groupId: string;
  uid: string;
  role: 'owner' | 'admin' | 'member';
  canSendMessages: boolean;
  canInvite: boolean;
  muted: boolean;
  joinedAt: number;
  user?: UserPublic | null;
}

export interface GroupMessage {
  messageId: string;
  groupId: string;
  senderId: string;
  type: 'text' | 'image' | 'system';
  text: string;
  imageURL: string;
  imageURLs?: string[];
  replyTo: MessageReplySnapshot | null;
  forwardedFrom?: { name: string; username?: string } | null;
  reactions: Record<string, string[]>;
  replyMarkup?: BotReplyMarkup | null;
  createdAt: number;
  editedAt: number | null;
  deletedAt: number | null;
  sender?: UserPublic | null;
}

export interface Channel {
  channelId: string;
  userId?: string;
  name: string;
  username: string;
  usernameLowercase: string;
  description: string;
  photoURL: string;
  ownerId: string;
  admins: string[];
  subscriberCount: number;
  isVerified: boolean;
  isOfficial: boolean;
  isBanned: boolean;
  pinnedPostId: string | null;
  lastPostText: string;
  lastPostAt: number;
  createdAt: number;
  updatedAt: number;
  isSubscribed?: boolean;
  myRole?: 'owner' | 'admin' | null;
}

export interface ChannelPost {
  postId: string;
  channelId: string;
  authorId: string;
  type: 'text' | 'image';
  text: string;
  imageURL: string;
  imageURLs?: string[];
  reactions: Record<string, string[]>;
  views: number;
  commentsCount?: number;
  createdAt: number;
  editedAt: number | null;
  deletedAt: number | null;
  author?: UserPublic | null;
}

export interface ChannelCommentReplySnapshot {
  commentId: string;
  authorId: string;
  authorName: string;
  text: string;
}

export interface ChannelComment {
  commentId: string;
  postId: string;
  channelId: string;
  authorId: string;
  text: string;
  replyTo: ChannelCommentReplySnapshot | null;
  createdAt: number;
  editedAt: number | null;
  deletedAt: number | null;
  author?: UserPublic | null;
}

export interface NotificationItem {
  notificationId: string;
  recipientId: string;
  type:
    | 'private_message'
    | 'group_message'
    | 'channel_post'
    | 'group_invite'
    | 'group_membership'
    | 'new_subscriber'
    | 'admin_notice';
  title: string;
  body: string;
  senderId: string | null;
  referenceId: string;
  referenceType: 'chat' | 'group' | 'channel' | 'admin' | 'profile';
  read: boolean;
  createdAt: number;
}

export interface ReportItem {
  reportId: string;
  reporterId: string;
  targetType: 'user' | 'group' | 'channel';
  targetId: string;
  targetLabel: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'dismissed';
  createdAt: number;
}

export interface AdminLog {
  logId: string;
  actorId: string;
  actorUsername: string;
  action: string;
  targetType: 'user' | 'group' | 'channel' | 'system';
  targetId: string;
  targetLabel: string;
  details: string;
  createdAt: number;
}

export interface SessionInfo {
  sessionId: string;
  uid: string;
  userAgent: string;
  ip: string;
  createdAt: number;
  lastActiveAt: number;
  isCurrent?: boolean;
  isOnline?: boolean;
}

export interface ImageMetadata {
  imageId: string;
  ownerId: string;
  context: 'avatar' | 'group' | 'channel' | 'chat' | 'group_chat' | 'channel_post' | 'story';
  url: string;
  thumbUrl: string;
  deleteUrl: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: number;
}

export interface StoryViewerEntry {
  uid: string;
  user: UserPublic | null;
  viewedAt: number;
  liked?: boolean;
}

export interface StoryItem {
  storyId: string;
  authorId: string;
  imageURL: string;
  caption: string;
  createdAt: number;
  expiresAt: number;
  viewsCount: number;
  viewedByMe: boolean;
  likesCount: number;
  likedByMe: boolean;
}

export interface StoryFeedGroup {
  authorId: string;
  author: UserPublic;
  stories: StoryItem[];
  hasUnviewed: boolean;
  latestAt: number;
}

export interface VirtualNumberRecord {
  numberNormalized: string;
  formattedNumber: string;
  note: string;
  status: 'available' | 'used' | 'revoked';
  createdBy: string;
  createdAt: number;
  assignedToUid: string | null;
  assignedUsername?: string;
  assignedAt: number | null;
}

export interface UnknownNumberOtpRecord {
  otpId: string;
  code: string;
  phoneNormalized: string;
  formattedNumber: string;
  purpose: 'register' | 'settings';
  requestedByUid: string | null;
  requestedByLabel: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  totalGroups: number;
  totalChannels: number;
  totalMessages: number;
  bannedUsers: number;
  bannedGroupsAndChannels: number;
  openReports: number;
  apkDownloadUrl?: string;
  appUpdateVersion?: string;
  appUpdateSize?: string;
  virtualNumbersCount?: number;
  activeOtpsCount?: number;
  totalBots?: number;
}

export interface AdminBotItem extends UserPrivate {
  botId: string;
  ownerUid: string;
  ownerUsername: string;
  ownerDisplayName: string;
  isSystemBot: boolean;
  commandsCount: number;
  webhookActive: boolean;
  webhookUrl: string;
  pendingUpdatesCount: number;
}

export interface BotCommand {
  command: string;
  description: string;
}

export interface BotInlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  copy_text?: { text: string } | string;
}

export interface BotInlineKeyboardMarkup {
  inline_keyboard: BotInlineKeyboardButton[][];
}

export interface BotKeyboardButton {
  text: string;
  request_contact?: boolean;
  request_location?: boolean;
}

export interface BotReplyKeyboardMarkup {
  keyboard: (BotKeyboardButton | string)[][];
  resize_keyboard?: boolean;
  one_time_keyboard?: boolean;
  input_field_placeholder?: string;
}

export interface BotReplyKeyboardRemove {
  remove_keyboard: true;
}

export type BotReplyMarkup =
  | BotInlineKeyboardMarkup
  | BotReplyKeyboardMarkup
  | BotReplyKeyboardRemove;

export interface BotUpdate {
  update_id: number;
  message?: {
    message_id: string;
    date: number;
    text?: string;
    caption?: string;
    photo?: Array<{ url: string; file_id: string }>;
    from: {
      id: string;
      is_bot: boolean;
      first_name: string;
      username: string;
      is_verified?: boolean;
      is_official?: boolean;
      photo_url?: string;
      phone_number?: string;
    };
    chat: {
      id: string;
      type: 'private' | 'group' | 'channel';
      title?: string;
      username?: string;
    };
    reply_to_message?: {
      message_id: string;
      text?: string;
    };
  };
  callback_query?: {
    id: string;
    from: {
      id: string;
      is_bot: boolean;
      first_name: string;
      username: string;
    };
    message: {
      message_id: string;
      date: number;
      text?: string;
      chat: {
        id: string;
        type: 'private' | 'group' | 'channel';
        title?: string;
        username?: string;
      };
    };
    data: string;
  };
}


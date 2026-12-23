import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  Archive,
  Ban,
  Camera,
  Check,
  CheckCheck,
  ChevronLeft,
  Copy,
  Edit3,
  Flag,
  Forward,
  Info,
  Loader2,
  Pin,
  Reply,
  Search,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { ApiError, apiFetch, formatMessageTime, formatRelativeTime, getMessageGapClass, uploadImageWithProgress } from '../lib/api';
import { copyTextToClipboard } from '../lib/share';
import { formatTelegramDateLabel, isSameCalendarDay } from '../lib/chatUi';
import { useLongPressSelection } from '../lib/useLongPress';
import type { BotKeyboardButton, Chat, Message, StoryFeedGroup, StoryItem, UserPublic } from '../types/chatboat';
import { Avatar, ResolvedImage } from '../components/Avatar';
import { CameraCaptureModal } from '../components/CameraCaptureModal';
import { EntityName } from '../components/EntityBadges';
import { MentionText } from '../components/MentionText';
import {
  MessageOverlayMenu,
  TelegramDateDivider,
  type OverlayMenuAction,
  type OverlayMenuAnchorRect,
} from '../components/MessageOverlayMenu';
import { ConfirmDialog, ForwardModal, ImageLightbox, ReportModal } from '../components/Modals';
import { StoryComposerModal, StoryViewerModal } from '../components/StoriesUI';
import { SwipeToReplyRow } from '../components/SwipeToReplyRow';
import { IosMessageComposer, IosReplyEditBanner } from '../components/TelegramIosBars';
import {
  BotCommandsPopover,
  BotKeyboardToggleButton,
  BotMenuComposerButton,
  BotWelcomeCard,
  InlineKeyboardView,
  ReplyKeyboardPanel,
} from '../components/BotUI';
import {
  MessagePhotoGrid,
  StagedPhotosBar,
  getMessagePhotoList,
  getPhotoSummaryText,
  revokePhotoList,
  stageMultiPhotoFiles,
  uploadMultipleImagesWithProgress,
  type MultiUploadProgress,
  type StagedPhoto,
} from '../components/MultiPhotoUI';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export function PrivateChatPage() {
  const { chatId } = useParams<{ chatId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, wsConnected, subscribeWs, sendTyping, sendWsRequest } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedByMe, setBlockedByMe] = useState(false);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [activeMsgMenu, setActiveMsgMenu] = useState<{ msgId: string; anchorRect: OverlayMenuAnchorRect } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [sendingCamera, setSendingCamera] = useState(false);

  // Image attachment state (staged before sending)
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [uploadProgress, setUploadProgress] = useState<MultiUploadProgress | null>(null);
  const [uploadErr, setUploadErr] = useState('');

  // Owner-only Bot Info edit state
  const [editBotOpen, setEditBotOpen] = useState(false);
  const [botDisplayName, setBotDisplayName] = useState('');
  const [botBio, setBotBio] = useState('');
  const [botDescription, setBotDescription] = useState('');
  const [botPhotoURL, setBotPhotoURL] = useState('');
  const [botPhotoPct, setBotPhotoPct] = useState<number | null>(null);
  const [savingBot, setSavingBot] = useState(false);

  // Bot interactive UI state (commands menu, reply keyboard, callback alerts)
  const [cmdMenuOpen, setCmdMenuOpen] = useState(false);
  const [replyKeyboardOpen, setReplyKeyboardOpen] = useState(true);
  const [callbackAlert, setCallbackAlert] = useState<string | null>(null);

  // Modals
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [storyViewerGroup, setStoryViewerGroup] = useState<StoryFeedGroup | null>(null);
  const [storyTargetId, setStoryTargetId] = useState<string | null>(null);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleteChatModal, setDeleteChatModal] = useState<{
    open: boolean;
    deleteForBoth: boolean;
    deleting: boolean;
  } | null>(null);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [deleteMsgsModal, setDeleteMsgsModal] = useState<{ open: boolean; deleting: boolean } | null>(null);

  const feedRef = useRef<HTMLDivElement>(null);
  const wasNearBottomRef = useRef(true);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const stagedPhotosRef = useRef<StagedPhoto[]>([]);
  stagedPhotosRef.current = stagedPhotos;

  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      revokePhotoList(stagedPhotosRef.current);
    };
  }, []);

  const clearStagedPhotos = useCallback(() => {
    setStagedPhotos((prev) => {
      revokePhotoList(prev);
      return [];
    });
    setUploadErr('');
    setUploadProgress(null);
  }, []);

  const removeStagedPhoto = useCallback((id: string) => {
    setStagedPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
    setUploadErr('');
  }, []);

  const stageImageFiles = useCallback(
    (files: FileList | File[]) => {
      setStagedPhotos((prev) =>
        stageMultiPhotoFiles(files, prev, (msg) => {
          setUploadErr(msg);
          showToast(msg, 'error');
        })
      );
      setEditingMsg(null);
      setTimeout(() => composerInputRef.current?.focus(), 0);
    },
    [showToast]
  );

  const loadChat = useCallback(
    async (q = '') => {
      if (!chatId) return;
      setLoading(true);
      try {
        const res = await apiFetch<{
          chat: Chat;
          messages: Message[];
          hasMore: boolean;
          isBlocked: boolean;
          blockedByMe: boolean;
        }>(`/api/chats/${chatId}/messages?limit=40&q=${encodeURIComponent(q)}`);
        setChat(res.chat);
        if (res.chat.otherUser) {
          setBotDisplayName(res.chat.otherUser.displayName);
          setBotBio(res.chat.otherUser.bio || '');
          setBotDescription(res.chat.otherUser.botDescription || '');
          setBotPhotoURL(res.chat.otherUser.photoURL || '');
        }
        setMessages(res.messages.filter((m) => !m.deletedAt));
        setHasMore(res.hasMore);
        setIsBlocked(res.isBlocked);
        setBlockedByMe(res.blockedByMe);
        if (!q) {
          void apiFetch(`/api/chats/${chatId}/read`, { method: 'POST' });
          outletCtx?.refreshSidebar?.();
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load chat', 'error');
      } finally {
        setLoading(false);
      }
    },
    [chatId, showToast]
  );

  useEffect(() => {
    setSelectedMsgIds([]);
    setActiveMsgMenu(null);
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    if (selectedMsgIds.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedMsgIds([]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMsgIds.length]);

  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToMessage = useCallback(
    (targetMsgId: string) => {
      if (!targetMsgId) return;
      const el = feedRef.current?.querySelector(`[data-msg-bubble-id="${targetMsgId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(targetMsgId);
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = setTimeout(() => setHighlightedMsgId(null), 1600);
      } else {
        showToast('Original message is older or unavailable.', 'info');
      }
    },
    [showToast]
  );

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const t = setTimeout(() => void loadChat(searchQuery), 250);
    return () => clearTimeout(t);
  }, [searchQuery, searchOpen, loadChat]);

  // Real-time WebSocket listeners
  useEffect(() => {
    if (!chatId) return;
    const unsubMsg = subscribeWs('chat:message', (payload) => {
      const data = payload as { chatId: string; message: Message; chat: Chat };
      if (data.chatId !== chatId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.messageId === data.message.messageId)) return prev;
        return [...prev, data.message];
      });
      setChat((prev) => (prev ? { ...prev, ...data.chat, otherUser: prev.otherUser } : data.chat));
      if (data.message.senderId !== user?.uid) {
        void apiFetch(`/api/chats/${chatId}/read`, { method: 'POST' });
      }
    });

    const unsubUpd = subscribeWs('chat:message:update', (payload) => {
      const data = payload as { chatId: string; message: Message };
      if (data.chatId !== chatId) return;
      if (data.message.deletedAt) {
        setMessages((prev) => prev.filter((m) => m.messageId !== data.message.messageId));
        return;
      }
      setMessages((prev) => prev.map((m) => (m.messageId === data.message.messageId ? data.message : m)));
    });

    const unsubMsgDeleted = subscribeWs('chat:message:deleted', (payload) => {
      const data = payload as { chatId: string; messageId: string };
      if (data.chatId !== chatId) return;
      setMessages((prev) => prev.filter((m) => m.messageId !== data.messageId));
    });

    const unsubRead = subscribeWs('chat:read', (payload) => {
      const data = payload as { chatId: string; uid: string };
      if (data.chatId !== chatId) return;
      setMessages((prev) =>
        prev.map((m) => (m.readBy.includes(data.uid) ? m : { ...m, readBy: [...m.readBy, data.uid] }))
      );
    });

    const unsubPin = subscribeWs('chat:pin', (payload) => {
      const data = payload as { chatId: string; pinnedMessageId: string | null };
      if (data.chatId === chatId) {
        setChat((prev) => (prev ? { ...prev, pinnedMessageId: data.pinnedMessageId } : prev));
      }
    });

    const unsubTyping = subscribeWs('typing', (payload) => {
      const data = payload as { targetType: string; targetId: string; uid: string; displayName: string; isTyping: boolean };
      if (data.targetType === 'chat' && data.targetId === chatId && data.uid !== user?.uid) {
        setTypingUser(data.isTyping ? data.displayName : null);
      }
    });

    const unsubPresence = subscribeWs('presence:update', (payload) => {
      const data = payload as { uid: string; isOnline: boolean; lastSeen: number };
      setChat((prev) =>
        prev?.otherUser?.uid === data.uid
          ? { ...prev, otherUser: { ...prev.otherUser, isOnline: data.isOnline, lastSeen: data.lastSeen } }
          : prev
      );
    });

    const unsubDeleted = subscribeWs('chat:deleted', (payload) => {
      const data = payload as { chatId: string };
      if (data.chatId === chatId) {
        outletCtx?.refreshSidebar?.();
        showToast('Conversation was deleted.', 'info');
        navigate('/app');
      }
    });

    const unsubUserUpdated = subscribeWs('user:updated', (payload) => {
      const data = payload as { user: UserPublic };
      setChat((prev) =>
        prev?.otherUser?.uid === data.user.uid ? { ...prev, otherUser: data.user } : prev
      );
      if (chat?.otherUser?.uid === data.user.uid) {
        setBotDisplayName(data.user.displayName);
        setBotBio(data.user.bio || '');
        setBotDescription(data.user.botDescription || '');
        setBotPhotoURL(data.user.photoURL || '');
      }
    });

    const unsubStoryUpdated = subscribeWs('story:updated', (payload) => {
      const data = payload as { authorId?: string };
      if (data?.authorId && data.authorId === chat?.otherUser?.uid) {
        void loadChat(searchOpen ? searchQuery : '');
      }
    });

    const unsubCallbackAnswer = subscribeWs('bot:callback_answer', (payload) => {
      const data = payload as { text?: string; show_alert?: boolean };
      if (!data?.text) return;
      if (data.show_alert) {
        setCallbackAlert(data.text);
      } else {
        showToast(data.text, 'info');
      }
    });

    return () => {
      unsubMsg();
      unsubUpd();
      unsubMsgDeleted();
      unsubRead();
      unsubPin();
      unsubTyping();
      unsubPresence();
      unsubDeleted();
      unsubUserUpdated();
      unsubStoryUpdated();
      unsubCallbackAnswer();
    };
  }, [chatId, chat?.otherUser?.uid, subscribeWs, user?.uid, navigate, showToast, outletCtx, loadChat, searchOpen, searchQuery]);

  const pollChatRef = useRef<(() => Promise<void>) | null>(null);
  const burstTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearBurstTimers = useCallback(() => {
    for (const t of burstTimersRef.current) clearTimeout(t);
    burstTimersRef.current = [];
  }, []);

  const triggerBotBurstSync = useCallback(() => {
    clearBurstTimers();
    for (const delay of [350, 1000, 2200, 4000]) {
      const timer = setTimeout(() => {
        void pollChatRef.current?.();
      }, delay);
      burstTimersRef.current.push(timer);
    }
  }, [clearBurstTimers]);

  useEffect(() => {
    return () => {
      clearBurstTimers();
    };
  }, [chatId, clearBurstTimers]);

  // Real-time HTTP polling fallback (also keeps bot chats synced across multi-worker / WS proxies)
  const isBotChat = Boolean(chat?.otherUser?.isBot);
  useEffect(() => {
    if (!chatId || searchOpen) return;
    if (wsConnected && !isBotChat) {
      pollChatRef.current = null;
      return;
    }
    let inFlight = false;
    const poll = async () => {
      if (inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const res = await apiFetch<{
          chat: Chat;
          messages: Message[];
          isBlocked: boolean;
          blockedByMe: boolean;
        }>(`/api/chats/${chatId}/messages?limit=40`);
        setChat((prev) => (prev ? { ...prev, ...res.chat } : res.chat));
        setIsBlocked(res.isBlocked);
        setBlockedByMe(res.blockedByMe);
        let sawNewIncoming = false;
        setMessages((prev) => {
          const fresh = res.messages.filter((m) => !m.deletedAt);
          const prevIds = new Set(prev.map((m) => m.messageId));
          sawNewIncoming = fresh.some((m) => !prevIds.has(m.messageId) && m.senderId !== user?.uid);
          if (
            prev.length === fresh.length &&
            prev.every((m, idx) => {
              const f = fresh[idx];
              return (
                f &&
                m.messageId === f.messageId &&
                m.text === f.text &&
                m.editedAt === f.editedAt &&
                m.readBy.length === f.readBy.length &&
                (m.replyMarkup ? JSON.stringify(m.replyMarkup) : '') ===
                  (f.replyMarkup ? JSON.stringify(f.replyMarkup) : '')
              );
            })
          ) {
            return prev;
          }
          if (prev.length <= fresh.length) return fresh;
          const freshIds = new Set(fresh.map((m) => m.messageId));
          const minFreshTs = fresh[0]?.createdAt ?? Infinity;
          const older = prev.filter((m) => !m.deletedAt && !freshIds.has(m.messageId) && m.createdAt < minFreshTs);
          return [...older, ...fresh];
        });
        if (sawNewIncoming) {
          void apiFetch(`/api/chats/${chatId}/read`, { method: 'POST' });
          outletCtx?.refreshSidebar?.();
        }
      } catch {
        // silent background sync
      } finally {
        inFlight = false;
      }
    };
    pollChatRef.current = poll;
    const intervalMs = wsConnected ? 2500 : isBotChat ? 1500 : 2500;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void poll();
      }
    }, intervalMs);
    return () => {
      clearInterval(timer);
      if (pollChatRef.current === poll) pollChatRef.current = null;
    };
  }, [wsConnected, isBotChat, chatId, searchOpen, user?.uid, outletCtx]);

  const handleBotPhotoUpload = async (file: File) => {
    setBotPhotoPct(0);
    try {
      const up = await uploadImageWithProgress(file, 'avatar', (pct) => setBotPhotoPct(pct));
      setBotPhotoURL(up.url);
      showToast('Bot picture uploaded. Click Save Changes to apply.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setBotPhotoPct(null);
    }
  };

  const handleSaveBotInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    const otherUser = chat?.otherUser;
    if (!otherUser || !user?.isOwner || !otherUser.isBot) return;
    setSavingBot(true);
    try {
      const res = await apiFetch<{ publicUser: UserPublic }>(`/api/admin/users/${otherUser.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: botDisplayName.trim(),
          bio: botBio,
          botDescription: otherUser.isNonRepliable ? undefined : botDescription,
          photoURL: botPhotoURL,
        }),
      });
      setChat((prev) => (prev ? { ...prev, otherUser: res.publicUser } : prev));
      setBotDisplayName(res.publicUser.displayName);
      setBotBio(res.publicUser.bio || '');
      setBotDescription(res.publicUser.botDescription || '');
      setBotPhotoURL(res.publicUser.photoURL || '');
      setEditBotOpen(false);
      outletCtx?.refreshSidebar?.();
      showToast('Bot information updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update bot info', 'error');
    } finally {
      setSavingBot(false);
    }
  };

  useEffect(() => {
    if (!loading && !loadingOlder && feedRef.current) {
      feedRef.current.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' });
      wasNearBottomRef.current = true;
    }
  }, [messages.length, loading, loadingOlder]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (wasNearBottomRef.current) {
        el.scrollTop = el.scrollHeight;
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading]);

  const loadOlder = async () => {
    if (!chatId || messages.length === 0 || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const oldestTs = messages[0].createdAt;
      const res = await apiFetch<{ messages: Message[]; hasMore: boolean }>(
        `/api/chats/${chatId}/messages?limit=40&before=${oldestTs}`
      );
      setMessages((prev) => [...res.messages, ...prev]);
      setHasMore(res.hasMore);
    } catch {
      // ignore
    } finally {
      setLoadingOlder(false);
    }
  };

  const openUserStory = useCallback(
    async (authorUid: string, storyId?: string) => {
      if (!authorUid) return;
      try {
        const res = await apiFetch<{ stories: StoryItem[]; author?: UserPublic }>(
          `/api/users/${authorUid}/stories`
        );
        const stories = res.stories || [];
        if (stories.length === 0 || (storyId && !stories.some((s) => s.storyId === storyId))) {
          showToast('This story is no longer available or has expired.', 'info');
          return;
        }
        const fallbackAuthor =
          res.author ||
          (authorUid === user?.uid && user ? user : chat?.otherUser || null);
        if (!fallbackAuthor) return;

        setStoryTargetId(storyId || null);
        setStoryViewerGroup({
          authorId: authorUid,
          author: fallbackAuthor,
          stories,
          hasUnviewed: stories.some((s) => !s.viewedByMe),
          latestAt: stories[stories.length - 1].createdAt,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to open story', 'error');
      }
    },
    [chat?.otherUser, showToast, user]
  );

  const handleTypingChange = (val: string) => {
    setText(val);
    if (!chatId) return;
    sendTyping('chat', chatId, val.length > 0);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      sendTyping('chat', chatId, false);
    }, 2200);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatId || sending) return;
    if (!text.trim() && stagedPhotos.length === 0) return;

    if (editingMsg && stagedPhotos.length === 0) {
      setSending(true);
      try {
        const res = await apiFetch<{ message: Message }>(
          `/api/chats/${chatId}/messages/${editingMsg.messageId}`,
          { method: 'PATCH', body: JSON.stringify({ text: text.trim() }) }
        );
        setMessages((prev) => prev.map((m) => (m.messageId === res.message.messageId ? res.message : m)));
        setEditingMsg(null);
        setText('');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to edit message', 'error');
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    sendTyping('chat', chatId, false);

    const postChatMessage = async (msgPayload: {
      type: 'text' | 'image';
      text: string;
      imageURL?: string;
      imageURLs?: string[];
      replyToId: string | null;
    }): Promise<{ message: Message; botMessages?: Message[] }> => {
      try {
        return await apiFetch<{ message: Message; botMessages?: Message[] }>(`/api/chats/${chatId}/messages`, {
          method: 'POST',
          body: JSON.stringify(msgPayload),
        });
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.code === 'PROXY_FORBIDDEN' || err.code === 'PROXY_ERROR' || err.status >= 502)
        ) {
          return await sendWsRequest<{ ok: true; message: Message }>('chat:send', {
            chatId,
            ...msgPayload,
          });
        }
        throw err;
      }
    };

    const appendSentAndBotMessages = (sent: Message, botMsgs?: Message[]) => {
      setMessages((prev) => {
        let next = prev;
        const incoming = [sent, ...(botMsgs || [])];
        for (const m of incoming) {
          if (!next.some((existing) => existing.messageId === m.messageId)) {
            next = next === prev ? [...next, m] : [...next, m];
          }
        }
        return next;
      });
    };

    if (stagedPhotos.length > 0) {
      setUploadErr('');
      setUploadProgress({ current: 1, total: stagedPhotos.length, percent: 0 });
      try {
        const uploadedUrls = await uploadMultipleImagesWithProgress(stagedPhotos, 'chat', setUploadProgress);
        const res = await postChatMessage({
          type: 'image',
          imageURL: uploadedUrls[0],
          imageURLs: uploadedUrls,
          text: text.trim(),
          replyToId: replyTo?.messageId || null,
        });
        appendSentAndBotMessages(res.message, res.botMessages);
        setText('');
        setReplyTo(null);
        clearStagedPhotos();
        outletCtx?.refreshSidebar?.();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Image upload failed';
        setUploadErr(msg);
        showToast(msg, 'error');
      } finally {
        setUploadProgress(null);
        setSending(false);
      }
      return;
    }

    try {
      const res = await postChatMessage({
        type: 'text',
        text: text.trim(),
        replyToId: replyTo?.messageId || null,
      });
      appendSentAndBotMessages(res.message, res.botMessages);
      if (chat?.otherUser?.isBot && !chat.otherUser.isNonRepliable && !res.botMessages?.length) {
        triggerBotBurstSync();
      }
      setText('');
      setReplyTo(null);
      outletCtx?.refreshSidebar?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const sendCameraPhoto = useCallback(
    async (file: File) => {
      if (!chatId) return;
      setSendingCamera(true);
      try {
        const up = await uploadImageWithProgress(file, 'chat');
        const msgPayload = {
          type: 'image' as const,
          imageURL: up.url,
          imageURLs: [up.url],
          text: text.trim(),
          replyToId: replyTo?.messageId || null,
        };
        let res: { message: Message; botMessages?: Message[] };
        try {
          res = await apiFetch<{ message: Message; botMessages?: Message[] }>(`/api/chats/${chatId}/messages`, {
            method: 'POST',
            body: JSON.stringify(msgPayload),
          });
        } catch (err) {
          if (
            err instanceof ApiError &&
            (err.code === 'PROXY_FORBIDDEN' || err.code === 'PROXY_ERROR' || err.status >= 502)
          ) {
            res = await sendWsRequest<{ ok: true; message: Message }>('chat:send', {
              chatId,
              ...msgPayload,
            });
          } else {
            throw err;
          }
        }
        setMessages((prev) => {
          let next = prev;
          for (const m of [res.message, ...(res.botMessages || [])]) {
            if (!next.some((existing) => existing.messageId === m.messageId)) {
              next = next === prev ? [...next, m] : [...next, m];
            }
          }
          return next;
        });
        setText('');
        setReplyTo(null);
        outletCtx?.refreshSidebar?.();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to send camera photo', 'error');
        throw err;
      } finally {
        setSendingCamera(false);
      }
    },
    [chatId, text, replyTo, sendWsRequest, outletCtx, showToast]
  );

  const toggleReaction = async (messageId: string, emoji: string) => {
    if (!chatId) return;
    setActiveMsgMenu(null);
    try {
      const res = await apiFetch<{ message: Message }>(
        `/api/chats/${chatId}/messages/${messageId}/react`,
        { method: 'POST', body: JSON.stringify({ emoji }) }
      );
      setMessages((prev) => prev.map((m) => (m.messageId === res.message.messageId ? res.message : m)));
    } catch {
      // ignore
    }
  };

  const deleteMessage = async (messageId: string, scope: 'me' | 'both') => {
    if (!chatId) return;
    setActiveMsgMenu(null);
    try {
      await apiFetch(`/api/chats/${chatId}/messages/${messageId}?scope=${scope}`, { method: 'DELETE' });
      setMessages((prev) => prev.filter((m) => m.messageId !== messageId));
      outletCtx?.refreshSidebar?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete message', 'error');
    }
  };

  const deleteSelectedMessages = async (scope: 'me' | 'both') => {
    if (!chatId || selectedMsgIds.length === 0) return;
    setDeleteMsgsModal({ open: true, deleting: true });
    try {
      await Promise.all(
        selectedMsgIds.map((id) =>
          apiFetch(`/api/chats/${chatId}/messages/${id}?scope=${scope}`, { method: 'DELETE' })
        )
      );
      setMessages((prev) => prev.filter((m) => !selectedMsgIds.includes(m.messageId)));
      setSelectedMsgIds([]);
      setDeleteMsgsModal(null);
      outletCtx?.refreshSidebar?.();
      showToast(
        scope === 'both' ? 'Deleted for everyone.' : 'Deleted from your view.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete messages', 'error');
      setDeleteMsgsModal({ open: true, deleting: false });
    }
  };

  const { getItemProps } = useLongPressSelection({
    isSelectionMode: selectedMsgIds.length > 0,
    onLongPress: (id) => {
      setActiveMsgMenu(null);
      setSelectedMsgIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    },
    onToggleSelect: (id) => {
      setSelectedMsgIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    },
  });

  const toggleChatPref = async (patch: { pinned?: boolean; archived?: boolean; muted?: boolean }) => {
    if (!chatId) return;
    try {
      const res = await apiFetch<{ chat: Chat }>(`/api/chats/${chatId}/preferences`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setChat((prev) => (prev ? { ...prev, ...res.chat, otherUser: prev.otherUser } : res.chat));
      outletCtx?.refreshSidebar?.();
      showToast('Conversation preference updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update', 'error');
    }
  };

  const toggleBlock = async () => {
    if (!chat?.otherUser) return;
    try {
      if (blockedByMe) {
        await apiFetch(`/api/users/${chat.otherUser.uid}/block`, { method: 'DELETE' });
        setBlockedByMe(false);
        setIsBlocked(false);
        showToast(`Unblocked @${chat.otherUser.username}.`, 'success');
      } else {
        await apiFetch(`/api/users/${chat.otherUser.uid}/block`, { method: 'POST' });
        setBlockedByMe(true);
        setIsBlocked(true);
        showToast(`Blocked @${chat.otherUser.username}.`, 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const pinnedMessage = useMemo(
    () => messages.find((m) => m.messageId === chat?.pinnedMessageId && !m.deletedAt) || null,
    [messages, chat?.pinnedMessageId]
  );

  const other = chat?.otherUser;
  const uid = user?.uid || '';
  const isDeletedUser = Boolean(other?.isDeleted);
  const isMuted = Boolean(chat?.mutedBy[uid]);
  const isPinned = Boolean(chat?.pinnedBy[uid]);
  const isArchived = Boolean(chat?.archivedBy[uid]);
  const isNonRepliable = Boolean(other?.isNonRepliable);
  const isRepliableBot = Boolean(other?.isBot && !other?.isNonRepliable && !isDeletedUser);
  const botCommands = useMemo(() => (isRepliableBot ? other?.botCommands || [] : []), [isRepliableBot, other?.botCommands]);
  const activeReplyKeyboard = isRepliableBot ? chat?.activeReplyKeyboard || null : null;
  const startParam = (searchParams.get('start') || '').trim();
  const visibleMessages = useMemo(
    () => messages.filter((m) => !m.deletedAt && m.text !== 'This message was deleted.'),
    [messages]
  );
  const showBotStartScreen = isRepliableBot && !loading && (visibleMessages.length === 0 || Boolean(startParam));

  useEffect(() => {
    if (isDeletedUser) {
      setReplyTo(null);
      setEditingMsg(null);
      setCmdMenuOpen(false);
      clearStagedPhotos();
    }
  }, [isDeletedUser, clearStagedPhotos]);

  // Automatically reveal reply keyboard when a bot sends a new one
  useEffect(() => {
    if (chat?.activeReplyKeyboard) {
      setReplyKeyboardOpen(true);
    }
  }, [chat?.activeReplyKeyboard]);

  const sendDirectBotText = useCallback(
    async (rawText: string) => {
      if (!chatId || !rawText.trim() || sending) return;
      setSending(true);
      setCmdMenuOpen(false);
      try {
        const res = await apiFetch<{ message: Message; chat?: Chat; botMessages?: Message[] }>(`/api/chats/${chatId}/messages`, {
          method: 'POST',
          body: JSON.stringify({ type: 'text', text: rawText.trim(), replyToId: null }),
        });
        setMessages((prev) => {
          let next = prev;
          for (const m of [res.message, ...(res.botMessages || [])]) {
            if (!next.some((existing) => existing.messageId === m.messageId)) {
              next = next === prev ? [...next, m] : [...next, m];
            }
          }
          return next;
        });
        if (res.chat) {
          setChat((prev) => (prev ? { ...prev, ...res.chat, otherUser: prev.otherUser } : res.chat!));
        }
        setText('');
        setReplyTo(null);
        if (startParam) {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.delete('start');
          setSearchParams(nextParams, { replace: true });
        }
        outletCtx?.refreshSidebar?.();
        if (chat?.otherUser?.isBot && !chat.otherUser.isNonRepliable && !res.botMessages?.length) {
          triggerBotBurstSync();
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
      } finally {
        setSending(false);
      }
    },
    [chatId, chat?.otherUser?.isBot, chat?.otherUser?.isNonRepliable, sending, startParam, searchParams, setSearchParams, outletCtx, showToast, triggerBotBurstSync]
  );

  const handleInlineCallback = useCallback(
    async (messageId: string, data: string) => {
      if (!chatId) return;
      try {
        const res = await apiFetch<{
          ok: boolean;
          answer?: { text?: string; show_alert?: boolean };
          botMessages?: Message[];
          updatedMessage?: Message | null;
        }>(`/api/chats/${chatId}/messages/${messageId}/callback`, {
          method: 'POST',
          body: JSON.stringify({ data }),
        });
        if (res.updatedMessage || (res.botMessages && res.botMessages.length > 0)) {
          setMessages((prev) => {
            let next = prev;
            if (res.updatedMessage) {
              const upd = res.updatedMessage;
              next = next.map((m) => (m.messageId === upd.messageId ? upd : m));
            }
            if (res.botMessages && res.botMessages.length > 0) {
              for (const m of res.botMessages) {
                if (!next.some((existing) => existing.messageId === m.messageId)) {
                  next = next === prev ? [...next, m] : [...next, m];
                }
              }
            }
            return next;
          });
          outletCtx?.refreshSidebar?.();
        }
        if (res.answer?.text) {
          if (res.answer.show_alert) {
            setCallbackAlert(res.answer.text);
          } else {
            showToast(res.answer.text, 'info');
          }
        }
        if (chat?.otherUser?.isBot && !res.updatedMessage && !res.botMessages?.length) {
          triggerBotBurstSync();
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Button action failed', 'error');
      }
    },
    [chatId, outletCtx, showToast]
  );

  const handleReplyKeyboardPress = useCallback(
    (btn: BotKeyboardButton) => {
      if (btn.request_contact) {
        const contactParts = [
          user?.displayName || 'User',
          user?.username ? `@${user.username}` : '',
          user?.ownPhoneNumber || user?.phoneNumber || '',
        ].filter(Boolean);
        void sendDirectBotText(`Contact: ${contactParts.join(' · ')}`);
      } else if (btn.request_location) {
        showToast('Location sharing is not available in this browser — sending text label.', 'info');
        void sendDirectBotText(btn.text);
      } else {
        void sendDirectBotText(btn.text);
      }
      if (activeReplyKeyboard?.one_time_keyboard && chatId) {
        setReplyKeyboardOpen(false);
        setChat((prev) => (prev ? { ...prev, activeReplyKeyboard: null } : prev));
        void apiFetch(`/api/chats/${chatId}/keyboard/dismiss`, { method: 'POST' }).catch(() => {});
      }
    },
    [user, sendDirectBotText, activeReplyKeyboard, chatId, showToast]
  );

  const selectedMessages = useMemo(
    () => messages.filter((m) => selectedMsgIds.includes(m.messageId) && !m.deletedAt),
    [messages, selectedMsgIds]
  );
  const isSelectionMode = selectedMessages.length > 0;
  const canEditSelected =
    selectedMessages.length === 1 &&
    selectedMessages[0].senderId === uid &&
    selectedMessages[0].type === 'text' &&
    !isNonRepliable &&
    !isDeletedUser;
  const canCopySelected = selectedMessages.some((m) => Boolean(m.text));
  const canDeleteForEveryone =
    selectedMessages.length > 0 && selectedMessages.every((m) => m.senderId === uid || Boolean(user?.isOwner));

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Main Chat Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-50 dark:bg-slate-950">
        {/* Top Bar (or Long-Press Selection Bar) */}
        {isSelectionMode ? (
          <header className="shrink-0 h-14 px-3 sm:px-4 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2 z-20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedMsgIds([])}
                aria-label="Cancel selection"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-[15px] font-semibold text-slate-900 dark:text-white tabular-nums">
                {selectedMessages.length} selected
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {canEditSelected && (
                <button
                  type="button"
                  onClick={() => {
                    const msg = selectedMessages[0];
                    setReplyTo(null);
                    setEditingMsg(msg);
                    setText(msg.text);
                    setSelectedMsgIds([]);
                    setTimeout(() => composerInputRef.current?.focus(), 0);
                  }}
                  className="px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.1] text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              )}
              {canCopySelected && (
                <button
                  type="button"
                  onClick={() => {
                    const copied = selectedMessages
                      .map((m) => m.text)
                      .filter(Boolean)
                      .join('\n');
                    void copyTextToClipboard(copied).then((ok) => {
                      showToast(ok ? 'Copied to clipboard' : 'Copy not supported in this browser', ok ? 'success' : 'error');
                    });
                    setSelectedMsgIds([]);
                  }}
                  className="px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.1] text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDeleteMsgsModal({ open: true, deleting: false })}
                className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </header>
        ) : (
        <header className="shrink-0 h-14 px-2.5 sm:px-4 bg-[#F7F7F8]/90 dark:bg-slate-900/85 backdrop-blur-xl border-b border-black/[0.08] dark:border-white/[0.08] grid grid-cols-[minmax(44px,1fr)_auto_minmax(44px,1fr)] items-center gap-2 z-20">
          <div className="flex items-center justify-start">
            <Link
              to="/app"
              aria-label="Back to chats"
              className="lg:hidden w-10 h-10 -ml-1 rounded-full flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2.3]" />
            </Link>
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              title="Conversation Info"
              aria-label="Conversation Info"
              className="hidden lg:flex w-9 h-9 rounded-full items-center justify-center text-[#007AFF] dark:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
            >
              <Info className="w-[18px] h-[18px]" />
            </button>
          </div>

          <div className="min-w-0 max-w-[64vw] sm:max-w-md flex justify-center">
            {other ? (
              isDeletedUser ? (
                <button
                  type="button"
                  onClick={() => setInfoOpen((v) => !v)}
                  className="min-w-0 max-w-full flex flex-col items-center text-center px-2 py-0.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
                >
                  <EntityName
                    name="Deleted User"
                    badgeSize={14}
                    className="justify-center"
                    nameClassName="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight"
                  />
                  <p className="text-[11px] leading-tight truncate max-w-full text-slate-500 dark:text-slate-400">
                    deleted account
                  </p>
                </button>
              ) : (
                <Link
                  to={`/u/${other.username}`}
                  className="min-w-0 max-w-full flex flex-col items-center text-center px-2 py-0.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
                >
                  <EntityName
                    name={other.displayName}
                    isOfficial={other.isOfficial}
                    isVerified={other.isVerified}
                    badgeSize={14}
                    className="justify-center"
                    nameClassName="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight"
                  />
                  <p
                    className={`text-[11px] leading-tight truncate max-w-full ${
                      !isNonRepliable && !other.isBot && (typingUser || other.isOnline)
                        ? 'font-medium text-[#007AFF] dark:text-[#0A84FF]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isNonRepliable
                      ? 'Official notification bot'
                      : other.isBot
                        ? 'bot'
                        : typingUser
                          ? `${typingUser} is typing...`
                          : other.isOnline
                            ? 'online'
                            : other.lastSeen
                              ? `last seen ${formatRelativeTime(other.lastSeen)}`
                              : `@${other.username}`}
                  </p>
                </Link>
              )
            ) : (
              <div className="flex flex-col items-center gap-1">
                <div className="h-3.5 w-28 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
                <div className="h-2.5 w-20 rounded-full bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
              </div>
            )}
          </div>

          <div className="flex items-center justify-end">
            {other && (
              <button
                type="button"
                onClick={() => setInfoOpen((v) => !v)}
                title="Contact Info"
                aria-label="Contact Info"
                className="rounded-full hover:opacity-90 active:scale-95 transition-all shrink-0"
              >
                <Avatar
                  src={other.photoURL}
                  name={other.displayName}
                  size="sm"
                  isDeleted={isDeletedUser}
                  isOnline={!other.isBot && !isDeletedUser && other.isOnline}
                  storyCount={isDeletedUser ? 0 : other.storyCount}
                  hasUnviewedStories={other.hasUnviewedStories}
                />
              </button>
            )}
          </div>
        </header>
        )}

        {/* Search Bar */}
        {searchOpen && (
          <div className="px-3.5 py-2 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-black/[0.08] dark:border-white/[0.08] flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.08]">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
            </div>
            <button
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
                void loadChat('');
              }}
              className="text-xs font-medium text-[#007AFF] dark:text-[#0A84FF] px-2 py-1 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Pinned Message Banner */}
        {pinnedMessage && (
          <div className="px-4 py-2 bg-sky-50/90 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <div className="min-w-0">
                <span className="font-semibold text-sky-700 dark:text-sky-300">Pinned Message · </span>
                <span className="text-slate-600 dark:text-slate-300 truncate">
                  {pinnedMessage.type === 'image'
                    ? getPhotoSummaryText(pinnedMessage, 'Photo')
                    : pinnedMessage.text}
                </span>
              </div>
            </div>
            <button
              onClick={() =>
                apiFetch(`/api/chats/${chatId}/pin`, {
                  method: 'POST',
                  body: JSON.stringify({ messageId: null }),
                })
              }
              className="text-slate-400 hover:text-slate-600 shrink-0"
              title="Unpin"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div
          ref={feedRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            wasNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 140;
          }}
          className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-2.5 sm:px-4 py-3"
        >
          {hasMore && (
            <div className="text-center pb-3">
              <button
                onClick={loadOlder}
                disabled={loadingOlder}
                className="px-4 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-sky-600 hover:bg-slate-50"
              >
                {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className={`flex ${n % 2 === 0 ? 'justify-end' : 'justify-start'}`}>
                  <div className="h-12 w-56 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
                </div>
              ))}
            </div>
          ) : visibleMessages.length === 0 ? (
            isRepliableBot && other ? (
              <BotWelcomeCard
                displayName={other.displayName}
                username={other.username}
                photoURL={other.photoURL}
                isVerified={other.isVerified}
                isOfficial={other.isOfficial}
                description={other.botDescription}
                bio={other.bio}
              />
            ) : (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                {isDeletedUser
                  ? 'This account has been deleted.'
                  : isNonRepliable
                    ? 'Official system and security notifications from ChatBoat will appear here.'
                    : 'No messages yet. Say hello to start the conversation.'}
              </div>
            )
          ) : (
            visibleMessages.map((msg, idx, list) => {
              const prevMsg = idx > 0 ? list[idx - 1] : null;
              const nextMsg = idx < list.length - 1 ? list[idx + 1] : null;
              const showDateDivider = !prevMsg || !isSameCalendarDay(prevMsg.createdAt, msg.createdAt);
              const nextStartsNewDay = !nextMsg || !isSameCalendarDay(msg.createdAt, nextMsg.createdAt);
              const gapClass = showDateDivider
                ? 'mt-1'
                : getMessageGapClass(
                    prevMsg?.createdAt,
                    msg.createdAt,
                    Boolean(prevMsg && prevMsg.senderId === msg.senderId)
                  );
              const isMine = msg.senderId === uid;
              const isFirstInGroup =
                showDateDivider ||
                !prevMsg ||
                prevMsg.senderId !== msg.senderId ||
                msg.createdAt - prevMsg.createdAt >= 5 * 60 * 1000;
              const isLastInGroup =
                nextStartsNewDay ||
                !nextMsg ||
                nextMsg.senderId !== msg.senderId ||
                nextMsg.createdAt - msg.createdAt >= 5 * 60 * 1000;
              const isReadByOther = other ? msg.readBy.includes(other.uid) : false;
              const isSelected = selectedMsgIds.includes(msg.messageId);
              const isHighlighted = highlightedMsgId === msg.messageId;
              const photoList = msg.type === 'image' && !msg.deletedAt ? getMessagePhotoList(msg) : [];
              const hasPhotos = photoList.length > 0;
              const isPurePhotoBubble = hasPhotos && !msg.text;
              const bubbleCornerClass = isMine
                ? `${!isFirstInGroup ? 'rounded-tr-[6px] ' : ''}${
                    isLastInGroup ? 'rounded-br-[4px]' : 'rounded-br-[6px]'
                  }`
                : `${!isFirstInGroup ? 'rounded-tl-[6px] ' : ''}${
                    isLastInGroup ? 'rounded-bl-[4px]' : 'rounded-bl-[6px]'
                  }`;
              const showTail = isLastInGroup && !msg.deletedAt && !isPurePhotoBubble;

              return (
                <React.Fragment key={msg.messageId}>
                  {showDateDivider && <TelegramDateDivider label={formatTelegramDateLabel(msg.createdAt)} />}
                  <SwipeToReplyRow
                    disabled={Boolean(msg.deletedAt) || isSelectionMode || isNonRepliable || isDeletedUser}
                    onReply={() => {
                      setEditingMsg(null);
                      setReplyTo(msg);
                      setActiveMsgMenu(null);
                      setTimeout(() => composerInputRef.current?.focus(), 0);
                    }}
                  >
                    <div
                      {...getItemProps(msg.messageId, !msg.deletedAt)}
                      onClick={(e) => {
                        if (msg.deletedAt || isSelectionMode) return;
                        const target = e.target as HTMLElement | null;
                        if (target?.closest('a, button, img[data-lightbox="true"], [data-lightbox="true"]')) return;
                        const bubbleEl = e.currentTarget.querySelector(`[data-msg-bubble-id="${msg.messageId}"]`);
                        const rect = (bubbleEl instanceof HTMLElement ? bubbleEl : e.currentTarget).getBoundingClientRect();
                        setActiveMsgMenu((prev) =>
                          prev?.msgId === msg.messageId
                            ? null
                            : {
                                msgId: msg.messageId,
                                anchorRect: {
                                  top: rect.top,
                                  bottom: rect.bottom,
                                  left: rect.left,
                                  right: rect.right,
                                  width: rect.width,
                                  height: rect.height,
                                },
                              }
                        );
                      }}
                      className={`group flex items-end gap-2 select-none transition-colors ${gapClass} ${
                        !msg.deletedAt && !isSelectionMode ? 'cursor-pointer ' : ''
                      }${
                        isMine ? 'justify-end' : 'justify-start'
                      } ${isSelected ? 'bg-sky-500/10 dark:bg-sky-400/10 rounded-2xl px-2 py-1' : ''}`}
                    >
                      {isSelectionMode && !msg.deletedAt && !isMine && (
                        <span
                          className={`w-5 h-5 rounded-full border shrink-0 mb-1 flex items-center justify-center ${
                            isSelected
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                      )}
                      <div className={`relative min-w-0 max-w-[82%] sm:max-w-[68%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div
                          data-msg-bubble-id={msg.messageId}
                          className={`relative min-w-0 w-fit max-w-full rounded-[18px] text-[14.5px] leading-[1.35] shadow-2xs transition-all duration-300 ${
                            hasPhotos
                              ? isPurePhotoBubble && !msg.forwardedFrom && !msg.replyTo
                                ? 'p-0.5'
                                : 'p-1 min-w-[160px]'
                              : 'px-3 py-1.5'
                          } ${
                            isSelected ? 'ring-2 ring-sky-500 ' : isHighlighted ? 'ring-2 ring-sky-400 scale-[1.01] ' : ''
                          }${
                            msg.deletedAt
                              ? 'bg-slate-200/70 dark:bg-slate-800/70 text-slate-500 italic'
                              : isMine
                                ? `bg-sky-600 text-white ${bubbleCornerClass}`
                                : `bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 ${bubbleCornerClass}`
                          }`}
                        >
                          {showTail && (
                            <svg
                              viewBox="0 0 11 20"
                              width="9"
                              height="16"
                              aria-hidden="true"
                              className={`pointer-events-none absolute bottom-0 ${
                                isMine
                                  ? '-right-[6px] text-sky-600'
                                  : '-left-[6px] scale-x-[-1] text-white dark:text-slate-800'
                              }`}
                            >
                              <path d="M0 0h3.5c0 9.5 2 15.5 7.5 19.5.3.2.1.5-.4.5H0V0z" fill="currentColor" />
                            </svg>
                          )}
                          {msg.forwardedFrom && !msg.deletedAt && (
                            <p
                              className={`text-[11px] mb-1 ${hasPhotos ? 'w-0 min-w-full px-2 pt-1 truncate' : ''} ${
                                isMine ? 'text-sky-100' : 'text-sky-600 dark:text-sky-400'
                              }`}
                            >
                              Forwarded from {msg.forwardedFrom.name}
                            </p>
                          )}

                          {msg.replyTo && !msg.deletedAt && (
                            msg.replyTo.storyId ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void openUserStory(msg.replyTo!.senderId, msg.replyTo!.storyId);
                                }}
                                className={`${hasPhotos ? 'w-0 min-w-full' : 'w-full'} text-left mb-1.5 px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-2 border-l-2 transition-colors ${
                                  isMine
                                    ? 'bg-sky-700/60 hover:bg-sky-700/80 text-sky-50 border-sky-200/80'
                                    : 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-600 dark:text-slate-300 border-sky-500'
                                }`}
                              >
                                {msg.replyTo.storyImageURL && (
                                  <ResolvedImage
                                    src={msg.replyTo.storyImageURL}
                                    alt={msg.replyTo.senderName}
                                    className="w-8 h-8 rounded-lg object-cover shrink-0 bg-black/20"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold truncate">{msg.replyTo.senderName}</p>
                                  <p className="truncate opacity-90">{msg.replyTo.text}</p>
                                </div>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  scrollToMessage(msg.replyTo!.messageId);
                                }}
                                className={`${hasPhotos ? 'w-0 min-w-full' : 'w-full'} text-left mb-1.5 px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-2 border-l-2 transition-colors ${
                                  isMine
                                    ? 'bg-sky-700/60 hover:bg-sky-700/80 text-sky-50 border-sky-200/80'
                                    : 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-600 dark:text-slate-300 border-sky-500'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold truncate">{msg.replyTo.senderName}</p>
                                  <p className="truncate opacity-90">{msg.replyTo.text}</p>
                                </div>
                              </button>
                            )
                          )}

                          {hasPhotos && (
                            <MessagePhotoGrid
                              images={photoList}
                              alt={msg.text || 'Shared photo'}
                              onOpenPhoto={(images, index) => {
                                setActiveMsgMenu(null);
                                setLightboxState({ images, index });
                              }}
                            />
                          )}

                          {msg.text && (
                            <div
                              className={`flow-root ${
                                hasPhotos ? 'w-0 min-w-full px-2 py-1' : ''
                              }`}
                            >
                              <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                {msg.deletedAt ? (
                                  msg.text
                                ) : (
                                  <MentionText
                                    text={msg.text}
                                    isOutgoing={isMine}
                                    onCommandClick={
                                      !isNonRepliable && !blockedByMe && !isDeletedUser
                                        ? (cmd) => void sendDirectBotText(cmd)
                                        : undefined
                                    }
                                    linkClassName={
                                      isMine
                                        ? 'font-semibold underline decoration-sky-200/80 underline-offset-2 hover:text-sky-100'
                                        : 'font-semibold text-sky-600 dark:text-sky-400 hover:underline'
                                    }
                                  />
                                )}
                              </span>
                              <span
                                className={`float-right ml-2.5 mt-[5px] inline-flex items-center gap-1 text-[10.5px] leading-none tabular-nums select-none ${
                                  isMine ? 'text-sky-100/85' : 'text-slate-400 dark:text-slate-400'
                                }`}
                              >
                                {msg.editedAt && <span>edited</span>}
                                <span>{formatMessageTime(msg.createdAt)}</span>
                                {isMine &&
                                  !msg.deletedAt &&
                                  (isReadByOther ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-cyan-200" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  ))}
                              </span>
                            </div>
                          )}

                          {isPurePhotoBubble ? (
                            <div className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-slate-950/60 backdrop-blur-[2px] text-white flex items-center gap-1 text-[10px] tabular-nums">
                              {msg.editedAt && <span>edited</span>}
                              <span>{formatMessageTime(msg.createdAt)}</span>
                              {isMine &&
                                !msg.deletedAt &&
                                (isReadByOther ? (
                                  <CheckCheck className="w-3 h-3 text-cyan-300" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                ))}
                            </div>
                          ) : !msg.text ? (
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10.5px] tabular-nums ${
                                hasPhotos ? 'w-0 min-w-full px-2 pb-1' : ''
                              } ${isMine ? 'text-sky-100/85' : 'text-slate-400'}`}
                            >
                              {msg.editedAt && <span>edited</span>}
                              <span>{formatMessageTime(msg.createdAt)}</span>
                              {isMine &&
                                !msg.deletedAt &&
                                (isReadByOther ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-cyan-200" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                ))}
                            </div>
                          ) : null}
                        </div>

                        {/* Inline Keyboard Buttons (Telegram-style) */}
                        {msg.replyMarkup && 'inline_keyboard' in msg.replyMarkup && !msg.deletedAt && (
                          <InlineKeyboardView
                            markup={msg.replyMarkup}
                            isMine={isMine}
                            onCallback={(data) => handleInlineCallback(msg.messageId, data)}
                          />
                        )}

                        {/* Reactions */}
                        {Object.keys(msg.reactions).length > 0 && (
                          <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                            {Object.entries(msg.reactions).map(([emoji, users]) => (
                              <button
                                key={emoji}
                                onClick={() => void toggleReaction(msg.messageId, emoji)}
                                className={`px-2 py-0.5 rounded-full text-xs transition-colors ${
                                  users.includes(uid)
                                    ? 'bg-sky-100 dark:bg-sky-950 ring-1 ring-sky-400/60 text-sky-700 dark:text-sky-300'
                                    : 'bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-300 shadow-2xs'
                                }`}
                              >
                                {emoji} <span className="tabular-nums">{users.length}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      {isSelectionMode && !msg.deletedAt && isMine && (
                        <span
                          className={`w-5 h-5 rounded-full border shrink-0 mb-1 flex items-center justify-center ${
                            isSelected
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                      )}
                    </div>
                  </SwipeToReplyRow>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Staged image preview / upload progress */}
        {!isDeletedUser && (
          <StagedPhotosBar
            photos={stagedPhotos}
            uploadProgress={uploadProgress}
            errorText={uploadErr}
            onAddFiles={(files) => stageImageFiles(files)}
            onRemovePhoto={removeStagedPhoto}
            onClearAll={clearStagedPhotos}
          />
        )}

        {/* Reply / Edit Preview Bar */}
        {!isDeletedUser && (replyTo || editingMsg) && (
          <IosReplyEditBanner
            title={
              editingMsg
                ? 'Edit Message'
                : `Reply to ${replyTo?.senderId === uid ? 'yourself' : other?.displayName || 'User'}`
            }
            preview={editingMsg ? editingMsg.text : getPhotoSummaryText(replyTo || {}, 'Photo')}
            onCancel={() => {
              setReplyTo(null);
              setEditingMsg(null);
              if (editingMsg) setText('');
            }}
          />
        )}

        {/* Bot Commands Popover (Menu button or typing '/') */}
        {!isDeletedUser &&
          isRepliableBot &&
          botCommands.length > 0 &&
          (cmdMenuOpen || (text.startsWith('/') && !text.includes(' ') && !text.includes('\n'))) && (
            <BotCommandsPopover
              commands={botCommands}
              filterText={cmdMenuOpen ? '' : text}
              botUsername={other?.username}
              onSelectCommand={(cmd) => void sendDirectBotText(cmd)}
              onClose={() => setCmdMenuOpen(false)}
            />
          )}

        {/* Composer */}
        {isDeletedUser ? (
          <div className="shrink-0 px-4 py-3 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setDeleteChatModal({ open: true, deleteForBoth: false, deleting: false })}
              className="w-full h-[44px] rounded-2xl bg-red-600 hover:bg-red-700 text-white text-[15px] font-semibold tracking-wide transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Chat</span>
            </button>
          </div>
        ) : isNonRepliable ? (
          <div className="shrink-0 px-4 py-3.5 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
            <span>CB Notifications is an official non-repliable bot. Replies are disabled.</span>
          </div>
        ) : showBotStartScreen ? (
          <div className="shrink-0 px-4 py-3 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendDirectBotText(startParam ? `/start ${startParam}` : '/start')}
              className="w-full h-[44px] rounded-2xl bg-[#007AFF] hover:bg-[#0069DB] dark:bg-[#0A84FF] dark:hover:bg-[#1E8EFF] text-white text-[15px] font-semibold tracking-wide transition-colors cursor-pointer disabled:opacity-60"
            >
              {sending ? 'Starting...' : 'START'}
            </button>
          </div>
        ) : isBlocked ? (
          <div className="p-4 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] text-center text-sm text-slate-500">
            {blockedByMe ? (
              <div className="flex items-center justify-center gap-3">
                <span>You blocked this user.</span>
                <button onClick={() => void toggleBlock()} className="text-[#007AFF] dark:text-[#0A84FF] font-medium hover:underline">
                  Unblock
                </button>
              </div>
            ) : (
              <span>You cannot send messages in this conversation.</span>
            )}
          </div>
        ) : (
          <>
            <IosMessageComposer
              inputRef={composerInputRef}
              value={text}
              onChange={handleTypingChange}
              onSubmit={handleSend}
              onAttachFiles={(files) => stageImageFiles(files)}
              onOpenCamera={() => setCameraOpen(true)}
              placeholder={
                editingMsg
                  ? 'Edit message'
                  : stagedPhotos.length > 0
                    ? 'Add a caption...'
                    : activeReplyKeyboard?.input_field_placeholder || 'Message'
              }
              disabled={sending}
              canSend={Boolean(text.trim() || stagedPhotos.length > 0)}
              isEditing={Boolean(editingMsg)}
              leftSlot={
                isRepliableBot && (botCommands.length > 0 || activeReplyKeyboard) ? (
                  <>
                    {botCommands.length > 0 && (
                      <BotMenuComposerButton
                        active={cmdMenuOpen}
                        onClick={() => setCmdMenuOpen((prev) => !prev)}
                      />
                    )}
                    {activeReplyKeyboard && (
                      <BotKeyboardToggleButton
                        open={replyKeyboardOpen}
                        onClick={() => setReplyKeyboardOpen((prev) => !prev)}
                      />
                    )}
                  </>
                ) : undefined
              }
            />
            {activeReplyKeyboard && replyKeyboardOpen && (
              <ReplyKeyboardPanel
                markup={activeReplyKeyboard}
                onPressButton={handleReplyKeyboardPress}
                onDismiss={() => setReplyKeyboardOpen(false)}
              />
            )}
          </>
        )}
      </div>

      {/* Callback Query Alert Modal (answerCallbackQuery show_alert=true) */}
      {callbackAlert && (
        <div
          className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setCallbackAlert(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4 text-center"
          >
            <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
              {callbackAlert}
            </p>
            <button
              type="button"
              onClick={() => setCallbackAlert(null)}
              className="w-full py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0069DB] text-white text-sm font-semibold"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Right Info Panel (responsive slide-over on mobile, side column on md+) */}
      {infoOpen && other && (
        <>
          <div
            onClick={() => setInfoOpen(false)}
            className="fixed inset-0 z-30 bg-slate-950/40 md:hidden"
          />
          <aside className="fixed inset-y-0 right-0 z-40 w-80 max-w-full flex flex-col shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 p-5 overflow-y-auto shadow-2xl md:static md:z-auto md:shadow-none">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold">
                {isDeletedUser ? 'Deleted Account' : isNonRepliable ? 'Bot Info' : 'Contact Info'}
              </h3>
              <button onClick={() => setInfoOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="py-6 text-center space-y-3 border-b border-slate-100 dark:border-slate-800">
              {!isDeletedUser && other.storyCount && other.storyCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void openUserStory(other.uid)}
                  aria-label={`View ${other.displayName}'s story`}
                  className="inline-flex rounded-full mx-auto focus:outline-none hover:scale-[1.02] transition-transform"
                >
                  <Avatar
                    src={other.photoURL}
                    name={other.displayName}
                    size="xl"
                    isOnline={!other.isBot && other.isOnline}
                    storyCount={other.storyCount}
                    hasUnviewedStories={other.hasUnviewedStories}
                  />
                </button>
              ) : (
                <Avatar
                  src={other.photoURL}
                  name={other.displayName}
                  size="xl"
                  isDeleted={isDeletedUser}
                  isOnline={!other.isBot && !isDeletedUser && other.isOnline}
                  className="mx-auto"
                />
              )}
              <div>
                <EntityName
                  name={isDeletedUser ? 'Deleted User' : other.displayName}
                  isOfficial={!isDeletedUser && other.isOfficial}
                  isVerified={!isDeletedUser && other.isVerified}
                  badgeSize={16}
                  className="justify-center"
                  nameClassName="text-base font-bold text-slate-900 dark:text-white"
                />
                {!isDeletedUser && other.username && (
                  <p className="text-xs font-mono text-sky-600 dark:text-sky-400 mt-0.5">@{other.username}</p>
                )}
              </div>
              {!isDeletedUser && other.bio && <p className="text-sm text-slate-600 dark:text-slate-400">{other.bio}</p>}
            </div>

            <div className="pt-4 space-y-2 text-sm">
              {user?.isOwner && other.isBot && (
                <div className="pb-2 space-y-3">
                  <button
                    onClick={() => setEditBotOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-center font-medium inline-flex items-center justify-center gap-2"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>{editBotOpen ? 'Cancel Edit' : 'Edit Bot Info'}</span>
                  </button>
                  {editBotOpen && (
                    <form
                      onSubmit={handleSaveBotInfo}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-left"
                    >
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1.5">Bot Picture</label>
                        <div className="flex items-center gap-2.5">
                          <Avatar src={botPhotoURL} name={botDisplayName || other.displayName} size="md" />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer">
                              {botPhotoPct !== null ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Camera className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {botPhotoPct !== null
                                  ? `Uploading ${botPhotoPct}%`
                                  : botPhotoURL
                                    ? 'Change'
                                    : 'Upload'}
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                className="hidden"
                                disabled={botPhotoPct !== null}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) void handleBotPhotoUpload(f);
                                }}
                              />
                            </label>
                            {botPhotoURL && (
                              <button
                                type="button"
                                onClick={() => setBotPhotoURL('')}
                                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-red-600"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Bot Name</label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={60}
                          value={botDisplayName}
                          onChange={(e) => setBotDisplayName(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Bot Bio</label>
                        <textarea
                          rows={3}
                          maxLength={240}
                          value={botBio}
                          onChange={(e) => setBotBio(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                        />
                      </div>
                      {!other.isNonRepliable && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Welcome Description
                          </label>
                          <textarea
                            rows={3}
                            maxLength={512}
                            value={botDescription}
                            onChange={(e) => setBotDescription(e.target.value)}
                            placeholder="What can this bot do?"
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                          />
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={savingBot || botPhotoPct !== null}
                        className="w-full py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50"
                      >
                        {savingBot ? 'Saving...' : 'Save Changes'}
                      </button>
                    </form>
                  )}
                </div>
              )}
              <div className="grid grid-cols-4 gap-2 pb-2">
                <button
                  type="button"
                  onClick={() => {
                    setInfoOpen(false);
                    setSearchOpen(true);
                  }}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-[#007AFF] dark:text-[#0A84FF] transition-colors"
                >
                  <Search className="w-4 h-4" />
                  <span className="text-[11px] font-medium">Search</span>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleChatPref({ muted: !isMuted })}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-[#007AFF] dark:text-[#0A84FF] transition-colors"
                >
                  {isMuted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span className="text-[11px] font-medium">{isMuted ? 'Unmute' : 'Mute'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleChatPref({ pinned: !isPinned })}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-[#007AFF] dark:text-[#0A84FF] transition-colors"
                >
                  <Pin className="w-4 h-4" />
                  <span className="text-[11px] font-medium">{isPinned ? 'Unpin' : 'Pin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleChatPref({ archived: !isArchived })}
                  className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-[#007AFF] dark:text-[#0A84FF] transition-colors"
                >
                  <Archive className="w-4 h-4" />
                  <span className="text-[11px] font-medium">{isArchived ? 'Unarchive' : 'Archive'}</span>
                </button>
              </div>
              {!isDeletedUser && (
                <Link
                  to={`/u/${other.username}`}
                  onClick={() => setInfoOpen(false)}
                  className="block w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-center font-medium"
                >
                  View Full Profile
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setInfoOpen(false);
                  setConfirmState({
                    open: true,
                    title: 'Clear Chat History',
                    message: 'Remove all messages from your view of this conversation?',
                    onConfirm: async () => {
                      await apiFetch(`/api/chats/${chatId}/clear`, { method: 'POST' });
                      setMessages([]);
                      setConfirmState(null);
                    },
                  });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 font-medium"
              >
                <Trash2 className="w-4 h-4 text-slate-500" />
                <span>Clear History</span>
              </button>
              <button
                onClick={() => {
                  setInfoOpen(false);
                  setDeleteChatModal({ open: true, deleteForBoth: false, deleting: false });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 font-medium"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Chat</span>
              </button>
              {!isNonRepliable && !isDeletedUser && (
                <>
                  <button
                    onClick={() => void toggleBlock()}
                    className="w-full px-3.5 py-2.5 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 font-medium"
                  >
                    <Ban className="w-4 h-4" />
                    <span>{blockedByMe ? 'Unblock User' : 'Block User'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setInfoOpen(false);
                      setReportOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 font-medium"
                  >
                    <Flag className="w-4 h-4" />
                    <span>Report User</span>
                  </button>
                </>
              )}
            </div>
          </aside>
        </>
      )}

      <ImageLightbox
        src={lightboxState?.images[0] || null}
        images={lightboxState?.images}
        initialIndex={lightboxState?.index}
        onClose={() => setLightboxState(null)}
      />
      <ForwardModal
        open={Boolean(forwardMsg)}
        payload={
          forwardMsg
            ? {
                type: forwardMsg.type,
                text: forwardMsg.text,
                imageURL: forwardMsg.imageURL,
                imageURLs: getMessagePhotoList(forwardMsg),
                senderName: forwardMsg.senderId === uid ? user?.displayName || 'Me' : other?.displayName || 'User',
              }
            : null
        }
        onClose={() => setForwardMsg(null)}
      />
      {other && !isNonRepliable && !isDeletedUser && (
        <ReportModal
          open={reportOpen}
          targetType="user"
          targetId={other.uid}
          targetName={`@${other.username}`}
          onClose={() => setReportOpen(false)}
        />
      )}
      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          message={confirmState.message}
          destructive
          onConfirm={() => void confirmState.onConfirm()}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {deleteChatModal?.open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleteChatModal.deleting && setDeleteChatModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Delete Chat</h3>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Are you sure you want to delete your conversation with{' '}
              <strong className="text-slate-900 dark:text-white">{other?.displayName || 'Deleted User'}</strong>?
            </p>
            {!isNonRepliable && !isDeletedUser && other && (
              <label className="mt-4 flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deleteChatModal.deleteForBoth}
                  onChange={(e) =>
                    setDeleteChatModal((prev) =>
                      prev ? { ...prev, deleteForBoth: e.target.checked } : prev
                    )
                  }
                  className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                <span>Also delete for {other.displayName}</span>
              </label>
            )}
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleteChatModal.deleting}
                onClick={() => setDeleteChatModal(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteChatModal.deleting}
                onClick={async () => {
                  setDeleteChatModal((prev) => (prev ? { ...prev, deleting: true } : prev));
                  try {
                    const scope = !isNonRepliable && !isDeletedUser && deleteChatModal.deleteForBoth ? 'both' : 'me';
                    await apiFetch(`/api/chats/${chatId}?scope=${scope}`, { method: 'DELETE' });
                    outletCtx?.refreshSidebar?.();
                    showToast(
                      scope === 'both' ? 'Chat deleted for both participants.' : 'Chat removed from your list.',
                      'success'
                    );
                    navigate('/app');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to delete chat', 'error');
                    setDeleteChatModal((prev) => (prev ? { ...prev, deleting: false } : prev));
                  }
                }}
                className="px-4 py-2 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
              >
                {deleteChatModal.deleting ? 'Deleting...' : 'Delete Chat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteMsgsModal?.open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleteMsgsModal.deleting && setDeleteMsgsModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Delete {selectedMessages.length === 1 ? 'Message' : `${selectedMessages.length} Messages`}
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Choose how you want to delete {selectedMessages.length === 1 ? 'this message' : 'these messages'}.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {canDeleteForEveryone && (
                <button
                  type="button"
                  disabled={deleteMsgsModal.deleting}
                  onClick={() => void deleteSelectedMessages('both')}
                  className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium disabled:opacity-50"
                >
                  {deleteMsgsModal.deleting ? 'Deleting...' : 'Delete for everyone'}
                </button>
              )}
              <button
                type="button"
                disabled={deleteMsgsModal.deleting}
                onClick={() => void deleteSelectedMessages('me')}
                className="w-full py-2.5 px-4 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-medium disabled:opacity-50"
              >
                Delete for me
              </button>
              <button
                type="button"
                disabled={deleteMsgsModal.deleting}
                onClick={() => setDeleteMsgsModal(null)}
                className="w-full py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      <StoryViewerModal
        groups={storyViewerGroup ? [storyViewerGroup] : []}
        startGroupIndex={storyViewerGroup ? 0 : null}
        startStoryId={storyTargetId}
        onClose={() => {
          setStoryViewerGroup(null);
          setStoryTargetId(null);
        }}
        onStoriesChanged={() => {
          if (storyViewerGroup) {
            void apiFetch<{ stories: StoryItem[]; author?: UserPublic }>(
              `/api/users/${storyViewerGroup.authorId}/stories`
            )
              .then((res) => {
                if (!res.stories || res.stories.length === 0) {
                  setStoryViewerGroup(null);
                  setStoryTargetId(null);
                } else {
                  setStoryViewerGroup((prev) =>
                    prev
                      ? {
                          ...prev,
                          author: res.author || prev.author,
                          stories: res.stories,
                          hasUnviewed: res.stories.some((s) => !s.viewedByMe),
                        }
                      : null
                  );
                }
              })
              .catch(() => {});
          }
          void loadChat(searchOpen ? searchQuery : '');
        }}
        onAddStory={() => setStoryComposerOpen(true)}
      />

      <StoryComposerModal
        open={storyComposerOpen}
        onClose={() => setStoryComposerOpen(false)}
        onCreated={() => void loadChat(searchOpen ? searchQuery : '')}
      />

      {(() => {
        const activeMsg = activeMsgMenu ? messages.find((m) => m.messageId === activeMsgMenu.msgId) : null;
        if (!activeMsg || activeMsg.deletedAt || isSelectionMode) return null;
        const isMineMsg = activeMsg.senderId === uid;
        const actions: OverlayMenuAction[] = [];
        if (!isNonRepliable && !isDeletedUser) {
          actions.push({
            id: 'reply',
            label: 'Reply',
            icon: <Reply className="w-4 h-4" />,
            onClick: () => {
              setReplyTo(activeMsg);
              setTimeout(() => composerInputRef.current?.focus(), 0);
            },
          });
        }
        if (activeMsg.text) {
          actions.push({
            id: 'copy',
            label: 'Copy text',
            icon: <Copy className="w-4 h-4" />,
            onClick: () => {
              void copyTextToClipboard(activeMsg.text).then((ok) => {
                showToast(ok ? 'Copied to clipboard' : 'Copy not supported in this browser', ok ? 'success' : 'error');
              });
            },
          });
        }
        actions.push({
          id: 'forward',
          label: 'Forward',
          icon: <Forward className="w-4 h-4" />,
          onClick: () => setForwardMsg(activeMsg),
        });
        actions.push({
          id: 'pin',
          label: 'Pin message',
          icon: <Pin className="w-4 h-4" />,
          onClick: () => {
            void apiFetch(`/api/chats/${chatId}/pin`, {
              method: 'POST',
              body: JSON.stringify({ messageId: activeMsg.messageId }),
            });
          },
        });
        if (isMineMsg && activeMsg.type === 'text' && !isDeletedUser) {
          actions.push({
            id: 'edit',
            label: 'Edit message',
            icon: <Edit3 className="w-4 h-4" />,
            onClick: () => {
              setEditingMsg(activeMsg);
              setText(activeMsg.text);
              setTimeout(() => composerInputRef.current?.focus(), 0);
            },
          });
        }
        actions.push({
          id: 'delete-me',
          label: 'Delete for me',
          icon: <Trash2 className="w-4 h-4" />,
          destructive: true,
          onClick: () => void deleteMessage(activeMsg.messageId, 'me'),
        });
        if (isMineMsg) {
          actions.push({
            id: 'delete-both',
            label: 'Delete for everyone',
            icon: <Trash2 className="w-4 h-4" />,
            destructive: true,
            onClick: () => void deleteMessage(activeMsg.messageId, 'both'),
          });
        }

        const selectedEmoji =
          Object.entries(activeMsg.reactions || {}).find(([, users]) => users.includes(uid))?.[0] || null;

        return (
          <MessageOverlayMenu
            open={true}
            anchorRect={activeMsgMenu?.anchorRect || null}
            align={isMineMsg ? 'right' : 'left'}
            emojis={QUICK_EMOJIS}
            selectedEmoji={selectedEmoji}
            onSelectEmoji={(em) => void toggleReaction(activeMsg.messageId, em)}
            actions={actions}
            onClose={() => setActiveMsgMenu(null)}
          />
        );
      })()}

      <CameraCaptureModal
        open={cameraOpen}
        sending={sendingCamera}
        onClose={() => setCameraOpen(false)}
        onSendPhoto={sendCameraPhoto}
        onStagePhoto={(file) => stageImageFiles([file])}
      />
    </div>
  );
}

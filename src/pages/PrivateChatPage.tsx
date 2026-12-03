import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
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
import { useLongPressSelection } from '../lib/useLongPress';
import type { Chat, Message, StoryFeedGroup, StoryItem, UserPublic } from '../types/chatboat';
import { Avatar, ResolvedImage } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';
import { MentionText } from '../components/MentionText';
import { ConfirmDialog, ForwardModal, ImageLightbox, ReportModal } from '../components/Modals';
import { StoryComposerModal, StoryViewerModal } from '../components/StoriesUI';
import { IosMessageComposer, IosReplyEditBanner } from '../components/TelegramIosBars';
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
  const [activeMsgMenu, setActiveMsgMenu] = useState<string | null>(null);

  // Image attachment state (staged before sending)
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [uploadProgress, setUploadProgress] = useState<MultiUploadProgress | null>(null);
  const [uploadErr, setUploadErr] = useState('');

  // Owner-only Bot Info edit state
  const [editBotOpen, setEditBotOpen] = useState(false);
  const [botDisplayName, setBotDisplayName] = useState('');
  const [botUsername, setBotUsername] = useState('');
  const [botBio, setBotBio] = useState('');
  const [botPhotoURL, setBotPhotoURL] = useState('');
  const [botPhotoPct, setBotPhotoPct] = useState<number | null>(null);
  const [savingBot, setSavingBot] = useState(false);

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
          setBotUsername(res.chat.otherUser.username);
          setBotBio(res.chat.otherUser.bio || '');
          setBotPhotoURL(res.chat.otherUser.photoURL || '');
        }
        setMessages(res.messages);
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

  useEffect(() => {
    if (!activeMsgMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-msg-menu="true"]')) return;
      if (target?.closest(`[data-msg-bubble-id="${activeMsgMenu}"]`)) return;
      setActiveMsgMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMsgMenu(null);
    };
    const scrollTimer = window.setTimeout(() => {
      const menuEl = document.querySelector('[data-msg-menu="true"]');
      if (menuEl instanceof HTMLElement) {
        menuEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }, 20);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(scrollTimer);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeMsgMenu]);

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
      setMessages((prev) => prev.map((m) => (m.messageId === data.message.messageId ? data.message : m)));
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
        setBotUsername(data.user.username);
        setBotBio(data.user.bio || '');
        setBotPhotoURL(data.user.photoURL || '');
      }
    });

    const unsubStoryUpdated = subscribeWs('story:updated', (payload) => {
      const data = payload as { authorId?: string };
      if (data?.authorId && data.authorId === chat?.otherUser?.uid) {
        void loadChat(searchOpen ? searchQuery : '');
      }
    });

    return () => {
      unsubMsg();
      unsubUpd();
      unsubRead();
      unsubPin();
      unsubTyping();
      unsubPresence();
      unsubDeleted();
      unsubUserUpdated();
      unsubStoryUpdated();
    };
  }, [chatId, chat?.otherUser?.uid, subscribeWs, user?.uid, navigate, showToast, outletCtx, loadChat, searchOpen, searchQuery]);

  // Serverless / HTTP polling fallback when WebSocket is inactive
  useEffect(() => {
    if (wsConnected || !chatId || searchOpen) return;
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
          const prevIds = new Set(prev.map((m) => m.messageId));
          sawNewIncoming = res.messages.some((m) => !prevIds.has(m.messageId) && m.senderId !== user?.uid);
          if (prev.length <= res.messages.length) return res.messages;
          const freshIds = new Set(res.messages.map((m) => m.messageId));
          const minFreshTs = res.messages[0]?.createdAt ?? Infinity;
          const older = prev.filter((m) => !freshIds.has(m.messageId) && m.createdAt < minFreshTs);
          return [...older, ...res.messages];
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
    const timer = setInterval(() => {
      void poll();
    }, 2500);
    return () => clearInterval(timer);
  }, [wsConnected, chatId, searchOpen, user?.uid, outletCtx]);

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
          username: botUsername.trim().replace(/^@/, ''),
          bio: botBio,
          photoURL: botPhotoURL,
        }),
      });
      setChat((prev) => (prev ? { ...prev, otherUser: res.publicUser } : prev));
      setBotDisplayName(res.publicUser.displayName);
      setBotUsername(res.publicUser.username);
      setBotBio(res.publicUser.bio || '');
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
    }): Promise<{ message: Message }> => {
      try {
        return await apiFetch<{ message: Message }>(`/api/chats/${chatId}/messages`, {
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
        setMessages((prev) =>
          prev.some((m) => m.messageId === res.message.messageId) ? prev : [...prev, res.message]
        );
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
      setMessages((prev) =>
        prev.some((m) => m.messageId === res.message.messageId) ? prev : [...prev, res.message]
      );
      setText('');
      setReplyTo(null);
      outletCtx?.refreshSidebar?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    } finally {
      setSending(false);
    }
  };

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
      if (scope === 'me') {
        setMessages((prev) => prev.filter((m) => m.messageId !== messageId));
      }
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
      if (scope === 'me') {
        setMessages((prev) => prev.filter((m) => !selectedMsgIds.includes(m.messageId)));
      }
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
  const isMuted = Boolean(chat?.mutedBy[uid]);
  const isPinned = Boolean(chat?.pinnedBy[uid]);
  const isArchived = Boolean(chat?.archivedBy[uid]);
  const isNonRepliable = Boolean(other?.isNonRepliable);

  const selectedMessages = useMemo(
    () => messages.filter((m) => selectedMsgIds.includes(m.messageId) && !m.deletedAt),
    [messages, selectedMsgIds]
  );
  const isSelectionMode = selectedMessages.length > 0;
  const canEditSelected =
    selectedMessages.length === 1 &&
    selectedMessages[0].senderId === uid &&
    selectedMessages[0].type === 'text' &&
    !isNonRepliable;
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
                    !isNonRepliable && (typingUser || other.isOnline)
                      ? 'font-medium text-[#007AFF] dark:text-[#0A84FF]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isNonRepliable
                    ? 'Official notification bot'
                    : typingUser
                      ? `${typingUser} is typing...`
                      : other.isOnline
                        ? 'online'
                        : other.lastSeen
                          ? `last seen ${formatRelativeTime(other.lastSeen)}`
                          : `@${other.username}`}
                </p>
              </Link>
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
                  isOnline={other.isOnline}
                  storyCount={other.storyCount}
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
          className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4 py-4"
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
          ) : messages.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              {isNonRepliable
                ? 'Official system and security notifications from ChatBoat will appear here.'
                : 'No messages yet. Say hello to start the conversation.'}
            </div>
          ) : (
            messages.map((msg, idx) => {
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const gapClass = getMessageGapClass(
                prevMsg?.createdAt,
                msg.createdAt,
                Boolean(prevMsg && prevMsg.senderId === msg.senderId)
              );
              const isMine = msg.senderId === uid;
              const isReadByOther = other ? msg.readBy.includes(other.uid) : false;
              const isSelected = selectedMsgIds.includes(msg.messageId);
              const photoList = msg.type === 'image' && !msg.deletedAt ? getMessagePhotoList(msg) : [];
              const hasPhotos = photoList.length > 0;
              const isPurePhotoBubble = hasPhotos && !msg.text;

              return (
                <div
                  key={msg.messageId}
                  {...getItemProps(msg.messageId, !msg.deletedAt)}
                  className={`group flex items-end gap-2 select-none transition-colors ${gapClass} ${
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
                  <div className={`relative max-w-[82%] sm:max-w-[68%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div
                      data-msg-bubble-id={msg.messageId}
                      onClick={(e) => {
                        if (msg.deletedAt || isSelectionMode) return;
                        const target = e.target as HTMLElement | null;
                        if (target?.closest('a, button, img[data-lightbox="true"]')) return;
                        setActiveMsgMenu((prev) => (prev === msg.messageId ? null : msg.messageId));
                      }}
                      className={`relative w-fit max-w-full rounded-2xl text-sm shadow-2xs ${
                        hasPhotos
                          ? isPurePhotoBubble && !msg.forwardedFrom && !msg.replyTo
                            ? 'p-0.5'
                            : 'p-1'
                          : 'px-3.5 py-2.5'
                      } ${
                        !msg.deletedAt && !isSelectionMode ? 'cursor-pointer ' : ''
                      }${
                        isSelected ? 'ring-2 ring-sky-500 ' : ''
                      }${
                        msg.deletedAt
                          ? 'bg-slate-200/70 dark:bg-slate-800/70 text-slate-500 italic'
                          : isMine
                            ? 'bg-sky-600 text-white rounded-br-md'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-md'
                      }`}
                    >
                      {msg.forwardedFrom && !msg.deletedAt && (
                        <p
                          className={`text-[11px] mb-1 ${hasPhotos ? 'px-2 pt-1' : ''} ${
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
                            className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-2 border-l-2 transition-colors ${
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
                          <div
                            className={`mb-1.5 px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-2 border-l-2 ${
                              isMine
                                ? 'bg-sky-700/60 text-sky-50 border-sky-200/80'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-sky-500'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold truncate">{msg.replyTo.senderName}</p>
                              <p className="truncate opacity-90">{msg.replyTo.text}</p>
                            </div>
                          </div>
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
                        <p
                          className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed ${
                            hasPhotos ? 'px-2.5 pt-1.5' : ''
                          }`}
                        >
                          {msg.deletedAt ? (
                            msg.text
                          ) : (
                            <MentionText
                              text={msg.text}
                              linkClassName={
                                isMine
                                  ? 'font-semibold underline decoration-sky-200/80 underline-offset-2 hover:text-sky-100'
                                  : 'font-semibold text-sky-600 dark:text-sky-400 hover:underline'
                              }
                            />
                          )}
                        </p>
                      )}

                      {isPurePhotoBubble ? (
                        <div className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-slate-950/60 backdrop-blur-[2px] text-white flex items-center gap-1 text-[10px] tabular-nums">
                          {msg.editedAt && <span>edited</span>}
                          <span>{formatMessageTime(msg.createdAt)}</span>
                          {isMine &&
                            !msg.deletedAt &&
                            (isReadByOther ? <CheckCheck className="w-3 h-3" /> : <Check className="w-3 h-3" />)}
                        </div>
                      ) : (
                        <div
                          className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${
                            hasPhotos ? 'px-2.5 pb-1' : ''
                          } ${isMine ? 'text-sky-100/85' : 'text-slate-400'}`}
                        >
                          {msg.editedAt && <span>edited</span>}
                          <span>{formatMessageTime(msg.createdAt)}</span>
                          {isMine &&
                            !msg.deletedAt &&
                            (isReadByOther ? <CheckCheck className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />)}
                        </div>
                      )}
                    </div>

                    {/* Reactions */}
                    {Object.keys(msg.reactions).length > 0 && (
                      <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                        {Object.entries(msg.reactions).map(([emoji, users]) => (
                          <button
                            key={emoji}
                            onClick={() => void toggleReaction(msg.messageId, emoji)}
                            className={`px-2 py-0.5 rounded-full text-xs border transition-colors ${
                              users.includes(uid)
                                ? 'bg-sky-50 dark:bg-sky-950 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {emoji} <span className="tabular-nums">{users.length}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {activeMsgMenu === msg.messageId && !msg.deletedAt && !isSelectionMode && (
                      <div
                        data-msg-menu="true"
                        data-no-longpress="true"
                        className={`mt-1.5 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-1.5 text-xs z-20 ${
                          isMine ? 'ml-auto' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100 dark:border-slate-800">
                          {QUICK_EMOJIS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => void toggleReaction(msg.messageId, em)}
                              className="hover:scale-125 transition-transform text-base"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                        {!isNonRepliable && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTo(msg);
                              setActiveMsgMenu(null);
                              setTimeout(() => composerInputRef.current?.focus(), 0);
                            }}
                            className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <Reply className="w-3.5 h-3.5" /> Reply
                          </button>
                        )}
                        {msg.text && (
                          <button
                            type="button"
                            onClick={() => {
                              void copyTextToClipboard(msg.text).then((ok) => {
                                showToast(ok ? 'Copied to clipboard' : 'Copy not supported in this browser', ok ? 'success' : 'error');
                              });
                              setActiveMsgMenu(null);
                            }}
                            className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <Copy className="w-3.5 h-3.5" /> Copy text
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setForwardMsg(msg);
                            setActiveMsgMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Forward className="w-3.5 h-3.5" /> Forward
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void apiFetch(`/api/chats/${chatId}/pin`, {
                              method: 'POST',
                              body: JSON.stringify({ messageId: msg.messageId }),
                            });
                            setActiveMsgMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Pin className="w-3.5 h-3.5" /> Pin message
                        </button>
                        {isMine && msg.type === 'text' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(msg);
                              setText(msg.text);
                              setActiveMsgMenu(null);
                              setTimeout(() => composerInputRef.current?.focus(), 0);
                            }}
                            className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit message
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void deleteMessage(msg.messageId, 'me')}
                          className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete for me
                        </button>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => void deleteMessage(msg.messageId, 'both')}
                            className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete for everyone
                          </button>
                        )}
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
              );
            })
          )}
        </div>

        {/* Staged image preview / upload progress */}
        <StagedPhotosBar
          photos={stagedPhotos}
          uploadProgress={uploadProgress}
          errorText={uploadErr}
          onAddFiles={(files) => stageImageFiles(files)}
          onRemovePhoto={removeStagedPhoto}
          onClearAll={clearStagedPhotos}
        />

        {/* Reply / Edit Preview Bar */}
        {(replyTo || editingMsg) && (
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

        {/* Composer */}
        {isNonRepliable ? (
          <div className="shrink-0 px-4 py-3.5 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
            <span>CB Notifications is an official non-repliable bot. Replies are disabled.</span>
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
          <IosMessageComposer
            inputRef={composerInputRef}
            value={text}
            onChange={handleTypingChange}
            onSubmit={handleSend}
            onAttachFiles={(files) => stageImageFiles(files)}
            placeholder={
              editingMsg
                ? 'Edit message'
                : stagedPhotos.length > 0
                  ? 'Add a caption...'
                  : 'Message'
            }
            disabled={sending}
            canSend={Boolean(text.trim() || stagedPhotos.length > 0)}
            isEditing={Boolean(editingMsg)}
          />
        )}
      </div>

      {/* Right Info Panel (responsive slide-over on mobile, side column on md+) */}
      {infoOpen && other && (
        <>
          <div
            onClick={() => setInfoOpen(false)}
            className="fixed inset-0 z-30 bg-slate-950/40 md:hidden"
          />
          <aside className="fixed inset-y-0 right-0 z-40 w-80 max-w-full flex flex-col shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 p-5 overflow-y-auto shadow-2xl md:static md:z-auto md:shadow-none">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold">{isNonRepliable ? 'Bot Info' : 'Contact Info'}</h3>
              <button onClick={() => setInfoOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="py-6 text-center space-y-3 border-b border-slate-100 dark:border-slate-800">
              {other.storyCount && other.storyCount > 0 ? (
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
                    isOnline={other.isOnline}
                    storyCount={other.storyCount}
                    hasUnviewedStories={other.hasUnviewedStories}
                  />
                </button>
              ) : (
                <Avatar
                  src={other.photoURL}
                  name={other.displayName}
                  size="xl"
                  isOnline={other.isOnline}
                  className="mx-auto"
                />
              )}
              <div>
                <EntityName
                  name={other.displayName}
                  isOfficial={other.isOfficial}
                  isVerified={other.isVerified}
                  badgeSize={16}
                  className="justify-center"
                  nameClassName="text-base font-bold text-slate-900 dark:text-white"
                />
                <p className="text-xs font-mono text-sky-600 dark:text-sky-400 mt-0.5">@{other.username}</p>
              </div>
              {other.bio && <p className="text-sm text-slate-600 dark:text-slate-400">{other.bio}</p>}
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
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Bot Username</label>
                        <input
                          type="text"
                          required
                          minLength={4}
                          maxLength={32}
                          value={botUsername}
                          onChange={(e) => setBotUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '').toLowerCase())}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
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
              <Link
                to={`/u/${other.username}`}
                onClick={() => setInfoOpen(false)}
                className="block w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-center font-medium"
              >
                View Full Profile
              </Link>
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
              {!isNonRepliable && (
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
      {other && !isNonRepliable && (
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
              <strong className="text-slate-900 dark:text-white">{other?.displayName || 'this user'}</strong>?
            </p>
            {!isNonRepliable && other && (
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
                    const scope = !isNonRepliable && deleteChatModal.deleteForBoth ? 'both' : 'me';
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
    </div>
  );
}

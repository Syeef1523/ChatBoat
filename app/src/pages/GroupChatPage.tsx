import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  Ban,
  Check,
  ChevronLeft,
  Copy,
  Edit3,
  Flag,
  Forward,
  Info,
  Link2,
  LogOut,
  Pin,
  Reply,
  Search,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ApiError, apiFetch, formatMessageTime, getMessageGapClass, uploadImageWithProgress } from '../lib/api';
import { formatTelegramDateLabel, isSameCalendarDay } from '../lib/chatUi';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useLongPressSelection } from '../lib/useLongPress';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Group, GroupMessage } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { CameraCaptureModal } from '../components/CameraCaptureModal';
import { EntityName } from '../components/EntityBadges';
import { MentionText } from '../components/MentionText';
import {
  MessageOverlayMenu,
  TelegramDateDivider,
  type OverlayMenuAction,
  type OverlayMenuAnchorRect,
} from '../components/MessageOverlayMenu';
import { BannedEntityModal, ConfirmDialog, ForwardModal, ImageLightbox, ReportModal } from '../components/Modals';
import { SwipeToReplyRow } from '../components/SwipeToReplyRow';
import { IosMessageComposer, IosReplyEditBanner } from '../components/TelegramIosBars';
import { InlineKeyboardView } from '../components/BotUI';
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

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '🔥'];

export function GroupChatPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { user, wsConnected, subscribeWs, sendTyping, sendWsRequest } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [group, setGroup] = useState<Group | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<GroupMessage | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typingLabel, setTypingLabel] = useState<string | null>(null);
  const [activeMenu, setActiveMenu] = useState<{ msgId: string; anchorRect: OverlayMenuAnchorRect } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [uploadProgress, setUploadProgress] = useState<MultiUploadProgress | null>(null);
  const [uploadErr, setUploadErr] = useState('');
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [forwardMsg, setForwardMsg] = useState<GroupMessage | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [sendingCamera, setSendingCamera] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [bannedModal, setBannedModal] = useState<{ entityId: string; entityName?: string } | null>(null);

  const feedRef = useRef<HTMLDivElement>(null);
  const wasNearBottomRef = useRef(true);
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

  const loadGroupMessages = useCallback(
    async (q = '') => {
      if (!groupId) return;
      setLoading(true);
      setBannedModal(null);
      try {
        const res = await apiFetch<{ group: Group; messages: GroupMessage[]; hasMore: boolean }>(
          `/api/groups/${groupId}/messages?limit=40&q=${encodeURIComponent(q)}`
        );
        if (res.group.isBanned && res.group.ownerId !== user?.uid) {
          setGroup(null);
          setMessages([]);
          setBannedModal({ entityId: res.group.groupId, entityName: res.group.name });
          return;
        }
        setGroup(res.group);
        setMessages(res.messages.filter((m) => !m.deletedAt));
        setHasMore(res.hasMore);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ENTITY_BANNED') {
          setGroup(null);
          setMessages([]);
          setBannedModal({
            entityId: String(err.details?.entityId || groupId),
            entityName: typeof err.details?.entityName === 'string' ? err.details.entityName : undefined,
          });
          return;
        }
        showToast(err instanceof Error ? err.message : 'Cannot load group', 'error');
        navigate(`/groups/${groupId}/info`);
      } finally {
        setLoading(false);
      }
    },
    [groupId, navigate, showToast, user?.uid]
  );

  useEffect(() => {
    setSelectedMsgIds([]);
    setActiveMenu(null);
    void loadGroupMessages();
  }, [loadGroupMessages]);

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
    const t = setTimeout(() => void loadGroupMessages(searchQuery), 250);
    return () => clearTimeout(t);
  }, [searchQuery, searchOpen, loadGroupMessages]);

  useEffect(() => {
    if (!groupId) return;
    const unsub1 = subscribeWs('group:message', (payload) => {
      const data = payload as { groupId: string; message: GroupMessage; group: Group };
      if (data.groupId !== groupId) return;
      setMessages((prev) =>
        prev.some((m) => m.messageId === data.message.messageId) ? prev : [...prev, data.message]
      );
      setGroup((prev) => (prev ? { ...prev, ...data.group } : data.group));
    });
    const unsub2 = subscribeWs('group:message:update', (payload) => {
      const data = payload as { groupId: string; message: GroupMessage };
      if (data.groupId !== groupId) return;
      if (data.message.deletedAt) {
        setMessages((prev) => prev.filter((m) => m.messageId !== data.message.messageId));
        return;
      }
      setMessages((prev) => prev.map((m) => (m.messageId === data.message.messageId ? data.message : m)));
    });
    const unsub2b = subscribeWs('group:message:deleted', (payload) => {
      const data = payload as { groupId: string; messageId: string };
      if (data.groupId !== groupId) return;
      setMessages((prev) => prev.filter((m) => m.messageId !== data.messageId));
    });
    const unsub3 = subscribeWs('group:pin', (payload) => {
      const data = payload as { groupId: string; pinnedMessageId: string | null };
      if (data.groupId === groupId) {
        setGroup((prev) => (prev ? { ...prev, pinnedMessageId: data.pinnedMessageId } : prev));
      }
    });
    const unsub4 = subscribeWs('typing', (payload) => {
      const data = payload as { targetType: string; targetId: string; uid: string; displayName: string; isTyping: boolean };
      if (data.targetType === 'group' && data.targetId === groupId && data.uid !== user?.uid) {
        setTypingLabel(data.isTyping ? `${data.displayName} is typing...` : null);
      }
    });
    const unsub5 = subscribeWs('group:deleted', (payload) => {
      const data = payload as { groupId: string };
      if (data.groupId === groupId) {
        outletCtx?.refreshSidebar?.();
        showToast('This group was deleted.', 'info');
        navigate('/app');
      }
    });
    const unsub6 = subscribeWs('group:updated', (payload) => {
      const data = payload as {
        groupId: string;
        name?: string;
        username?: string;
        description?: string;
        photoURL?: string;
        isBanned?: boolean;
        isPrivate?: boolean;
        allowMemberMessages?: boolean;
        allowMemberInvites?: boolean;
        updatedAt?: number;
      };
      if (data.groupId !== groupId) return;
      if (data.isBanned === true) {
        setEditingMsg(null);
        setSelectedMsgIds([]);
        setActiveMenu(null);
        setReplyTo(null);
        setForwardMsg(null);
        const ownerId = group?.ownerId;
        if (ownerId && ownerId !== user?.uid) {
          setGroup(null);
          setMessages([]);
          setBannedModal({ entityId: groupId, entityName: data.name ?? group?.name });
          outletCtx?.refreshSidebar?.();
          return;
        }
      }
      setGroup((prev) =>
        prev
          ? {
              ...prev,
              ...(data.name !== undefined ? { name: data.name } : {}),
              ...(data.username !== undefined ? { username: data.username } : {}),
              ...(data.description !== undefined ? { description: data.description } : {}),
              ...(data.photoURL !== undefined ? { photoURL: data.photoURL } : {}),
              ...(data.isBanned !== undefined ? { isBanned: data.isBanned } : {}),
              ...(data.isPrivate !== undefined ? { isPrivate: data.isPrivate } : {}),
              ...(data.allowMemberMessages !== undefined ? { allowMemberMessages: data.allowMemberMessages } : {}),
              ...(data.allowMemberInvites !== undefined ? { allowMemberInvites: data.allowMemberInvites } : {}),
              ...(data.updatedAt !== undefined ? { updatedAt: data.updatedAt } : {}),
            }
          : prev
      );
      outletCtx?.refreshSidebar?.();
    });
    const unsubCallbackAnswer = subscribeWs('bot:callback_answer', (payload) => {
      const data = payload as { text?: string; show_alert?: boolean };
      if (data?.text) {
        showToast(data.text, 'info');
      }
    });
    return () => {
      unsub1();
      unsub2();
      unsub2b();
      unsub3();
      unsub4();
      unsub5();
      unsub6();
      unsubCallbackAnswer();
    };
  }, [groupId, group?.ownerId, group?.name, subscribeWs, user?.uid, navigate, showToast, outletCtx]);

  // Serverless / HTTP polling fallback when WebSocket is inactive
  useEffect(() => {
    if (wsConnected || !groupId || searchOpen) return;
    let inFlight = false;
    const poll = async () => {
      if (inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const res = await apiFetch<{ group: Group; messages: GroupMessage[] }>(
          `/api/groups/${groupId}/messages?limit=40`
        );
        setGroup((prev) => (prev ? { ...prev, ...res.group } : res.group));
        setMessages((prev) => {
          const fresh = res.messages.filter((m) => !m.deletedAt);
          if (prev.length <= fresh.length) return fresh;
          const freshIds = new Set(fresh.map((m) => m.messageId));
          const minFreshTs = fresh[0]?.createdAt ?? Infinity;
          const older = prev.filter((m) => !m.deletedAt && !freshIds.has(m.messageId) && m.createdAt < minFreshTs);
          return [...older, ...fresh];
        });
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ENTITY_BANNED') {
          setGroup(null);
          setMessages([]);
          setBannedModal({
            entityId: String(err.details?.entityId || groupId),
            entityName: typeof err.details?.entityName === 'string' ? err.details.entityName : undefined,
          });
          outletCtx?.refreshSidebar?.();
        }
      } finally {
        inFlight = false;
      }
    };
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void poll();
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [wsConnected, groupId, searchOpen, outletCtx]);

  useEffect(() => {
    if (!loading && feedRef.current) {
      feedRef.current.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' });
      wasNearBottomRef.current = true;
    }
  }, [messages.length, loading]);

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

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId || sending) return;
    if (!text.trim() && stagedPhotos.length === 0) return;

    if (editingMsg && stagedPhotos.length === 0) {
      setSending(true);
      try {
        const res = await apiFetch<{ message: GroupMessage }>(
          `/api/groups/${groupId}/messages/${editingMsg.messageId}`,
          { method: 'PATCH', body: JSON.stringify({ text: text.trim() }) }
        );
        setMessages((prev) => prev.map((m) => (m.messageId === res.message.messageId ? res.message : m)));
        setEditingMsg(null);
        setText('');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to edit', 'error');
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    sendTyping('group', groupId, false);

    const postGroupMessage = async (msgPayload: {
      type: 'text' | 'image';
      text: string;
      imageURL?: string;
      imageURLs?: string[];
      replyToId: string | null;
    }): Promise<{ message: GroupMessage }> => {
      try {
        return await apiFetch<{ message: GroupMessage }>(`/api/groups/${groupId}/messages`, {
          method: 'POST',
          body: JSON.stringify(msgPayload),
        });
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.code === 'PROXY_FORBIDDEN' || err.code === 'PROXY_ERROR' || err.status >= 502)
        ) {
          return await sendWsRequest<{ ok: true; message: GroupMessage }>('group:send', {
            groupId,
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
        const uploadedUrls = await uploadMultipleImagesWithProgress(stagedPhotos, 'group_chat', setUploadProgress);
        const res = await postGroupMessage({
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
      const res = await postGroupMessage({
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
      showToast(err instanceof Error ? err.message : 'Could not send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const sendDirectGroupCommand = useCallback(
    async (rawText: string) => {
      if (!groupId || !rawText.trim() || sending || group?.isBanned) return;
      setSending(true);
      try {
        const msgPayload = {
          type: 'text' as const,
          text: rawText.trim(),
          replyToId: null,
        };
        let res: { message: GroupMessage };
        try {
          res = await apiFetch<{ message: GroupMessage }>(`/api/groups/${groupId}/messages`, {
            method: 'POST',
            body: JSON.stringify(msgPayload),
          });
        } catch (err) {
          if (
            err instanceof ApiError &&
            (err.code === 'PROXY_FORBIDDEN' || err.code === 'PROXY_ERROR' || err.status >= 502)
          ) {
            res = await sendWsRequest<{ ok: true; message: GroupMessage }>('group:send', {
              groupId,
              ...msgPayload,
            });
          } else {
            throw err;
          }
        }
        setMessages((prev) =>
          prev.some((m) => m.messageId === res.message.messageId) ? prev : [...prev, res.message]
        );
        outletCtx?.refreshSidebar?.();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not send command', 'error');
      } finally {
        setSending(false);
      }
    },
    [groupId, sending, group?.isBanned, outletCtx, showToast]
  );

  const sendCameraPhoto = useCallback(
    async (file: File) => {
      if (!groupId) return;
      setSendingCamera(true);
      try {
        const up = await uploadImageWithProgress(file, 'group_chat');
        const msgPayload = {
          type: 'image' as const,
          imageURL: up.url,
          imageURLs: [up.url],
          text: text.trim(),
          replyToId: replyTo?.messageId || null,
        };
        let res: { message: GroupMessage };
        try {
          res = await apiFetch<{ message: GroupMessage }>(`/api/groups/${groupId}/messages`, {
            method: 'POST',
            body: JSON.stringify(msgPayload),
          });
        } catch (err) {
          if (
            err instanceof ApiError &&
            (err.code === 'PROXY_FORBIDDEN' || err.code === 'PROXY_ERROR' || err.status >= 502)
          ) {
            res = await sendWsRequest<{ ok: true; message: GroupMessage }>('group:send', {
              groupId,
              ...msgPayload,
            });
          } else {
            throw err;
          }
        }
        setMessages((prev) =>
          prev.some((m) => m.messageId === res.message.messageId) ? prev : [...prev, res.message]
        );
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
    [groupId, text, replyTo, sendWsRequest, outletCtx, showToast]
  );

  const isBannedEntity = Boolean(group?.isBanned);
  const isGroupOwner = group?.ownerId === user?.uid;
  const isAdmin = isGroupOwner || group?.myRole === 'admin';
  const pinnedMsg = useMemo(
    () => messages.find((m) => m.messageId === group?.pinnedMessageId && !m.deletedAt) || null,
    [messages, group?.pinnedMessageId]
  );

  const { getItemProps } = useLongPressSelection({
    isSelectionMode: selectedMsgIds.length > 0,
    onLongPress: (id) => {
      setActiveMenu(null);
      setSelectedMsgIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    },
    onToggleSelect: (id) => {
      setSelectedMsgIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    },
  });

  const selectedMessages = useMemo(
    () =>
      messages.filter(
        (m) => selectedMsgIds.includes(m.messageId) && !m.deletedAt && m.type !== 'system'
      ),
    [messages, selectedMsgIds]
  );
  const isSelectionMode = selectedMessages.length > 0;
  const canEditSelected =
    !isBannedEntity &&
    selectedMessages.length === 1 &&
    selectedMessages[0].senderId === user?.uid &&
    selectedMessages[0].type === 'text';
  const canCopySelected = selectedMessages.some((m) => Boolean(m.text));
  const canDeleteSelected =
    !isBannedEntity &&
    selectedMessages.length > 0 &&
    selectedMessages.every((m) => m.senderId === user?.uid || isAdmin);

  const handleDeleteSelected = async () => {
    if (!groupId || selectedMessages.length === 0 || deletingSelected) return;
    setDeletingSelected(true);
    try {
      await Promise.all(
        selectedMessages.map((m) =>
          apiFetch(`/api/groups/${groupId}/messages/${m.messageId}`, { method: 'DELETE' })
        )
      );
      const removedIds = new Set(selectedMessages.map((m) => m.messageId));
      setMessages((prev) => prev.filter((m) => !removedIds.has(m.messageId)));
      setSelectedMsgIds([]);
      outletCtx?.refreshSidebar?.();
      showToast(
        selectedMessages.length === 1 ? 'Message deleted.' : `${selectedMessages.length} messages deleted.`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete messages', 'error');
    } finally {
      setDeletingSelected(false);
    }
  };

  const toggleMute = async () => {
    if (!group) return;
    try {
      const res = await apiFetch<{ muted: boolean }>(`/api/groups/${group.groupId}/mute`, {
        method: 'PATCH',
        body: JSON.stringify({ muted: !group.isMuted }),
      });
      setGroup({ ...group, isMuted: res.muted });
      outletCtx?.refreshSidebar?.();
      showToast(res.muted ? 'Group notifications muted.' : 'Group notifications enabled.', 'success');
    } catch {
      // ignore
    }
  };

  if (bannedModal) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
        <BannedEntityModal
          open={true}
          entityType="group"
          entityId={bannedModal.entityId || groupId || ''}
          entityName={bannedModal.entityName}
          onLeft={() => {
            outletCtx?.refreshSidebar?.();
            navigate('/app');
          }}
          onClose={() => navigate('/app')}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950">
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
                  const m = selectedMessages[0];
                  setReplyTo(null);
                  setEditingMsg(m);
                  setText(m.text);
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
            {canDeleteSelected && (
              <button
                type="button"
                disabled={deletingSelected}
                onClick={() => void handleDeleteSelected()}
                className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingSelected ? 'Deleting...' : 'Delete'}</span>
              </button>
            )}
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
          {group && (
            <Link
              to={`/groups/${group.groupId}/info`}
              title="Group info"
              aria-label="Group info"
              className="hidden lg:flex w-9 h-9 rounded-full items-center justify-center text-[#007AFF] dark:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
            >
              <Info className="w-[18px] h-[18px]" />
            </Link>
          )}
        </div>

        <div className="min-w-0 max-w-[64vw] sm:max-w-md flex justify-center">
          {group ? (
            <Link
              to={`/groups/${group.groupId}/info`}
              className="min-w-0 max-w-full flex flex-col items-center text-center px-2 py-0.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
            >
              <EntityName
                name={group.name}
                isOfficial={group.isOfficial}
                isVerified={group.isVerified}
                isBanned={Boolean(group.isBanned)}
                badgeSize={14}
                className="justify-center"
                nameClassName="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight"
              />
              <p
                className={`text-[11px] leading-tight truncate max-w-full ${
                  typingLabel
                    ? 'font-medium text-[#007AFF] dark:text-[#0A84FF]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {typingLabel || `${group.membersCount} members`}
              </p>
            </Link>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <div className="h-3.5 w-28 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-2.5 w-20 rounded-full bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end relative">
          {group && (
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              title="Group options"
              aria-label="Group options"
              className="rounded-full hover:opacity-90 active:scale-95 transition-all shrink-0"
            >
              <Avatar src={group.photoURL} name={group.name} size="sm" />
            </button>
          )}

          {headerMenuOpen && group && (
            <>
              <div
                onClick={() => setHeaderMenuOpen(false)}
                className="fixed inset-0 z-20"
              />
              <div className="absolute right-0 top-11 w-52 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-black/[0.08] dark:border-white/[0.1] shadow-xl py-1.5 z-30 text-sm">
                <button
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setSearchOpen(true);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Search className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>Search Messages</span>
                </button>
                <button
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    navigate(`/groups/${group.groupId}/info`);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Info className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>Group Info</span>
                </button>
              {((group.isPrivate && Boolean(group.inviteCode) && (isAdmin || group.allowMemberInvites)) ||
                (!group.isPrivate && Boolean(group.username))) && (
                <button
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    const url = group.isPrivate
                      ? buildShareUrl(`/groups/join/${group.inviteCode}`)
                      : buildShareUrl(`/g/${group.username}`);
                    void shareOrCopy({
                      title: `${group.name} on ChatBoat`,
                      text: group.isPrivate ? `Join ${group.name} on ChatBoat` : `Check out ${group.name} on ChatBoat`,
                      url,
                    }).then((status) => {
                      if (status === 'copied') {
                        showToast(group.isPrivate ? 'Invite link copied!' : 'Group link copied!', 'success');
                      } else if (status === 'failed') {
                        showToast(`Group link: ${url}`, 'info');
                      }
                    });
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Copy className="w-4 h-4" />
                  <span>{group.isPrivate ? 'Copy Invite Link' : 'Share Link'}</span>
                </button>
              )}
              {isAdmin && !isBannedEntity && (
                <button
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    navigate(`/groups/${group.groupId}/info?edit=1`);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Edit Group</span>
                </button>
              )}
              <button
                onClick={() => {
                  setHeaderMenuOpen(false);
                  void toggleMute();
                }}
                className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
              >
                {group.isMuted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                <span>{group.isMuted ? 'Unmute Group' : 'Mute Group'}</span>
              </button>
              {!isGroupOwner && (
                <button
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setLeaveConfirm(true);
                  }}
                  className="w-full px-4 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Leave Group</span>
                </button>
              )}
              {isGroupOwner && (
                <button
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setDeleteConfirm(true);
                  }}
                  className="w-full px-4 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Group</span>
                </button>
              )}
              {!isGroupOwner && (
                <button
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setReportOpen(true);
                  }}
                  className="w-full px-4 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
                >
                  <Flag className="w-4 h-4" />
                  <span>Report Group</span>
                </button>
              )}
              </div>
            </>
          )}
        </div>
      </header>
      )}

      {searchOpen && (
        <div className="px-3.5 py-2 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-black/[0.08] dark:border-white/[0.08] flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.08]">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search group messages..."
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
          </div>
          <button
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
              void loadGroupMessages('');
            }}
            className="text-xs font-medium text-[#007AFF] dark:text-[#0A84FF] px-2 py-1 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
          >
            Cancel
          </button>
        </div>
      )}

      {pinnedMsg && (
        <div className="px-4 py-2 bg-sky-50 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span className="truncate">
              <strong>Pinned:</strong> {getPhotoSummaryText(pinnedMsg, 'Photo')}
            </span>
          </div>
          {isAdmin && !isBannedEntity && (
            <button
              onClick={() =>
                void apiFetch(`/api/groups/${groupId}/pin`, {
                  method: 'POST',
                  body: JSON.stringify({ messageId: null }),
                })
              }
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {group && group.isPrivate && group.inviteCode && (isAdmin || group.allowMemberInvites) && group.membersCount <= 1 && (
        <div className="px-4 py-2.5 bg-sky-50 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Link2 className="w-4 h-4 text-sky-600 shrink-0" />
            <span className="truncate text-slate-700 dark:text-slate-200">
              <strong>Invite Link:</strong>{' '}
              <span className="font-mono">{buildShareUrl(`/groups/join/${group.inviteCode}`)}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const inviteUrl = buildShareUrl(`/groups/join/${group.inviteCode}`);
              void copyTextToClipboard(inviteUrl).then((ok) => {
                showToast(ok ? 'Invite link copied!' : `Invite link: ${inviteUrl}`, ok ? 'success' : 'info');
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Link</span>
          </button>
        </div>
      )}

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
              onClick={async () => {
                const res = await apiFetch<{ messages: GroupMessage[]; hasMore: boolean }>(
                  `/api/groups/${groupId}/messages?limit=40&before=${messages[0].createdAt}`
                );
                setMessages((prev) => [...res.messages, ...prev]);
                setHasMore(res.hasMore);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-sky-600"
            >
              Load older messages
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 w-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : (
          messages
            .filter((m) => !m.deletedAt && m.text !== 'This message was deleted.')
            .map((m, idx, list) => {
            const prevMsg = idx > 0 ? list[idx - 1] : null;
            const nextMsg = idx < list.length - 1 ? list[idx + 1] : null;
            const showDateDivider = !prevMsg || !isSameCalendarDay(prevMsg.createdAt, m.createdAt);
            const nextStartsNewDay = !nextMsg || !isSameCalendarDay(m.createdAt, nextMsg.createdAt);
            const gapClass = showDateDivider
              ? 'mt-1'
              : getMessageGapClass(
                  prevMsg?.createdAt,
                  m.createdAt,
                  Boolean(prevMsg && prevMsg.type !== 'system' && m.type !== 'system' && prevMsg.senderId === m.senderId)
                );
            if (m.type === 'system') {
              return (
                <React.Fragment key={m.messageId}>
                  {showDateDivider && <TelegramDateDivider label={formatTelegramDateLabel(m.createdAt)} />}
                  <div className={`text-center text-xs text-slate-500 py-1 ${gapClass}`}>
                    {m.text}
                  </div>
                </React.Fragment>
              );
            }
            const isMine = m.senderId === user?.uid;
            const isFirstInGroup =
              showDateDivider ||
              !prevMsg ||
              prevMsg.type === 'system' ||
              prevMsg.senderId !== m.senderId ||
              m.createdAt - prevMsg.createdAt >= 5 * 60 * 1000;
            const isLastInGroup =
              nextStartsNewDay ||
              !nextMsg ||
              nextMsg.type === 'system' ||
              nextMsg.senderId !== m.senderId ||
              nextMsg.createdAt - m.createdAt >= 5 * 60 * 1000;
            const isSelected = selectedMsgIds.includes(m.messageId);
            const isHighlighted = highlightedMsgId === m.messageId;
            const photoList = m.type === 'image' && !m.deletedAt ? getMessagePhotoList(m) : [];
            const hasPhotos = photoList.length > 0;
            const isPurePhotoBubble = hasPhotos && !m.text;
            const bubbleCornerClass = isMine
              ? `${!isFirstInGroup ? 'rounded-tr-[6px] ' : ''}${
                  isLastInGroup ? 'rounded-br-[4px]' : 'rounded-br-[6px]'
                }`
              : `${!isFirstInGroup ? 'rounded-tl-[6px] ' : ''}${
                  isLastInGroup ? 'rounded-bl-[4px]' : 'rounded-bl-[6px]'
                }`;
            const showTail = isLastInGroup && !m.deletedAt && !isPurePhotoBubble;
            return (
              <React.Fragment key={m.messageId}>
                {showDateDivider && <TelegramDateDivider label={formatTelegramDateLabel(m.createdAt)} />}
                <SwipeToReplyRow
                  disabled={Boolean(m.deletedAt) || isSelectionMode || isBannedEntity}
                  onReply={() => {
                    setEditingMsg(null);
                    setReplyTo(m);
                    setActiveMenu(null);
                    setTimeout(() => composerInputRef.current?.focus(), 0);
                  }}
                >
                  <div
                    {...getItemProps(m.messageId, !m.deletedAt && !isBannedEntity)}
                    onClick={(e) => {
                      if (m.deletedAt || isSelectionMode) return;
                      const target = e.target as HTMLElement | null;
                      if (target?.closest('a, button, img[data-lightbox="true"], [data-lightbox="true"]')) return;
                      const bubbleEl = e.currentTarget.querySelector(`[data-msg-bubble-id="${m.messageId}"]`);
                      const rect = (bubbleEl instanceof HTMLElement ? bubbleEl : e.currentTarget).getBoundingClientRect();
                      setActiveMenu((prev) =>
                        prev?.msgId === m.messageId
                          ? null
                          : {
                              msgId: m.messageId,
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
                      !m.deletedAt && !isSelectionMode ? 'cursor-pointer ' : ''
                    }${
                      isMine ? 'justify-end' : 'justify-start'
                    } ${isSelected ? 'bg-sky-500/10 dark:bg-sky-400/10 rounded-2xl px-2 py-1' : ''}`}
                  >
                    {isSelectionMode && !m.deletedAt && !isMine && (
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
                    {!isMine && (
                      isLastInGroup ? (
                        m.sender?.isDeleted ? (
                          <div className="shrink-0 self-end">
                            <Avatar
                              src=""
                              name="Deleted User"
                              size="xs"
                              isDeleted
                            />
                          </div>
                        ) : (
                          <Link to={`/u/${m.sender?.username || m.senderId}`} className="shrink-0 self-end">
                            <Avatar
                              src={m.sender?.photoURL}
                              name={m.sender?.displayName || 'User'}
                              size="xs"
                              storyCount={m.sender?.storyCount}
                              hasUnviewedStories={m.sender?.hasUnviewedStories}
                            />
                          </Link>
                        )
                      ) : (
                        <span className="w-7 shrink-0" aria-hidden="true" />
                      )
                    )}
                    <div className={`relative min-w-0 max-w-[80%] sm:max-w-[65%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                      <div
                        data-msg-bubble-id={m.messageId}
                        className={`relative min-w-0 w-fit max-w-full rounded-[18px] text-[14.5px] leading-[1.35] shadow-2xs transition-all duration-300 ${
                          hasPhotos
                            ? isPurePhotoBubble && !m.replyTo && !m.forwardedFrom
                              ? isMine
                                ? 'p-0.5'
                                : 'p-1'
                              : 'p-1 min-w-[160px]'
                            : 'px-3 py-1.5'
                        } ${
                          isSelected ? 'ring-2 ring-sky-500 ' : isHighlighted ? 'ring-2 ring-sky-400 scale-[1.01] ' : ''
                        }${
                          m.deletedAt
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
                        {!isMine && isFirstInGroup && !m.deletedAt && (
                          m.sender?.isDeleted ? (
                            <span
                              className={`block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-0.5 ${
                                hasPhotos ? 'w-0 min-w-full px-2 pt-1 truncate' : ''
                              }`}
                            >
                              Deleted User
                            </span>
                          ) : (
                            <Link
                              to={`/u/${m.sender?.username || m.senderId}`}
                              className={`block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-0.5 hover:underline ${
                                hasPhotos ? 'w-0 min-w-full px-2 pt-1 truncate' : ''
                              }`}
                            >
                              {m.sender?.displayName || 'Member'}
                            </Link>
                          )
                        )}

                        {m.forwardedFrom && !m.deletedAt && (
                          <p
                            className={`text-[11px] mb-1 ${hasPhotos ? 'w-0 min-w-full px-2 pt-0.5 truncate' : ''} ${
                              isMine ? 'text-sky-100' : 'text-sky-600 dark:text-sky-400'
                            }`}
                          >
                            Forwarded from {m.forwardedFrom.name}
                          </p>
                        )}

                        {m.replyTo && !m.deletedAt && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              scrollToMessage(m.replyTo!.messageId);
                            }}
                            className={`${hasPhotos ? 'w-0 min-w-full' : 'w-full'} text-left mb-1.5 px-2.5 py-1.5 rounded-xl text-xs border-l-2 transition-colors ${
                              isMine
                                ? 'bg-sky-700/60 hover:bg-sky-700/80 text-sky-50 border-sky-200/80'
                                : 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 border-sky-500'
                            }`}
                          >
                            <p className="font-semibold truncate">{m.replyTo.senderName}</p>
                            <p className="truncate opacity-90">{m.replyTo.text}</p>
                          </button>
                        )}

                        {hasPhotos && (
                          <MessagePhotoGrid
                            images={photoList}
                            alt={m.text || 'Group photo'}
                            onOpenPhoto={(images, index) => {
                              setActiveMenu(null);
                              setLightboxState({ images, index });
                            }}
                          />
                        )}
                        {m.text && (
                          <div
                            className={`flow-root ${
                              hasPhotos ? 'w-0 min-w-full px-2 py-1' : ''
                            }`}
                          >
                            <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                              {m.deletedAt ? (
                                m.text
                              ) : (
                                <MentionText
                                  text={m.text}
                                  isOutgoing={isMine}
                                  onCommandClick={
                                    !isBannedEntity
                                      ? (cmd) => void sendDirectGroupCommand(cmd)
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
                              {m.editedAt && <span>edited</span>}
                              <span>{formatMessageTime(m.createdAt)}</span>
                            </span>
                          </div>
                        )}
                        {isPurePhotoBubble ? (
                          <p className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-slate-950/60 backdrop-blur-[2px] text-white text-[10px] tabular-nums">
                            {m.editedAt ? 'edited · ' : ''}
                            {formatMessageTime(m.createdAt)}
                          </p>
                        ) : !m.text ? (
                          <p
                            className={`mt-1 text-[10.5px] text-right tabular-nums ${
                              hasPhotos ? 'w-0 min-w-full px-2 pb-1' : ''
                            } ${isMine ? 'text-sky-100/85' : 'text-slate-400'}`}
                          >
                            {m.editedAt ? 'edited · ' : ''}
                            {formatMessageTime(m.createdAt)}
                          </p>
                        ) : null}
                      </div>

                      {m.replyMarkup && 'inline_keyboard' in m.replyMarkup && !m.deletedAt && (
                        <InlineKeyboardView
                          markup={m.replyMarkup}
                          isMine={isMine}
                          onCallback={async (data) => {
                            if (!groupId) return;
                            try {
                              await apiFetch(`/api/groups/${groupId}/messages/${m.messageId}/callback`, {
                                method: 'POST',
                                body: JSON.stringify({ data }),
                              });
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Button action failed', 'error');
                            }
                          }}
                        />
                      )}

                      {Object.keys(m.reactions).length > 0 && (
                        <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                          {Object.entries(m.reactions).map(([em, uids]) => {
                            const active = user ? uids.includes(user.uid) : false;
                            return (
                              <button
                                key={em}
                                onClick={() => {
                                  if (isBannedEntity) return;
                                  void apiFetch<{ message: GroupMessage }>(`/api/groups/${groupId}/messages/${m.messageId}/react`, {
                                    method: 'POST',
                                    body: JSON.stringify({ emoji: em }),
                                  }).then((res) => {
                                    if (res?.message) {
                                      setMessages((prev) =>
                                        prev.map((item) => (item.messageId === res.message.messageId ? res.message : item))
                                      );
                                    }
                                  });
                                }}
                                className={`px-2 py-0.5 rounded-full text-xs transition-colors ${
                                  active
                                    ? 'bg-sky-100 dark:bg-sky-950 ring-1 ring-sky-400/60 text-sky-700 dark:text-sky-300'
                                    : 'bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-300 shadow-2xs'
                                }`}
                              >
                                {em} <span className="tabular-nums">{uids.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {isSelectionMode && !m.deletedAt && isMine && (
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

      {isBannedEntity ? (
        <div className="shrink-0 px-4 py-3 bg-red-50/95 dark:bg-red-950/60 backdrop-blur-xl border-t border-red-200 dark:border-red-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-300 min-w-0">
            <Ban className="w-4 h-4 shrink-0" />
            <span>This group is banned for violating ChatBoat&apos;s Terms of Service.</span>
          </div>
          {isGroupOwner && (
            <button
              type="button"
              onClick={() => setDeleteConfirm(true)}
              className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Group</span>
            </button>
          )}
        </div>
      ) : (
        <>
          <StagedPhotosBar
            photos={stagedPhotos}
            uploadProgress={uploadProgress}
            errorText={uploadErr}
            onAddFiles={(files) => stageImageFiles(files)}
            onRemovePhoto={removeStagedPhoto}
            onClearAll={clearStagedPhotos}
          />

          {(replyTo || editingMsg) && (
            <IosReplyEditBanner
              title={
                editingMsg
                  ? 'Edit Message'
                  : `Reply to ${replyTo?.sender?.displayName || 'Member'}`
              }
              preview={editingMsg ? editingMsg.text : getPhotoSummaryText(replyTo || {}, 'Photo')}
              onCancel={() => {
                setReplyTo(null);
                setEditingMsg(null);
                if (editingMsg) setText('');
              }}
            />
          )}

          <IosMessageComposer
            inputRef={composerInputRef}
            value={text}
            onChange={(val) => {
              setText(val);
              if (groupId) sendTyping('group', groupId, val.length > 0);
            }}
            onSubmit={handleSend}
            onAttachFiles={(files) => stageImageFiles(files)}
            onOpenCamera={() => setCameraOpen(true)}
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
        </>
      )}

      {(() => {
        const activeMenuMsg = activeMenu
          ? messages.find((item) => item.messageId === activeMenu.msgId && !item.deletedAt && item.type !== 'system') || null
          : null;
        if (!activeMenu || !activeMenuMsg || isSelectionMode) return null;
        const menuIsMine = activeMenuMsg.senderId === user?.uid;
        const menuActions: OverlayMenuAction[] = [];
        if (!isBannedEntity) {
          menuActions.push({
            id: 'reply',
            label: 'Reply',
            icon: <Reply className="w-3.5 h-3.5" />,
            onClick: () => {
              setReplyTo(activeMenuMsg);
              setTimeout(() => composerInputRef.current?.focus(), 0);
            },
          });
        }
        if (activeMenuMsg.text) {
          menuActions.push({
            id: 'copy',
            label: 'Copy text',
            icon: <Copy className="w-3.5 h-3.5" />,
            onClick: () => {
              void copyTextToClipboard(activeMenuMsg.text).then((ok) => {
                showToast(ok ? 'Copied to clipboard' : 'Copy not supported in this browser', ok ? 'success' : 'error');
              });
            },
          });
        }
        if (!isBannedEntity) {
          menuActions.push({
            id: 'forward',
            label: 'Forward',
            icon: <Forward className="w-3.5 h-3.5" />,
            onClick: () => setForwardMsg(activeMenuMsg),
          });
        }
        if (isAdmin && !isBannedEntity) {
          menuActions.push({
            id: 'pin',
            label: 'Pin message',
            icon: <Pin className="w-3.5 h-3.5" />,
            onClick: () => {
              void apiFetch(`/api/groups/${groupId}/pin`, {
                method: 'POST',
                body: JSON.stringify({ messageId: activeMenuMsg.messageId }),
              });
            },
          });
        }
        if (!isBannedEntity && menuIsMine && activeMenuMsg.type === 'text') {
          menuActions.push({
            id: 'edit',
            label: 'Edit',
            icon: <Edit3 className="w-3.5 h-3.5" />,
            onClick: () => {
              setEditingMsg(activeMenuMsg);
              setText(activeMenuMsg.text);
              setTimeout(() => composerInputRef.current?.focus(), 0);
            },
          });
        }
        if (!isBannedEntity && (menuIsMine || isAdmin)) {
          menuActions.push({
            id: 'delete',
            label: 'Delete',
            icon: <Trash2 className="w-3.5 h-3.5" />,
            destructive: true,
            onClick: () => {
              const targetId = activeMenuMsg.messageId;
              void apiFetch(`/api/groups/${groupId}/messages/${targetId}`, { method: 'DELETE' }).then(() => {
                setMessages((prev) => prev.filter((m) => m.messageId !== targetId));
                outletCtx?.refreshSidebar?.();
              });
            },
          });
        }
        if (menuActions.length === 0) return null;
        const selectedEmoji = user
          ? Object.entries(activeMenuMsg.reactions || {}).find(([, uids]) => uids.includes(user.uid))?.[0] || null
          : null;

        return (
          <MessageOverlayMenu
            open={true}
            anchorRect={activeMenu.anchorRect}
            align={menuIsMine ? 'right' : 'left'}
            emojis={isBannedEntity ? undefined : QUICK_EMOJIS}
            selectedEmoji={selectedEmoji}
            onSelectEmoji={(em) => {
              void apiFetch<{ message: GroupMessage }>(`/api/groups/${groupId}/messages/${activeMenuMsg.messageId}/react`, {
                method: 'POST',
                body: JSON.stringify({ emoji: em }),
              }).then((res) => {
                if (res?.message) {
                  setMessages((prev) =>
                    prev.map((item) => (item.messageId === res.message.messageId ? res.message : item))
                  );
                }
              });
            }}
            actions={menuActions}
            onClose={() => setActiveMenu(null)}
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

      <ForwardModal
        open={Boolean(forwardMsg)}
        payload={
          forwardMsg
            ? {
                type: forwardMsg.type === 'image' ? 'image' : 'text',
                text: forwardMsg.text,
                imageURL: forwardMsg.imageURL,
                imageURLs: getMessagePhotoList(forwardMsg),
                senderName: forwardMsg.sender?.displayName || group?.name || 'Group Member',
              }
            : null
        }
        onClose={() => setForwardMsg(null)}
      />

      <ImageLightbox
        src={lightboxState?.images[0] || null}
        images={lightboxState?.images}
        initialIndex={lightboxState?.index}
        onClose={() => setLightboxState(null)}
      />
      {group && (
        <>
          <ReportModal
            open={reportOpen}
            targetType="group"
            targetId={group.groupId}
            targetName={group.name}
            onClose={() => setReportOpen(false)}
          />
          <ConfirmDialog
            open={leaveConfirm}
            title="Leave Group"
            message={`Are you sure you want to leave ${group.name}?`}
            confirmLabel="Leave Group"
            destructive
            onConfirm={async () => {
              try {
                await apiFetch(`/api/groups/${group.groupId}/leave`, { method: 'POST' });
                outletCtx?.refreshSidebar?.();
                showToast(`Left ${group.name}.`, 'info');
                navigate('/app');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Failed to leave group', 'error');
                setLeaveConfirm(false);
              }
            }}
            onCancel={() => setLeaveConfirm(false)}
          />
          <ConfirmDialog
            open={deleteConfirm}
            title="Delete Group"
            message={`Permanently delete ${group.name} and all group messages? This cannot be undone.`}
            confirmLabel="Delete Group"
            destructive
            loading={deletingGroup}
            onConfirm={async () => {
              setDeletingGroup(true);
              try {
                await apiFetch(`/api/groups/${group.groupId}`, { method: 'DELETE' });
                outletCtx?.refreshSidebar?.();
                showToast('Group deleted.', 'success');
                navigate('/app');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Failed to delete group', 'error');
                setDeletingGroup(false);
                setDeleteConfirm(false);
              }
            }}
            onCancel={() => !deletingGroup && setDeleteConfirm(false)}
          />
        </>
      )}
    </div>
  );
}

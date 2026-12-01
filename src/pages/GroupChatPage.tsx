import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  Flag,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  LogOut,
  MoreVertical,
  Pin,
  Reply,
  Search,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ApiError, apiFetch, formatMessageTime, uploadImageWithProgress } from '../lib/api';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useLongPressSelection } from '../lib/useLongPress';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Group, GroupMessage } from '../types/chatboat';
import { Avatar, ResolvedImage } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';
import { MentionText } from '../components/MentionText';
import { ConfirmDialog, ImageLightbox, ReportModal } from '../components/Modals';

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
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [stagedImage, setStagedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [deletingSelected, setDeletingSelected] = useState(false);

  const feedRef = useRef<HTMLDivElement>(null);
  const wasNearBottomRef = useRef(true);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [text]);

  useEffect(() => {
    return () => {
      if (stagedImage?.previewUrl) URL.revokeObjectURL(stagedImage.previewUrl);
    };
  }, [stagedImage]);

  const clearStagedImage = useCallback(() => {
    setStagedImage((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setUploadPct(null);
  }, []);

  const stageImageFile = (file: File) => {
    const previewUrl = URL.createObjectURL(file);
    setStagedImage((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl };
    });
    setEditingMsg(null);
    setTimeout(() => composerInputRef.current?.focus(), 0);
  };

  const loadGroupMessages = useCallback(
    async (q = '') => {
      if (!groupId) return;
      setLoading(true);
      try {
        const res = await apiFetch<{ group: Group; messages: GroupMessage[]; hasMore: boolean }>(
          `/api/groups/${groupId}/messages?limit=40&q=${encodeURIComponent(q)}`
        );
        setGroup(res.group);
        setMessages(res.messages);
        setHasMore(res.hasMore);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Cannot load group', 'error');
        navigate(`/groups/${groupId}/info`);
      } finally {
        setLoading(false);
      }
    },
    [groupId, navigate, showToast]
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

  useEffect(() => {
    if (!activeMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-msg-menu="true"]')) return;
      if (target?.closest(`[data-msg-bubble-id="${activeMenu}"]`)) return;
      setActiveMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMenu(null);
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
  }, [activeMenu]);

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
      setMessages((prev) => prev.map((m) => (m.messageId === data.message.messageId ? data.message : m)));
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
    return () => {
      unsub1();
      unsub2();
      unsub3();
      unsub4();
      unsub5();
    };
  }, [groupId, subscribeWs, user?.uid, navigate, showToast, outletCtx]);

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
          if (prev.length <= res.messages.length) return res.messages;
          const freshIds = new Set(res.messages.map((m) => m.messageId));
          const minFreshTs = res.messages[0]?.createdAt ?? Infinity;
          const older = prev.filter((m) => !freshIds.has(m.messageId) && m.createdAt < minFreshTs);
          return [...older, ...res.messages];
        });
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
  }, [wsConnected, groupId, searchOpen]);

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
    if (!text.trim() && !stagedImage) return;

    if (editingMsg && !stagedImage) {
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

    if (stagedImage) {
      setUploadPct(0);
      try {
        const up = await uploadImageWithProgress(stagedImage.file, 'group_chat', (p) => setUploadPct(p));
        const res = await postGroupMessage({
          type: 'image',
          imageURL: up.url,
          text: text.trim(),
          replyToId: replyTo?.messageId || null,
        });
        setMessages((prev) =>
          prev.some((m) => m.messageId === res.message.messageId) ? prev : [...prev, res.message]
        );
        setText('');
        setReplyTo(null);
        clearStagedImage();
        outletCtx?.refreshSidebar?.();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
      } finally {
        setUploadPct(null);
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
    selectedMessages.length === 1 &&
    selectedMessages[0].senderId === user?.uid &&
    selectedMessages[0].type === 'text';
  const canCopySelected = selectedMessages.some((m) => Boolean(m.text));
  const canDeleteSelected =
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

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950">
      {isSelectionMode ? (
        <header className="shrink-0 h-16 px-4 bg-sky-50 dark:bg-sky-950/50 border-b border-sky-200 dark:border-sky-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedMsgIds([])}
              aria-label="Cancel selection"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-sky-100 dark:hover:bg-sky-900/50"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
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
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-sky-600" />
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
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 text-sky-600" />
                <span>Copy</span>
              </button>
            )}
            {canDeleteSelected && (
              <button
                type="button"
                disabled={deletingSelected}
                onClick={() => void handleDeleteSelected()}
                className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingSelected ? 'Deleting...' : 'Delete'}</span>
              </button>
            )}
          </div>
        </header>
      ) : (
      <header className="shrink-0 h-16 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/app"
            className="lg:hidden min-w-[40px] min-h-[40px] -ml-2 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          {group && (
            <Link to={`/groups/${group.groupId}/info`} className="flex items-center gap-3 min-w-0">
              <Avatar src={group.photoURL} name={group.name} size="sm" />
              <div className="min-w-0">
                <EntityName
                  name={group.name}
                  isOfficial={group.isOfficial}
                  isVerified={group.isVerified}
                  badgeSize={15}
                  nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                />
                <p className="text-xs text-slate-500 truncate">
                  {typingLabel || `${group.membersCount} members · ${group.isPrivate ? 'Private' : 'Public'}`}
                </p>
              </div>
            </Link>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 relative">
          <button
            onClick={() => setSearchOpen((v) => !v)}
            title="Search group"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Search className="w-4 h-4" />
          </button>
          <Link
            to={`/groups/${groupId}/info`}
            title="Group info"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Info className="w-4 h-4" />
          </Link>
          <button
            onClick={() => setHeaderMenuOpen((v) => !v)}
            title="More options"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {headerMenuOpen && group && (
            <div className="absolute right-0 top-12 w-52 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 z-30 text-sm">
              <button
                onClick={() => {
                  setHeaderMenuOpen(false);
                  navigate(`/groups/${group.groupId}/info`);
                }}
                className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
              >
                <Info className="w-4 h-4" />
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
              {isAdmin && (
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
          )}
        </div>
      </header>
      )}

      {searchOpen && (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search group messages..."
            className="flex-1 bg-transparent text-sm focus:outline-none"
          />
          <button
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
              void loadGroupMessages('');
            }}
          >
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      )}

      {pinnedMsg && (
        <div className="px-4 py-2 bg-sky-50 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span className="truncate">
              <strong>Pinned:</strong> {pinnedMsg.text || 'Photo'}
            </span>
          </div>
          {isAdmin && (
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
        className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4 py-4 space-y-3"
      >
        {hasMore && (
          <div className="text-center">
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
          messages.map((m) => {
            if (m.type === 'system') {
              return (
                <div key={m.messageId} className="text-center text-xs text-slate-500 py-1">
                  {m.text}
                </div>
              );
            }
            const isMine = m.senderId === user?.uid;
            const isSelected = selectedMsgIds.includes(m.messageId);
            return (
              <div
                key={m.messageId}
                {...getItemProps(m.messageId, !m.deletedAt)}
                className={`group flex items-end gap-2.5 select-none transition-colors ${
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
                  <Link to={`/u/${m.sender?.username || m.senderId}`} className="shrink-0 mt-1 self-start">
                    <Avatar src={m.sender?.photoURL} name={m.sender?.displayName || 'User'} size="xs" />
                  </Link>
                )}
                <div className={`relative max-w-[80%] sm:max-w-[65%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                  <div
                    data-msg-bubble-id={m.messageId}
                    onClick={(e) => {
                      if (m.deletedAt || isSelectionMode) return;
                      const target = e.target as HTMLElement | null;
                      if (target?.closest('a, button, img[data-lightbox="true"]')) return;
                      setActiveMenu((prev) => (prev === m.messageId ? null : m.messageId));
                    }}
                    className={`w-fit max-w-full rounded-2xl px-3.5 py-2.5 text-sm ${
                      !m.deletedAt && !isSelectionMode ? 'cursor-pointer ' : ''
                    }${
                      isSelected ? 'ring-2 ring-sky-500 ' : ''
                    }${
                      m.deletedAt
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 italic'
                        : isMine
                          ? 'bg-sky-600 text-white rounded-br-md'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-bl-md'
                    }`}
                  >
                    {!isMine && !m.deletedAt && (
                      <Link
                        to={`/u/${m.sender?.username || m.senderId}`}
                        className="block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-1 hover:underline"
                      >
                        {m.sender?.displayName || 'Member'}
                      </Link>
                    )}

                    {m.replyTo && !m.deletedAt && (
                      <div
                        className={`mb-2 px-2.5 py-1.5 rounded-xl text-xs ${
                          isMine ? 'bg-sky-700/60 text-sky-50' : 'bg-slate-100 dark:bg-slate-800'
                        }`}
                      >
                        <p className="font-semibold">{m.replyTo.senderName}</p>
                        <p className="truncate">{m.replyTo.text}</p>
                      </div>
                    )}

                    {m.type === 'image' && m.imageURL && !m.deletedAt && (
                      <ResolvedImage
                        src={m.imageURL}
                        alt={m.text || 'Group photo'}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        data-lightbox="true"
                        onClick={() => {
                          setActiveMenu(null);
                          setLightboxSrc(m.imageURL);
                        }}
                        className="rounded-xl max-h-72 object-cover cursor-pointer mb-1.5"
                      />
                    )}
                    {m.text && (
                      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                        {m.deletedAt ? (
                          m.text
                        ) : (
                          <MentionText
                            text={m.text}
                            linkClassName={
                              isMine
                                ? 'font-semibold underline decoration-sky-200/80 underline-offset-2 hover:text-sky-100'
                                : 'font-semibold text-sky-600 dark:text-sky-400 hover:underline'
                            }
                          />
                        )}
                      </p>
                    )}
                    <p
                      className={`mt-1 text-[10px] text-right tabular-nums ${
                        isMine ? 'text-sky-100/80' : 'text-slate-400'
                      }`}
                    >
                      {m.editedAt ? 'edited · ' : ''}
                      {formatMessageTime(m.createdAt)}
                    </p>
                  </div>

                  {Object.keys(m.reactions).length > 0 && (
                    <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                      {Object.entries(m.reactions).map(([em, uids]) => (
                        <button
                          key={em}
                          onClick={() =>
                            void apiFetch(`/api/groups/${groupId}/messages/${m.messageId}/react`, {
                              method: 'POST',
                              body: JSON.stringify({ emoji: em }),
                            })
                          }
                          className="px-2 py-0.5 rounded-full text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                        >
                          {em} {uids.length}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeMenu === m.messageId && !m.deletedAt && !isSelectionMode && (
                    <div
                      data-msg-menu="true"
                      data-no-longpress="true"
                      className={`mt-1.5 w-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-1.5 text-xs z-20 ${
                        isMine ? 'ml-auto' : ''
                      }`}
                    >
                      <div className="flex justify-between px-2 py-1 border-b border-slate-100 dark:border-slate-800">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              void apiFetch(`/api/groups/${groupId}/messages/${m.messageId}/react`, {
                                method: 'POST',
                                body: JSON.stringify({ emoji: em }),
                              });
                              setActiveMenu(null);
                            }}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTo(m);
                          setActiveMenu(null);
                          setTimeout(() => composerInputRef.current?.focus(), 0);
                        }}
                        className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Reply className="w-3.5 h-3.5" /> Reply
                      </button>
                      {m.text && (
                        <button
                          type="button"
                          onClick={() => {
                            void copyTextToClipboard(m.text).then((ok) => {
                              showToast(ok ? 'Copied to clipboard' : 'Copy not supported in this browser', ok ? 'success' : 'error');
                            });
                            setActiveMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Copy className="w-3.5 h-3.5" /> Copy text
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            void apiFetch(`/api/groups/${groupId}/pin`, {
                              method: 'POST',
                              body: JSON.stringify({ messageId: m.messageId }),
                            });
                            setActiveMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Pin className="w-3.5 h-3.5" /> Pin message
                        </button>
                      )}
                      {isMine && m.type === 'text' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsg(m);
                            setText(m.text);
                            setActiveMenu(null);
                            setTimeout(() => composerInputRef.current?.focus(), 0);
                          }}
                          className="w-full px-3 py-1.5 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                      )}
                      {(isMine || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => {
                            void apiFetch(`/api/groups/${groupId}/messages/${m.messageId}`, { method: 'DELETE' });
                            setActiveMenu(null);
                          }}
                          className="w-full px-3 py-1.5 text-left rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      )}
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
            );
          })
        )}
      </div>

      {(stagedImage || uploadPct !== null) && (
        <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            {stagedImage && (
              <img
                src={stagedImage.previewUrl}
                alt="Selected attachment"
                className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              />
            )}
            <div className="min-w-0">
              {uploadPct !== null ? (
                <div className="flex items-center gap-2 text-sky-600 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Uploading image ({uploadPct}%)...</span>
                </div>
              ) : (
                <>
                  <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {stagedImage?.file.name}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">Add a caption or tap Send</p>
                </>
              )}
            </div>
          </div>
          {uploadPct === null && (
            <button
              type="button"
              onClick={clearStagedImage}
              aria-label="Remove attached image"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {(replyTo || editingMsg) && (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <span className="truncate">
            <strong>{editingMsg ? 'Editing:' : `Replying to ${replyTo?.sender?.displayName || 'Member'}:`}</strong>{' '}
            {editingMsg ? editingMsg.text : replyTo?.text || 'Photo'}
          </span>
          <button
            type="button"
            aria-label="Cancel reply or edit"
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              if (editingMsg) setText('');
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="shrink-0 p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-end gap-2"
      >
        <label className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-slate-500 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <ImageIcon className="w-5 h-5" />
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) stageImageFile(f);
            }}
          />
        </label>
        <textarea
          ref={composerInputRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (groupId) sendTyping('group', groupId, e.target.value.length > 0);
          }}
          placeholder={
            editingMsg
              ? 'Edit your message...'
              : stagedImage
                ? 'Add a caption (optional)...'
                : 'Message group...'
          }
          className="flex-1 min-h-[42px] max-h-36 resize-none px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40 overflow-y-auto leading-snug"
        />
        <button
          type="submit"
          disabled={(!text.trim() && !stagedImage) || sending}
          className="min-w-[42px] min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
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

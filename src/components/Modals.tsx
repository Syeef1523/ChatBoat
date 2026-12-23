import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, AlertTriangle, Ban, Flag, Forward, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { ApiError, apiFetch, useResolvedAssetUrl } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Chat, Group } from '../types/chatboat';
import { Avatar, ResolvedImage } from './Avatar';

export function ImageLightbox({
  src,
  images,
  initialIndex = 0,
  alt,
  onClose,
}: {
  src: string | null;
  images?: string[];
  initialIndex?: number;
  alt?: string;
  onClose: () => void;
}) {
  const gallery = useMemo(() => {
    if (images && images.length > 0) return images;
    return src ? [src] : [];
  }, [images, src]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (gallery.length === 0) return;
    const clamped = Math.max(0, Math.min(initialIndex, gallery.length - 1));
    setActiveIndex(clamped);
  }, [gallery, initialIndex]);

  const currentSrc = gallery[activeIndex] || '';
  const resolvedSrc = useResolvedAssetUrl(currentSrc);

  useEffect(() => {
    if (gallery.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && gallery.length > 1) {
        setActiveIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
      } else if (e.key === 'ArrowRight' && gallery.length > 1) {
        setActiveIndex((prev) => (prev + 1) % gallery.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gallery.length, onClose]);

  if (gallery.length === 0 || !currentSrc) return null;

  const handleDownload = async () => {
    if (downloading || !resolvedSrc) return;
    setDownloading(true);

    const getFilename = (mimeType?: string) => {
      try {
        const pathname = new URL(currentSrc, window.location.origin).pathname;
        const base = pathname.split('/').pop() || '';
        if (/\.[a-z0-9]{2,5}$/i.test(base)) return base;
      } catch {
        // fallback below
      }
      const ext = mimeType?.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      return `chatboat-image.${ext}`;
    };

    try {
      const response = await fetch(resolvedSrc);
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = getFilename(blob.type);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      const link = document.createElement('a');
      link.href = resolvedSrc;
      link.download = getFilename();
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm flex flex-col items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {gallery.length > 1 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-4 left-4 px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-semibold tabular-nums"
        >
          {activeIndex + 1} / {gallery.length}
        </div>
      )}

      <div className="absolute top-4 right-4 flex items-center gap-2 z-10" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={downloading}
          className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center gap-1.5 text-sm font-medium transition-colors disabled:opacity-60"
        >
          <Download className="w-4 h-4" />
          <span>{downloading ? 'Downloading...' : 'Download'}</span>
        </button>
        <button
          onClick={onClose}
          aria-label="Close image viewer"
          className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="relative flex items-center justify-center w-full max-w-5xl flex-1 min-h-0">
        {gallery.length > 1 && (
          <button
            type="button"
            aria-label="Previous photo"
            onClick={(e) => {
              e.stopPropagation();
              setActiveIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
            }}
            className="absolute left-1 sm:left-3 z-10 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {resolvedSrc ? (
          <img
            src={resolvedSrc}
            alt={alt || `Shared photo ${activeIndex + 1}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[75vh] rounded-2xl object-contain shadow-2xl"
          />
        ) : null}

        {gallery.length > 1 && (
          <button
            type="button"
            aria-label="Next photo"
            onClick={(e) => {
              e.stopPropagation();
              setActiveIndex((prev) => (prev + 1) % gallery.length);
            }}
            className="absolute right-1 sm:right-3 z-10 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {gallery.length > 1 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3 flex items-center gap-2 max-w-full overflow-x-auto px-2 py-1"
        >
          {gallery.map((thumb, idx) => (
            <button
              key={`${thumb}-${idx}`}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                idx === activeIndex ? 'border-sky-400 scale-105' : 'border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <ResolvedImage
                src={thumb}
                alt={`Thumbnail ${idx + 1}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          {destructive && (
            <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
          )}
          <div className="flex-1">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              destructive
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-sky-600 hover:bg-sky-700'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReportModal({
  open,
  targetType,
  targetId,
  targetName,
  onClose,
}: {
  open: boolean;
  targetType: 'user' | 'group' | 'channel';
  targetId: string;
  targetName: string;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [reason, setReason] = useState('Spam or unwanted messages');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const reasons = [
    'Spam or unwanted messages',
    'Harassment or abusive behavior',
    'Impersonation or misleading identity',
    'Inappropriate content',
    'Other policy violation',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId, reason, details }),
      });
      showToast('Report submitted to ChatBoat moderation.', 'success');
      setDetails('');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit report', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Flag className="w-5 h-5 text-red-500" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Report {targetName}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Reason</label>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
          >
            {reasons.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Additional context (optional)
          </label>
          <textarea
            rows={3}
            maxLength={500}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Share details that will help review this report..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Report'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ForwardModal({
  open,
  payload,
  onClose,
}: {
  open: boolean;
  payload: { type: 'text' | 'image'; text: string; imageURL?: string; imageURLs?: string[]; senderName: string } | null;
  onClose: () => void;
}) {
  const { sendWsRequest } = useAuth();
  const { showToast } = useToast();
  const [chats, setChats] = useState<Chat[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([
      apiFetch<{ chats: Chat[] }>('/api/chats'),
      apiFetch<{ groups: Group[] }>('/api/groups'),
    ])
      .then(([cRes, gRes]) => {
        setChats(cRes.chats);
        setGroups(gRes.groups);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open || !payload) return null;

  const q = filter.trim().toLowerCase();
  const filteredChats = chats.filter(
    (c) =>
      !c.otherUser?.isDeleted &&
      !c.otherUser?.isNonRepliable &&
      (!q ||
        c.otherUser?.displayName.toLowerCase().includes(q) ||
        c.otherUser?.username.toLowerCase().includes(q))
  );
  const filteredGroups = groups.filter(
    (g) => !g.isBanned && (!q || g.name.toLowerCase().includes(q) || g.username.toLowerCase().includes(q))
  );

  const normalizedImageURLs =
    payload.imageURLs && payload.imageURLs.length > 0
      ? payload.imageURLs
      : payload.imageURL
        ? [payload.imageURL]
        : [];

  const forwardToChat = async (chatId: string) => {
    setSendingId(chatId);
    const msgPayload = {
      type: payload.type,
      text: payload.text,
      imageURL: normalizedImageURLs[0] || '',
      ...(normalizedImageURLs.length > 0 ? { imageURLs: normalizedImageURLs } : {}),
      forwardedFrom: { name: payload.senderName },
    };
    try {
      try {
        await apiFetch(`/api/chats/${chatId}/messages`, {
          method: 'POST',
          body: JSON.stringify(msgPayload),
        });
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.code === 'PROXY_FORBIDDEN' || err.code === 'PROXY_ERROR' || err.status >= 502)
        ) {
          await sendWsRequest('chat:send', { chatId, ...msgPayload });
        } else {
          throw err;
        }
      }
      showToast('Message forwarded.', 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to forward', 'error');
    } finally {
      setSendingId(null);
    }
  };

  const forwardToGroup = async (groupId: string) => {
    setSendingId(groupId);
    const msgPayload = {
      type: payload.type,
      text: payload.text,
      imageURL: normalizedImageURLs[0] || '',
      ...(normalizedImageURLs.length > 0 ? { imageURLs: normalizedImageURLs } : {}),
      forwardedFrom: { name: payload.senderName },
    };
    try {
      try {
        await apiFetch(`/api/groups/${groupId}/messages`, {
          method: 'POST',
          body: JSON.stringify(msgPayload),
        });
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.code === 'PROXY_FORBIDDEN' || err.code === 'PROXY_ERROR' || err.status >= 502)
        ) {
          await sendWsRequest('group:send', { groupId, ...msgPayload });
        } else {
          throw err;
        }
      }
      showToast('Message forwarded to group.', 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to forward', 'error');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl max-h-[80vh] flex flex-col"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Forward className="w-4 h-4 text-sky-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Forward Message</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative mt-3">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search conversations or groups..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
        </div>

        <div className="mt-3 flex-1 overflow-y-auto space-y-1">
          {loading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading destinations...</p>
          ) : (
            <>
              {filteredChats.map((c) => (
                <button
                  key={c.chatId}
                  onClick={() => forwardToChat(c.chatId)}
                  disabled={sendingId === c.chatId}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
                >
                  <Avatar
                    src={c.otherUser?.photoURL}
                    name={c.otherUser?.displayName || 'Chat'}
                    size="sm"
                    storyCount={c.otherUser?.storyCount}
                    hasUnviewedStories={c.otherUser?.hasUnviewedStories}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {c.otherUser?.displayName || 'User'}
                    </p>
                    <p className="text-xs text-slate-500 font-mono">@{c.otherUser?.username}</p>
                  </div>
                  <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
                    {sendingId === c.chatId ? 'Sending...' : 'Send'}
                  </span>
                </button>
              ))}
              {filteredGroups.filter((g) => !g.isBanned).map((g) => (
                <button
                  key={g.groupId}
                  onClick={() => forwardToGroup(g.groupId)}
                  disabled={sendingId === g.groupId}
                  className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
                >
                  <Avatar src={g.photoURL} name={g.name} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{g.name}</p>
                    <p className="text-xs text-slate-500">
                      {g.username ? `Group · @${g.username}` : 'Private Group'}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
                    {sendingId === g.groupId ? 'Sending...' : 'Send'}
                  </span>
                </button>
              ))}
              {filteredChats.length === 0 && filteredGroups.length === 0 && (
                <p className="text-sm text-slate-500 py-6 text-center">No matching conversations found.</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function BannedEntityModal({
  open,
  entityType,
  entityId,
  entityName,
  onLeft,
  onClose,
}: {
  open: boolean;
  entityType: 'channel' | 'group';
  entityId: string;
  entityName?: string;
  onLeft?: () => void;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !leaving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, leaving, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const isChannel = entityType === 'channel';
  const leaveLabel = isChannel ? 'Leave channel' : 'Leave group';

  const handleLeave = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      if (isChannel) {
        await apiFetch(`/api/channels/${entityId}/subscribe`, { method: 'DELETE' });
      } else {
        await apiFetch(`/api/groups/${entityId}/leave`, { method: 'POST' });
      }
      showToast(
        entityName ? `Left ${entityName}.` : isChannel ? 'Left channel.' : 'Left group.',
        'info'
      );
      onLeft?.();
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isChannel ? 'Failed to leave channel' : 'Failed to leave group',
        'error'
      );
    } finally {
      setLeaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!leaving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="banned-entity-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[320px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden text-center"
      >
        <div className="px-6 pt-6 pb-5 space-y-3">
          <div className="w-12 h-12 rounded-full bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <Ban className="w-6 h-6 stroke-[2]" />
          </div>
          <h3 id="banned-entity-title" className="text-[17px] font-bold text-slate-900 dark:text-white leading-tight">
            Not Available
          </h3>
          <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            This {isChannel ? 'channel' : 'group'} can&apos;t be displayed because it violated ChatBoat&apos;s Terms of Service.
          </p>
        </div>

        <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-700/80 border-t border-slate-200 dark:border-slate-700/80">
          <button
            type="button"
            disabled={leaving}
            onClick={() => void handleLeave()}
            className="py-3 text-[14px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 active:bg-red-100 dark:active:bg-red-950/50 disabled:opacity-50 transition-colors"
          >
            {leaving ? 'Leaving...' : leaveLabel}
          </button>
          <button
            type="button"
            disabled={leaving}
            onClick={onClose}
            className="py-3 text-[14px] font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:bg-slate-50 dark:hover:bg-slate-800/80 active:bg-slate-100 dark:active:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}


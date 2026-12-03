import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  Loader2,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  apiFetch,
  formatRelativeTime,
  uploadImageWithProgress,
  validateImageFile,
} from '../lib/api';
import type { StoryFeedGroup, StoryItem, StoryViewerEntry } from '../types/chatboat';
import { Avatar, ResolvedImage } from './Avatar';
import { EntityName } from './EntityBadges';
import { MentionText } from './MentionText';

const STORY_DURATION_MS = 6000;

export function StoryRingAvatar({
  src,
  name,
  size = 'md',
  hasUnviewed = true,
  hasStories = false,
  storyCount,
  isOnline = false,
}: {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  hasUnviewed?: boolean;
  hasStories?: boolean;
  storyCount?: number;
  isOnline?: boolean;
}) {
  const effectiveCount =
    typeof storyCount === 'number' ? storyCount : hasStories ? 1 : 0;

  return (
    <Avatar
      src={src}
      name={name}
      size={size}
      isOnline={isOnline}
      storyCount={effectiveCount}
      hasUnviewedStories={hasUnviewed}
    />
  );
}

export function StoryComposerModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  useEffect(() => {
    if (!open) {
      setSelectedFile(null);
      setCaption('');
      setUploadPct(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      showToast(err, 'error');
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || submitting) return;
    setSubmitting(true);
    setUploadPct(0);
    try {
      const uploaded = await uploadImageWithProgress(selectedFile, 'story', (pct) => {
        setUploadPct(pct);
      });
      await apiFetch<{ story: StoryItem }>('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          imageURL: uploaded.url,
          caption: caption.trim(),
        }),
      });
      showToast('Story published for 24 hours!', 'success');
      void refreshUser();
      onCreated();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to publish story', 'error');
    } finally {
      setSubmitting(false);
      setUploadPct(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-composer-title"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 id="story-composer-title" className="text-base font-bold text-slate-900 dark:text-white">
              Add Story
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Photo &amp; caption · Visible for 24 hours
            </p>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            disabled={submitting}
            aria-label="Close add story dialog"
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />

          {previewUrl ? (
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 aspect-[3/4] max-h-[46vh] mx-auto flex items-center justify-center">
              <img
                src={previewUrl}
                alt="Story preview"
                className="w-full h-full object-contain"
              />
              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={submitting}
                  className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-xs transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>Change Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  disabled={submitting}
                  className="min-h-[40px] px-3 rounded-xl bg-red-600/80 hover:bg-red-600 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full aspect-[4/3] rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-500 bg-slate-50 dark:bg-slate-800/40 flex flex-col items-center justify-center gap-2.5 p-6 text-center transition-colors group"
            >
              <span className="w-14 h-14 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Camera className="w-7 h-7" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Choose a photo for your story
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  JPEG, PNG, WebP, or GIF up to 5 MB
                </p>
              </div>
            </button>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="story-caption-input"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Caption (optional)
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {caption.length} / 500
              </span>
            </div>
            <textarea
              id="story-caption-input"
              rows={3}
              maxLength={500}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              disabled={submitting}
              placeholder="Write a caption for your story..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 resize-none"
            />
          </div>

          {uploadPct !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Uploading photo...</span>
                <span>{uploadPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-600 transition-all duration-150"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            disabled={submitting}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!selectedFile || submitting}
            className="min-h-[44px] px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Posting...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Share Story</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export function StoryViewerModal({
  groups,
  startGroupIndex,
  startStoryId = null,
  onClose,
  onStoriesChanged,
  onAddStory,
}: {
  groups: StoryFeedGroup[];
  startGroupIndex: number | null;
  startStoryId?: string | null;
  onClose: () => void;
  onStoriesChanged: () => void;
  onAddStory?: () => void;
}) {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [groupIdx, setGroupIdx] = useState(0);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [manualPaused, setManualPaused] = useState(false);
  const [holdPaused, setHoldPaused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerEntry[]>([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [localViewsMap, setLocalViewsMap] = useState<Record<string, number>>({});
  const [localLikesMap, setLocalLikesMap] = useState<
    Record<string, { likesCount: number; likedByMe: boolean }>
  >({});
  const [liking, setLiking] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentFocused, setCommentFocused] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);

  const markedViewedRef = useRef<Set<string>>(new Set());
  const pointerDownAtRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const commentInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (startGroupIndex === null || groups.length === 0) return;
    const clampedGroup = Math.max(0, Math.min(startGroupIndex, groups.length - 1));
    const targetGroup = groups[clampedGroup];
    const requestedIdx = startStoryId
      ? targetGroup.stories.findIndex((s) => s.storyId === startStoryId)
      : -1;
    const firstUnviewed = targetGroup.stories.findIndex((s) => !s.viewedByMe);
    setGroupIdx(clampedGroup);
    setStoryIdx(requestedIdx >= 0 ? requestedIdx : firstUnviewed >= 0 ? firstUnviewed : 0);
    setProgress(0);
    setManualPaused(false);
    setHoldPaused(false);
    setMenuOpen(false);
    setViewersOpen(false);
    setConfirmDeleteOpen(false);
    setCommentText('');
    setCommentFocused(false);
  }, [startGroupIndex, startStoryId]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  const currentGroup = startGroupIndex !== null ? groups[groupIdx] : undefined;
  const currentStory = currentGroup?.stories[storyIdx];

  useEffect(() => {
    if (startGroupIndex === null) return;
    if (!currentGroup || currentGroup.stories.length === 0) {
      onClose();
      return;
    }
    if (!currentStory) {
      setStoryIdx(Math.max(0, currentGroup.stories.length - 1));
    }
  }, [startGroupIndex, currentGroup, currentStory, onClose]);

  useEffect(() => {
    setCommentText('');
    setMenuOpen(false);
  }, [currentStory?.storyId]);

  // Mark story viewed automatically on display
  useEffect(() => {
    if (startGroupIndex === null || !currentStory || !user) return;
    if (currentStory.authorId === user.uid) return;
    if (markedViewedRef.current.has(currentStory.storyId)) return;

    markedViewedRef.current.add(currentStory.storyId);
    apiFetch<{ viewsCount: number; viewedByMe: boolean }>(
      `/api/stories/${currentStory.storyId}/view`,
      { method: 'POST' }
    )
      .then((res) => {
        setLocalViewsMap((prev) => ({ ...prev, [currentStory.storyId]: res.viewsCount }));
        onStoriesChanged();
      })
      .catch(() => {
        markedViewedRef.current.delete(currentStory.storyId);
      });
  }, [startGroupIndex, currentStory?.storyId, currentStory?.authorId, user, onStoriesChanged]);

  const goNext = useCallback(() => {
    if (!currentGroup) {
      onClose();
      return;
    }
    setProgress(0);
    setMenuOpen(false);
    setViewersOpen(false);
    setConfirmDeleteOpen(false);
    if (storyIdx + 1 < currentGroup.stories.length) {
      setStoryIdx((i) => i + 1);
      return;
    }
    if (groupIdx + 1 < groups.length) {
      const nextGroup = groups[groupIdx + 1];
      const firstUnviewed = nextGroup.stories.findIndex((s) => !s.viewedByMe);
      setGroupIdx((g) => g + 1);
      setStoryIdx(firstUnviewed >= 0 ? firstUnviewed : 0);
      return;
    }
    onClose();
  }, [currentGroup, storyIdx, groupIdx, groups, onClose]);

  const goPrev = useCallback(() => {
    if (!currentGroup) return;
    setProgress(0);
    setMenuOpen(false);
    setViewersOpen(false);
    setConfirmDeleteOpen(false);
    if (storyIdx > 0) {
      setStoryIdx((i) => i - 1);
      return;
    }
    if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setStoryIdx(Math.max(0, prevGroup.stories.length - 1));
    }
  }, [currentGroup, storyIdx, groupIdx, groups]);

  const isPaused =
    manualPaused ||
    holdPaused ||
    menuOpen ||
    viewersOpen ||
    confirmDeleteOpen ||
    deleting ||
    commentFocused ||
    sendingComment;

  // Auto-advance timer via requestAnimationFrame
  useEffect(() => {
    if (startGroupIndex === null || !currentStory || isPaused) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const delta = now - lastTs;
      lastTs = now;
      setProgress((prev) => {
        const next = prev + delta / STORY_DURATION_MS;
        if (next >= 1) {
          queueMicrotask(() => goNext());
          return 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [startGroupIndex, currentStory?.storyId, isPaused, goNext]);

  // Keyboard shortcuts
  useEffect(() => {
    if (startGroupIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeleteOpen) {
          setConfirmDeleteOpen(false);
        } else if (menuOpen) {
          setMenuOpen(false);
        } else if (viewersOpen) {
          setViewersOpen(false);
        } else if (commentFocused) {
          commentInputRef.current?.blur();
        } else {
          onClose();
        }
      } else if (!commentFocused) {
        if (e.key === 'ArrowRight') {
          goNext();
        } else if (e.key === 'ArrowLeft') {
          goPrev();
        } else if (e.key === ' ') {
          e.preventDefault();
          setManualPaused((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    startGroupIndex,
    confirmDeleteOpen,
    menuOpen,
    viewersOpen,
    commentFocused,
    onClose,
    goNext,
    goPrev,
  ]);

  if (startGroupIndex === null || !currentGroup || !currentStory) return null;

  const isAuthor = currentStory.authorId === user?.uid;
  const canDelete = isAuthor || Boolean(user?.isOwner);
  const viewsCount = localViewsMap[currentStory.storyId] ?? currentStory.viewsCount;
  const likeInfo = localLikesMap[currentStory.storyId] ?? {
    likesCount: currentStory.likesCount ?? 0,
    likedByMe: Boolean(currentStory.likedByMe),
  };

  const openViewers = async () => {
    if (!isAuthor && !user?.isOwner) return;
    setViewersOpen(true);
    setViewersLoading(true);
    try {
      const res = await apiFetch<{ viewers: StoryViewerEntry[]; viewsCount: number }>(
        `/api/stories/${currentStory.storyId}/viewers`
      );
      setViewers(res.viewers);
      setLocalViewsMap((prev) => ({ ...prev, [currentStory.storyId]: res.viewsCount }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load viewers', 'error');
    } finally {
      setViewersLoading(false);
    }
  };

  const handleDeleteStory = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/stories/${currentStory.storyId}`, { method: 'DELETE' });
      showToast('Story deleted', 'info');
      setConfirmDeleteOpen(false);
      if (isAuthor) {
        void refreshUser();
      }
      onStoriesChanged();
      if (currentGroup.stories.length <= 1) {
        if (groupIdx + 1 < groups.length) {
          setProgress(0);
          setStoryIdx(0);
        } else {
          onClose();
        }
      } else {
        setProgress(0);
        setStoryIdx((i) => Math.max(0, Math.min(i, currentGroup.stories.length - 2)));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete story', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleLike = async () => {
    if (liking || !currentStory) return;
    setLiking(true);
    const prev = likeInfo;
    const optimisticLiked = !prev.likedByMe;
    const optimisticCount = Math.max(0, prev.likesCount + (optimisticLiked ? 1 : -1));
    setLocalLikesMap((m) => ({
      ...m,
      [currentStory.storyId]: { likesCount: optimisticCount, likedByMe: optimisticLiked },
    }));
    try {
      const res = await apiFetch<{ likesCount: number; likedByMe: boolean }>(
        `/api/stories/${currentStory.storyId}/like`,
        { method: 'POST' }
      );
      setLocalLikesMap((m) => ({
        ...m,
        [currentStory.storyId]: { likesCount: res.likesCount, likedByMe: res.likedByMe },
      }));
      onStoriesChanged();
    } catch (err) {
      setLocalLikesMap((m) => ({ ...m, [currentStory.storyId]: prev }));
      showToast(err instanceof Error ? err.message : 'Failed to like story', 'error');
    } finally {
      setLiking(false);
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || sendingComment || isAuthor) return;
    setSendingComment(true);
    try {
      await apiFetch(`/api/stories/${currentStory.storyId}/comment`, {
        method: 'POST',
        body: JSON.stringify({ text: trimmed }),
      });
      setCommentText('');
      setCommentFocused(false);
      commentInputRef.current?.blur();
      showToast(`Sent to ${currentGroup.author.displayName}'s inbox`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send reply', 'error');
    } finally {
      setSendingComment(false);
    }
  };

  const handleStagePointerDown = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    pointerDownAtRef.current = Date.now();
    setHoldPaused(true);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const downAt = pointerDownAtRef.current;
    pointerDownAtRef.current = null;
    setHoldPaused(false);
    if (!downAt) return;

    const heldMs = Date.now() - downAt;
    if (heldMs > 320) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.36) {
      goPrev();
    } else {
      goNext();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex items-center justify-center sm:p-4 select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentGroup.author.displayName}'s story`}
    >
      {/* Desktop Prev Group/Story Button */}
      <button
        type="button"
        onClick={goPrev}
        disabled={groupIdx === 0 && storyIdx === 0}
        aria-label="Previous story"
        className="hidden sm:flex min-h-[44px] min-w-[44px] mr-3 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center transition-colors disabled:opacity-25 disabled:pointer-events-none"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      {/* Story Card Stage */}
      <div className="relative w-full h-full sm:h-[min(88vh,760px)] sm:max-w-[430px] sm:rounded-3xl overflow-hidden bg-black shadow-2xl flex flex-col justify-center">
        {/* Main Story Photo + Left/Right Tap Stage */}
        <div
          className="relative flex-1 min-h-0 flex items-center justify-center bg-black touch-pan-y cursor-pointer"
          onPointerDown={handleStagePointerDown}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={() => {
            pointerDownAtRef.current = null;
            setHoldPaused(false);
          }}
        >
          <ResolvedImage
            src={currentStory.imageURL}
            alt={currentStory.caption || `${currentGroup.author.displayName} story`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain pointer-events-none"
          />
        </div>

        {/* Top Progress Bars + Author Header */}
        <div
          className="absolute inset-x-0 top-0 z-20 pt-3 px-3 pb-8 bg-gradient-to-b from-black/80 via-black/45 to-transparent pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Segmented Progress Bars */}
          <div className="flex items-center gap-1 mb-2.5">
            {currentGroup.stories.map((s, idx) => {
              const fillPct =
                idx < storyIdx ? 100 : idx === storyIdx ? Math.min(100, progress * 100) : 0;
              return (
                <div
                  key={s.storyId}
                  className="flex-1 h-[3px] rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className="h-full bg-white rounded-full"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Link
              to={`/u/${currentGroup.author.username}`}
              onClick={onClose}
              className="flex items-center gap-2.5 min-w-0 flex-1 py-1"
            >
              <Avatar
                src={currentGroup.author.photoURL}
                name={currentGroup.author.displayName}
                size="sm"
              />
              <div className="min-w-0">
                <EntityName
                  name={currentGroup.author.displayName}
                  isOfficial={currentGroup.author.isOfficial}
                  isVerified={currentGroup.author.isVerified}
                  badgeSize={13}
                  nameClassName="text-sm font-semibold text-white"
                />
                <p className="text-[11px] text-white/75 tabular-nums truncate">
                  {formatRelativeTime(currentStory.createdAt)}
                </p>
              </div>
            </Link>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setManualPaused((p) => !p)}
                aria-label={isPaused ? 'Resume story' : 'Pause story'}
                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/15 text-white flex items-center justify-center transition-colors"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>

              {(isAuthor || canDelete) && (
                <div ref={menuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    aria-label="Story options"
                    aria-expanded={menuOpen}
                    className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/15 text-white flex items-center justify-center transition-colors"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-slate-900/95 backdrop-blur-md border border-white/15 shadow-2xl py-1.5 z-40">
                      {isAuthor && onAddStory && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onClose();
                            onAddStory();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-sm font-medium text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                        >
                          <Plus className="w-4 h-4 text-sky-400 shrink-0" />
                          <span>Add New Story</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setConfirmDeleteOpen(true);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-sm font-medium text-red-400 hover:bg-red-500/15 flex items-center gap-2.5 transition-colors"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>Delete Story</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close story viewer"
                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/15 text-white flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Caption, Author Analytics, or Viewer Like & Reply-to-Inbox Bar */}
        <div
          className="absolute inset-x-0 bottom-0 z-20 pt-10 pb-4 px-4 bg-gradient-to-t from-black/90 via-black/65 to-transparent space-y-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          {currentStory.caption && (
            <div className="max-h-32 overflow-y-auto text-sm text-white leading-relaxed whitespace-pre-wrap break-words drop-shadow-xs">
              <MentionText
                text={currentStory.caption}
                linkClassName="font-semibold text-sky-300 hover:underline"
              />
            </div>
          )}

          {isAuthor ? (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void openViewers()}
                className="min-h-[44px] px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-2 backdrop-blur-xs transition-colors tabular-nums"
              >
                <Eye className="w-4 h-4 text-sky-300" />
                <span>
                  {viewsCount} {viewsCount === 1 ? 'view' : 'views'}
                </span>
              </button>

              <div className="min-h-[40px] px-3 rounded-full bg-white/12 text-white text-xs font-medium inline-flex items-center gap-1.5 tabular-nums">
                <Heart
                  className={`w-4 h-4 ${
                    likeInfo.likesCount > 0 ? 'fill-rose-500 text-rose-500' : 'text-white/80'
                  }`}
                />
                <span>{likeInfo.likesCount}</span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSendComment} className="flex items-center gap-2 pt-0.5">
              <div className="flex-1 min-w-0 relative flex items-center">
                <input
                  ref={commentInputRef}
                  type="text"
                  maxLength={1000}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onFocus={() => setCommentFocused(true)}
                  onBlur={() => setCommentFocused(false)}
                  placeholder={`Reply to ${currentGroup.author.displayName}...`}
                  className="w-full h-11 pl-4 pr-11 rounded-full bg-white/15 border border-white/20 text-sm text-white placeholder:text-white/65 backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-sky-400/60"
                />
                {commentText.trim().length > 0 && (
                  <button
                    type="submit"
                    disabled={sendingComment}
                    aria-label="Send reply to inbox"
                    className="absolute right-1.5 w-8 h-8 rounded-full bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center transition-colors disabled:opacity-50"
                  >
                    {sendingComment ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleToggleLike()}
                disabled={liking}
                aria-label={likeInfo.likedByMe ? 'Unlike story' : 'Like story'}
                className={`h-11 px-3 rounded-full border backdrop-blur-md flex items-center gap-1.5 transition-colors shrink-0 ${
                  likeInfo.likedByMe
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-300'
                    : 'bg-white/15 border-white/20 text-white hover:bg-white/25'
                }`}
              >
                <Heart
                  className={`w-5 h-5 transition-transform ${
                    likeInfo.likedByMe ? 'fill-rose-500 text-rose-500 scale-110' : ''
                  }`}
                />
                {likeInfo.likesCount > 0 && (
                  <span className="text-xs font-semibold tabular-nums">{likeInfo.likesCount}</span>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Viewers Drawer (Author Only) */}
        {viewersOpen && (
          <div
            className="absolute inset-0 z-30 bg-black/60 backdrop-blur-xs flex items-end"
            onClick={() => setViewersOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[65%] rounded-t-2xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  Viewed by {viewsCount}
                </h4>
                <button
                  type="button"
                  onClick={() => setViewersOpen(false)}
                  aria-label="Close viewers list"
                  className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 p-2">
                {viewersLoading ? (
                  <div className="py-8 flex items-center justify-center text-slate-500 gap-2 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading viewers...</span>
                  </div>
                ) : viewers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No one has viewed this story yet.
                  </p>
                ) : (
                  viewers.map((entry) => (
                    <Link
                      key={entry.uid}
                      to={entry.user ? `/u/${entry.user.username}` : `/users/${entry.uid}`}
                      onClick={onClose}
                      className="flex items-center gap-3 px-2.5 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <Avatar
                        src={entry.user?.photoURL}
                        name={entry.user?.displayName || 'User'}
                        size="sm"
                        storyCount={entry.user?.storyCount}
                        hasUnviewedStories={entry.user?.hasUnviewedStories}
                      />
                      <div className="flex-1 min-w-0">
                        <EntityName
                          name={entry.user?.displayName || 'Unknown User'}
                          isOfficial={entry.user?.isOfficial}
                          isVerified={entry.user?.isVerified}
                          badgeSize={13}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        {entry.user?.username && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            @{entry.user.username}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {entry.liked && (
                          <Heart className="w-4 h-4 fill-rose-500 text-rose-500" aria-label="Liked story" />
                        )}
                        <span className="text-xs text-slate-400 tabular-nums">
                          {formatRelativeTime(entry.viewedAt)}
                        </span>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Overlay */}
        {confirmDeleteOpen && (
          <div
            className="absolute inset-0 z-30 bg-black/75 backdrop-blur-xs flex items-center justify-center p-5"
            onClick={() => !deleting && setConfirmDeleteOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
            >
              <div>
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  Delete Story?
                </h4>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  This photo story will be permanently removed for everyone.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  disabled={deleting}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteStory()}
                  disabled={deleting}
                  className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Desktop Next Group/Story Button */}
      <button
        type="button"
        onClick={goNext}
        aria-label="Next story"
        className="hidden sm:flex min-h-[44px] min-w-[44px] ml-3 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center transition-colors"
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
}

export function StoriesBar({ compact = false }: { compact?: boolean }) {
  const { user, wsConnected, subscribeWs } = useAuth();
  const [myStories, setMyStories] = useState<StoryItem[]>([]);
  const [feed, setFeed] = useState<StoryFeedGroup[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const loadStories = useCallback(async () => {
    if (!user || user.isBanned) return;
    try {
      const res = await apiFetch<{ myStories: StoryItem[]; feed: StoryFeedGroup[] }>('/api/stories');
      setMyStories(res.myStories || []);
      setFeed(res.feed || []);
    } catch {
      // ignore transient story fetch errors
    }
  }, [user]);

  useEffect(() => {
    void loadStories();
  }, [loadStories]);

  useEffect(() => {
    const unsub1 = subscribeWs('story:updated', () => void loadStories());
    const unsub2 = subscribeWs('user:updated', () => void loadStories());
    const unsub3 = subscribeWs('chat:message', () => void loadStories());
    const unsub4 = subscribeWs('chat:deleted', () => void loadStories());
    return () => {
      unsub1();
      unsub2();
      unsub3();
      unsub4();
    };
  }, [subscribeWs, loadStories]);

  useEffect(() => {
    if (wsConnected || !user || user.isBanned) return;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadStories();
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [wsConnected, user, loadStories]);

  const viewerGroups = useMemo<StoryFeedGroup[]>(() => {
    if (!user) return feed;
    if (myStories.length === 0) return feed;
    const myGroup: StoryFeedGroup = {
      authorId: user.uid,
      author: user,
      stories: myStories,
      hasUnviewed: true,
      latestAt: myStories[myStories.length - 1]?.createdAt || Date.now(),
    };
    return [myGroup, ...feed];
  }, [user, myStories, feed]);

  if (!user || user.isBanned) return null;

  const hasMyStories = myStories.length > 0;

  return (
    <>
      <div
        className={`border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
          compact ? 'px-3 py-2.5' : 'px-4 py-2.5'
        }`}
      >
        <div className="flex items-start gap-2.5 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {/* My Story Circle (opens Add Story when empty, views own stories once uploaded — + icon disappears) */}
          <button
            type="button"
            onClick={() => {
              if (hasMyStories) {
                setViewerIndex(0);
              } else {
                setComposerOpen(true);
              }
            }}
            className="flex flex-col items-center gap-1 min-w-[56px] max-w-[64px] min-h-[44px] shrink-0 group focus:outline-none"
          >
            <div className="relative">
              <StoryRingAvatar
                src={user.photoURL}
                name={user.displayName}
                size={compact ? 'sm' : 'md'}
                storyCount={myStories.length}
                hasStories={hasMyStories}
                hasUnviewed
              />
              {!hasMyStories && (
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-sky-600 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center shadow-xs">
                  <Plus className="w-3 h-3 stroke-[2.75]" />
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate w-full text-center">
              {hasMyStories ? 'Your Story' : 'My Story'}
            </span>
          </button>

          {/* Other Chat Contacts' Story Circles */}
          {feed.map((group, idx) => {
            const targetViewerIdx = hasMyStories ? idx + 1 : idx;
            return (
              <button
                key={group.authorId}
                type="button"
                onClick={() => setViewerIndex(targetViewerIdx)}
                className="flex flex-col items-center gap-1 min-w-[56px] max-w-[64px] min-h-[44px] shrink-0 focus:outline-none"
              >
                <StoryRingAvatar
                  src={group.author.photoURL}
                  name={group.author.displayName}
                  size={compact ? 'sm' : 'md'}
                  storyCount={group.stories.length}
                  hasStories
                  hasUnviewed={group.hasUnviewed}
                />
                <span
                  className={`text-[11px] truncate w-full text-center ${
                    group.hasUnviewed
                      ? 'font-semibold text-slate-900 dark:text-white'
                      : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {group.author.displayName.split(' ')[0] || group.author.username}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <StoryComposerModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        onCreated={() => void loadStories()}
      />

      <StoryViewerModal
        groups={viewerGroups}
        startGroupIndex={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onStoriesChanged={() => void loadStories()}
        onAddStory={() => setComposerOpen(true)}
      />
    </>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Camera,
  Check,
  Copy,
  Edit3,
  Eye,
  Flag,
  Image as ImageIcon,
  Info,
  Loader2,
  LogOut,
  MoreVertical,
  Pin,
  Send,
  Share2,
  Shield,
  Trash2,
  UserMinus,
  X,
} from 'lucide-react';
import { apiFetch, formatMessageTime, uploadImageWithProgress } from '../lib/api';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useLongPressSelection } from '../lib/useLongPress';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Channel, ChannelPost, UserPublic } from '../types/chatboat';
import { Avatar, ResolvedImage } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';
import { MentionText } from '../components/MentionText';
import { ConfirmDialog, ImageLightbox, ReportModal } from '../components/Modals';

function formatViewCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(count || 0);
}

interface AdminEntry extends UserPublic {
  isChannelOwner: boolean;
}

export function ChannelPage() {
  const { channelId, username } = useParams<{ channelId?: string; username?: string }>();
  const navigate = useNavigate();
  const { user, wsConnected, subscribeWs } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [channel, setChannel] = useState<Channel | null>(null);
  const [posts, setPosts] = useState<ChannelPost[]>([]);
  const [admins, setAdmins] = useState<AdminEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [infoOpen, setInfoOpen] = useState(false);

  const [postText, setPostText] = useState('');
  const [editingPost, setEditingPost] = useState<ChannelPost | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [stagedImage, setStagedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [newAdminUsername, setNewAdminUsername] = useState('');

  const [editMode, setEditMode] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPhotoURL, setEditPhotoURL] = useState('');
  const [channelPhotoPct, setChannelPhotoPct] = useState<number | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingChannel, setDeletingChannel] = useState(false);
  const [selectedPostIds, setSelectedPostIds] = useState<string[]>([]);
  const [deletingPosts, setDeletingPosts] = useState(false);

  const reportedViewsRef = useRef<Set<string>>(new Set());
  const postInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = postInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [postText]);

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
    setEditingPost(null);
    setTimeout(() => postInputRef.current?.focus(), 0);
  };
  const feedRef = useRef<HTMLDivElement>(null);
  const wasNearBottomRef = useRef(true);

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

  const loadChannel = useCallback(async () => {
    setLoading(true);
    try {
      const chRes = username
        ? await apiFetch<{ channel: Channel }>(`/api/channels/by-username/${username}`)
        : await apiFetch<{ channel: Channel }>(`/api/channels/${channelId}`);
      setChannel(chRes.channel);
      setEditName(chRes.channel.name);
      setEditUsername(chRes.channel.username);
      setEditDesc(chRes.channel.description);
      setEditPhotoURL(chRes.channel.photoURL);

      const postsRes = await apiFetch<{ posts: ChannelPost[] }>(`/api/channels/${chRes.channel.channelId}/posts?limit=40`);
      setPosts(postsRes.posts);

      if (user) {
        const admRes = await apiFetch<{ admins: AdminEntry[] }>(`/api/channels/${chRes.channel.channelId}/admins`);
        setAdmins(admRes.admins);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Channel unavailable', 'error');
    } finally {
      setLoading(false);
    }
  }, [channelId, username, user, showToast]);

  useEffect(() => {
    reportedViewsRef.current.clear();
    setSelectedPostIds([]);
    void loadChannel();
  }, [loadChannel]);

  useEffect(() => {
    if (selectedPostIds.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedPostIds([]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPostIds.length]);

  // Report unseen channel post views to backend
  useEffect(() => {
    if (!channel || posts.length === 0) return;
    const unseen = posts.map((p) => p.postId).filter((id) => !reportedViewsRef.current.has(id));
    if (unseen.length === 0) return;
    for (const id of unseen) reportedViewsRef.current.add(id);

    apiFetch<{ viewCounts: Record<string, number> }>(`/api/channels/${channel.channelId}/posts/view`, {
      method: 'POST',
      body: JSON.stringify({ postIds: unseen }),
    })
      .then((res) => {
        if (!res.viewCounts) return;
        setPosts((prev) =>
          prev.map((p) => (res.viewCounts[p.postId] !== undefined ? { ...p, views: res.viewCounts[p.postId] } : p))
        );
      })
      .catch(() => {
        for (const id of unseen) reportedViewsRef.current.delete(id);
      });
  }, [channel?.channelId, posts]);

  useEffect(() => {
    if (!channel) return;
    const unsub1 = subscribeWs('channel:post', (payload) => {
      const data = payload as { channelId: string; post: ChannelPost };
      if (data.channelId !== channel.channelId) return;
      setPosts((prev) => (prev.some((p) => p.postId === data.post.postId) ? prev : [...prev, data.post]));
    });
    const unsub2 = subscribeWs('channel:post:update', (payload) => {
      const data = payload as { channelId: string; post: ChannelPost };
      if (data.channelId !== channel.channelId) return;
      setPosts((prev) => prev.map((p) => (p.postId === data.post.postId ? data.post : p)));
    });
    const unsub3 = subscribeWs('channel:post:delete', (payload) => {
      const data = payload as { channelId: string; postId: string };
      if (data.channelId !== channel.channelId) return;
      setPosts((prev) => prev.filter((p) => p.postId !== data.postId));
    });
    const unsub4 = subscribeWs('channel:posts:views', (payload) => {
      const data = payload as { channelId: string; viewCounts: Record<string, number> };
      if (data.channelId !== channel.channelId || !data.viewCounts) return;
      setPosts((prev) =>
        prev.map((p) => (data.viewCounts[p.postId] !== undefined ? { ...p, views: data.viewCounts[p.postId] } : p))
      );
    });
    const unsub5 = subscribeWs('channel:deleted', (payload) => {
      const data = payload as { channelId: string };
      if (data.channelId === channel.channelId) {
        outletCtx?.refreshSidebar?.();
        showToast('This channel was deleted.', 'info');
        navigate('/app');
      }
    });
    const unsub6 = subscribeWs('channel:updated', (payload) => {
      const data = payload as {
        channelId: string;
        name?: string;
        username?: string;
        description?: string;
        photoURL?: string;
        updatedAt?: number;
      };
      if (data.channelId !== channel.channelId) return;
      setChannel((prev) =>
        prev
          ? {
              ...prev,
              ...(data.name !== undefined ? { name: data.name } : {}),
              ...(data.username !== undefined ? { username: data.username } : {}),
              ...(data.description !== undefined ? { description: data.description } : {}),
              ...(data.photoURL !== undefined ? { photoURL: data.photoURL } : {}),
              ...(data.updatedAt !== undefined ? { updatedAt: data.updatedAt } : {}),
            }
          : prev
      );
      if (data.photoURL !== undefined) setEditPhotoURL(data.photoURL);
      outletCtx?.refreshSidebar?.();
    });
    return () => {
      unsub1();
      unsub2();
      unsub3();
      unsub4();
      unsub5();
      unsub6();
    };
  }, [channel?.channelId, subscribeWs, navigate, showToast, outletCtx]);

  // Serverless / HTTP polling fallback when WebSocket is inactive
  useEffect(() => {
    if (wsConnected || !channel?.channelId) return;
    const chId = channel.channelId;
    let inFlight = false;
    const poll = async () => {
      if (inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const res = await apiFetch<{ posts: ChannelPost[] }>(`/api/channels/${chId}/posts?limit=40`);
        setPosts((prev) => {
          if (prev.length <= res.posts.length) return res.posts;
          const freshIds = new Set(res.posts.map((p) => p.postId));
          const minFreshTs = res.posts[0]?.createdAt ?? Infinity;
          const older = prev.filter((p) => !freshIds.has(p.postId) && p.createdAt < minFreshTs);
          return [...older, ...res.posts];
        });
      } catch {
        // silent background sync
      } finally {
        inFlight = false;
      }
    };
    const timer = setInterval(() => {
      void poll();
    }, 4000);
    return () => clearInterval(timer);
  }, [wsConnected, channel?.channelId]);

  const handleChannelPhotoUpload = async (file: File) => {
    if (!channel) return;
    setChannelPhotoPct(0);
    try {
      const up = await uploadImageWithProgress(file, 'channel', (pct) => setChannelPhotoPct(pct));
      const res = await apiFetch<{ channel: Channel }>(`/api/channels/${channel.channelId}`, {
        method: 'PATCH',
        body: JSON.stringify({ photoURL: up.url }),
      });
      setChannel(res.channel);
      setEditPhotoURL(res.channel.photoURL);
      outletCtx?.refreshSidebar?.();
      showToast('Channel picture updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setChannelPhotoPct(null);
    }
  };

  const toggleSubscribe = async () => {
    if (!channel) return;
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiFetch<{ channel: Channel }>(`/api/channels/${channel.channelId}/subscribe`, {
        method: channel.isSubscribed ? 'DELETE' : 'POST',
      });
      setChannel(res.channel);
      outletCtx?.refreshSidebar?.();
      showToast(res.channel.isSubscribed ? `Subscribed to ${channel.name}` : 'Unsubscribed', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const publishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel || publishing) return;
    if (!postText.trim() && !stagedImage) return;

    setPublishing(true);
    try {
      if (editingPost && !stagedImage) {
        const res = await apiFetch<{ post: ChannelPost }>(
          `/api/channels/${channel.channelId}/posts/${editingPost.postId}`,
          { method: 'PATCH', body: JSON.stringify({ text: postText.trim() }) }
        );
        setPosts((prev) => prev.map((p) => (p.postId === res.post.postId ? res.post : p)));
        setEditingPost(null);
        setPostText('');
        outletCtx?.refreshSidebar?.();
      } else if (stagedImage) {
        setUploadPct(0);
        const up = await uploadImageWithProgress(stagedImage.file, 'channel_post', (p) => setUploadPct(p));
        const res = await apiFetch<{ post: ChannelPost }>(`/api/channels/${channel.channelId}/posts`, {
          method: 'POST',
          body: JSON.stringify({ type: 'image', imageURL: up.url, text: postText.trim() }),
        });
        setPosts((prev) => (prev.some((p) => p.postId === res.post.postId) ? prev : [...prev, res.post]));
        setPostText('');
        clearStagedImage();
        outletCtx?.refreshSidebar?.();
      } else {
        const res = await apiFetch<{ post: ChannelPost }>(`/api/channels/${channel.channelId}/posts`, {
          method: 'POST',
          body: JSON.stringify({ type: 'text', text: postText.trim() }),
        });
        setPosts((prev) => (prev.some((p) => p.postId === res.post.postId) ? prev : [...prev, res.post]));
        setPostText('');
        outletCtx?.refreshSidebar?.();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to publish post', 'error');
    } finally {
      setUploadPct(null);
      setPublishing(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel || !newAdminUsername.trim()) return;
    try {
      await apiFetch(`/api/channels/${channel.channelId}/admins`, {
        method: 'POST',
        body: JSON.stringify({ username: newAdminUsername.trim().replace(/^@/, '') }),
      });
      setNewAdminUsername('');
      showToast('Administrator added.', 'success');
      await loadChannel();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add administrator', 'error');
    }
  };

  const canPublish = channel?.myRole === 'owner' || channel?.myRole === 'admin';
  const isOwner = channel?.myRole === 'owner';
  const pinnedPost = useMemo(
    () => posts.find((p) => p.postId === channel?.pinnedPostId) || null,
    [posts, channel?.pinnedPostId]
  );

  const { getItemProps } = useLongPressSelection({
    isSelectionMode: selectedPostIds.length > 0,
    onLongPress: (id) => {
      setSelectedPostIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    },
    onToggleSelect: (id) => {
      setSelectedPostIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    },
  });

  const selectedPosts = useMemo(
    () => posts.filter((p) => selectedPostIds.includes(p.postId)),
    [posts, selectedPostIds]
  );
  const isSelectionMode = selectedPosts.length > 0;
  const canEditSelectedPost = Boolean(canPublish && selectedPosts.length === 1);
  const canCopySelectedPosts = selectedPosts.some((p) => Boolean(p.text));

  const handleDeleteSelectedPosts = async () => {
    if (!channel || !canPublish || selectedPosts.length === 0 || deletingPosts) return;
    setDeletingPosts(true);
    try {
      await Promise.all(
        selectedPosts.map((p) =>
          apiFetch(`/api/channels/${channel.channelId}/posts/${p.postId}`, { method: 'DELETE' })
        )
      );
      const deletedSet = new Set(selectedPosts.map((p) => p.postId));
      setPosts((prev) => prev.filter((p) => !deletedSet.has(p.postId)));
      setSelectedPostIds([]);
      outletCtx?.refreshSidebar?.();
      showToast(
        selectedPosts.length === 1 ? 'Post deleted.' : `${selectedPosts.length} posts deleted.`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete posts', 'error');
    } finally {
      setDeletingPosts(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 p-6 max-w-3xl mx-auto w-full">
        <div className="h-48 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!channel) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <h2 className="text-lg font-bold">Channel not found</h2>
        <button onClick={() => navigate('/search')} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm">
          Explore Channels
        </button>
      </div>
    );
  }

  const shareUrl = buildShareUrl(`/c/${channel.username}`);

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-50 dark:bg-slate-950">
        {/* Header (or Long-Press Selection Bar) */}
        {isSelectionMode ? (
          <header className="shrink-0 h-16 px-4 bg-sky-50 dark:bg-sky-950/50 border-b border-sky-200 dark:border-sky-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedPostIds([])}
                aria-label="Cancel selection"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-sky-100 dark:hover:bg-sky-900/50"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                {selectedPosts.length} selected
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {canEditSelectedPost && (
                <button
                  type="button"
                  onClick={() => {
                    const p = selectedPosts[0];
                    setEditingPost(p);
                    setPostText(p.text);
                    setSelectedPostIds([]);
                    setTimeout(() => postInputRef.current?.focus(), 0);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5 text-sky-600" />
                  <span>Edit</span>
                </button>
              )}
              {canCopySelectedPosts && (
                <button
                  type="button"
                  onClick={() => {
                    const copied = selectedPosts
                      .map((p) => p.text)
                      .filter(Boolean)
                      .join('\n\n');
                    void copyTextToClipboard(copied).then((ok) => {
                      showToast(ok ? 'Copied to clipboard' : 'Copy not supported in this browser', ok ? 'success' : 'error');
                    });
                    setSelectedPostIds([]);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 text-sky-600" />
                  <span>Copy</span>
                </button>
              )}
              {canPublish && (
                <button
                  type="button"
                  disabled={deletingPosts}
                  onClick={() => void handleDeleteSelectedPosts()}
                  className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletingPosts ? 'Deleting...' : 'Delete'}</span>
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
            <button onClick={() => setInfoOpen((v) => !v)} className="flex items-center gap-3 min-w-0 text-left">
              <Avatar src={channel.photoURL} name={channel.name} size="sm" />
              <div className="min-w-0">
                <EntityName
                  name={channel.name}
                  isOfficial={channel.isOfficial}
                  isVerified={channel.isVerified}
                  badgeSize={15}
                  nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                />
                <p className="text-xs text-slate-500 tabular-nums truncate">
                  {channel.subscriberCount} subscribers · @{channel.username}
                </p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 relative">
            {!isOwner && (
              <button
                onClick={() => {
                  if (channel.isSubscribed) {
                    setLeaveConfirm(true);
                  } else {
                    void toggleSubscribe();
                  }
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  channel.isSubscribed
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                {channel.isSubscribed ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                <span>{channel.isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void shareOrCopy({
                  title: `${channel.name} (@${channel.username}) on ChatBoat`,
                  text: `Follow ${channel.name} on ChatBoat`,
                  url: shareUrl,
                }).then((status) => {
                  if (status === 'copied') {
                    showToast('Channel link copied!', 'success');
                  } else if (status === 'failed') {
                    showToast(`Channel link: ${shareUrl}`, 'info');
                  }
                });
              }}
              title="Share channel"
              className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setInfoOpen((v) => !v)}
              title="Channel info"
              className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Info className="w-4 h-4" />
            </button>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              title="More options"
              className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-12 w-52 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 z-30 text-sm">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    setInfoOpen(true);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Info className="w-4 h-4" />
                  <span>Channel Info</span>
                </button>
                {canPublish && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setInfoOpen(true);
                      setEditMode(true);
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Edit Channel</span>
                  </button>
                )}
                {!isOwner && channel.isSubscribed && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setLeaveConfirm(true);
                    }}
                    className="w-full px-4 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Leave Channel</span>
                  </button>
                )}
                {isOwner && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setDeleteConfirm(true);
                    }}
                    className="w-full px-4 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Channel</span>
                  </button>
                )}
                {!isOwner && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                    className="w-full px-4 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
                  >
                    <Flag className="w-4 h-4" />
                    <span>Report Channel</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
        )}

        {pinnedPost && (
          <div className="px-4 py-2 bg-sky-50 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span className="truncate">
                <strong>Pinned Post:</strong> {pinnedPost.text || 'Photo broadcast'}
              </span>
            </div>
            {canPublish && (
              <button
                onClick={() =>
                  void apiFetch(`/api/channels/${channel.channelId}/pin`, {
                    method: 'POST',
                    body: JSON.stringify({ postId: null }),
                  }).then(() => setChannel({ ...channel, pinnedPostId: null }))
                }
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Channel Posts Stream */}
        <div
          ref={feedRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            wasNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 140;
          }}
          className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4 py-6 space-y-4"
        >
          <div className="max-w-2xl mx-auto space-y-4">
            {posts.length === 0 ? (
              <div className="py-16 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-sm font-medium text-slate-900 dark:text-white">No broadcasts yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  {canPublish
                    ? 'Publish your first announcement below.'
                    : 'Subscribe to receive updates when channel admins post.'}
                </p>
              </div>
            ) : (
              posts.map((post) => {
                const isSelected = selectedPostIds.includes(post.postId);
                return (
                <article
                  key={post.postId}
                  {...getItemProps(post.postId, true)}
                  className={`rounded-2xl bg-white dark:bg-slate-900 border p-5 shadow-2xs space-y-3 select-none transition-colors ${
                    isSelected
                      ? 'border-sky-500 ring-2 ring-sky-500 bg-sky-50/40 dark:bg-sky-950/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {isSelectionMode && (
                        <span
                          className={`w-5 h-5 rounded-full border shrink-0 flex items-center justify-center ${
                            isSelected
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                      )}
                      <Avatar src={channel.photoURL} name={channel.name} size="xs" />
                      <EntityName
                        name={channel.name}
                        isOfficial={channel.isOfficial}
                        isVerified={channel.isVerified}
                        badgeSize={14}
                        nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                      />
                    </div>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {post.editedAt ? 'edited · ' : ''}
                      {formatMessageTime(post.createdAt)}
                    </span>
                  </div>

                  {post.type === 'image' && post.imageURL && (
                    <ResolvedImage
                      src={post.imageURL}
                      alt={post.text || channel.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onClick={() => setLightboxSrc(post.imageURL)}
                      className="rounded-xl max-h-96 w-full object-cover cursor-pointer"
                    />
                  )}

                  {post.text && (
                    <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                      <MentionText text={post.text} />
                    </p>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {['👍', '❤️', '🔥'].map((em) => {
                        const count = post.reactions[em]?.length || 0;
                        const active = user ? post.reactions[em]?.includes(user.uid) : false;
                        return (
                          <button
                            key={em}
                            onClick={() =>
                              user &&
                              void apiFetch(`/api/channels/${channel.channelId}/posts/${post.postId}/react`, {
                                method: 'POST',
                                body: JSON.stringify({ emoji: em }),
                              })
                            }
                            className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                              active
                                ? 'bg-sky-50 dark:bg-sky-950 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {em} {count > 0 ? count : ''}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        title={`${post.views || 0} views`}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 tabular-nums"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{formatViewCount(post.views)}</span>
                      </span>

                      {canPublish && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() =>
                              void apiFetch(`/api/channels/${channel.channelId}/pin`, {
                                method: 'POST',
                                body: JSON.stringify({ postId: post.postId }),
                              }).then(() => {
                                setChannel({ ...channel, pinnedPostId: post.postId });
                                showToast('Post pinned.', 'success');
                              })
                            }
                            title="Pin post"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pin className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingPost(post);
                              setPostText(post.text);
                            }}
                            title="Edit post"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() =>
                              void apiFetch(`/api/channels/${channel.channelId}/posts/${post.postId}`, {
                                method: 'DELETE',
                              }).then(() => {
                                setPosts((prev) => prev.filter((p) => p.postId !== post.postId));
                                outletCtx?.refreshSidebar?.();
                              })
                            }
                            title="Delete post"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
                );
              })
            )}
          </div>
        </div>

        {/* Channel Publisher Bar (Owner & Admins ONLY) */}
        {canPublish ? (
          <div className="shrink-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
            {(stagedImage || uploadPct !== null) && (
              <div className="px-4 py-2.5 text-xs flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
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
            {editingPost && (
              <div className="px-4 py-1.5 text-xs flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                <span>Editing channel post</span>
                <button
                  onClick={() => {
                    setEditingPost(null);
                    setPostText('');
                  }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            <form onSubmit={publishPost} className="p-3 flex items-end gap-2">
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
                ref={postInputRef}
                rows={1}
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                placeholder={
                  editingPost
                    ? 'Edit post text...'
                    : stagedImage
                      ? 'Add a caption (optional)...'
                      : 'Broadcast an update to subscribers...'
                }
                className="flex-1 min-h-[42px] max-h-36 resize-none px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40 overflow-y-auto leading-snug"
              />
              <button
                type="submit"
                disabled={(!postText.trim() && !stagedImage) || publishing}
                className="min-w-[42px] min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        ) : (
          <div className="shrink-0 px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
            Broadcast channel · Only owners and authorized administrators can publish posts.
          </div>
        )}
      </div>

      {/* Right Channel Info Drawer (works on mobile & desktop) */}
      {infoOpen && (
        <>
          <div
            onClick={() => setInfoOpen(false)}
            className="fixed inset-0 z-30 bg-slate-950/40 md:hidden"
          />
          <aside className="fixed inset-y-0 right-0 z-40 w-80 max-w-full flex flex-col shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 p-5 overflow-y-auto space-y-5 shadow-2xl md:static md:z-auto md:shadow-none">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Channel Info</h3>
              <button onClick={() => setInfoOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="text-center space-y-3">
              <div className="relative inline-flex">
                <Avatar src={channel.photoURL} name={channel.name} size="xl" />
                {canPublish && (
                  <label
                    title="Upload channel picture"
                    className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center cursor-pointer shadow-md"
                  >
                    {channelPhotoPct !== null ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      disabled={channelPhotoPct !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleChannelPhotoUpload(f);
                      }}
                    />
                  </label>
                )}
              </div>
              {channelPhotoPct !== null && (
                <p className="text-xs text-sky-600 font-medium">Uploading picture ({channelPhotoPct}%)...</p>
              )}
              <div>
                <EntityName
                  name={channel.name}
                  isOfficial={channel.isOfficial}
                  isVerified={channel.isVerified}
                  badgeSize={16}
                  className="justify-center"
                  nameClassName="text-base font-bold"
                />
                <p className="text-xs font-mono text-sky-600 mt-0.5">@{channel.username}</p>
              </div>
              {channel.description && <p className="text-xs text-slate-600 dark:text-slate-400">{channel.description}</p>}
            </div>

            {canPublish && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <button
                  onClick={() => setEditMode((v) => !v)}
                  className="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium"
                >
                  {editMode ? 'Cancel Edit' : 'Edit Channel Info'}
                </button>
                {editMode && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setSavingEdit(true);
                      try {
                        const res = await apiFetch<{ channel: Channel }>(`/api/channels/${channel.channelId}`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            name: editName.trim(),
                            username: editUsername.trim().replace(/^@/, ''),
                            description: editDesc,
                            photoURL: editPhotoURL,
                          }),
                        });
                        setChannel(res.channel);
                        setEditName(res.channel.name);
                        setEditUsername(res.channel.username);
                        setEditDesc(res.channel.description);
                        setEditPhotoURL(res.channel.photoURL);
                        setEditMode(false);
                        outletCtx?.refreshSidebar?.();
                        showToast('Channel updated.', 'success');
                        if (username && res.channel.username !== username) {
                          navigate(`/c/${res.channel.username}`, { replace: true });
                        }
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Failed to update channel', 'error');
                      } finally {
                        setSavingEdit(false);
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1.5">Channel Picture</label>
                      <div className="flex items-center gap-3">
                        <Avatar src={editPhotoURL} name={editName || channel.name} size="md" />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer">
                            {channelPhotoPct !== null ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {channelPhotoPct !== null
                                ? `Uploading ${channelPhotoPct}%`
                                : editPhotoURL
                                  ? 'Change Picture'
                                  : 'Upload Picture'}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              className="hidden"
                              disabled={channelPhotoPct !== null}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (f) void handleChannelPhotoUpload(f);
                              }}
                            />
                          </label>
                          {editPhotoURL && (
                            <button
                              type="button"
                              onClick={() => setEditPhotoURL('')}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Channel Name</label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Channel Username</label>
                      <input
                        type="text"
                        required
                        value={editUsername}
                        onChange={(e) => setEditUsername(e.target.value)}
                        placeholder="username"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Description</label>
                      <textarea
                        rows={3}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingEdit || channelPhotoPct !== null}
                      className="w-full py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50"
                    >
                      {savingEdit ? 'Saving...' : 'Save Changes'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {isOwner && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <h4 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" /> Channel Administrators
                </h4>
                <form onSubmit={handleAddAdmin} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newAdminUsername}
                    onChange={(e) => setNewAdminUsername(e.target.value)}
                    placeholder="@username"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button type="submit" className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-medium">
                    Add
                  </button>
                </form>
                <div className="space-y-2">
                  {admins.map((adm) => (
                    <div key={adm.uid} className="flex items-center justify-between text-xs">
                      <span>
                        {adm.displayName} <span className="font-mono text-slate-400">@{adm.username}</span>
                      </span>
                      {!adm.isChannelOwner && (
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/channels/${channel.channelId}/admins/${adm.uid}`, {
                              method: 'DELETE',
                            });
                            void loadChannel();
                          }}
                          className="text-red-500"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              {!isOwner && channel.isSubscribed && (
                <button
                  onClick={() => setLeaveConfirm(true)}
                  className="w-full py-2 rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <LogOut className="w-3.5 h-3.5" /> Leave Channel
                </button>
              )}
              {isOwner && (
                <button
                  onClick={() => setDeleteConfirm(true)}
                  className="w-full py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Channel
                </button>
              )}
              {!isOwner && (
                <button
                  onClick={() => setReportOpen(true)}
                  className="w-full py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-red-600 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-3.5 h-3.5" /> Report Channel
                </button>
              )}
            </div>
          </aside>
        </>
      )}

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
      <ReportModal
        open={reportOpen}
        targetType="channel"
        targetId={channel.channelId}
        targetName={channel.name}
        onClose={() => setReportOpen(false)}
      />
      <ConfirmDialog
        open={leaveConfirm}
        title="Leave Channel"
        message={`Unsubscribe from ${channel.name} and remove it from your chats?`}
        confirmLabel="Leave Channel"
        destructive
        onConfirm={async () => {
          try {
            await apiFetch(`/api/channels/${channel.channelId}/subscribe`, { method: 'DELETE' });
            outletCtx?.refreshSidebar?.();
            showToast(`Left ${channel.name}.`, 'info');
            navigate('/app');
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to leave channel', 'error');
            setLeaveConfirm(false);
          }
        }}
        onCancel={() => setLeaveConfirm(false)}
      />
      <ConfirmDialog
        open={deleteConfirm}
        title="Delete Channel"
        message={`Permanently delete ${channel.name} and all its posts? This cannot be undone.`}
        confirmLabel="Delete Channel"
        destructive
        loading={deletingChannel}
        onConfirm={async () => {
          setDeletingChannel(true);
          try {
            await apiFetch(`/api/channels/${channel.channelId}`, { method: 'DELETE' });
            outletCtx?.refreshSidebar?.();
            showToast('Channel deleted.', 'success');
            navigate('/app');
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to delete channel', 'error');
            setDeletingChannel(false);
            setDeleteConfirm(false);
          }
        }}
        onCancel={() => !deletingChannel && setDeleteConfirm(false)}
      />
    </div>
  );
}

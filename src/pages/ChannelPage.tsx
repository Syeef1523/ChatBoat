import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  Ban,
  Bell,
  BellOff,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  Flag,
  Forward,
  Info,
  Loader2,
  LogOut,
  MessageCircle,
  Pin,
  Reply,
  Send,
  Share2,
  Shield,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiFetch, formatMessageTime, uploadImageWithProgress } from '../lib/api';
import { formatTelegramDateLabel, isSameCalendarDay } from '../lib/chatUi';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useLongPressSelection } from '../lib/useLongPress';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Channel, ChannelComment, ChannelPost, UserPublic } from '../types/chatboat';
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

function formatViewCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(count || 0);
}

const CHANNEL_QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '🔥', '🙏'];

interface AdminEntry extends UserPublic {
  isChannelOwner: boolean;
}

interface SubscriberEntry extends UserPublic {
  isChannelOwner?: boolean;
  isChannelAdmin?: boolean;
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
  const [subscribers, setSubscribers] = useState<SubscriberEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [infoOpen, setInfoOpen] = useState(false);

  const [postText, setPostText] = useState('');
  const [editingPost, setEditingPost] = useState<ChannelPost | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [uploadProgress, setUploadProgress] = useState<MultiUploadProgress | null>(null);
  const [uploadErr, setUploadErr] = useState('');
  const [newAdminUsername, setNewAdminUsername] = useState('');

  const [activePostMenu, setActivePostMenu] = useState<{
    postId: string;
    anchorRect: OverlayMenuAnchorRect;
  } | null>(null);
  const [forwardPost, setForwardPost] = useState<ChannelPost | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [sendingCamera, setSendingCamera] = useState(false);

  const [activeCommentsPostId, setActiveCommentsPostId] = useState<string | null>(null);
  const [comments, setComments] = useState<ChannelComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentReplyTo, setCommentReplyTo] = useState<ChannelComment | null>(null);
  const [sendingComment, setSendingComment] = useState(false);
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);

  const [editMode, setEditMode] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPhotoURL, setEditPhotoURL] = useState('');
  const [channelPhotoPct, setChannelPhotoPct] = useState<number | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingChannel, setDeletingChannel] = useState(false);
  const [selectedPostIds, setSelectedPostIds] = useState<string[]>([]);
  const [deletingPosts, setDeletingPosts] = useState(false);
  const [bannedModal, setBannedModal] = useState<{ entityId: string; entityName?: string } | null>(null);

  const reportedViewsRef = useRef<Set<string>>(new Set());
  const postInputRef = useRef<HTMLTextAreaElement>(null);
  const commentInputRef = useRef<HTMLInputElement>(null);
  const commentsFeedRef = useRef<HTMLDivElement>(null);
  const commentHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stagedPhotosRef = useRef<StagedPhoto[]>([]);
  stagedPhotosRef.current = stagedPhotos;

  useEffect(() => {
    const el = postInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [postText]);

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
      setEditingPost(null);
      setTimeout(() => postInputRef.current?.focus(), 0);
    },
    [showToast]
  );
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
    setBannedModal(null);
    try {
      const chRes = username
        ? await apiFetch<{ channel: Channel }>(`/api/channels/by-username/${username}`)
        : await apiFetch<{ channel: Channel }>(`/api/channels/${channelId}`);
      if (chRes.channel.isBanned && chRes.channel.ownerId !== user?.uid) {
        setChannel(null);
        setPosts([]);
        setBannedModal({ entityId: chRes.channel.channelId, entityName: chRes.channel.name });
        return;
      }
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

        const canSeeSubscribers =
          chRes.channel.ownerId === user.uid || chRes.channel.myRole === 'admin' || user.isOwner;
        if (canSeeSubscribers) {
          try {
            const subRes = await apiFetch<{ subscribers: SubscriberEntry[] }>(
              `/api/channels/${chRes.channel.channelId}/subscribers`
            );
            setSubscribers(subRes.subscribers);
          } catch {
            setSubscribers([]);
          }
        } else {
          setSubscribers([]);
        }
      } else {
        setAdmins([]);
        setSubscribers([]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ENTITY_BANNED') {
        setChannel(null);
        setPosts([]);
        setBannedModal({
          entityId: String(err.details?.entityId || channelId || ''),
          entityName: typeof err.details?.entityName === 'string' ? err.details.entityName : undefined,
        });
        return;
      }
      showToast(err instanceof Error ? err.message : 'Channel unavailable', 'error');
    } finally {
      setLoading(false);
    }
  }, [channelId, username, user, showToast]);

  useEffect(() => {
    reportedViewsRef.current.clear();
    setSelectedPostIds([]);
    setActivePostMenu(null);
    setActiveCommentsPostId(null);
    setComments([]);
    setCommentReplyTo(null);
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
    if (!channel || channel.isBanned || posts.length === 0) return;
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
        isOfficial?: boolean;
        isVerified?: boolean;
        isBanned?: boolean;
        updatedAt?: number;
      };
      if (data.channelId !== channel.channelId) return;
      if (data.isBanned === true) {
        setEditingPost(null);
        setSelectedPostIds([]);
        setActivePostMenu(null);
        setEditMode(false);
        setCommentReplyTo(null);
        setForwardPost(null);
        if (channel.ownerId !== user?.uid) {
          setChannel(null);
          setPosts([]);
          setActiveCommentsPostId(null);
          setBannedModal({
            entityId: channel.channelId,
            entityName: data.name ?? channel.name,
          });
          outletCtx?.refreshSidebar?.();
          return;
        }
      }
      setChannel((prev) =>
        prev
          ? {
              ...prev,
              ...(data.name !== undefined ? { name: data.name } : {}),
              ...(data.username !== undefined ? { username: data.username } : {}),
              ...(data.description !== undefined ? { description: data.description } : {}),
              ...(data.photoURL !== undefined ? { photoURL: data.photoURL } : {}),
              ...(data.isOfficial !== undefined ? { isOfficial: data.isOfficial } : {}),
              ...(data.isVerified !== undefined ? { isVerified: data.isVerified } : {}),
              ...(data.isBanned !== undefined ? { isBanned: data.isBanned } : {}),
              ...(data.updatedAt !== undefined ? { updatedAt: data.updatedAt } : {}),
            }
          : prev
      );
      if (data.photoURL !== undefined) setEditPhotoURL(data.photoURL);
      outletCtx?.refreshSidebar?.();
    });
    const unsub7 = subscribeWs('channel:comment', (payload) => {
      const data = payload as {
        channelId: string;
        postId: string;
        comment: ChannelComment;
        commentsCount?: number;
      };
      if (data.channelId !== channel.channelId) return;
      if (typeof data.commentsCount === 'number') {
        setPosts((prev) =>
          prev.map((p) => (p.postId === data.postId ? { ...p, commentsCount: data.commentsCount } : p))
        );
      }
      if (data.postId === activeCommentsPostId) {
        setComments((prev) =>
          prev.some((c) => c.commentId === data.comment.commentId) ? prev : [...prev, data.comment]
        );
      }
    });
    const unsub8 = subscribeWs('channel:comment:delete', (payload) => {
      const data = payload as {
        channelId: string;
        postId: string;
        commentId: string;
        commentsCount?: number;
      };
      if (data.channelId !== channel.channelId) return;
      if (typeof data.commentsCount === 'number') {
        setPosts((prev) =>
          prev.map((p) => (p.postId === data.postId ? { ...p, commentsCount: data.commentsCount } : p))
        );
      }
      if (data.postId === activeCommentsPostId) {
        setComments((prev) => prev.filter((c) => c.commentId !== data.commentId));
      }
    });
    return () => {
      unsub1();
      unsub2();
      unsub3();
      unsub4();
      unsub5();
      unsub6();
      unsub7();
      unsub8();
    };
  }, [channel?.channelId, channel?.ownerId, channel?.name, user?.uid, activeCommentsPostId, subscribeWs, navigate, showToast, outletCtx]);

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
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ENTITY_BANNED') {
          setChannel(null);
          setPosts([]);
          setActiveCommentsPostId(null);
          setBannedModal({
            entityId: String(err.details?.entityId || chId),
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
    }, 6000);
    return () => clearInterval(timer);
  }, [wsConnected, channel?.channelId, outletCtx]);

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
    if (!postText.trim() && stagedPhotos.length === 0) return;

    setPublishing(true);
    try {
      if (editingPost && stagedPhotos.length === 0) {
        const res = await apiFetch<{ post: ChannelPost }>(
          `/api/channels/${channel.channelId}/posts/${editingPost.postId}`,
          { method: 'PATCH', body: JSON.stringify({ text: postText.trim() }) }
        );
        setPosts((prev) => prev.map((p) => (p.postId === res.post.postId ? res.post : p)));
        setEditingPost(null);
        setPostText('');
        outletCtx?.refreshSidebar?.();
      } else if (stagedPhotos.length > 0) {
        setUploadErr('');
        setUploadProgress({ current: 1, total: stagedPhotos.length, percent: 0 });
        const uploadedUrls = await uploadMultipleImagesWithProgress(stagedPhotos, 'channel_post', setUploadProgress);
        const res = await apiFetch<{ post: ChannelPost }>(`/api/channels/${channel.channelId}/posts`, {
          method: 'POST',
          body: JSON.stringify({
            type: 'image',
            imageURL: uploadedUrls[0],
            imageURLs: uploadedUrls,
            text: postText.trim(),
          }),
        });
        setPosts((prev) => (prev.some((p) => p.postId === res.post.postId) ? prev : [...prev, res.post]));
        setPostText('');
        clearStagedPhotos();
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
      const msg = err instanceof Error ? err.message : 'Failed to publish post';
      setUploadErr(msg);
      showToast(msg, 'error');
    } finally {
      setUploadProgress(null);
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

  const sendCameraPost = useCallback(
    async (file: File) => {
      if (!channel) return;
      setSendingCamera(true);
      try {
        const up = await uploadImageWithProgress(file, 'channel_post');
        const res = await apiFetch<{ post: ChannelPost }>(`/api/channels/${channel.channelId}/posts`, {
          method: 'POST',
          body: JSON.stringify({
            type: 'image',
            imageURL: up.url,
            imageURLs: [up.url],
            text: postText.trim(),
          }),
        });
        setPosts((prev) => (prev.some((p) => p.postId === res.post.postId) ? prev : [...prev, res.post]));
        setPostText('');
        outletCtx?.refreshSidebar?.();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to publish camera photo', 'error');
        throw err;
      } finally {
        setSendingCamera(false);
      }
    },
    [channel, postText, outletCtx, showToast]
  );

  const openCommentsForPost = useCallback(
    async (targetPostId: string) => {
      if (!channel) return;
      setActiveCommentsPostId(targetPostId);
      setCommentReplyTo(null);
      setCommentText('');
      setLoadingComments(true);
      try {
        const res = await apiFetch<{ comments: ChannelComment[] }>(
          `/api/channels/${channel.channelId}/posts/${targetPostId}/comments`
        );
        setComments(res.comments);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not load comments', 'error');
      } finally {
        setLoadingComments(false);
      }
    },
    [channel, showToast]
  );

  useEffect(() => {
    if (!activeCommentsPostId || !channel?.channelId || wsConnected) return;
    const chId = channel.channelId;
    const pId = activeCommentsPostId;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void apiFetch<{ comments: ChannelComment[] }>(`/api/channels/${chId}/posts/${pId}/comments`)
        .then((res) => setComments(res.comments))
        .catch(() => {});
    }, 3500);
    return () => clearInterval(timer);
  }, [activeCommentsPostId, channel?.channelId, wsConnected]);

  useEffect(() => {
    return () => {
      if (commentHighlightTimerRef.current) clearTimeout(commentHighlightTimerRef.current);
    };
  }, []);

  const scrollToComment = useCallback(
    (targetCommentId: string) => {
      if (!targetCommentId) return;
      const el = commentsFeedRef.current?.querySelector(`[data-comment-id="${targetCommentId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedCommentId(targetCommentId);
        if (commentHighlightTimerRef.current) clearTimeout(commentHighlightTimerRef.current);
        commentHighlightTimerRef.current = setTimeout(() => setHighlightedCommentId(null), 1600);
      } else {
        showToast('Original comment was deleted or unavailable.', 'info');
      }
    },
    [showToast]
  );

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel || !activeCommentsPostId || !commentText.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const res = await apiFetch<{ comment: ChannelComment; post: ChannelPost }>(
        `/api/channels/${channel.channelId}/posts/${activeCommentsPostId}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({
            text: commentText.trim(),
            replyToId: commentReplyTo?.commentId || null,
          }),
        }
      );
      setComments((prev) =>
        prev.some((c) => c.commentId === res.comment.commentId) ? prev : [...prev, res.comment]
      );
      setPosts((prev) => prev.map((p) => (p.postId === res.post.postId ? res.post : p)));
      setCommentText('');
      setCommentReplyTo(null);
      setTimeout(() => {
        if (commentsFeedRef.current) {
          commentsFeedRef.current.scrollTo({ top: commentsFeedRef.current.scrollHeight, behavior: 'smooth' });
        }
      }, 30);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to post comment', 'error');
    } finally {
      setSendingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!channel || !activeCommentsPostId) return;
    try {
      const res = await apiFetch<{ ok: boolean; commentsCount?: number }>(
        `/api/channels/${channel.channelId}/posts/${activeCommentsPostId}/comments/${commentId}`,
        { method: 'DELETE' }
      );
      setComments((prev) => prev.filter((c) => c.commentId !== commentId));
      if (typeof res.commentsCount === 'number') {
        setPosts((prev) =>
          prev.map((p) => (p.postId === activeCommentsPostId ? { ...p, commentsCount: res.commentsCount } : p))
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete comment', 'error');
    }
  };

  const isBannedEntity = Boolean(channel?.isBanned);
  const isOwner = Boolean(channel && (channel.ownerId === user?.uid || channel.myRole === 'owner'));
  const canPublish = !isBannedEntity && (channel?.myRole === 'owner' || channel?.myRole === 'admin');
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

  if (bannedModal) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
        <BannedEntityModal
          open={true}
          entityType="channel"
          entityId={bannedModal.entityId || channelId || ''}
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

  if (!channel) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <h2 className="text-lg font-bold">Channel not found</h2>
        <button onClick={() => navigate('/app?search=1')} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm">
          Search Channels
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
          <header className="shrink-0 h-14 px-3 sm:px-4 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2 z-20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedPostIds([])}
                aria-label="Cancel selection"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#007AFF] dark:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="text-[15px] font-semibold text-slate-900 dark:text-white tabular-nums">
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
                  className="px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.1] text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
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
                  className="px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-black/[0.08] dark:border-white/[0.1] text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF] hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              )}
              {canPublish && (
                <button
                  type="button"
                  disabled={deletingPosts}
                  onClick={() => void handleDeleteSelectedPosts()}
                  className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletingPosts ? 'Deleting...' : 'Delete'}</span>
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
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              title="Channel info"
              aria-label="Channel info"
              className="hidden lg:flex w-9 h-9 rounded-full items-center justify-center text-[#007AFF] dark:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
            >
              <Info className="w-[18px] h-[18px]" />
            </button>
          </div>

          <div className="min-w-0 max-w-[64vw] sm:max-w-md flex justify-center">
            <Link
              to={`/channels/${channel.channelId}/info`}
              className="min-w-0 max-w-full flex flex-col items-center text-center px-2 py-0.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
            >
              <EntityName
                name={channel.name}
                isOfficial={channel.isOfficial}
                isVerified={channel.isVerified}
                isBanned={Boolean(channel.isBanned)}
                badgeSize={14}
                className="justify-center"
                nameClassName="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate max-w-full leading-tight">
                {channel.subscriberCount} subscribers
              </p>
            </Link>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              title="Channel info"
              aria-label="Channel info"
              className="rounded-full hover:opacity-90 active:scale-95 transition-all shrink-0"
            >
              <Avatar src={channel.photoURL} name={channel.name} size="sm" />
            </button>
          </div>
        </header>
        )}

        {pinnedPost && (
          <div className="px-4 py-2 bg-sky-50 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span className="truncate">
                <strong>Pinned Post:</strong> {getPhotoSummaryText(pinnedPost, 'Photo broadcast')}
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
          <div className="space-y-4">
            {posts.length === 0 ? (
              <div className="max-w-2xl mx-auto py-16 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-sm font-medium text-slate-900 dark:text-white">No broadcasts yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  {canPublish
                    ? 'Publish your first announcement below.'
                    : 'Subscribe to receive updates when channel admins post.'}
                </p>
              </div>
            ) : (
              posts.map((post, idx) => {
                const prevPost = idx > 0 ? posts[idx - 1] : null;
                const showDateDivider = !prevPost || !isSameCalendarDay(prevPost.createdAt, post.createdAt);
                const isSelected = selectedPostIds.includes(post.postId);
                const reactionEntries = Object.entries(post.reactions || {}).filter(([, uids]) => uids.length > 0);
                return (
                <React.Fragment key={post.postId}>
                  {showDateDivider && <TelegramDateDivider label={formatTelegramDateLabel(post.createdAt)} />}
                  <div
                    {...getItemProps(post.postId, !isBannedEntity)}
                    onClick={(e) => {
                      if (isSelectionMode) return;
                      const target = e.target as HTMLElement | null;
                      if (target?.closest('a, button, img[data-lightbox="true"], [data-lightbox="true"]')) return;
                      const cardEl = e.currentTarget.querySelector(`[data-post-card-id="${post.postId}"]`);
                      const rect = (cardEl instanceof HTMLElement ? cardEl : e.currentTarget).getBoundingClientRect();
                      setActivePostMenu((prev) =>
                        prev?.postId === post.postId
                          ? null
                          : {
                              postId: post.postId,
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
                    className={`w-full select-none ${!isSelectionMode ? 'cursor-pointer' : ''}`}
                  >
                  <article
                    data-post-card-id={post.postId}
                    className={`max-w-2xl mx-auto relative rounded-[18px] rounded-bl-[4px] bg-white dark:bg-slate-800 px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-2xs space-y-2 transition-colors ${
                      isSelected
                        ? 'ring-2 ring-sky-500 bg-sky-50/40 dark:bg-sky-950/20'
                        : ''
                    }`}
                  >
                    <svg
                      viewBox="0 0 11 20"
                      width="9"
                      height="16"
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 -left-[6px] scale-x-[-1] text-white dark:text-slate-800"
                    >
                      <path d="M0 0h3.5c0 9.5 2 15.5 7.5 19.5.3.2.1.5-.4.5H0V0z" fill="currentColor" />
                    </svg>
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
                          isBanned={Boolean(channel.isBanned)}
                          badgeSize={14}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                      </div>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {post.editedAt ? 'edited · ' : ''}
                        {formatMessageTime(post.createdAt)}
                      </span>
                    </div>

                    {post.type === 'image' && getMessagePhotoList(post).length > 0 && (
                      <MessagePhotoGrid
                        images={getMessagePhotoList(post)}
                        alt={post.text || channel.name}
                        singleClassName="rounded-xl max-h-96 w-full object-cover cursor-pointer"
                        onOpenPhoto={(images, index) => setLightboxState({ images, index })}
                      />
                    )}

                    {post.text && (
                      <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                        <MentionText text={post.text} />
                      </p>
                    )}

                    <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {reactionEntries.map(([em, uids]) => {
                          const active = user ? uids.includes(user.uid) : false;
                          return (
                            <button
                              key={em}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isBannedEntity) return;
                                if (!user) {
                                  navigate('/login');
                                  return;
                                }
                                void apiFetch<{ post: ChannelPost }>(`/api/channels/${channel.channelId}/posts/${post.postId}/react`, {
                                  method: 'POST',
                                  body: JSON.stringify({ emoji: em }),
                                }).then((res) => {
                                  if (res?.post) {
                                    setPosts((prev) => prev.map((p) => (p.postId === res.post.postId ? res.post : p)));
                                  }
                                });
                              }}
                              className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                                active
                                  ? 'bg-sky-100 dark:bg-sky-950 ring-1 ring-sky-400/60 text-sky-700 dark:text-sky-300'
                                  : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-800'
                              }`}
                            >
                              {em} <span className="tabular-nums">{uids.length}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-3 ml-auto">
                        <span
                          title={`${post.views || 0} views`}
                          className="inline-flex items-center gap-1 text-xs text-slate-400 tabular-nums"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{formatViewCount(post.views)}</span>
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        if (isSelectionMode) return;
                        e.stopPropagation();
                        void openCommentsForPost(post.postId);
                      }}
                      className="w-full pt-2 border-t border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 px-2 py-1.5 -mx-2 rounded-xl transition-colors cursor-pointer text-left"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="tabular-nums">
                          {post.commentsCount && post.commentsCount > 0
                            ? `${post.commentsCount} ${post.commentsCount === 1 ? 'Comment' : 'Comments'}`
                            : 'Leave a comment'}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 opacity-70 shrink-0" />
                    </button>
                  </article>
                  </div>
                </React.Fragment>
                );
              })
            )}
          </div>
        </div>

        {/* Channel Publisher Bar (Owner & Admins ONLY) */}
        {isBannedEntity ? (
          <div className="shrink-0 px-4 py-3 bg-red-50/95 dark:bg-red-950/60 backdrop-blur-xl border-t border-red-200 dark:border-red-900/60 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-300 min-w-0">
              <Ban className="w-4 h-4 shrink-0" />
              <span>This channel is banned for violating ChatBoat&apos;s Terms of Service.</span>
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={() => setDeleteConfirm(true)}
                className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Channel</span>
              </button>
            )}
          </div>
        ) : canPublish ? (
          <div className="shrink-0">
            <StagedPhotosBar
              photos={stagedPhotos}
              uploadProgress={uploadProgress}
              errorText={uploadErr}
              onAddFiles={(files) => stageImageFiles(files)}
              onRemovePhoto={removeStagedPhoto}
              onClearAll={clearStagedPhotos}
            />
            {editingPost && (
              <IosReplyEditBanner
                title="Edit Post"
                preview={editingPost.text || 'Photo broadcast'}
                onCancel={() => {
                  setEditingPost(null);
                  setPostText('');
                }}
              />
            )}
            <IosMessageComposer
              inputRef={postInputRef}
              value={postText}
              onChange={setPostText}
              onSubmit={publishPost}
              onAttachFiles={(files) => stageImageFiles(files)}
              onOpenCamera={() => setCameraOpen(true)}
              placeholder={
                editingPost
                  ? 'Edit post'
                  : stagedPhotos.length > 0
                    ? 'Add a caption...'
                    : 'Broadcast a post...'
              }
              disabled={publishing}
              canSend={Boolean(postText.trim() || stagedPhotos.length > 0)}
              isEditing={Boolean(editingPost)}
            />
          </div>
        ) : (
          <div className="shrink-0 px-4 py-2.5 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center">
            {!isOwner ? (
              <button
                type="button"
                onClick={() => {
                  if (channel.isSubscribed) {
                    setLeaveConfirm(true);
                  } else {
                    void toggleSubscribe();
                  }
                }}
                className={`px-6 py-2 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  channel.isSubscribed
                    ? 'text-slate-600 dark:text-slate-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                    : 'text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/10'
                }`}
              >
                {channel.isSubscribed ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                <span>{channel.isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
              </button>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400 py-1">
                Broadcast channel · Only owners and authorized administrators can publish posts.
              </span>
            )}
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
                  isBanned={Boolean(channel.isBanned)}
                  badgeSize={16}
                  className="justify-center"
                  nameClassName="text-base font-bold"
                />
                <p className="text-xs font-mono text-sky-600 mt-0.5">@{channel.username}</p>
                {channel.userId && (
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">ID: {channel.userId}</p>
                )}
              </div>
              {channel.description && <p className="text-xs text-slate-600 dark:text-slate-400">{channel.description}</p>}
              <div className="flex gap-2">
                <Link
                  to={`/channels/${channel.channelId}/info`}
                  onClick={() => setInfoOpen(false)}
                  className="flex-1 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-sky-100 dark:hover:bg-sky-950/60"
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Open Profile</span>
                </Link>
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
                  className="flex-1 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              </div>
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
                        minLength={
                          editUsername.trim().toLowerCase() !== channel.usernameLowercase
                            ? user?.isOwner
                              ? 4
                              : 6
                            : 4
                        }
                        maxLength={24}
                        value={editUsername}
                        onChange={(e) => setEditUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                        placeholder="username"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                      />
                      <p className="mt-1 text-[10px] text-slate-500">
                        {user?.isOwner ? 4 : 6}–24 chars (a-z, 0-9, _).
                      </p>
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

            {isOwner && !isBannedEntity && (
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

            {(canPublish || Boolean(user?.isOwner)) && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> Subscribers ({subscribers.length})
                  </h4>
                  <Link
                    to={`/channels/${channel.channelId}/info`}
                    onClick={() => setInfoOpen(false)}
                    className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    See all
                  </Link>
                </div>
                {subscribers.length === 0 ? (
                  <p className="text-xs text-slate-400">No subscribers yet.</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {subscribers.slice(0, 25).map((sub) => (
                      <Link
                        key={sub.uid}
                        to={`/u/${sub.username}`}
                        onClick={() => setInfoOpen(false)}
                        className="flex items-center gap-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg p-1 transition-colors"
                      >
                        <Avatar
                          src={sub.photoURL}
                          name={sub.displayName}
                          size="xs"
                          isOnline={sub.isOnline}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {sub.displayName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400 truncate">@{sub.username}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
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

      {(() => {
        const activePost = activePostMenu
          ? posts.find((item) => item.postId === activePostMenu.postId) || null
          : null;
        if (!activePostMenu || !activePost || isSelectionMode) return null;
        const menuActions: OverlayMenuAction[] = [
          {
            id: 'comments',
            label: 'Comments',
            icon: <MessageCircle className="w-3.5 h-3.5" />,
            onClick: () => void openCommentsForPost(activePost.postId),
          },
        ];
        if (activePost.text) {
          menuActions.push({
            id: 'copy',
            label: 'Copy text',
            icon: <Copy className="w-3.5 h-3.5" />,
            onClick: () => {
              void copyTextToClipboard(activePost.text).then((ok) => {
                showToast(ok ? 'Copied to clipboard' : 'Copy not supported in this browser', ok ? 'success' : 'error');
              });
            },
          });
        }
        if (user && !isBannedEntity) {
          menuActions.push({
            id: 'forward',
            label: 'Forward',
            icon: <Forward className="w-3.5 h-3.5" />,
            onClick: () => setForwardPost(activePost),
          });
        }
        if (canPublish) {
          menuActions.push(
            {
              id: 'pin',
              label: 'Pin post',
              icon: <Pin className="w-3.5 h-3.5" />,
              onClick: () => {
                void apiFetch(`/api/channels/${channel.channelId}/pin`, {
                  method: 'POST',
                  body: JSON.stringify({ postId: activePost.postId }),
                }).then(() => {
                  setChannel({ ...channel, pinnedPostId: activePost.postId });
                  showToast('Post pinned.', 'success');
                });
              },
            },
            {
              id: 'edit',
              label: 'Edit post',
              icon: <Edit3 className="w-3.5 h-3.5" />,
              onClick: () => {
                setEditingPost(activePost);
                setPostText(activePost.text);
                setTimeout(() => postInputRef.current?.focus(), 0);
              },
            },
            {
              id: 'delete',
              label: 'Delete post',
              icon: <Trash2 className="w-3.5 h-3.5" />,
              destructive: true,
              onClick: () => {
                void apiFetch(`/api/channels/${channel.channelId}/posts/${activePost.postId}`, {
                  method: 'DELETE',
                }).then(() => {
                  setPosts((prev) => prev.filter((p) => p.postId !== activePost.postId));
                  outletCtx?.refreshSidebar?.();
                });
              },
            }
          );
        }
        const selectedEmoji = user
          ? Object.entries(activePost.reactions || {}).find(([, uids]) => uids.includes(user.uid))?.[0] || null
          : null;

        return (
          <MessageOverlayMenu
            open={true}
            anchorRect={activePostMenu.anchorRect}
            align="left"
            emojis={user && !isBannedEntity ? CHANNEL_QUICK_EMOJIS : undefined}
            selectedEmoji={selectedEmoji}
            onSelectEmoji={(em) => {
              if (!user) return;
              void apiFetch<{ post: ChannelPost }>(`/api/channels/${channel.channelId}/posts/${activePost.postId}/react`, {
                method: 'POST',
                body: JSON.stringify({ emoji: em }),
              }).then((res) => {
                if (res?.post) {
                  setPosts((prev) => prev.map((p) => (p.postId === res.post.postId ? res.post : p)));
                }
              });
            }}
            actions={menuActions}
            onClose={() => setActivePostMenu(null)}
          />
        );
      })()}

      {activeCommentsPostId && (() => {
        const targetPost = posts.find((p) => p.postId === activeCommentsPostId) || null;
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
            onClick={() => {
              setActiveCommentsPostId(null);
              setCommentReplyTo(null);
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Post comments"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg h-[82vh] sm:h-[75vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-black/[0.08] dark:border-white/[0.1] shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span>Comments ({comments.length})</span>
                  </h3>
                  {targetPost && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {getPhotoSummaryText(targetPost, 'Photo broadcast')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCommentsPostId(null);
                    setCommentReplyTo(null);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                ref={commentsFeedRef}
                className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/60"
              >
                {loadingComments ? (
                  <div className="py-12 flex items-center justify-center text-xs text-slate-400 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading comments...</span>
                  </div>
                ) : comments.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    No comments yet. Be the first to comment on this post.
                  </div>
                ) : (
                  comments.map((cmt) => {
                    const isCmtHighlighted = highlightedCommentId === cmt.commentId;
                    const canDeleteCmt = Boolean(
                      !isBannedEntity && user && (cmt.authorId === user.uid || canPublish || user.isOwner)
                    );
                    return (
                      <SwipeToReplyRow
                        key={cmt.commentId}
                        disabled={!user || isBannedEntity}
                        onReply={() => {
                          setCommentReplyTo(cmt);
                          setTimeout(() => commentInputRef.current?.focus(), 0);
                        }}
                      >
                        <div className="flex items-end gap-2">
                          <Link
                            to={`/u/${cmt.author?.username || cmt.authorId}`}
                            className="shrink-0"
                          >
                            <Avatar
                              src={cmt.author?.photoURL}
                              name={cmt.author?.displayName || 'User'}
                              size="xs"
                              storyCount={cmt.author?.storyCount}
                              hasUnviewedStories={cmt.author?.hasUnviewedStories}
                            />
                          </Link>
                          <div
                            data-comment-id={cmt.commentId}
                            className={`relative flex-1 min-w-0 rounded-[18px] rounded-bl-[4px] bg-white dark:bg-slate-800 px-3 py-2 shadow-2xs transition-all duration-300 ${
                              isCmtHighlighted ? 'ring-2 ring-sky-400 scale-[1.01]' : ''
                            }`}
                          >
                            <svg
                              viewBox="0 0 11 20"
                              width="9"
                              height="16"
                              aria-hidden="true"
                              className="pointer-events-none absolute bottom-0 -left-[6px] scale-x-[-1] text-white dark:text-slate-800"
                            >
                              <path d="M0 0h3.5c0 9.5 2 15.5 7.5 19.5.3.2.1.5-.4.5H0V0z" fill="currentColor" />
                            </svg>
                            <div className="flex items-center justify-between gap-2">
                              <Link
                                to={`/u/${cmt.author?.username || cmt.authorId}`}
                                className="min-w-0 hover:underline"
                              >
                                <EntityName
                                  name={cmt.author?.displayName || 'User'}
                                  isOfficial={cmt.author?.isOfficial}
                                  isVerified={cmt.author?.isVerified}
                                  badgeSize={12}
                                  nameClassName="text-xs font-semibold text-sky-600 dark:text-sky-400"
                                />
                              </Link>
                              <div className="flex items-center gap-0.5 shrink-0">
                                {user && !isBannedEntity && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCommentReplyTo(cmt);
                                      setTimeout(() => commentInputRef.current?.focus(), 0);
                                    }}
                                    title="Reply to comment"
                                    className="p-1 rounded-full text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-700"
                                  >
                                    <Reply className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canDeleteCmt && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteComment(cmt.commentId)}
                                    title="Delete comment"
                                    className="p-1 rounded-full text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {cmt.replyTo && (
                              <button
                                type="button"
                                onClick={() => scrollToComment(cmt.replyTo!.commentId)}
                                className="w-full text-left mt-1 mb-1 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-700/70 dark:hover:bg-slate-700 border-l-2 border-sky-500 text-[11px] transition-colors"
                              >
                                <p className="font-semibold text-sky-700 dark:text-sky-300 truncate">
                                  {cmt.replyTo.authorName}
                                </p>
                                <p className="text-slate-600 dark:text-slate-300 truncate">
                                  {cmt.replyTo.text}
                                </p>
                              </button>
                            )}

                            <div className="flow-root mt-0.5 text-[13px] text-slate-800 dark:text-slate-100 leading-[1.35]">
                              <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                <MentionText text={cmt.text} />
                              </span>
                              <span className="float-right ml-2.5 mt-[4px] inline-flex items-center text-[10.5px] leading-none text-slate-400 tabular-nums select-none">
                                {formatMessageTime(cmt.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </SwipeToReplyRow>
                    );
                  })
                )}
              </div>

              <div className="shrink-0 bg-white dark:bg-slate-900 border-t border-black/[0.06] dark:border-white/[0.08]">
                {isBannedEntity ? (
                  <div className="p-3 text-center text-xs text-red-600 dark:text-red-400">
                    Comments are disabled because this channel is banned.
                  </div>
                ) : user ? (
                  <>
                    {commentReplyTo && (
                      <IosReplyEditBanner
                        title={`Reply to ${commentReplyTo.author?.displayName || 'User'}`}
                        preview={commentReplyTo.text}
                        onCancel={() => setCommentReplyTo(null)}
                      />
                    )}
                    <form onSubmit={handleSendComment} className="p-2.5 flex items-center gap-2">
                      <input
                        ref={commentInputRef}
                        type="text"
                        maxLength={2000}
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder={
                          commentReplyTo
                            ? `Reply to ${commentReplyTo.author?.displayName || 'User'}...`
                            : 'Write a comment...'
                        }
                        className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-slate-100 dark:bg-slate-800 border border-black/[0.06] dark:border-white/[0.08] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                      <button
                        type="submit"
                        disabled={sendingComment || !commentText.trim()}
                        aria-label="Send comment"
                        className="w-9 h-9 rounded-full bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center shrink-0 disabled:opacity-45 transition-colors"
                      >
                        {sendingComment ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="p-3 text-center text-xs text-slate-500 dark:text-slate-400">
                    <Link to="/login" className="text-sky-600 dark:text-sky-400 font-semibold hover:underline">
                      Sign in
                    </Link>{' '}
                    to write or reply to comments.
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <CameraCaptureModal
        open={cameraOpen}
        sending={sendingCamera}
        onClose={() => setCameraOpen(false)}
        onSendPhoto={sendCameraPost}
        onStagePhoto={(file) => stageImageFiles([file])}
      />

      <ForwardModal
        open={Boolean(forwardPost)}
        payload={
          forwardPost
            ? {
                type: forwardPost.type === 'image' ? 'image' : 'text',
                text: forwardPost.text,
                imageURL: forwardPost.imageURL,
                imageURLs: getMessagePhotoList(forwardPost),
                senderName: channel.name,
              }
            : null
        }
        onClose={() => setForwardPost(null)}
      />

      <ImageLightbox
        src={lightboxState?.images[0] || null}
        images={lightboxState?.images}
        initialIndex={lightboxState?.index}
        onClose={() => setLightboxState(null)}
      />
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

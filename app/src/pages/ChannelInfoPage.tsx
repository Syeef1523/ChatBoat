import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  AtSign,
  Bell,
  BellOff,
  Camera,
  Copy,
  Edit3,
  Flag,
  Hash,
  Info,
  Loader2,
  LogOut,
  Radio,
  Search,
  Share2,
  Shield,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, uploadImageWithProgress } from '../lib/api';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Channel, UserPublic } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialBadge, VerifiedBadge, OfficialVerificationNotice } from '../components/EntityBadges';
import { ConfirmDialog, ReportModal } from '../components/Modals';

interface AdminEntry extends UserPublic {
  isChannelOwner: boolean;
}

interface SubscriberEntry extends UserPublic {
  isChannelOwner?: boolean;
  isChannelAdmin?: boolean;
}

export function ChannelInfoPage() {
  const { channelId, username } = useParams<{ channelId?: string; username?: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, subscribeWs } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [channel, setChannel] = useState<Channel | null>(null);
  const [admins, setAdmins] = useState<AdminEntry[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberEntry[]>([]);
  const [subFilter, setSubFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(() => searchParams.get('edit') === '1');
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPhotoURL, setEditPhotoURL] = useState('');
  const [channelPhotoPct, setChannelPhotoPct] = useState<number | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [subscribing, setSubscribing] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingChannel, setDeletingChannel] = useState(false);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = username
        ? await apiFetch<{ channel: Channel }>(`/api/channels/by-username/${username}`)
        : await apiFetch<{ channel: Channel }>(`/api/channels/${channelId}`);
      setChannel(res.channel);
      setEditName(res.channel.name);
      setEditUsername(res.channel.username);
      setEditDesc(res.channel.description || '');
      setEditPhotoURL(res.channel.photoURL || '');

      if (user) {
        const admRes = await apiFetch<{ admins: AdminEntry[] }>(`/api/channels/${res.channel.channelId}/admins`);
        setAdmins(admRes.admins);

        const canSeeSubscribers =
          res.channel.ownerId === user.uid || res.channel.myRole === 'admin' || user.isOwner;
        if (canSeeSubscribers) {
          try {
            const subRes = await apiFetch<{ subscribers: SubscriberEntry[] }>(
              `/api/channels/${res.channel.channelId}/subscribers`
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
      setChannel(null);
      setError(err instanceof Error ? err.message : 'Channel unavailable');
    } finally {
      setLoading(false);
    }
  }, [channelId, username, user]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  useEffect(() => {
    if (!channel) return;
    const unsub1 = subscribeWs('channel:deleted', (payload) => {
      const data = payload as { channelId: string };
      if (data.channelId === channel.channelId) {
        outletCtx?.refreshSidebar?.();
        showToast('This channel was deleted.', 'info');
        navigate('/app');
      }
    });
    const unsub2 = subscribeWs('channel:updated', (payload) => {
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
      if (data.name !== undefined) setEditName(data.name);
      if (data.username !== undefined) setEditUsername(data.username);
      if (data.description !== undefined) setEditDesc(data.description);
      if (data.photoURL !== undefined) setEditPhotoURL(data.photoURL);
      outletCtx?.refreshSidebar?.();
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, [channel?.channelId, subscribeWs, navigate, showToast, outletCtx]);

  const toggleSubscribe = async () => {
    if (!channel) return;
    if (!user) {
      navigate('/login');
      return;
    }
    setSubscribing(true);
    try {
      const res = await apiFetch<{ channel: Channel }>(`/api/channels/${channel.channelId}/subscribe`, {
        method: channel.isSubscribed ? 'DELETE' : 'POST',
      });
      setChannel(res.channel);
      outletCtx?.refreshSidebar?.();
      showToast(res.channel.isSubscribed ? `Subscribed to ${channel.name}` : `Unsubscribed from ${channel.name}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Subscription action failed', 'error');
    } finally {
      setSubscribing(false);
    }
  };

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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel) return;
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
      setEditDesc(res.channel.description || '');
      setEditPhotoURL(res.channel.photoURL || '');
      setEditing(false);
      outletCtx?.refreshSidebar?.();
      showToast('Channel updated.', 'success');
      if (username && res.channel.username !== username) {
        navigate(`/c/${res.channel.username}/info`, { replace: true });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update channel', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleBadge = async (patch: { isOfficial?: boolean; isVerified?: boolean }) => {
    if (!channel) return;
    try {
      const res = await apiFetch<{ channel: Channel }>(`/api/channels/${channel.channelId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setChannel(res.channel);
      showToast('Channel badge updated successfully!', 'success');
      outletCtx?.refreshSidebar?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update badge', 'error');
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel || !newAdminUsername.trim()) return;
    setAddingAdmin(true);
    try {
      await apiFetch(`/api/channels/${channel.channelId}/admins`, {
        method: 'POST',
        body: JSON.stringify({ username: newAdminUsername.trim().replace(/^@/, '') }),
      });
      setNewAdminUsername('');
      showToast('Channel administrator added.', 'success');
      await loadInfo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add admin', 'error');
    } finally {
      setAddingAdmin(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 p-6 max-w-xl mx-auto w-full">
        <div className="h-64 rounded-3xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  if (error || !channel) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <Radio className="w-10 h-10 text-slate-400 mb-3" />
        <h2 className="text-lg font-bold">{error || 'Channel not found'}</h2>
        <p className="mt-1 text-sm text-slate-500">This channel does not exist or its username changed.</p>
        <button onClick={() => navigate(-1)} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm">
          Go Back
        </button>
      </div>
    );
  }

  const isOwner = channel.ownerId === user?.uid;
  const canPublish = isOwner || channel.myRole === 'admin';
  const shareUrl = buildShareUrl(`/c/${channel.username}`);
  const canReport = Boolean(!isOwner && user);

  const actionCount =
    1 + // Open Channel
    (!isOwner ? 1 : 0) + // Subscribe / Subscribed
    (canPublish ? 1 : 0) + // Edit
    (isOwner ? 1 : 0) + // Delete
    (canReport ? 1 : 0); // Report

  const actionGridCols =
    actionCount >= 5
      ? 'grid-cols-5'
      : actionCount === 4
        ? 'grid-cols-4'
        : actionCount === 3
          ? 'grid-cols-3'
          : actionCount === 2
            ? 'grid-cols-2'
            : 'grid-cols-1';

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-xl mx-auto space-y-5">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 min-h-[40px] text-sm font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          {/* Telegram-style Channel Header & Action Tiles */}
          <div className="bg-gradient-to-b from-sky-500/12 via-sky-500/4 to-transparent dark:from-sky-500/15 dark:via-sky-950/20 dark:to-transparent px-4 sm:px-7 pt-8 pb-6 text-center">
            <div className="relative inline-flex rounded-full ring-4 ring-white dark:ring-slate-900">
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
              <p className="mt-2 text-xs text-sky-600 font-medium">Uploading picture ({channelPhotoPct}%)...</p>
            )}

            <div className="mt-4 flex flex-col items-center gap-1">
              <EntityName
                name={channel.name}
                isOfficial={channel.isOfficial}
                isVerified={channel.isVerified}
                badgeSize={19}
                className="justify-center"
                nameClassName="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white"
              />
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                Public Channel · {channel.subscriberCount} subscribers
              </p>
            </div>

            {/* Telegram-style Compact Single-Row Action Grid */}
            <div className={`mt-5 grid ${actionGridCols} gap-1.5 sm:gap-2`}>
              <Link
                to={`/channels/${channel.channelId}`}
                className="min-h-[48px] px-1.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-semibold leading-tight transition-colors whitespace-nowrap"
              >
                <Radio className="w-4 h-4 shrink-0" />
                <span>Open</span>
              </Link>

              {!isOwner && (
                <button
                  type="button"
                  disabled={subscribing}
                  onClick={() => {
                    if (channel.isSubscribed) {
                      setLeaveConfirm(true);
                    } else {
                      void toggleSubscribe();
                    }
                  }}
                  className="min-h-[48px] px-1.5 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  {channel.isSubscribed ? (
                    <BellOff className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  ) : (
                    <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  )}
                  <span>{channel.isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
                </button>
              )}

              {canPublish && (
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="min-h-[48px] px-1.5 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  {editing ? (
                    <X className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  ) : (
                    <Edit3 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  )}
                  <span>{editing ? 'Cancel' : 'Edit'}</span>
                </button>
              )}

              {isOwner && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(true)}
                  className="min-h-[48px] px-1.5 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete</span>
                </button>
              )}

              {canReport && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="min-h-[48px] px-1.5 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  <Flag className="w-4 h-4 shrink-0" />
                  <span>Report</span>
                </button>
              )}
            </div>
          </div>

          {channel.isOfficial && (
            <div className="px-5 sm:px-7 pb-4">
              <OfficialVerificationNotice />
            </div>
          )}

          {(isOwner || user?.isOwner) && (
            <div className="px-5 sm:px-7 pt-3 pb-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleBadge({ isOfficial: !channel.isOfficial })}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors ${
                  channel.isOfficial
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <OfficialBadge size={14} />
                <span>{channel.isOfficial ? 'Official Badge: On' : '+ Official Badge'}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleBadge({ isVerified: !channel.isVerified })}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors ${
                  channel.isVerified
                    ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <VerifiedBadge size={14} />
                <span>{channel.isVerified ? 'Verified Badge: On' : '+ Verified Badge'}</span>
              </button>
            </div>
          )}

          {/* Telegram-style Info Rows */}
          <div className="border-t border-slate-100 dark:border-slate-800">
            <div className="px-5 sm:px-7 pt-3.5 pb-1">
              <h2 className="text-xs font-semibold text-sky-600 dark:text-sky-400">Info</h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(`@${channel.username}`).then((ok) => {
                    showToast(ok ? 'Username copied!' : `Username: @${channel.username}`, ok ? 'success' : 'info');
                  });
                }}
                className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
              >
                <AtSign className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-mono font-medium text-sky-600 dark:text-sky-400 truncate">
                    @{channel.username}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Username</p>
                </div>
                <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
              </button>

              {channel.userId && (
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(channel.userId || '').then((ok) => {
                      showToast(ok ? 'User ID copied!' : `User ID: ${channel.userId}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <Hash className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono font-medium tabular-nums text-slate-900 dark:text-white truncate">
                      {channel.userId}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">User ID</p>
                  </div>
                  <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
                </button>
              )}

              {channel.description && (
                <div className="min-h-[58px] px-5 sm:px-7 py-3.5 flex items-start gap-4">
                  <Info className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {channel.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Bio</p>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 sm:px-7 py-4 border-t border-slate-100 dark:border-slate-800">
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
                className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Share Channel</span>
              </button>
            </div>
          </div>

          {canPublish && editing && (
            <form onSubmit={handleSaveSettings} className="px-5 sm:px-7 py-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Edit Channel Information</h3>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1.5">Channel Picture</label>
                <div className="flex items-center gap-3">
                  <Avatar src={editPhotoURL} name={editName || channel.name} size="md" />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer">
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
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Channel Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Channel Username</label>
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {user?.isOwner ? 4 : 6}–24 characters (letters, numbers, underscores).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Description / Bio</label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingEdit || channelPhotoPct !== null}
                className="w-full sm:w-auto sm:min-w-[180px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          )}
        </div>

        {/* Channel Administrators Panel (Owner & Members) */}
        {user && (isOwner || admins.length > 0) && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-600" />
              <span>Channel Administrators ({admins.length})</span>
            </h3>

            {isOwner && (
              <form onSubmit={handleAddAdmin} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={newAdminUsername}
                  onChange={(e) => setNewAdminUsername(e.target.value)}
                  placeholder="Add admin by @username..."
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  disabled={addingAdmin}
                  className="w-full sm:w-auto sm:min-w-[120px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium whitespace-nowrap text-center disabled:opacity-50"
                >
                  {addingAdmin ? 'Adding...' : 'Add Admin'}
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {admins.map((adm) => (
                <div key={adm.uid} className="py-2.5 flex items-center justify-between gap-3">
                  <Link to={`/u/${adm.username}`} className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={adm.photoURL}
                      name={adm.displayName}
                      size="sm"
                      isOnline={adm.isOnline}
                      storyCount={adm.storyCount}
                      hasUnviewedStories={adm.hasUnviewedStories}
                    />
                    <div className="min-w-0">
                      <EntityName
                        name={adm.displayName}
                        isOfficial={adm.isOfficial}
                        isVerified={adm.isVerified}
                        badgeSize={14}
                        nameClassName="text-sm font-medium text-slate-900 dark:text-white"
                      />
                      <p className="text-xs text-slate-500 font-mono truncate">
                        @{adm.username} · {adm.isChannelOwner ? 'owner' : 'admin'}
                      </p>
                    </div>
                  </Link>
                  {isOwner && !adm.isChannelOwner && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/channels/${channel.channelId}/admins/${adm.uid}`, {
                          method: 'DELETE',
                        });
                        showToast('Administrator removed.', 'info');
                        void loadInfo();
                      }}
                      title="Remove admin"
                      className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Channel Subscribers List (Owner & Admins ONLY) */}
        {user && (canPublish || user.isOwner) && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-600" />
                <span>Subscribers ({subscribers.length})</span>
              </h3>
            </div>

            {subscribers.length > 5 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={subFilter}
                  onChange={(e) => setSubFilter(e.target.value)}
                  placeholder="Search subscribers..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            )}

            {subscribers.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No subscribers yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {subscribers
                  .filter((sub) => {
                    const q = subFilter.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      sub.displayName.toLowerCase().includes(q) ||
                      sub.username.toLowerCase().includes(q)
                    );
                  })
                  .map((sub) => (
                    <Link
                      key={sub.uid}
                      to={`/u/${sub.username}`}
                      className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-1 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={sub.photoURL}
                          name={sub.displayName}
                          size="sm"
                          isOnline={sub.isOnline}
                          storyCount={sub.storyCount}
                          hasUnviewedStories={sub.hasUnviewedStories}
                        />
                        <div className="min-w-0">
                          <EntityName
                            name={sub.displayName}
                            isOfficial={sub.isOfficial}
                            isVerified={sub.isVerified}
                            badgeSize={14}
                            nameClassName="text-sm font-medium text-slate-900 dark:text-white"
                          />
                          <p className="text-xs text-slate-500 font-mono truncate">
                            @{sub.username}
                            {sub.isChannelOwner ? ' · owner' : sub.isChannelAdmin ? ' · admin' : ''}
                          </p>
                        </div>
                      </div>
                    </Link>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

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
          setLeaveConfirm(false);
          await toggleSubscribe();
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

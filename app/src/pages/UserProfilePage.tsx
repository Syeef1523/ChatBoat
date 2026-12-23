import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, AtSign, Ban, Camera, Copy, Edit3, Flag, Hash, Info, Loader2, MessageSquare, Phone, Plus, Share2, X } from 'lucide-react';
import { apiFetch, formatRelativeTime, uploadImageWithProgress } from '../lib/api';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Chat, StoryFeedGroup, StoryItem, UserPublic } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialVerificationNotice } from '../components/EntityBadges';
import { ReportModal } from '../components/Modals';
import { StoryComposerModal, StoryRingAvatar, StoryViewerModal } from '../components/StoriesUI';

export function UserProfilePage() {
  const { username, uid } = useParams<{ username?: string; uid?: string }>();
  const [searchParams] = useSearchParams();
  const startParam = (searchParams.get('start') || '').trim();
  const navigate = useNavigate();
  const { user: currentUser, wsConnected, subscribeWs } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [profile, setProfile] = useState<UserPublic | null>(null);
  const [isBlockedByMe, setIsBlockedByMe] = useState(false);
  const [loading, setLoading] = useState(true);
  const [startingChat, setStartingChat] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [profileStories, setProfileStories] = useState<StoryItem[]>([]);
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);

  // Owner-only Bot Edit State
  const [editBotOpen, setEditBotOpen] = useState(false);
  const [botDisplayName, setBotDisplayName] = useState('');
  const [botBio, setBotBio] = useState('');
  const [botDescription, setBotDescription] = useState('');
  const [botPhotoURL, setBotPhotoURL] = useState('');
  const [botPhotoPct, setBotPhotoPct] = useState<number | null>(null);
  const [savingBot, setSavingBot] = useState(false);

  useEffect(() => {
    setLoading(true);
    const endpoint = username ? `/api/users/by-username/${username}` : `/api/users/${uid}`;
    apiFetch<{ user: UserPublic; isBlockedByMe: boolean }>(endpoint)
      .then((res) => {
        setProfile(res.user);
        setIsBlockedByMe(res.isBlockedByMe);
        setBotDisplayName(res.user.displayName);
        setBotBio(res.user.bio || '');
        setBotDescription(res.user.botDescription || '');
        setBotPhotoURL(res.user.photoURL || '');
      })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [username, uid]);

  const loadProfileStories = useCallback(async () => {
    if (!currentUser || !profile || profile.isBot || profile.isNonRepliable) {
      setProfileStories([]);
      return;
    }
    try {
      const res = await apiFetch<{ stories: StoryItem[] }>(`/api/users/${profile.uid}/stories`);
      setProfileStories(res.stories || []);
    } catch {
      setProfileStories([]);
    }
  }, [currentUser, profile]);

  useEffect(() => {
    void loadProfileStories();
  }, [loadProfileStories]);

  useEffect(() => {
    if (!profile) return;
    const unsub1 = subscribeWs('user:updated', (payload) => {
      const data = payload as { user: UserPublic };
      if (data.user.uid === profile.uid) {
        setProfile(data.user);
        setBotDisplayName(data.user.displayName);
        setBotBio(data.user.bio || '');
        setBotDescription(data.user.botDescription || '');
        setBotPhotoURL(data.user.photoURL || '');
      }
    });
    const unsub2 = subscribeWs('presence:update', (payload) => {
      const p = payload as { uid: string; isOnline: boolean; lastSeen: number };
      if (p.uid === profile.uid) {
        setProfile((prev) => (prev ? { ...prev, isOnline: p.isOnline, lastSeen: p.lastSeen } : prev));
      }
    });
    const unsub3 = subscribeWs('story:updated', () => {
      void loadProfileStories();
    });
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, [profile?.uid, subscribeWs, loadProfileStories]);

  useEffect(() => {
    if (wsConnected || (!username && !uid)) return;
    const endpoint = username ? `/api/users/by-username/${username}` : `/api/users/${uid}`;
    let inFlight = false;
    const timer = setInterval(() => {
      if (inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      inFlight = true;
      apiFetch<{ user: UserPublic; isBlockedByMe: boolean }>(endpoint)
        .then((res) => {
          setProfile(res.user);
          setIsBlockedByMe(res.isBlockedByMe);
        })
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    }, 5000);
    return () => clearInterval(timer);
  }, [wsConnected, username, uid]);

  const startConversation = async () => {
    if (!profile) return;
    if (!currentUser) {
      navigate('/login');
      return;
    }
    setStartingChat(true);
    try {
      const res = await apiFetch<{ chat: Chat }>('/api/chats', {
        method: 'POST',
        body: JSON.stringify({ targetUid: profile.uid }),
      });
      const targetUrl =
        profile.isBot && startParam
          ? `/chats/${res.chat.chatId}?start=${encodeURIComponent(startParam)}`
          : `/chats/${res.chat.chatId}`;
      navigate(targetUrl);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot start chat', 'error');
    } finally {
      setStartingChat(false);
    }
  };

  const toggleBlock = async () => {
    if (!profile) return;
    try {
      if (isBlockedByMe) {
        await apiFetch(`/api/users/${profile.uid}/block`, { method: 'DELETE' });
        setIsBlockedByMe(false);
        showToast(`Unblocked @${profile.username}`, 'success');
      } else {
        await apiFetch(`/api/users/${profile.uid}/block`, { method: 'POST' });
        setIsBlockedByMe(true);
        showToast(`Blocked @${profile.username}`, 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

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
    if (!profile || !currentUser?.isOwner || !profile.isBot) return;
    setSavingBot(true);
    try {
      const res = await apiFetch<{ publicUser: UserPublic }>(`/api/admin/users/${profile.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: botDisplayName.trim(),
          bio: botBio,
          botDescription: profile.isNonRepliable ? undefined : botDescription,
          photoURL: botPhotoURL,
        }),
      });
      setProfile(res.publicUser);
      setBotDisplayName(res.publicUser.displayName);
      setBotBio(res.publicUser.bio || '');
      setBotDescription(res.publicUser.botDescription || '');
      setBotPhotoURL(res.publicUser.photoURL || '');
      setEditBotOpen(false);
      outletCtx?.refreshSidebar?.();
      showToast('Bot information updated.', 'success');
      if (username && res.publicUser.username !== username) {
        navigate(`/u/${res.publicUser.username}`, { replace: true });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update bot info', 'error');
    } finally {
      setSavingBot(false);
    }
  };

  const hasActiveStories = profileStories.length > 0;
  const hasUnviewedStories = profileStories.some((s) => !s.viewedByMe);

  const profileStoryGroups = useMemo<StoryFeedGroup[]>(() => {
    if (!profile || profileStories.length === 0) return [];
    return [
      {
        authorId: profile.uid,
        author: profile,
        stories: profileStories,
        hasUnviewed: hasUnviewedStories,
        latestAt: profileStories[profileStories.length - 1]?.createdAt || Date.now(),
      },
    ];
  }, [profile, profileStories, hasUnviewedStories]);

  if (loading) {
    return (
      <div className="flex-1 p-6 max-w-2xl mx-auto w-full">
        <div className="h-48 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <h2 className="text-lg font-bold">Profile not found</h2>
        <p className="mt-1 text-sm text-slate-500">This user does not exist or their username changed.</p>
        <button onClick={() => navigate(-1)} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm">
          Go Back
        </button>
      </div>
    );
  }

  if (profile.isDeleted) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <Avatar src="" name="Deleted User" size="xl" isDeleted />
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">Deleted User</h2>
        <p className="mt-1 text-sm text-slate-500">This account has been deleted.</p>
        <button onClick={() => navigate(-1)} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm">
          Go Back
        </button>
      </div>
    );
  }

  const isMe = currentUser?.uid === profile.uid;
  const canEditBot = Boolean(currentUser?.isOwner && profile.isBot);
  const shareUrl = buildShareUrl(`/u/${profile.username}`);

  const canBlockOrReport = Boolean(!isMe && currentUser && !profile.isNonRepliable);
  const actionCount =
    (!isMe ? 1 : 0) + // Message
    (canEditBot ? 1 : 0) +
    (canBlockOrReport ? 2 : 0);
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
      <div className="max-w-xl mx-auto space-y-4">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 min-h-[40px] text-sm font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          {/* Telegram-style Profile Header & Action Tiles */}
          <div className="bg-gradient-to-b from-sky-500/12 via-sky-500/4 to-transparent dark:from-sky-500/15 dark:via-sky-950/20 dark:to-transparent px-4 sm:px-7 pt-8 pb-6 text-center">
            {hasActiveStories ? (
              <button
                type="button"
                onClick={() => setStoryViewerOpen(true)}
                aria-label={`View ${profile.displayName}'s story`}
                className="inline-flex rounded-full focus:outline-none hover:scale-[1.02] transition-transform"
              >
                <StoryRingAvatar
                  src={profile.photoURL}
                  name={profile.displayName}
                  size="xl"
                  hasStories
                  storyCount={profileStories.length || profile.storyCount || 0}
                  hasUnviewed={hasUnviewedStories}
                  isOnline={!profile.isBot && profile.isOnline}
                />
              </button>
            ) : (
              <div className="inline-flex rounded-full ring-4 ring-white dark:ring-slate-900">
                <Avatar src={profile.photoURL} name={profile.displayName} size="xl" isOnline={!profile.isBot && profile.isOnline} />
              </div>
            )}

            <div className="mt-4 flex flex-col items-center gap-1">
              <EntityName
                name={profile.displayName}
                isOfficial={profile.isOfficial}
                isVerified={profile.isVerified}
                badgeSize={19}
                className="justify-center"
                nameClassName="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white"
              />
              <p
                className={`text-xs sm:text-sm ${
                  profile.isOnline && !profile.isNonRepliable && !profile.isBot
                    ? 'font-medium text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {profile.isNonRepliable
                  ? 'Official service bot · Non-repliable'
                  : profile.isBot
                    ? 'bot'
                    : profile.isOnline
                      ? 'online'
                      : profile.lastSeen
                        ? `last seen ${formatRelativeTime(profile.lastSeen)}`
                        : 'last seen recently'}
              </p>
            </div>

            {/* Telegram-style Compact Single-Row Action Grid */}
            {actionCount > 0 && (
              <div className={`mt-5 grid ${actionGridCols} gap-1.5 sm:gap-2`}>


                {!isMe && (
                  <button
                    type="button"
                    onClick={startConversation}
                    disabled={startingChat || isBlockedByMe}
                    className="min-h-[48px] px-1.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-semibold leading-tight transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>{startingChat ? 'Opening...' : profile.isBot ? 'Start Bot' : 'Message'}</span>
                  </button>
                )}

                {canEditBot && (
                  <button
                    type="button"
                    onClick={() => setEditBotOpen((v) => !v)}
                    className="min-h-[48px] px-1.5 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                  >
                    {editBotOpen ? (
                      <X className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    ) : (
                      <Edit3 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    )}
                    <span>{editBotOpen ? 'Cancel' : 'Edit Bot'}</span>
                  </button>
                )}

                {canBlockOrReport && (
                  <>
                    <button
                      type="button"
                      onClick={() => void toggleBlock()}
                      className="min-h-[48px] px-1.5 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                    >
                      <Ban className="w-4 h-4 shrink-0" />
                      <span>{isBlockedByMe ? 'Unblock' : 'Block'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="min-h-[48px] px-1.5 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                    >
                      <Flag className="w-4 h-4 shrink-0" />
                      <span>Report</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {profile.isOfficial && (
            <div className="px-5 sm:px-7 pb-4">
              <OfficialVerificationNotice />
            </div>
          )}

          {/* Telegram-style Info Rows */}
          <div className="border-t border-slate-100 dark:border-slate-800">
            <div className="px-5 sm:px-7 pt-3.5 pb-1">
              <h2 className="text-xs font-semibold text-sky-600 dark:text-sky-400">Info</h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {profile.phoneNumber && (
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(profile.phoneNumber || '').then((ok) => {
                      showToast(ok ? 'Phone number copied!' : `Phone: ${profile.phoneNumber}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <Phone className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono font-medium text-slate-900 dark:text-white truncate">
                      {profile.phoneNumber}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Mobile</p>
                  </div>
                  <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(`@${profile.username}`).then((ok) => {
                    showToast(ok ? 'Username copied!' : `Username: @${profile.username}`, ok ? 'success' : 'info');
                  });
                }}
                className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
              >
                <AtSign className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-mono font-medium text-sky-600 dark:text-sky-400 truncate">
                    @{profile.username}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Username</p>
                </div>
                <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
              </button>

              {profile.userId && (
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(profile.userId).then((ok) => {
                      showToast(ok ? 'User ID copied!' : `User ID: ${profile.userId}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <Hash className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono font-medium tabular-nums text-slate-900 dark:text-white truncate">
                      {profile.userId}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">User ID</p>
                  </div>
                  <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
                </button>
              )}

              {profile.bio && (
                <div className="min-h-[58px] px-5 sm:px-7 py-3.5 flex items-start gap-4">
                  <Info className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {profile.bio}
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
                    title: `${profile.displayName} (@${profile.username}) on ChatBoat`,
                    text: profile.isBot
                      ? `Open ${profile.displayName} bot on ChatBoat`
                      : `Chat with ${profile.displayName} on ChatBoat`,
                    url: shareUrl,
                  }).then((status) => {
                    if (status === 'copied') {
                      showToast(profile.isBot ? 'Bot link copied!' : 'Profile link copied!', 'success');
                    } else if (status === 'failed') {
                      showToast(`Profile link: ${shareUrl}`, 'info');
                    }
                  });
                }}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>{profile.isBot ? 'Share Bot' : 'Share Profile'}</span>
              </button>
            </div>
          </div>

          {canEditBot && editBotOpen && (
            <form onSubmit={handleSaveBotInfo} className="px-5 sm:px-7 py-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Edit Bot Information</h3>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1.5">Bot Picture</label>
                <div className="flex items-center gap-3">
                  <Avatar src={botPhotoURL} name={botDisplayName || profile.displayName} size="lg" />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer">
                      {botPhotoPct !== null ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {botPhotoPct !== null
                          ? `Uploading ${botPhotoPct}%`
                          : botPhotoURL
                            ? 'Change Picture'
                            : 'Upload Picture'}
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
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Bot Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={botDisplayName}
                  onChange={(e) => setBotDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Bot Bio</label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={botBio}
                  onChange={(e) => setBotBio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              {!profile.isNonRepliable && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Welcome Description (&ldquo;What can this bot do?&rdquo;)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={512}
                    value={botDescription}
                    onChange={(e) => setBotDescription(e.target.value)}
                    placeholder="Shown before starting a chat with this bot"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={savingBot || botPhotoPct !== null}
                className="w-full sm:w-auto sm:min-w-[180px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {savingBot ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          )}
        </div>
      </div>

      <ReportModal
        open={reportOpen}
        targetType="user"
        targetId={profile.uid}
        targetName={`@${profile.username}`}
        onClose={() => setReportOpen(false)}
      />

      <StoryComposerModal
        open={storyComposerOpen}
        onClose={() => setStoryComposerOpen(false)}
        onCreated={() => void loadProfileStories()}
      />

      <StoryViewerModal
        groups={profileStoryGroups}
        startGroupIndex={storyViewerOpen ? 0 : null}
        onClose={() => setStoryViewerOpen(false)}
        onStoriesChanged={() => void loadProfileStories()}
        onAddStory={isMe ? () => setStoryComposerOpen(true) : undefined}
      />
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Camera, Copy, Edit3, Flag, Hash, Loader2, MessageSquare, Phone, Share2, X } from 'lucide-react';
import { apiFetch, formatRelativeTime, uploadImageWithProgress } from '../lib/api';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Chat, UserPublic } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialVerificationNotice } from '../components/EntityBadges';
import { ReportModal } from '../components/Modals';

export function UserProfilePage() {
  const { username, uid } = useParams<{ username?: string; uid?: string }>();
  const navigate = useNavigate();
  const { user: currentUser, subscribeWs } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [profile, setProfile] = useState<UserPublic | null>(null);
  const [isBlockedByMe, setIsBlockedByMe] = useState(false);
  const [loading, setLoading] = useState(true);
  const [startingChat, setStartingChat] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // Owner-only Bot Edit State
  const [editBotOpen, setEditBotOpen] = useState(false);
  const [botDisplayName, setBotDisplayName] = useState('');
  const [botUsername, setBotUsername] = useState('');
  const [botBio, setBotBio] = useState('');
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
        setBotUsername(res.user.username);
        setBotBio(res.user.bio || '');
        setBotPhotoURL(res.user.photoURL || '');
      })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [username, uid]);

  useEffect(() => {
    if (!profile) return;
    const unsub1 = subscribeWs('user:updated', (payload) => {
      const data = payload as { user: UserPublic };
      if (data.user.uid === profile.uid) {
        setProfile(data.user);
        setBotDisplayName(data.user.displayName);
        setBotUsername(data.user.username);
        setBotBio(data.user.bio || '');
        setBotPhotoURL(data.user.photoURL || '');
      }
    });
    const unsub2 = subscribeWs('presence:update', (payload) => {
      const p = payload as { uid: string; isOnline: boolean; lastSeen: number };
      if (p.uid === profile.uid) {
        setProfile((prev) => (prev ? { ...prev, isOnline: p.isOnline, lastSeen: p.lastSeen } : prev));
      }
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, [profile?.uid, subscribeWs]);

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
      navigate(`/chats/${res.chat.chatId}`);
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
          username: botUsername.trim().replace(/^@/, ''),
          bio: botBio,
          photoURL: botPhotoURL,
        }),
      });
      setProfile(res.publicUser);
      setBotDisplayName(res.publicUser.displayName);
      setBotUsername(res.publicUser.username);
      setBotBio(res.publicUser.bio || '');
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

  const isMe = currentUser?.uid === profile.uid;
  const canEditBot = Boolean(currentUser?.isOwner && profile.isBot);
  const shareUrl = buildShareUrl(`/u/${profile.username}`);

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-center gap-4 sm:gap-5">
            <Avatar src={profile.photoURL} name={profile.displayName} size="xl" isOnline={profile.isOnline} />
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <EntityName
                name={profile.displayName}
                isOfficial={profile.isOfficial}
                isVerified={profile.isVerified}
                badgeSize={18}
                nameClassName="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white"
              />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(`@${profile.username}`).then((ok) => {
                      showToast(ok ? 'Username copied' : `Username: @${profile.username}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="text-sm font-mono text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>@{profile.username}</span>
                  <Copy className="w-3.5 h-3.5" />
                </button>
                {profile.userId && (
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(profile.userId).then((ok) => {
                        showToast(ok ? 'User ID copied' : `User ID: ${profile.userId}`, ok ? 'success' : 'info');
                      });
                    }}
                    className="text-xs font-mono text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 inline-flex items-center gap-1"
                    title="Copy 8-digit User ID"
                  >
                    <Hash className="w-3 h-3" />
                    <span>ID: {profile.userId}</span>
                  </button>
                )}
              </div>
              <p
                className={`text-xs sm:text-sm ${
                  profile.isOnline && !profile.isNonRepliable
                    ? 'font-medium text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {profile.isNonRepliable
                  ? 'Official service bot · Non-repliable'
                  : profile.isOnline
                    ? 'Online'
                    : profile.lastSeen
                      ? `Last seen ${formatRelativeTime(profile.lastSeen)}`
                      : 'Last seen recently'}
              </p>
            </div>
          </div>

          {profile.isOfficial && <OfficialVerificationNotice />}

          {profile.phoneNumber && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-medium text-slate-400 mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-sky-600" />
                  <span>Phone Number</span>
                </h3>
                <p className="text-sm font-mono font-medium text-slate-800 dark:text-slate-200">
                  {profile.phoneNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(profile.phoneNumber || '').then((ok) => {
                    showToast(ok ? 'Phone number copied' : `Phone: ${profile.phoneNumber}`, ok ? 'success' : 'info');
                  });
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
            </div>
          )}

          {profile.bio && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-medium text-slate-400 mb-1">Bio</h3>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{profile.bio}</p>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
            {!isMe && (
              <button
                onClick={startConversation}
                disabled={startingChat || isBlockedByMe}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{startingChat ? 'Opening...' : 'Message'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                void shareOrCopy({
                  title: `${profile.displayName} (@${profile.username}) on ChatBoat`,
                  text: `Chat with ${profile.displayName} on ChatBoat`,
                  url: shareUrl,
                }).then((status) => {
                  if (status === 'copied') {
                    showToast('Profile link copied!', 'success');
                  } else if (status === 'failed') {
                    showToast(`Profile link: ${shareUrl}`, 'info');
                  }
                });
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium inline-flex items-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Profile</span>
            </button>

            {canEditBot && (
              <button
                onClick={() => setEditBotOpen((v) => !v)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center gap-2"
              >
                {editBotOpen ? <X className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
                <span>{editBotOpen ? 'Cancel Edit' : 'Edit Bot Info'}</span>
              </button>
            )}

            {!isMe && currentUser && !profile.isNonRepliable && (
              <>
                <button
                  onClick={() => void toggleBlock()}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-medium text-red-600 inline-flex items-center gap-2"
                >
                  <Ban className="w-4 h-4" />
                  <span>{isBlockedByMe ? 'Unblock' : 'Block'}</span>
                </button>
                <button
                  onClick={() => setReportOpen(true)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-medium text-red-600 inline-flex items-center gap-2"
                >
                  <Flag className="w-4 h-4" />
                  <span>Report</span>
                </button>
              </>
            )}
          </div>

          {canEditBot && editBotOpen && (
            <form onSubmit={handleSaveBotInfo} className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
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
                <label className="block text-xs font-medium text-slate-500 mb-1">Bot Username (4–32 chars: A–Z, 0–9, _)</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={32}
                  value={botUsername}
                  onChange={(e) => setBotUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '').toLowerCase())}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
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
    </div>
  );
}

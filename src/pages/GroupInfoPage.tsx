import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  AtSign,
  Camera,
  Copy,
  Edit3,
  Flag,
  Hash,
  Info,
  Link2,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Share2,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ApiError, apiFetch, uploadImageWithProgress } from '../lib/api';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Group, GroupMember } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialVerificationNotice } from '../components/EntityBadges';
import { BannedEntityModal, ConfirmDialog, ReportModal } from '../components/Modals';

export function GroupInfoPage() {
  const { groupId, inviteCode, username } = useParams<{
    groupId?: string;
    inviteCode?: string;
    username?: string;
  }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, subscribeWs } = useAuth();
  const { showToast } = useToast();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [inviteUsername, setInviteUsername] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const [editing, setEditing] = useState(() => searchParams.get('edit') === '1');
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPhotoURL, setEditPhotoURL] = useState('');
  const [editPrivate, setEditPrivate] = useState(false);
  const [editAllowMsgs, setEditAllowMsgs] = useState(true);
  const [editAllowInvites, setEditAllowInvites] = useState(true);
  const [groupPhotoPct, setGroupPhotoPct] = useState<number | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [bannedModal, setBannedModal] = useState<{ entityId: string; entityName?: string } | null>(null);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    setError('');
    setBannedModal(null);
    try {
      let gRes: { group: Group };
      if (inviteCode) {
        gRes = await apiFetch<{ group: Group }>(`/api/groups/invite/${inviteCode}`);
      } else if (username) {
        gRes = await apiFetch<{ group: Group }>(`/api/groups/by-username/${username}`);
      } else {
        gRes = await apiFetch<{ group: Group }>(`/api/groups/${groupId}`);
      }
      if (gRes.group.isBanned && gRes.group.ownerId !== user?.uid && !user?.isOwner) {
        setGroup(null);
        setBannedModal({ entityId: gRes.group.groupId, entityName: gRes.group.name });
        return;
      }
      setGroup(gRes.group);
      setEditName(gRes.group.name);
      setEditUsername(gRes.group.username);
      setEditDesc(gRes.group.description);
      setEditPhotoURL(gRes.group.photoURL);
      setEditPrivate(gRes.group.isPrivate);
      setEditAllowMsgs(gRes.group.allowMemberMessages);
      setEditAllowInvites(gRes.group.allowMemberInvites);

      if (user && (!gRes.group.isPrivate || gRes.group.isMember || user?.isOwner)) {
        const mRes = await apiFetch<{ members: GroupMember[] }>(`/api/groups/${gRes.group.groupId}/members`);
        setMembers(mRes.members);
      } else {
        setMembers([]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ENTITY_BANNED') {
        setGroup(null);
        setBannedModal({
          entityId: String(err.details?.entityId || groupId || ''),
          entityName: typeof err.details?.entityName === 'string' ? err.details.entityName : undefined,
        });
        return;
      }
      setError(err instanceof Error ? err.message : 'Group unavailable');
    } finally {
      setLoading(false);
    }
  }, [groupId, inviteCode, username, user]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  useEffect(() => {
    if (!group) return;
    const unsub1 = subscribeWs('group:deleted', (payload) => {
      const data = payload as { groupId: string };
      if (data.groupId === group.groupId) {
        outletCtx?.refreshSidebar?.();
        showToast('This group was deleted.', 'info');
        navigate('/app');
      }
    });
    const unsub2 = subscribeWs('group:updated', (payload) => {
      const data = payload as {
        groupId: string;
        name?: string;
        username?: string;
        description?: string;
        photoURL?: string;
        isPrivate?: boolean;
        allowMemberMessages?: boolean;
        allowMemberInvites?: boolean;
        updatedAt?: number;
      };
      if (data.groupId !== group.groupId) return;
      setGroup((prev) =>
        prev
          ? {
              ...prev,
              ...(data.name !== undefined ? { name: data.name } : {}),
              ...(data.username !== undefined ? { username: data.username } : {}),
              ...(data.description !== undefined ? { description: data.description } : {}),
              ...(data.photoURL !== undefined ? { photoURL: data.photoURL } : {}),
              ...(data.isPrivate !== undefined ? { isPrivate: data.isPrivate } : {}),
              ...(data.allowMemberMessages !== undefined ? { allowMemberMessages: data.allowMemberMessages } : {}),
              ...(data.allowMemberInvites !== undefined ? { allowMemberInvites: data.allowMemberInvites } : {}),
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
    };
  }, [group?.groupId, subscribeWs, navigate, showToast, outletCtx]);

  const handleJoin = async () => {
    if (!group) return;
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const endpoint = inviteCode
        ? `/api/groups/invite/${inviteCode}/join`
        : `/api/groups/${group.groupId}/join`;
      await apiFetch(endpoint, { method: 'POST' });
      outletCtx?.refreshSidebar?.();
      showToast(`Joined ${group.name}!`, 'success');
      navigate(`/groups/${group.groupId}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not join group', 'error');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group || !inviteUsername.trim()) return;
    setAddingMember(true);
    try {
      await apiFetch(`/api/groups/${group.groupId}/members`, {
        method: 'POST',
        body: JSON.stringify({ username: inviteUsername.trim().replace(/^@/, '') }),
      });
      setInviteUsername('');
      showToast('Member added to group.', 'success');
      await loadInfo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add member', 'error');
    } finally {
      setAddingMember(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group) return;
    setSavingEdit(true);
    try {
      const res = await apiFetch<{ group: Group }>(`/api/groups/${group.groupId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          username: editPrivate ? '' : editUsername.trim().replace(/^@/, ''),
          description: editDesc,
          photoURL: editPhotoURL,
          isPrivate: editPrivate,
          allowMemberMessages: editAllowMsgs,
          allowMemberInvites: editAllowInvites,
        }),
      });
      setGroup(res.group);
      setEditName(res.group.name);
      setEditUsername(res.group.username);
      setEditPhotoURL(res.group.photoURL);
      setEditing(false);
      outletCtx?.refreshSidebar?.();
      showToast('Group settings updated.', 'success');
      if (username && (!res.group.username || res.group.isPrivate)) {
        navigate(`/groups/${res.group.groupId}/info`, { replace: true });
      } else if (username && res.group.username !== username) {
        navigate(`/g/${res.group.username}`, { replace: true });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update group', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleGroupPhotoChange = async (file: File) => {
    if (!group) return;
    setGroupPhotoPct(0);
    try {
      const up = await uploadImageWithProgress(file, 'group', (pct) => setGroupPhotoPct(pct));
      const res = await apiFetch<{ group: Group }>(`/api/groups/${group.groupId}`, {
        method: 'PATCH',
        body: JSON.stringify({ photoURL: up.url }),
      });
      setGroup(res.group);
      setEditPhotoURL(res.group.photoURL);
      outletCtx?.refreshSidebar?.();
      showToast('Group picture updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update photo', 'error');
    } finally {
      setGroupPhotoPct(null);
    }
  };

  const handleRoleToggle = async (member: GroupMember) => {
    if (!group) return;
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    try {
      await apiFetch(`/api/groups/${group.groupId}/members/${member.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      showToast(nextRole === 'admin' ? 'Promoted to administrator.' : 'Demoted to member.', 'success');
      await loadInfo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update role', 'error');
    }
  };

  const handleToggleCanSend = async (member: GroupMember) => {
    if (!group) return;
    try {
      await apiFetch(`/api/groups/${group.groupId}/members/${member.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ canSendMessages: !member.canSendMessages }),
      });
      await loadInfo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update permissions', 'error');
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!group) return;
    try {
      await apiFetch(`/api/groups/${group.groupId}/members/${memberUid}`, { method: 'DELETE' });
      showToast('Member removed.', 'info');
      await loadInfo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove member', 'error');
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
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="flex-1 p-6 max-w-3xl mx-auto w-full">
        <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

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

  if (error || !group) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <Lock className="w-10 h-10 text-slate-400 mb-3" />
        <h2 className="text-lg font-bold">{error || 'Group not found'}</h2>
        <button onClick={() => navigate('/app')} className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm">
          Return to Chats
        </button>
      </div>
    );
  }

  const isBannedEntity = Boolean(group.isBanned);
  const isOwner = group.ownerId === user?.uid;
  const isAdmin = !isBannedEntity && (isOwner || group.myRole === 'admin');
  const shareLink = group.isPrivate
    ? buildShareUrl(`/groups/join/${group.inviteCode}`)
    : buildShareUrl(`/g/${group.username}`);
  const canShowInviteRow = Boolean(
    group.isPrivate && group.inviteCode && (isAdmin || (group.isMember && group.allowMemberInvites))
  );
  const canShareGroup = Boolean(
    (group.isMember && (!group.isPrivate || (Boolean(group.inviteCode) && (isAdmin || group.allowMemberInvites)))) ||
      (!group.isPrivate && Boolean(group.username))
  );
  const canReportGroup = Boolean(!isOwner && user);

  const actionCount =
    1 + // Open Group Chat OR Join
    (group.isMember ? 1 : 0) + // Mute / Unmute
    (isAdmin ? 1 : 0) + // Edit
    (group.isMember && !isOwner ? 1 : 0) + // Leave
    (isOwner ? 1 : 0) + // Delete
    (canReportGroup ? 1 : 0); // Report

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
          onClick={() => navigate(group.isMember ? `/groups/${group.groupId}` : '/app')}
          className="inline-flex items-center gap-2 min-h-[40px] text-sm font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {/* Telegram-style Group Profile Card */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="bg-gradient-to-b from-sky-500/12 via-sky-500/4 to-transparent dark:from-sky-500/15 dark:via-sky-950/20 dark:to-transparent px-4 sm:px-7 pt-8 pb-6 text-center">
            <div className="relative inline-flex rounded-full ring-4 ring-white dark:ring-slate-900">
              <Avatar src={group.photoURL} name={group.name} size="xl" />
              {isAdmin && (
                <label
                  title="Upload group picture"
                  className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-sky-600 text-white flex items-center justify-center cursor-pointer shadow-md hover:bg-sky-700"
                >
                  {groupPhotoPct !== null ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    disabled={groupPhotoPct !== null}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleGroupPhotoChange(f);
                    }}
                  />
                </label>
              )}
            </div>

            {groupPhotoPct !== null && (
              <p className="mt-2 text-xs text-sky-600 font-medium">Uploading picture ({groupPhotoPct}%)...</p>
            )}

            <div className="mt-4 flex flex-col items-center gap-1">
              <EntityName
                name={group.name}
                isOfficial={group.isOfficial}
                isVerified={group.isVerified}
                isBanned={Boolean(group.isBanned)}
                badgeSize={19}
                className="justify-center"
                nameClassName="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white"
              />
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                {group.isPrivate ? 'Private Group' : 'Public Group'} · {group.membersCount} members
              </p>
            </div>

            {/* Compact Single-Row Telegram Action Tiles */}
            <div className={`mt-5 grid ${actionGridCols} gap-1.5 sm:gap-2`}>
              {group.isMember ? (
                <Link
                  to={`/groups/${group.groupId}`}
                  className="min-h-[48px] px-1 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-semibold leading-tight transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>Chat</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleJoin()}
                  className="min-h-[48px] px-1.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-semibold leading-tight transition-colors whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>{inviteCode ? 'Accept' : 'Join'}</span>
                </button>
              )}

              {group.isMember && (
                <button
                  type="button"
                  onClick={() => void toggleMute()}
                  className="min-h-[48px] px-1 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  {group.isMuted ? (
                    <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  )}
                  <span>{group.isMuted ? 'Unmute' : 'Mute'}</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="min-h-[48px] px-1 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  {editing ? (
                    <X className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  ) : (
                    <Edit3 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  )}
                  <span>{editing ? 'Cancel' : 'Edit'}</span>
                </button>
              )}

              {group.isMember && !isOwner && (
                <button
                  type="button"
                  onClick={() => setLeaveConfirm(true)}
                  className="min-h-[48px] px-1 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Leave</span>
                </button>
              )}

              {isOwner && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(true)}
                  className="min-h-[48px] px-1 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete</span>
                </button>
              )}

              {canReportGroup && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="min-h-[48px] px-1 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs font-medium leading-tight transition-colors whitespace-nowrap"
                >
                  <Flag className="w-4 h-4 shrink-0" />
                  <span>Report</span>
                </button>
              )}
            </div>
          </div>

          {group.isOfficial && (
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
              {group.username && !group.isPrivate && (
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(`@${group.username}`).then((ok) => {
                      showToast(ok ? 'Username copied!' : `Username: @${group.username}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <AtSign className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono font-medium text-sky-600 dark:text-sky-400 truncate">
                      @{group.username}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Username</p>
                  </div>
                  <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
                </button>
              )}

              {canShowInviteRow && (
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(shareLink).then((ok) => {
                      showToast(ok ? 'Invite link copied!' : `Invite link: ${shareLink}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <Link2 className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono font-medium text-sky-600 dark:text-sky-400 truncate">
                      {shareLink}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Invite Link</p>
                  </div>
                  <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
                </button>
              )}

              {group.userId && (
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(group.userId || '').then((ok) => {
                      showToast(ok ? 'User ID copied!' : `User ID: ${group.userId}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="group w-full min-h-[58px] px-5 sm:px-7 py-3 flex items-center gap-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <Hash className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-mono font-medium tabular-nums text-slate-900 dark:text-white truncate">
                      {group.userId}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">User ID</p>
                  </div>
                  <Copy className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0 transition-colors" />
                </button>
              )}

              {group.description && (
                <div className="min-h-[58px] px-5 sm:px-7 py-3.5 flex items-start gap-4">
                  <Info className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {group.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Bio</p>
                  </div>
                </div>
              )}
            </div>

            {canShareGroup && (
              <div className="px-5 sm:px-7 py-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    void shareOrCopy({
                      title: `${group.name} on ChatBoat`,
                      text: group.isPrivate ? `Join ${group.name} on ChatBoat` : `Check out ${group.name} on ChatBoat`,
                      url: shareLink,
                    }).then((status) => {
                      if (status === 'copied') {
                        showToast(group.isPrivate ? 'Invite link copied!' : 'Group link copied!', 'success');
                      } else if (status === 'failed') {
                        showToast(`Group link: ${shareLink}`, 'info');
                      }
                    });
                  }}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>{group.isPrivate ? 'Share Invite Link' : 'Share Group'}</span>
                </button>
              </div>
            )}
          </div>

          {isAdmin && editing && (
            <form onSubmit={handleSaveSettings} className="px-5 sm:px-7 py-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Edit Group Settings</h3>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1.5">Group Picture</label>
                <div className="flex items-center gap-3">
                  <Avatar src={editPhotoURL} name={editName || group.name} size="md" />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer">
                      {groupPhotoPct !== null ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {groupPhotoPct !== null
                          ? `Uploading ${groupPhotoPct}%`
                          : editPhotoURL
                            ? 'Change Picture'
                            : 'Upload Picture'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        disabled={groupPhotoPct !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleGroupPhotoChange(f);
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
                <label className="block text-xs font-medium text-slate-500 mb-1">Group Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              {!editPrivate ? (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Group Username</label>
                  <input
                    type="text"
                    required
                    minLength={
                      !group.username || editUsername.trim().toLowerCase() !== group.usernameLowercase
                        ? user?.isOwner
                          ? 4
                          : 6
                        : 4
                    }
                    maxLength={24}
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                    placeholder="username"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {user?.isOwner ? 4 : 6}–24 characters (letters, numbers, underscores).
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Private groups use an invite link instead of a public @username.
                </p>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Description / Bio</label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-2 text-sm">
                <label className="flex items-center gap-2.5">
                  <input type="checkbox" checked={editPrivate} onChange={(e) => setEditPrivate(e.target.checked)} />
                  <span>Private group (hidden from search)</span>
                </label>
                <label className="flex items-center gap-2.5">
                  <input type="checkbox" checked={editAllowMsgs} onChange={(e) => setEditAllowMsgs(e.target.checked)} />
                  <span>Allow ordinary members to send messages</span>
                </label>
                <label className="flex items-center gap-2.5">
                  <input type="checkbox" checked={editAllowInvites} onChange={(e) => setEditAllowInvites(e.target.checked)} />
                  <span>Allow ordinary members to invite others</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={savingEdit || groupPhotoPct !== null}
                className="w-full sm:w-auto sm:min-w-[190px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Group Settings'}
              </button>
            </form>
          )}
        </div>

        {/* Add Member Panel (Admins) */}
        {isAdmin && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-sky-600" />
              <span>Add Group Member</span>
            </h3>
            <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={inviteUsername}
                onChange={(e) => setInviteUsername(e.target.value)}
                placeholder="Add member by @username..."
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <button
                type="submit"
                disabled={addingMember}
                className="w-full sm:w-auto sm:min-w-[150px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium whitespace-nowrap text-center"
              >
                {addingMember ? 'Adding...' : 'Add Member'}
              </button>
            </form>
          </div>
        )}

        {/* Member List */}
        {members.length > 0 && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-base font-semibold">Members ({members.length})</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {members.map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                  {m.user?.isDeleted ? (
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src=""
                        name="Deleted User"
                        size="sm"
                        isDeleted
                      />
                      <div className="min-w-0">
                        <EntityName
                          name="Deleted User"
                          badgeSize={14}
                          nameClassName="text-sm font-medium text-slate-500 dark:text-slate-400"
                        />
                        <p className="text-xs text-slate-500 font-mono">
                          {m.role}
                          {!m.canSendMessages ? ' · muted in group' : ''}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <Link to={`/u/${m.user?.username || m.uid}`} className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={m.user?.photoURL}
                        name={m.user?.displayName || 'Member'}
                        size="sm"
                        isOnline={m.user?.isOnline}
                        storyCount={m.user?.storyCount}
                        hasUnviewedStories={m.user?.hasUnviewedStories}
                      />
                      <div className="min-w-0">
                        <EntityName
                          name={m.user?.displayName || m.uid}
                          isOfficial={m.user?.isOfficial}
                          isVerified={m.user?.isVerified}
                          badgeSize={14}
                          nameClassName="text-sm font-medium text-slate-900 dark:text-white"
                        />
                        <p className="text-xs text-slate-500 font-mono">
                          @{m.user?.username} · {m.role}
                          {!m.canSendMessages ? ' · muted in group' : ''}
                        </p>
                      </div>
                    </Link>
                  )}

                  {isAdmin && m.role !== 'owner' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isOwner && (
                        <button
                          onClick={() => void handleRoleToggle(m)}
                          title={m.role === 'admin' ? 'Demote to member' : 'Promote to admin'}
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {m.role === 'admin' ? <ShieldOff className="w-4 h-4 text-amber-500" /> : <Shield className="w-4 h-4" />}
                        </button>
                      )}
                      <button
                        onClick={() => void handleToggleCanSend(m)}
                        title={m.canSendMessages ? 'Restrict sending messages' : 'Allow sending messages'}
                        className="px-2.5 py-1 rounded-lg text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {m.canSendMessages ? 'Restrict' : 'Unrestrict'}
                      </button>
                      <button
                        onClick={() => void handleRemoveMember(m.uid)}
                        title="Remove from group"
                        className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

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
    </div>
  );
}

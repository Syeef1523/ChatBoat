import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Copy,
  Flag,
  Globe,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiFetch, uploadImageWithProgress } from '../lib/api';
import { buildShareUrl, copyTextToClipboard, shareOrCopy } from '../lib/share';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { Group, GroupMember } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';
import { ConfirmDialog, ReportModal } from '../components/Modals';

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

  const loadInfo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let gRes: { group: Group };
      if (inviteCode) {
        gRes = await apiFetch<{ group: Group }>(`/api/groups/invite/${inviteCode}`);
      } else if (username) {
        gRes = await apiFetch<{ group: Group }>(`/api/groups/by-username/${username}`);
      } else {
        gRes = await apiFetch<{ group: Group }>(`/api/groups/${groupId}`);
      }
      setGroup(gRes.group);
      setEditName(gRes.group.name);
      setEditUsername(gRes.group.username);
      setEditDesc(gRes.group.description);
      setEditPhotoURL(gRes.group.photoURL);
      setEditPrivate(gRes.group.isPrivate);
      setEditAllowMsgs(gRes.group.allowMemberMessages);
      setEditAllowInvites(gRes.group.allowMemberInvites);

      if (!gRes.group.isPrivate || gRes.group.isMember || user?.isOwner) {
        const mRes = await apiFetch<{ members: GroupMember[] }>(`/api/groups/${gRes.group.groupId}/members`);
        setMembers(mRes.members);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group unavailable');
    } finally {
      setLoading(false);
    }
  }, [groupId, inviteCode, username, user?.isOwner]);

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

  const isOwner = group.ownerId === user?.uid;
  const isAdmin = isOwner || group.myRole === 'admin';
  const shareLink = group.isPrivate
    ? buildShareUrl(`/groups/join/${group.inviteCode}`)
    : buildShareUrl(`/g/${group.username}`);

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate(group.isMember ? `/groups/${group.groupId}` : '/search')}
            className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>

        {/* Group Summary Card */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-2xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="relative inline-flex w-fit">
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

            <div className="flex-1 min-w-0">
              <EntityName
                name={group.name}
                isOfficial={group.isOfficial}
                isVerified={group.isVerified}
                badgeSize={18}
                nameClassName="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white"
              />
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                {group.username && (
                  <>
                    <span className="font-mono text-sky-600 dark:text-sky-400">@{group.username}</span>
                    <span>·</span>
                  </>
                )}
                <span className="inline-flex items-center gap-1">
                  {group.isPrivate ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                  {group.isPrivate ? 'Private Group' : 'Public Group'}
                </span>
                <span>·</span>
                <span className="tabular-nums">{group.membersCount} members</span>
              </div>
            </div>
          </div>

          {group.description && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{group.description}</p>
          )}

          {group.isPrivate && group.inviteCode && (isAdmin || (group.isMember && group.allowMemberInvites)) && (
            <div className="rounded-2xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Private Group Invite Link
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(shareLink).then((ok) => {
                      showToast(ok ? 'Invite link copied!' : `Invite link: ${shareLink}`, ok ? 'success' : 'info');
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </button>
              </div>
              <input
                type="text"
                readOnly
                value={shareLink}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-300"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {group.isMember ? (
              <Link
                to={`/groups/${group.groupId}`}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Open Group Chat</span>
              </Link>
            ) : (
              <button
                onClick={() => void handleJoin()}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                <span>{inviteCode ? 'Accept Invitation & Join' : 'Join Public Group'}</span>
              </button>
            )}

            {((group.isMember && (!group.isPrivate || (Boolean(group.inviteCode) && (isAdmin || group.allowMemberInvites)))) ||
              (!group.isPrivate && Boolean(group.username))) && (
              <button
                type="button"
                onClick={() => {
                  void shareOrCopy({
                    title: `${group.name} on ChatBoat`,
                    text: group.isPrivate ? `Join ${group.name} on ChatBoat` : `Check out ${group.name} on ChatBoat`,
                    url: shareLink,
                  }).then((status) => {
                    if (status === 'copied') {
                      showToast(group.isPrivate ? 'Invite link copied!' : 'Public group link copied!', 'success');
                    } else if (status === 'failed') {
                      showToast(`Group link: ${shareLink}`, 'info');
                    }
                  });
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Copy className="w-4 h-4" />
                <span>{group.isPrivate ? 'Copy Invite Link' : 'Share Link'}</span>
              </button>
            )}

            {group.isMember && (
              <>
                <button
                  onClick={() => void toggleMute()}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {group.isMuted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span>{group.isMuted ? 'Unmute' : 'Mute'}</span>
                </button>
                {!isOwner && (
                  <button
                    onClick={() => setLeaveConfirm(true)}
                    className="px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 text-sm font-medium inline-flex items-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Leave Group</span>
                  </button>
                )}
              </>
            )}

            {isOwner && (
              <button
                onClick={() => setDeleteConfirm(true)}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Group</span>
              </button>
            )}

            {!isOwner && (
              <button
                onClick={() => setReportOpen(true)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-red-600 text-sm font-medium inline-flex items-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Flag className="w-4 h-4" />
                <span>Report</span>
              </button>
            )}
          </div>
        </div>

        {/* Admin Settings Panel */}
        {isAdmin && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Group Administration</h2>
              <button
                onClick={() => setEditing((v) => !v)}
                className="text-sm font-medium text-sky-600 hover:underline"
              >
                {editing ? 'Close Editor' : 'Edit Group Info'}
              </button>
            </div>

            {editing && (
              <form onSubmit={handleSaveSettings} className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-medium mb-1.5">Group Picture</label>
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
                  <label className="block text-xs font-medium mb-1">Group Name</label>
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
                    <label className="block text-xs font-medium mb-1">Group Username</label>
                    <input
                      type="text"
                      required
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                      placeholder="username"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Private groups use an invite link instead of a public @username.
                  </p>
                )}
                <div>
                  <label className="block text-xs font-medium mb-1">Description</label>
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

            {/* Add Member */}
            <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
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
                  <Link to={`/u/${m.user?.username || m.uid}`} className="flex items-center gap-3 min-w-0">
                    <Avatar src={m.user?.photoURL} name={m.user?.displayName || 'Member'} size="sm" isOnline={m.user?.isOnline} />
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

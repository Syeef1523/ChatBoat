import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { Camera, Check, Edit3, Loader2, Pencil, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, formatRelativeTime, uploadImageWithProgress } from '../lib/api';
import type { UserPrivate } from '../types/chatboat';
import { AdminNav } from './AdminDashboardPage';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialBadge, VerifiedBadge } from '../components/EntityBadges';

export function AdminUsersPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const outletCtx = useOutletContext<{ refreshSidebar?: () => void } | null>();

  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserPrivate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editingUsername, setEditingUsername] = useState('');

  // Owner-only Bot Info Edit Modal
  const [editingBot, setEditingBot] = useState<UserPrivate | null>(null);
  const [botDisplayName, setBotDisplayName] = useState('');
  const [botBio, setBotBio] = useState('');
  const [botDescription, setBotDescription] = useState('');
  const [botPhotoURL, setBotPhotoURL] = useState('');
  const [botPhotoPct, setBotPhotoPct] = useState<number | null>(null);
  const [savingBot, setSavingBot] = useState(false);

  const loadUsers = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ users: UserPrivate[] }>(`/api/admin/users?q=${encodeURIComponent(q)}`);
      setUsers(res.users);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.isOwner) {
      navigate('/app');
      return;
    }
    const t = setTimeout(() => void loadUsers(query), 200);
    return () => clearTimeout(t);
  }, [query, user?.isOwner, navigate, loadUsers]);

  const mutateUser = async (
    targetUid: string,
    patch: {
      isBanned?: boolean;
      isVerified?: boolean;
      isOfficial?: boolean;
      username?: string;
      displayName?: string;
      bio?: string;
      botDescription?: string;
      photoURL?: string;
    }
  ) => {
    try {
      const res = await apiFetch<{ user: UserPrivate }>(`/api/admin/users/${targetUid}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUsers((prev) => prev.map((u) => (u.uid === targetUid ? res.user : u)));
      setEditingUid(null);
      outletCtx?.refreshSidebar?.();
      showToast('User updated & logged.', 'success');
      return res.user;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
      return null;
    }
  };

  const openBotEditor = (bot: UserPrivate) => {
    setEditingBot(bot);
    setBotDisplayName(bot.displayName);
    setBotBio(bot.bio || '');
    setBotDescription(bot.botDescription || '');
    setBotPhotoURL(bot.photoURL || '');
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

  const handleSaveBot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBot) return;
    setSavingBot(true);
    try {
      const updated = await mutateUser(editingBot.uid, {
        displayName: botDisplayName.trim(),
        bio: botBio,
        botDescription: editingBot.isNonRepliable ? undefined : botDescription,
        photoURL: botPhotoURL,
      });
      if (updated) {
        setEditingBot(null);
      }
    } finally {
      setSavingBot(false);
    }
  };

  if (!user?.isOwner) return null;

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <AdminNav />

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search users by @username, ID, phone, name, or email..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
          />
        </div>

        {/* Mobile Card View (No Horizontal Scroll) */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
              Loading users...
            </div>
          ) : users.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
              No matching users found.
            </div>
          ) : (
            users.map((u) => (
              <div
                key={u.uid}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Link to={`/u/${u.username}`} className="shrink-0">
                      <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/u/${u.username}`} className="block">
                        <EntityName
                          name={u.displayName}
                          isOfficial={u.isOfficial}
                          isVerified={u.isVerified}
                          badgeSize={14}
                          nameClassName="font-semibold text-sm text-slate-900 dark:text-white"
                        />
                      </Link>
                      {!u.isBot && editingUid === u.uid ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void mutateUser(u.uid, { username: editingUsername });
                          }}
                          className="mt-1 flex items-center gap-1"
                        >
                          <input
                            type="text"
                            minLength={4}
                            maxLength={32}
                            value={editingUsername}
                            onChange={(e) =>
                              setEditingUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '').toLowerCase())
                            }
                            placeholder="4–32 chars (A–Z, 0–9, _)"
                            className="w-28 px-2 py-0.5 rounded-lg border border-sky-400 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                          />
                          <button type="submit" title="Save username" className="p-1 rounded-md bg-sky-600 text-white">
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUid(null)}
                            title="Cancel"
                            className="p-1 rounded-md bg-slate-200 dark:bg-slate-700"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-mono text-sky-600 dark:text-sky-400 truncate">@{u.username}</p>
                          {!u.isBot && (
                            <button
                              type="button"
                              title="Set username (letters, numbers, _)"
                              onClick={() => {
                                setEditingUid(u.uid);
                                setEditingUsername(u.username);
                              }}
                              className="text-slate-400 hover:text-sky-600 shrink-0"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5 break-all">
                  {u.isBot ? (
                    <>
                      <p className="font-medium text-slate-700 dark:text-slate-300">Official Bot</p>
                      {u.userId && <p className="font-mono text-[11px] text-slate-500 tabular-nums">ID: {u.userId}</p>}
                      <p>Verified Bot · {u.isBanned ? 'BANNED' : 'Active'}</p>
                    </>
                  ) : (
                    <>
                      <p>{u.email}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        ID: {u.userId}
                        {u.ownPhoneNumber || u.phoneNumber ? ` · ${u.ownPhoneNumber || u.phoneNumber}` : ' · No phone'}
                      </p>
                      <p>
                        {u.isBanned ? 'BANNED' : u.isOwner ? 'Owner' : 'Active'} · Joined {formatRelativeTime(u.createdAt)}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void mutateUser(u.uid, { isOfficial: !u.isOfficial })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                        u.isOfficial
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <OfficialBadge size={13} />
                      <span>{u.isOfficial ? 'Official' : '+ Official'}</span>
                    </button>
                    <button
                      onClick={() => void mutateUser(u.uid, { isVerified: !u.isVerified })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                        u.isVerified
                          ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <VerifiedBadge size={13} />
                      <span>{u.isVerified ? 'Verified' : '+ Verified'}</span>
                    </button>
                  </div>

                  {u.isBot ? (
                    <button
                      onClick={() => openBotEditor(u)}
                      className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Bot Info</span>
                    </button>
                  ) : (
                    !u.isOwner && (
                      <button
                        onClick={() => void mutateUser(u.uid, { isBanned: !u.isBanned })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium ${
                          u.isBanned
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-red-600 hover:bg-red-700 text-white'
                        }`}
                      >
                        {u.isBanned ? 'Unban' : 'Ban Account'}
                      </button>
                    )
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Email & Status</th>
                <th className="px-4 py-3 font-medium">Badges</th>
                <th className="px-4 py-3 font-medium text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No matching users found.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Link to={`/u/${u.username}`} className="shrink-0">
                          <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                        </Link>
                        <div>
                          <Link to={`/u/${u.username}`}>
                            <EntityName
                              name={u.displayName}
                              isOfficial={u.isOfficial}
                              isVerified={u.isVerified}
                              badgeSize={14}
                              nameClassName="font-semibold text-slate-900 dark:text-white"
                            />
                          </Link>
                          {!u.isBot && editingUid === u.uid ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void mutateUser(u.uid, { username: editingUsername });
                              }}
                              className="mt-1 flex items-center gap-1"
                            >
                              <input
                                type="text"
                                minLength={4}
                                maxLength={32}
                                value={editingUsername}
                                onChange={(e) =>
                                  setEditingUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '').toLowerCase())
                                }
                                placeholder="4–32 chars (A–Z, 0–9, _)"
                                className="w-28 px-2 py-0.5 rounded-lg border border-sky-400 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                              />
                              <button
                                type="submit"
                                title="Save username"
                                className="p-1 rounded-md bg-sky-600 text-white"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingUid(null)}
                                title="Cancel"
                                className="p-1 rounded-md bg-slate-200 dark:bg-slate-700"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </form>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-mono text-sky-600 dark:text-sky-400">@{u.username}</p>
                              {!u.isBot && (
                                <button
                                  type="button"
                                  title="Set username (letters, numbers, _)"
                                  onClick={() => {
                                    setEditingUid(u.uid);
                                    setEditingUsername(u.username);
                                  }}
                                  className="text-slate-400 hover:text-sky-600"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {u.isBot ? (
                        <>
                          <p className="font-medium text-slate-700 dark:text-slate-300">Official Bot</p>
                          {u.userId && (
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">ID: {u.userId}</p>
                          )}
                          <p className="mt-0.5">Verified Bot · {u.isBanned ? 'BANNED' : 'Active'}</p>
                        </>
                      ) : (
                        <>
                          <p>{u.email}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                            ID: {u.userId}
                            {u.ownPhoneNumber || u.phoneNumber ? ` · ${u.ownPhoneNumber || u.phoneNumber}` : ' · No phone'}
                          </p>
                          <p className="mt-0.5">
                            {u.isBanned ? 'BANNED' : u.isOwner ? 'Owner' : 'Active'} ·{' '}
                            Joined {formatRelativeTime(u.createdAt)}
                          </p>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void mutateUser(u.uid, { isOfficial: !u.isOfficial })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                            u.isOfficial
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <OfficialBadge size={13} />
                          <span>{u.isOfficial ? 'Official' : '+ Official'}</span>
                        </button>
                        <button
                          onClick={() => void mutateUser(u.uid, { isVerified: !u.isVerified })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                            u.isVerified
                              ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <VerifiedBadge size={13} />
                          <span>{u.isVerified ? 'Verified' : '+ Verified'}</span>
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.isBot ? (
                        <button
                          onClick={() => openBotEditor(u)}
                          className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit Bot Info</span>
                        </button>
                      ) : (
                        !u.isOwner && (
                          <button
                            onClick={() => void mutateUser(u.uid, { isBanned: !u.isBanned })}
                            className={`px-3 py-1.5 rounded-xl text-xs font-medium ${
                              u.isBanned
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-red-600 hover:bg-red-700 text-white'
                            }`}
                          >
                            {u.isBanned ? 'Unban' : 'Ban Account'}
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingBot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Edit Bot Information</h3>
              <button
                type="button"
                onClick={() => setEditingBot(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBot} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1.5">Bot Picture</label>
                <div className="flex items-center gap-3">
                  <Avatar src={botPhotoURL} name={botDisplayName || editingBot.displayName} size="lg" />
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

              {!editingBot.isNonRepliable && (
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

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBot(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBot || botPhotoPct !== null}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium disabled:opacity-50"
                >
                  {savingBot ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

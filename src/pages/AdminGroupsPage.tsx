import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch } from '../lib/api';
import type { Group, UserPublic } from '../types/chatboat';
import { AdminNav } from './AdminDashboardPage';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialBadge, VerifiedBadge } from '../components/EntityBadges';

interface AdminGroupRow extends Group {
  owner?: UserPublic | null;
}

export function AdminGroupsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<AdminGroupRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ groups: AdminGroupRow[] }>(`/api/admin/groups?q=${encodeURIComponent(q)}`);
      setGroups(res.groups);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.isOwner) {
      navigate('/app');
      return;
    }
    const t = setTimeout(() => void load(query), 200);
    return () => clearTimeout(t);
  }, [query, user?.isOwner, navigate, load]);

  const mutateGroup = async (
    groupId: string,
    patch: { isBanned?: boolean; isVerified?: boolean; isOfficial?: boolean }
  ) => {
    try {
      const res = await apiFetch<{ group: Group }>(`/api/admin/groups/${groupId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setGroups((prev) => prev.map((g) => (g.groupId === groupId ? { ...g, ...res.group } : g)));
      showToast('Group updated & logged.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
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
            placeholder="Search groups by @username, name, or ID..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
          />
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
              Loading groups...
            </div>
          ) : groups.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
              No groups found.
            </div>
          ) : (
            groups.map((g) => (
              <div
                key={g.groupId}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <Link to={`/groups/${g.groupId}/info`} className="flex items-center gap-3 min-w-0">
                  <Avatar src={g.photoURL} name={g.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <EntityName
                      name={g.name}
                      isOfficial={g.isOfficial}
                      isVerified={g.isVerified}
                      isBanned={Boolean(g.isBanned)}
                      badgeSize={14}
                      nameClassName="font-semibold text-sm"
                    />
                    <p className="text-xs font-mono text-sky-600 truncate">
                      {g.username ? `@${g.username}` : 'Private · Invite-only'}
                    </p>
                  </div>
                </Link>
                <div className="text-xs text-slate-500 space-y-0.5 break-words">
                  {g.userId && <p className="font-mono text-[11px] tabular-nums">ID: {g.userId}</p>}
                  <p>Owner: @{g.owner?.username || g.ownerId}</p>
                  <p>
                    {g.isPrivate ? 'Private' : 'Public'} · {g.membersCount} members · {g.isBanned ? 'BANNED' : 'Active'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void mutateGroup(g.groupId, { isOfficial: !g.isOfficial })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                        g.isOfficial
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <OfficialBadge size={13} />
                      <span>{g.isOfficial ? 'Official' : '+ Official'}</span>
                    </button>
                    <button
                      onClick={() => void mutateGroup(g.groupId, { isVerified: !g.isVerified })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                        g.isVerified
                          ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <VerifiedBadge size={13} />
                      <span>{g.isVerified ? 'Verified' : '+ Verified'}</span>
                    </button>
                  </div>
                  <button
                    onClick={() => void mutateGroup(g.groupId, { isBanned: !g.isBanned })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium text-white ${
                      g.isBanned ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    {g.isBanned ? 'Unban' : 'Ban Group'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Group</th>
                <th className="px-4 py-3 font-medium">Owner & Details</th>
                <th className="px-4 py-3 font-medium">Badges</th>
                <th className="px-4 py-3 font-medium text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">Loading groups...</td>
                </tr>
              ) : groups.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">No groups found.</td>
                </tr>
              ) : (
                groups.map((g) => (
                  <tr key={g.groupId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <Link to={`/groups/${g.groupId}/info`} className="flex items-center gap-3">
                        <Avatar src={g.photoURL} name={g.name} size="sm" />
                        <div>
                          <EntityName
                            name={g.name}
                            isOfficial={g.isOfficial}
                            isVerified={g.isVerified}
                            isBanned={Boolean(g.isBanned)}
                            badgeSize={14}
                            nameClassName="font-semibold"
                          />
                          <p className="text-xs font-mono text-sky-600">
                            {g.username ? `@${g.username}` : 'Private · Invite-only'}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {g.userId && <p className="font-mono text-[11px] tabular-nums">ID: {g.userId}</p>}
                      <p>Owner: @{g.owner?.username || g.ownerId}</p>
                      <p>
                        {g.isPrivate ? 'Private' : 'Public'} · {g.membersCount} members ·{' '}
                        {g.isBanned ? 'BANNED' : 'Active'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void mutateGroup(g.groupId, { isOfficial: !g.isOfficial })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                            g.isOfficial
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <OfficialBadge size={13} />
                          <span>{g.isOfficial ? 'Official' : '+ Official'}</span>
                        </button>
                        <button
                          onClick={() => void mutateGroup(g.groupId, { isVerified: !g.isVerified })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                            g.isVerified
                              ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <VerifiedBadge size={13} />
                          <span>{g.isVerified ? 'Verified' : '+ Verified'}</span>
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => void mutateGroup(g.groupId, { isBanned: !g.isBanned })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium text-white ${
                          g.isBanned ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                        }`}
                      >
                        {g.isBanned ? 'Unban' : 'Ban Group'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

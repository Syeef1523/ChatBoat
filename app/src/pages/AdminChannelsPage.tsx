import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch } from '../lib/api';
import type { Channel, UserPublic } from '../types/chatboat';
import { AdminNav } from './AdminDashboardPage';
import { Avatar } from '../components/Avatar';
import { EntityName, OfficialBadge, VerifiedBadge } from '../components/EntityBadges';

interface AdminChannelRow extends Channel {
  owner?: UserPublic | null;
}

export function AdminChannelsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [channels, setChannels] = useState<AdminChannelRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ channels: AdminChannelRow[] }>(`/api/admin/channels?q=${encodeURIComponent(q)}`);
      setChannels(res.channels);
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

  const mutateChannel = async (
    channelId: string,
    patch: { isBanned?: boolean; isVerified?: boolean; isOfficial?: boolean }
  ) => {
    try {
      const res = await apiFetch<{ channel: Channel }>(`/api/admin/channels/${channelId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setChannels((prev) => prev.map((c) => (c.channelId === channelId ? { ...c, ...res.channel } : c)));
      showToast('Channel updated & logged.', 'success');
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
            placeholder="Search channels by @username, name, or ID..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
          />
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
              Loading channels...
            </div>
          ) : channels.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
              No channels found.
            </div>
          ) : (
            channels.map((ch) => (
              <div
                key={ch.channelId}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <Link to={`/channels/${ch.channelId}/info`} className="flex items-center gap-3 min-w-0">
                  <Avatar src={ch.photoURL} name={ch.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <EntityName
                      name={ch.name}
                      isOfficial={ch.isOfficial}
                      isVerified={ch.isVerified}
                      isBanned={Boolean(ch.isBanned)}
                      badgeSize={14}
                      nameClassName="font-semibold text-sm"
                    />
                    <p className="text-xs font-mono text-sky-600 truncate">@{ch.username}</p>
                  </div>
                </Link>
                <div className="text-xs text-slate-500 space-y-0.5 break-words">
                  {ch.userId && <p className="font-mono text-[11px] tabular-nums">ID: {ch.userId}</p>}
                  <p>Owner: @{ch.owner?.username || ch.ownerId}</p>
                  <p className="tabular-nums">
                    {ch.subscriberCount} subscribers · {ch.isBanned ? 'BANNED' : 'Active'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void mutateChannel(ch.channelId, { isOfficial: !ch.isOfficial })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                        ch.isOfficial
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <OfficialBadge size={13} />
                      <span>{ch.isOfficial ? 'Official' : '+ Official'}</span>
                    </button>
                    <button
                      onClick={() => void mutateChannel(ch.channelId, { isVerified: !ch.isVerified })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                        ch.isVerified
                          ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <VerifiedBadge size={13} />
                      <span>{ch.isVerified ? 'Verified' : '+ Verified'}</span>
                    </button>
                  </div>
                  <button
                    onClick={() => void mutateChannel(ch.channelId, { isBanned: !ch.isBanned })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium text-white ${
                      ch.isBanned ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    {ch.isBanned ? 'Unban' : 'Ban Channel'}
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
                <th className="px-4 py-3 font-medium">Channel</th>
                <th className="px-4 py-3 font-medium">Owner & Subscribers</th>
                <th className="px-4 py-3 font-medium">Badges</th>
                <th className="px-4 py-3 font-medium text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">Loading channels...</td>
                </tr>
              ) : channels.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">No channels found.</td>
                </tr>
              ) : (
                channels.map((ch) => (
                  <tr key={ch.channelId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <Link to={`/channels/${ch.channelId}/info`} className="flex items-center gap-3">
                        <Avatar src={ch.photoURL} name={ch.name} size="sm" />
                        <div>
                          <EntityName
                            name={ch.name}
                            isOfficial={ch.isOfficial}
                            isVerified={ch.isVerified}
                            isBanned={Boolean(ch.isBanned)}
                            badgeSize={14}
                            nameClassName="font-semibold"
                          />
                          <p className="text-xs font-mono text-sky-600">@{ch.username}</p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {ch.userId && <p className="font-mono text-[11px] tabular-nums">ID: {ch.userId}</p>}
                      <p>Owner: @{ch.owner?.username || ch.ownerId}</p>
                      <p className="tabular-nums">
                        {ch.subscriberCount} subscribers · {ch.isBanned ? 'BANNED' : 'Active'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void mutateChannel(ch.channelId, { isOfficial: !ch.isOfficial })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                            ch.isOfficial
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <OfficialBadge size={13} />
                          <span>{ch.isOfficial ? 'Official' : '+ Official'}</span>
                        </button>
                        <button
                          onClick={() => void mutateChannel(ch.channelId, { isVerified: !ch.isVerified })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                            ch.isVerified
                              ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <VerifiedBadge size={13} />
                          <span>{ch.isVerified ? 'Verified' : '+ Verified'}</span>
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => void mutateChannel(ch.channelId, { isBanned: !ch.isBanned })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium text-white ${
                          ch.isBanned ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                        }`}
                      >
                        {ch.isBanned ? 'Unban' : 'Ban Channel'}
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

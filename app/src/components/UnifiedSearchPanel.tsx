import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Pin, Radio, Search, User, Users, VolumeX, X } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../lib/api';
import { filterConversationsByCategory } from '../lib/categories';
import type { Channel, Chat, Group, UserPublic } from '../types/chatboat';
import { Avatar } from './Avatar';
import { EntityName } from './EntityBadges';

type ExploreScope = 'all' | 'people' | 'groups' | 'channels';

export function UnifiedSearchPanel({
  chats,
  groups,
  channels,
  uid,
  compact = false,
  onClose,
}: {
  chats: Chat[];
  groups: Group[];
  channels: Channel[];
  uid: string;
  compact?: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ExploreScope>('all');
  const [loadingGlobal, setLoadingGlobal] = useState(false);
  const [globalResults, setGlobalResults] = useState<{
    people: UserPublic[];
    groups: Group[];
    channels: Channel[];
  }>({ people: [], groups: [], channels: [] });

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const normalizedQuery = query.trim().replace(/^@+/, '');

  const localItems = useMemo(() => {
    const all = filterConversationsByCategory({
      chats,
      groups,
      channels,
      uid,
      activeCategoryId: 'all',
      categories: [],
      searchQuery: query,
    }).filter((item) => !(item.kind === 'chat' && item.data.otherUser?.uid === uid));
    if (scope === 'people') return all.filter((i) => i.kind === 'chat');
    if (scope === 'groups') return all.filter((i) => i.kind === 'group');
    if (scope === 'channels') return all.filter((i) => i.kind === 'channel');
    return all;
  }, [chats, groups, channels, uid, query, scope]);

  useEffect(() => {
    if (!normalizedQuery) {
      setGlobalResults({ people: [], groups: [], channels: [] });
      setLoadingGlobal(false);
      return;
    }

    let cancelled = false;
    setLoadingGlobal(true);
    const t = setTimeout(() => {
      apiFetch<{ people: UserPublic[]; groups: Group[]; channels: Channel[] }>(
        `/api/search?q=${encodeURIComponent(normalizedQuery)}&category=${scope}`
      )
        .then((data) => {
          if (!cancelled) setGlobalResults(data);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingGlobal(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [normalizedQuery, scope]);

  const existingChatUserIds = useMemo(
    () => new Set(chats.map((c) => c.otherUser?.uid).filter(Boolean) as string[]),
    [chats]
  );
  const existingGroupIds = useMemo(() => new Set(groups.map((g) => g.groupId)), [groups]);
  const existingChannelIds = useMemo(() => new Set(channels.map((ch) => ch.channelId)), [channels]);

  const discoverPeople = useMemo(
    () => globalResults.people.filter((p) => p.uid !== uid && !existingChatUserIds.has(p.uid)),
    [globalResults.people, existingChatUserIds, uid]
  );
  const discoverGroups = useMemo(
    () => globalResults.groups.filter((g) => !existingGroupIds.has(g.groupId)),
    [globalResults.groups, existingGroupIds]
  );
  const discoverChannels = useMemo(
    () => globalResults.channels.filter((ch) => !existingChannelIds.has(ch.channelId)),
    [globalResults.channels, existingChannelIds]
  );

  const globalCount = discoverPeople.length + discoverGroups.length + discoverChannels.length;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-slate-900">
      <div className={`${compact ? 'p-3' : 'px-4 py-3'} border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats, @username, or ID..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search text"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
          {(
            [
              ['all', 'All'],
              ['people', 'People'],
              ['groups', 'Groups'],
              ['channels', 'Channels'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setScope(key)}
              className={`py-1.5 rounded-lg text-xs font-medium transition-colors text-center ${
                scope === key
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-4">
        {/* Local Conversations */}
        {localItems.length > 0 && (
          <section className="space-y-1">
            <h3 className="px-2.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {normalizedQuery ? `Your Conversations (${localItems.length})` : 'Recent Conversations'}
            </h3>
            <div className="space-y-0.5">
              {localItems.map((item) => {
                if (item.kind === 'chat') {
                  const c = item.data;
                  return (
                    <Link
                      key={c.chatId}
                      to={`/chats/${c.chatId}`}
                      onClick={onClose}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <Avatar
                        src={c.otherUser?.photoURL}
                        name={c.otherUser?.displayName || 'Deleted User'}
                        size="md"
                        isDeleted={Boolean(c.otherUser?.isDeleted)}
                        isOnline={Boolean(c.otherUser?.isOnline && !c.otherUser?.isDeleted)}
                        storyCount={c.otherUser?.storyCount}
                        hasUnviewedStories={c.otherUser?.hasUnviewedStories}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <EntityName
                            name={c.otherUser?.isDeleted ? 'Deleted User' : (c.otherUser?.displayName || 'Deleted User')}
                            isOfficial={!c.otherUser?.isDeleted && c.otherUser?.isOfficial}
                            isVerified={!c.otherUser?.isDeleted && c.otherUser?.isVerified}
                            badgeSize={14}
                            nameClassName="text-sm font-semibold text-slate-900 dark:text-slate-100"
                          />
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {formatRelativeTime(c.lastMessageAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {c.lastMessage || (c.otherUser?.isDeleted ? 'Deleted account' : `@${c.otherUser?.username}`)}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {item.muted && <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                            {item.pinned && <Pin className="w-3.5 h-3.5 text-sky-500" />}
                            {item.unread > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-sky-600 text-white text-[11px] font-semibold tabular-nums flex items-center justify-center">
                                {item.unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                }
                if (item.kind === 'group') {
                  const g = item.data;
                  return (
                    <Link
                      key={g.groupId}
                      to={`/groups/${g.groupId}`}
                      onClick={onClose}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <Avatar src={g.photoURL} name={g.name} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <EntityName
                            name={g.name}
                            isOfficial={g.isOfficial}
                            isVerified={g.isVerified}
                            isBanned={Boolean(g.isBanned)}
                            badgeSize={14}
                            nameClassName="text-sm font-semibold text-slate-900 dark:text-slate-100"
                          />
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {formatRelativeTime(g.lastMessageAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                          Group · {g.lastMessage}
                        </p>
                      </div>
                    </Link>
                  );
                }
                const ch = item.data;
                return (
                  <Link
                    key={ch.channelId}
                    to={`/channels/${ch.channelId}`}
                    onClick={onClose}
                    className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <Avatar src={ch.photoURL} name={ch.name} size="md" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <EntityName
                          name={ch.name}
                          isOfficial={ch.isOfficial}
                          isVerified={ch.isVerified}
                          isBanned={Boolean(ch.isBanned)}
                          badgeSize={14}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-slate-100"
                        />
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {formatRelativeTime(ch.lastPostAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        Channel · {ch.lastPostText}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Global Explore / Discovery Results */}
        {!normalizedQuery ? (
          <div className="px-4 py-6 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Type a name, @username, or ID to search your chats and explore people, public groups & channels.
            </p>
          </div>
        ) : loadingGlobal ? (
          <div className="space-y-2 px-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : globalCount === 0 && localItems.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <Search className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">No results found</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Try a different display name, @username, or user ID.
            </p>
          </div>
        ) : (
          <>
            {discoverPeople.length > 0 && (
              <section className="space-y-1">
                <h3 className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> People & Bots ({discoverPeople.length})
                </h3>
                <div className="space-y-0.5">
                  {discoverPeople.map((p) => (
                    <Link
                      key={p.uid}
                      to={`/u/${p.username}`}
                      onClick={onClose}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <Avatar
                        src={p.photoURL}
                        name={p.displayName}
                        size="md"
                        isOnline={p.isOnline}
                        storyCount={p.storyCount}
                        hasUnviewedStories={p.hasUnviewedStories}
                      />
                      <div className="min-w-0 flex-1">
                        <EntityName
                          name={p.displayName}
                          isOfficial={p.isOfficial}
                          isVerified={p.isVerified}
                          badgeSize={14}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        <p className="text-xs font-mono text-sky-600 dark:text-sky-400 truncate">@{p.username}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {discoverGroups.length > 0 && (
              <section className="space-y-1">
                <h3 className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Public Groups ({discoverGroups.length})
                </h3>
                <div className="space-y-0.5">
                  {discoverGroups.map((g) => (
                    <Link
                      key={g.groupId}
                      to={`/groups/${g.groupId}/info`}
                      onClick={onClose}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <Avatar src={g.photoURL} name={g.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <EntityName
                          name={g.name}
                          isOfficial={g.isOfficial}
                          isVerified={g.isVerified}
                          isBanned={Boolean(g.isBanned)}
                          badgeSize={14}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        <p className="text-xs text-slate-500 truncate">
                          @{g.username} · {g.membersCount} members
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {discoverChannels.length > 0 && (
              <section className="space-y-1">
                <h3 className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" /> Public Channels ({discoverChannels.length})
                </h3>
                <div className="space-y-0.5">
                  {discoverChannels.map((ch) => (
                    <Link
                      key={ch.channelId}
                      to={`/c/${ch.username}`}
                      onClick={onClose}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <Avatar src={ch.photoURL} name={ch.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <EntityName
                          name={ch.name}
                          isOfficial={ch.isOfficial}
                          isVerified={ch.isVerified}
                          isBanned={Boolean(ch.isBanned)}
                          badgeSize={14}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        <p className="text-xs text-slate-500 truncate">
                          @{ch.username} · {ch.subscriberCount} subscribers
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

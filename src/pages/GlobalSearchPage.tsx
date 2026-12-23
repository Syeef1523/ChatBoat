import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Radio, Search, Users, User, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Channel, Group, UserPublic } from '../types/chatboat';
import { Avatar } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';

type Category = 'all' | 'people' | 'groups' | 'channels';

export function GlobalSearchPage() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<{
    people: UserPublic[];
    groups: Group[];
    channels: Channel[];
  }>({ people: [], groups: [], channels: [] });

  const normalizedQuery = query.trim().replace(/^@+/, '');

  useEffect(() => {
    if (!normalizedQuery) {
      setResults({ people: [], groups: [], channels: [] });
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      apiFetch<{ people: UserPublic[]; groups: Group[]; channels: Channel[] }>(
        `/api/search?q=${encodeURIComponent(normalizedQuery)}&category=${category}`
      )
        .then((data) => {
          if (!cancelled) {
            setResults({
              ...data,
              people: user?.uid ? data.people.filter((p) => p.uid !== user.uid) : data.people,
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [normalizedQuery, category, user?.uid]);

  const totalCount = results.people.length + results.groups.length + results.channels.length;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Compass className="w-6 h-6 text-sky-600" />
            <span>Global Search</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search people, public groups, and channels by display name or @username.
          </p>
        </div>

        <div className="space-y-3">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, @username, or ID..."
              className="w-full pl-12 pr-10 py-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-base sm:text-sm shadow-2xs focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl w-full">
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
                onClick={() => setCategory(key)}
                className={`w-full px-2 sm:px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap text-center ${
                  category === key
                    ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {!normalizedQuery ? (
          <div className="py-16 px-4 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <Compass className="w-9 h-9 text-sky-500/70 mx-auto" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
              Search to discover people, groups & channels
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Type an exact name, @username, or user ID above to see matching results.
            </p>
          </div>
        ) : loading ? (
          <div className="grid sm:grid-cols-2 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
            ))}
          </div>
        ) : totalCount === 0 ? (
          <div className="py-16 px-4 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <Search className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">No matching results</p>
            <p className="mt-1 text-xs text-slate-500">
              Try another keyword or check your spelling. Private groups never appear in public search.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {results.people.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> People ({results.people.length})
                </h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  {results.people.map((p) => (
                    <Link
                      key={p.uid}
                      to={`/u/${p.username}`}
                      className="flex items-start gap-3.5 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
                    >
                      <Avatar
                        src={p.photoURL}
                        name={p.displayName}
                        size="md"
                        isOnline={p.isOnline}
                        storyCount={p.storyCount}
                        hasUnviewedStories={p.hasUnviewedStories}
                      />
                      <div className="flex-1 min-w-0">
                        <EntityName
                          name={p.displayName}
                          isOfficial={p.isOfficial}
                          isVerified={p.isVerified}
                          badgeSize={15}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        <p className="text-xs font-mono text-sky-600 dark:text-sky-400">
                          @{p.username}
                          {p.userId ? ` · ID: ${p.userId}` : ''}
                        </p>
                        {p.bio && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{p.bio}</p>}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {results.groups.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" /> Public Groups ({results.groups.length})
                </h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  {results.groups.map((g) => (
                    <Link
                      key={g.groupId}
                      to={g.isMember ? `/groups/${g.groupId}` : `/groups/${g.groupId}/info`}
                      className="flex items-start gap-3.5 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
                    >
                      <Avatar src={g.photoURL} name={g.name} size="md" />
                      <div className="flex-1 min-w-0">
                        <EntityName
                          name={g.name}
                          isOfficial={g.isOfficial}
                          isVerified={g.isVerified}
                          isBanned={Boolean(g.isBanned)}
                          badgeSize={15}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        <p className="text-xs text-slate-500 font-mono">
                          @{g.username}
                          {g.userId ? ` · ID: ${g.userId}` : ''} · {g.membersCount} members
                        </p>
                        {g.description && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{g.description}</p>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {results.channels.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" /> Public Channels ({results.channels.length})
                </h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  {results.channels.map((ch) => (
                    <Link
                      key={ch.channelId}
                      to={ch.isSubscribed ? `/channels/${ch.channelId}` : `/channels/${ch.channelId}/info`}
                      className="flex items-start gap-3.5 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
                    >
                      <Avatar src={ch.photoURL} name={ch.name} size="md" />
                      <div className="flex-1 min-w-0">
                        <EntityName
                          name={ch.name}
                          isOfficial={ch.isOfficial}
                          isVerified={ch.isVerified}
                          isBanned={Boolean(ch.isBanned)}
                          badgeSize={15}
                          nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                        />
                        <p className="text-xs text-slate-500 font-mono">
                          @{ch.username}
                          {ch.userId ? ` · ID: ${ch.userId}` : ''} · {ch.subscriberCount} subscribers
                        </p>
                        {ch.description && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{ch.description}</p>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

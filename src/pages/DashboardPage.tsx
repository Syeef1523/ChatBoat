import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Compass, MessageSquare, Pin, Plus, Radio, Search, Users, VolumeX } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ChatBoatLogo } from '../components/ChatBoatLogo';
import { Avatar } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';
import { formatRelativeTime } from '../lib/api';
import type { Channel, Chat, Group } from '../types/chatboat';

interface ShellContext {
  chats: Chat[];
  groups: Group[];
  channels: Channel[];
  listLoading: boolean;
}

export function DashboardPage() {
  const { user } = useAuth();
  const context = useOutletContext<ShellContext | null>();
  const chats = context?.chats || [];
  const groups = context?.groups || [];
  const channels = context?.channels || [];
  const listLoading = context?.listLoading ?? false;

  const [mobileFilter, setMobileFilter] = useState<'all' | 'unread' | 'groups' | 'channels'>('all');
  const [mobileQuery, setMobileQuery] = useState('');
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const plusMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!plusMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlusMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [plusMenuOpen]);

  const mobileItems = useMemo(() => {
    const q = mobileQuery.trim().toLowerCase();
    const uid = user?.uid || '';
    const out: Array<{
      kind: 'chat' | 'group' | 'channel';
      id: string;
      to: string;
      title: string;
      subtitle: string;
      avatar: string;
      ts: number;
      unread: number;
      isOnline?: boolean;
      isOfficial?: boolean;
      isVerified?: boolean;
      pinned?: boolean;
      muted?: boolean;
    }> = [];

    if (mobileFilter === 'all' || mobileFilter === 'unread') {
      for (const c of chats) {
        if (c.archivedBy[uid]) continue;
        const unread = c.unreadCounts[uid] || 0;
        if (mobileFilter === 'unread' && unread === 0) continue;
        if (
          q &&
          !c.otherUser?.displayName.toLowerCase().includes(q) &&
          !c.otherUser?.username.toLowerCase().includes(q)
        ) {
          continue;
        }
        out.push({
          kind: 'chat',
          id: c.chatId,
          to: `/chats/${c.chatId}`,
          title: c.otherUser?.displayName || 'User',
          subtitle: c.lastMessage || `@${c.otherUser?.username}`,
          avatar: c.otherUser?.photoURL || '',
          ts: c.lastMessageAt,
          unread,
          isOnline: c.otherUser?.isOnline,
          isOfficial: c.otherUser?.isOfficial,
          isVerified: c.otherUser?.isVerified,
          pinned: Boolean(c.pinnedBy[uid]),
          muted: Boolean(c.mutedBy[uid]),
        });
      }
    }

    if (mobileFilter === 'all' || mobileFilter === 'groups') {
      for (const g of groups) {
        if (q && !g.name.toLowerCase().includes(q) && !g.username.toLowerCase().includes(q)) continue;
        out.push({
          kind: 'group',
          id: g.groupId,
          to: `/groups/${g.groupId}`,
          title: g.name,
          subtitle: `Group · ${g.lastMessage}`,
          avatar: g.photoURL,
          ts: g.lastMessageAt,
          unread: 0,
          isOfficial: g.isOfficial,
          isVerified: g.isVerified,
          muted: g.isMuted,
        });
      }
    }

    if (mobileFilter === 'all' || mobileFilter === 'channels') {
      for (const ch of channels) {
        if (q && !ch.name.toLowerCase().includes(q) && !ch.username.toLowerCase().includes(q)) continue;
        out.push({
          kind: 'channel',
          id: ch.channelId,
          to: `/channels/${ch.channelId}`,
          title: ch.name,
          subtitle: `Channel · ${ch.lastPostText}`,
          avatar: ch.photoURL,
          ts: ch.lastPostAt,
          unread: 0,
          isOfficial: ch.isOfficial,
          isVerified: ch.isVerified,
        });
      }
    }

    return out.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.ts - a.ts;
    });
  }, [chats, groups, channels, mobileFilter, mobileQuery, user?.uid]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Mobile Full Chat List View */}
      <div className="lg:hidden flex-1 flex flex-col min-h-0 bg-white dark:bg-slate-950">
        <header className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ChatBoatLogo size={30} />
              <h1 className="text-lg font-display font-bold text-slate-900 dark:text-white">ChatBoat</h1>
            </div>
            <div className="flex items-center gap-1.5">
              <Link
                to="/search"
                aria-label="Explore"
                title="Explore"
                className="w-8 h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center transition-colors"
              >
                <Compass className="w-4 h-4" />
              </Link>
              <div ref={plusMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setPlusMenuOpen((v) => !v)}
                  aria-label="Create Group or Channel"
                  aria-expanded={plusMenuOpen}
                  className="w-8 h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
                {plusMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1 z-40">
                    <Link
                      to="/groups/new"
                      onClick={() => setPlusMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Users className="w-4 h-4 text-sky-600 shrink-0" />
                      <span>New Group</span>
                    </Link>
                    <Link
                      to="/channels/new"
                      onClick={() => setPlusMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Radio className="w-4 h-4 text-sky-600 shrink-0" />
                      <span>New Channel</span>
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={mobileQuery}
              onChange={(e) => setMobileQuery(e.target.value)}
              placeholder="Search chats, groups, channels..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            {(
              [
                ['all', 'All'],
                ['unread', 'Unread'],
                ['groups', 'Groups'],
                ['channels', 'Channels'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setMobileFilter(key)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  mobileFilter === key
                    ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-900">
          {listLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="flex items-center gap-3 animate-pulse">
                  <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-800" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : mobileItems.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <MessageSquare className="w-10 h-10 text-sky-600 mx-auto" />
              <p className="mt-3 text-base font-semibold text-slate-900 dark:text-white">No conversations yet</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Find people by their @username or discover public channels.
              </p>
              <Link
                to="/search"
                className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-medium"
              >
                <Compass className="w-4 h-4" />
                <span>Explore ChatBoat</span>
              </Link>
            </div>
          ) : (
            mobileItems.map((item) => (
              <Link
                key={item.id}
                to={item.to}
                className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors"
              >
                <Avatar src={item.avatar} name={item.title} size="md" isOnline={item.isOnline} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <EntityName
                      name={item.title}
                      isOfficial={item.isOfficial}
                      isVerified={item.isVerified}
                      badgeSize={14}
                      nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-400 tabular-nums shrink-0">
                      {formatRelativeTime(item.ts)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</p>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.muted && <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                      {item.pinned && <Pin className="w-3.5 h-3.5 text-sky-500" />}
                      {item.unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-sky-600 text-white text-[11px] font-bold tabular-nums flex items-center justify-center">
                          {item.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

      {/* Desktop Center Empty/Welcome Workspace */}
      <div className="hidden lg:flex flex-1 items-center justify-center p-8 overflow-y-auto">
        <div className="max-w-xl w-full text-center space-y-6">
          <div className="inline-flex">
            <ChatBoatLogo size={64} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Welcome aboard, {user?.displayName}
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Select a conversation from the left sidebar, or start a new private chat, group, or public channel.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-left">
            <Link
              to="/search"
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
            >
              <Compass className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">Global Search</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Find people, public groups & channels
              </p>
            </Link>

            <Link
              to="/groups/new"
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
            >
              <Users className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">Create Group</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Public or invite-only private room
              </p>
            </Link>

            <Link
              to="/channels/new"
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
            >
              <Radio className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">Launch Channel</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Public broadcast to subscribers
              </p>
            </Link>
          </div>

          <p className="text-xs text-slate-400 dark:text-slate-500">
            Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono">Ctrl+K</kbd> anytime to search globally.
          </p>
        </div>
      </div>
    </div>
  );
}

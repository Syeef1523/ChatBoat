import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download, Lock, MessageSquare, Moon, Radio, Sun, Users } from 'lucide-react';
import { ChatBoatLogo } from '../components/ChatBoatLogo';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch } from '../lib/api';

interface PublicStats {
  usersCount: number;
  publicGroupsCount: number;
  channelsCount: number;
  messagesCount: number;
  apkDownloadUrl?: string;
}

export function LandingPage() {
  const { user } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { showToast } = useToast();
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    apiFetch<PublicStats>('/api/stats/public')
      .then(setStats)
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <ChatBoatLogo size={32} />
            <span className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              ChatBoat
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <Link to="/search" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0">
              Explore
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle light or dark theme"
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to={user ? '/app' : '/register'}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <span>{user ? 'Open ChatBoat' : 'Create Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero + Compact App Features */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-sm font-medium text-sky-600 dark:text-sky-400">
                Sail Into Conversations
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.6rem)', textWrap: 'balance' }}
              >
                Fast, ocean-clear messaging built for real communities.
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                ChatBoat pairs instant one-to-one messaging with public broadcast channels, private
                invitation groups, and verified 6-character handles — unified across desktop and mobile.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <Link
                  to={user ? '/app' : '/register'}
                  className="px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm shadow-sky-600/20"
                >
                  <span>{user ? 'Open Messaging Workspace' : 'Start Sailing Free'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                {!user && (
                  <Link
                    to="/login"
                    className="px-6 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium text-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    Sign In
                  </Link>
                )}
              </div>
            </div>

            {/* Compact 4-Feature Grid (01–04) */}
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  01. Private Conversations
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Real-time messaging and photos with replies, reactions, edits, forwarding, and read receipts.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  02. Public & Private Groups
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Collaborate with role-based admins, member permissions, and invite-only private rooms.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Radio className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  03. Broadcast Channels
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Publish updates to subscribers with admin controls, shareable links, and pinned posts.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  04. Verified 6-Char Handles
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Clean usernames with letters, numbers, and underscores, plus search and user blocking.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2.5">
            <ChatBoatLogo size={24} />
            <span className="font-display font-semibold text-slate-900 dark:text-white">ChatBoat</span>
            <span aria-hidden="true">·</span>
            <span>Sail Into Conversations</span>
          </div>
          <div className="flex items-center gap-6">
            {stats?.apkDownloadUrl ? (
              <a
                href={stats.apkDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                download
                className="inline-flex items-center gap-1.5 font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download APK</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => showToast('APK download link is not available yet.', 'info')}
                className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download APK</span>
              </button>
            )}
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-white">
              Login
            </Link>
            <Link to="/register" className="hover:text-slate-900 dark:hover:text-white">
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

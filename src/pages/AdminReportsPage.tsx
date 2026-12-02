import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  ChevronRight,
  ExternalLink,
  Flag,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type { ReportItem, UserPublic } from '../types/chatboat';
import { AdminNav } from './AdminDashboardPage';
import { Avatar } from '../components/Avatar';
import { EntityName } from '../components/EntityBadges';

interface EnrichedReport extends ReportItem {
  reporterName?: string;
  reporterUsername?: string;
}

interface ReportedUserGroup {
  targetId: string;
  user: UserPublic | null;
  targetLabel: string;
  isBanned: boolean;
  totalReports: number;
  openReports: number;
  latestReportAt: number;
  reasonCounts: Array<{ reason: string; count: number }>;
  reports: EnrichedReport[];
}

export function AdminReportsPage() {
  const { targetId } = useParams<{ targetId?: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [reportedUsers, setReportedUsers] = useState<ReportedUserGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [updatingReportId, setUpdatingReportId] = useState<string | null>(null);
  const [togglingBan, setTogglingBan] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ reportedUsers: ReportedUserGroup[] }>('/api/admin/reports');
      setReportedUsers(res.reportedUsers || []);
    } catch {
      showToast('Failed to load reports', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!user?.isOwner) {
      navigate('/app');
      return;
    }
    void loadReports();
  }, [user?.isOwner, navigate, loadReports]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return reportedUsers;
    return reportedUsers.filter((entry) => {
      const name = entry.user?.displayName.toLowerCase() || '';
      const uname = entry.user?.username.toLowerCase() || entry.targetLabel.toLowerCase();
      return name.includes(q) || uname.includes(q) || entry.targetId.toLowerCase() === q;
    });
  }, [reportedUsers, query]);

  const selectedEntry = useMemo(
    () => (targetId ? reportedUsers.find((entry) => entry.targetId === targetId) || null : null),
    [reportedUsers, targetId]
  );

  const updateReportStatus = async (reportId: string, status: 'reviewed' | 'dismissed') => {
    setUpdatingReportId(reportId);
    try {
      await apiFetch<{ report: ReportItem }>(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setReportedUsers((prev) =>
        prev.map((entry) => {
          const updatedReports = entry.reports.map((r) =>
            r.reportId === reportId ? { ...r, status } : r
          );
          return {
            ...entry,
            reports: updatedReports,
            openReports: updatedReports.filter((r) => r.status === 'open').length,
          };
        })
      );
      showToast(`Report marked as ${status}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update report', 'error');
    } finally {
      setUpdatingReportId(null);
    }
  };

  const toggleBanUser = async (entry: ReportedUserGroup) => {
    if (!entry.user || entry.user.isBot) return;
    setTogglingBan(true);
    try {
      const nextBanned = !entry.isBanned;
      await apiFetch(`/api/admin/users/${entry.targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isBanned: nextBanned }),
      });
      setReportedUsers((prev) =>
        prev.map((item) =>
          item.targetId === entry.targetId ? { ...item, isBanned: nextBanned } : item
        )
      );
      showToast(nextBanned ? 'User banned.' : 'User unbanned.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setTogglingBan(false);
    }
  };

  if (!user?.isOwner) return null;

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <AdminNav />

        {targetId ? (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => navigate('/admin/reports')}
              className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Reported Users</span>
            </button>

            {loading ? (
              <div className="h-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
            ) : !selectedEntry ? (
              <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <Flag className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
                  No reports found for this user
                </p>
              </div>
            ) : (
              <>
                {/* Reported User Summary Card */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <Avatar
                        src={selectedEntry.user?.photoURL}
                        name={selectedEntry.user?.displayName || selectedEntry.targetLabel}
                        size="lg"
                        isOnline={selectedEntry.user?.isOnline}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <EntityName
                            name={selectedEntry.user?.displayName || selectedEntry.targetLabel}
                            isOfficial={selectedEntry.user?.isOfficial}
                            isVerified={selectedEntry.user?.isVerified}
                            badgeSize={16}
                            nameClassName="text-lg font-display font-bold text-slate-900 dark:text-white"
                          />
                          {selectedEntry.isBanned && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300">
                              Banned
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-sky-600 dark:text-sky-400">
                          @{selectedEntry.user?.username || selectedEntry.targetLabel.replace(/^@/, '')}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                          <span className="px-2.5 py-0.5 rounded-full bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-semibold tabular-nums">
                            Total Reports: {selectedEntry.totalReports}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-semibold tabular-nums">
                            Open: {selectedEntry.openReports}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                      {selectedEntry.user && (
                        <Link
                          to={`/u/${selectedEntry.user.username}`}
                          className="flex-1 sm:flex-initial px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>View Profile</span>
                        </Link>
                      )}
                      {selectedEntry.user && !selectedEntry.user.isBot && selectedEntry.targetId !== user.uid && (
                        <button
                          type="button"
                          disabled={togglingBan}
                          onClick={() => void toggleBanUser(selectedEntry)}
                          className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                            selectedEntry.isBanned
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-red-600 hover:bg-red-700 text-white'
                          }`}
                        >
                          {selectedEntry.isBanned ? (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Ban className="w-3.5 h-3.5" />
                          )}
                          <span>{selectedEntry.isBanned ? 'Unban User' : 'Ban User'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Report Subjects Breakdown */}
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                      Reported Subjects ({selectedEntry.reasonCounts.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {selectedEntry.reasonCounts.map((rc) => (
                        <div
                          key={rc.reason}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2"
                        >
                          <Flag className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          <span>{rc.reason}</span>
                          <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 text-[11px] font-semibold text-red-600 dark:text-red-400 tabular-nums">
                            {rc.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Individual Reports List */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    All Reports ({selectedEntry.reports.length})
                  </h2>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedEntry.reports.map((r) => (
                      <div key={r.reportId} className="py-4 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                            <Flag className="w-3.5 h-3.5 text-red-500 shrink-0" />
                            <span>{r.reason}</span>
                          </span>
                          <span className="text-xs text-slate-400 tabular-nums">
                            {formatRelativeTime(r.createdAt)}
                          </span>
                        </div>

                        {r.details && (
                          <p className="text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2 break-words">
                            {r.details}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span>
                              Reported by{' '}
                              <span className="font-mono text-slate-700 dark:text-slate-300">
                                @{r.reporterUsername || r.reporterId}
                              </span>
                            </span>
                            <span>·</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                                r.status === 'open'
                                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                  : r.status === 'reviewed'
                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {r.status}
                            </span>
                          </div>

                          {r.status === 'open' && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={updatingReportId === r.reportId}
                                onClick={() => void updateReportStatus(r.reportId, 'reviewed')}
                                className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50"
                              >
                                Mark Reviewed
                              </button>
                              <button
                                type="button"
                                disabled={updatingReportId === r.reportId}
                                onClick={() => void updateReportStatus(r.reportId, 'dismissed')}
                                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium disabled:opacity-50"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative max-w-md w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search reported users by @username or name..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-base sm:text-sm"
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Showing {filteredUsers.length} reported {filteredUsers.length === 1 ? 'user' : 'users'}
              </p>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-20 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="py-16 px-4 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <Flag className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
                  {query.trim() ? 'No matching reported users' : 'No users have been reported yet'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Only users with at least one submitted report appear in this list.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredUsers.map((entry) => (
                  <Link
                    key={entry.targetId}
                    to={`/admin/reports/${entry.targetId}`}
                    className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-700 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <Avatar
                        src={entry.user?.photoURL}
                        name={entry.user?.displayName || entry.targetLabel}
                        size="md"
                        isOnline={entry.user?.isOnline}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <EntityName
                            name={entry.user?.displayName || entry.targetLabel}
                            isOfficial={entry.user?.isOfficial}
                            isVerified={entry.user?.isVerified}
                            badgeSize={15}
                            nameClassName="text-sm font-semibold text-slate-900 dark:text-white"
                          />
                          {entry.isBanned && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300">
                              Banned
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-sky-600 dark:text-sky-400 truncate">
                          @{entry.user?.username || entry.targetLabel.replace(/^@/, '')}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-[11px] font-semibold tabular-nums">
                            {entry.totalReports} {entry.totalReports === 1 ? 'report' : 'reports'}
                          </span>
                          {entry.openReports > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-semibold tabular-nums">
                              {entry.openReports} open
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            · {entry.reasonCounts.slice(0, 2).map((rc) => rc.reason).join(', ')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-slate-400">
                      <span className="hidden sm:inline text-xs tabular-nums">
                        {formatRelativeTime(entry.latestReportAt)}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

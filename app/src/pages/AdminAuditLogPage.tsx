import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, formatRelativeTime } from '../lib/api';
import type { AdminLog } from '../types/chatboat';
import { AdminNav } from './AdminDashboardPage';

export function AdminAuditLogPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.isOwner) {
      navigate('/app');
      return;
    }
    apiFetch<{ logs: AdminLog[] }>('/api/admin/logs')
      .then((res) => setLogs(res.logs || []))
      .catch(() => showToast('Failed to load audit log', 'error'))
      .finally(() => setLoading(false));
  }, [user?.isOwner, navigate, showToast]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (log) =>
        log.action.toLowerCase().includes(q) ||
        log.targetLabel.toLowerCase().includes(q) ||
        log.actorUsername.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
    );
  }, [logs, query]);

  if (!user?.isOwner) return null;

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <AdminNav />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-sky-600" />
              <span>Admin Audit Log</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Immutable record of administrative actions across ChatBoat
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter logs by action or target..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              {query.trim() ? 'No audit entries match your search.' : 'No administrative actions recorded yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLogs.map((log) => (
                <div key={log.logId} className="py-3.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {log.action} · {log.targetLabel}
                    </span>
                    <span className="text-slate-400 tabular-nums">{formatRelativeTime(log.createdAt)}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 break-words">
                    @{log.actorUsername}: {log.details}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

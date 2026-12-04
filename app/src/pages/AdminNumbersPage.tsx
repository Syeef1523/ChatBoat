import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Copy,
  KeyRound,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, formatRelativeTime } from '../lib/api';
import { OWNER_PHONE_FORMATTED, OWNER_USER_ID } from '../lib/phone';
import type { UnknownNumberOtpRecord, VirtualNumberRecord } from '../types/chatboat';
import { ConfirmDialog } from '../components/Modals';
import { AdminNav } from './AdminDashboardPage';

export function AdminNumbersPage() {
  const { user, subscribeWs } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [ownerNumber, setOwnerNumber] = useState(OWNER_PHONE_FORMATTED);
  const [virtualNumbers, setVirtualNumbers] = useState<VirtualNumberRecord[]>([]);
  const [otps, setOtps] = useState<UnknownNumberOtpRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [localDigits, setLocalDigits] = useState('');
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);
  const [pendingDeleteNumber, setPendingDeleteNumber] = useState<VirtualNumberRecord | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch<{
        ownerNumber: string;
        virtualNumbers: VirtualNumberRecord[];
        otps: UnknownNumberOtpRecord[];
      }>('/api/admin/virtual-numbers');
      if (res.ownerNumber) setOwnerNumber(res.ownerNumber);
      setVirtualNumbers(res.virtualNumbers || []);
      setOtps(res.otps || []);
    } catch (err) {
      if (!silent) {
        showToast(err instanceof Error ? err.message : 'Failed to load +888 numbers', 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!user?.isOwner) {
      navigate('/app');
      return;
    }
    void loadData(false);
    const poll = setInterval(() => void loadData(true), 3500);
    const unsub = subscribeWs('admin:otp', () => {
      void loadData(true);
      showToast('New +888 verification OTP received!', 'info');
    });
    return () => {
      clearInterval(poll);
      unsub();
    };
  }, [user?.isOwner, navigate, loadData, subscribeWs, showToast]);

  if (!user?.isOwner) return null;

  const copyValue = async (text: string, label = 'Copied!') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedValue(text);
      showToast(label, 'success');
      setTimeout(() => setCopiedValue((prev) => (prev === text ? null : prev)), 1800);
    } catch {
      showToast('Could not copy to clipboard.', 'error');
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = localDigits.replace(/\D/g, '');
    if (digits.length < 6 || digits.length > 10) {
      showToast('Enter 6–10 digits after +888 (example: 123 456).', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch<{ created: VirtualNumberRecord[] }>('/api/admin/virtual-numbers', {
        method: 'POST',
        body: JSON.stringify({ localDigits: digits, note: note.trim(), random: false }),
      });
      setLocalDigits('');
      setNote('');
      showToast(`Created ${res.created[0]?.formattedNumber || '+888 number'}`, 'success');
      await loadData(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create number', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleGenerateRandom = async (count: number) => {
    setCreating(true);
    try {
      const res = await apiFetch<{ created: VirtualNumberRecord[] }>('/api/admin/virtual-numbers', {
        method: 'POST',
        body: JSON.stringify({ random: true, count, note: note.trim() }),
      });
      setNote('');
      showToast(`Generated ${res.created.length} +888 number(s).`, 'success');
      await loadData(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to generate numbers', 'error');
    } finally {
      setCreating(false);
    }
  };

  const performDeleteNumber = async (rec: VirtualNumberRecord) => {
    setDeletingKey(rec.numberNormalized);
    try {
      const res = await apiFetch<{
        ok: boolean;
        wasUsed?: boolean;
        removedFromUsername?: string | null;
      }>(`/api/admin/virtual-numbers/${encodeURIComponent(rec.numberNormalized)}`, {
        method: 'DELETE',
      });
      setVirtualNumbers((prev) => prev.filter((v) => v.numberNormalized !== rec.numberNormalized));
      setPendingDeleteNumber(null);
      if (res.wasUsed && res.removedFromUsername) {
        showToast(
          `Deleted ${rec.formattedNumber}, removed it from @${res.removedFromUsername}, and sent them a notification.`,
          'info'
        );
      } else {
        showToast(`Deleted ${rec.formattedNumber}.`, 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete number', 'error');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDismissOtp = async (otpId: string) => {
    try {
      await apiFetch(`/api/admin/virtual-numbers/otps/${encodeURIComponent(otpId)}`, {
        method: 'DELETE',
      });
      setOtps((prev) => prev.filter((o) => o.otpId !== otpId));
    } catch {
      // ignore
    }
  };

  const now = Date.now();
  const activeOtpCount = otps.filter((o) => !o.used && o.expiresAt > now).length;

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <AdminNav />

        {/* Owner Reserved Number & ID Banner */}
        <section className="rounded-2xl bg-gradient-to-br from-amber-50 to-sky-50 dark:from-amber-950/30 dark:to-sky-950/30 border border-amber-200/80 dark:border-amber-800/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Owner Identity & Reserved Number</span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Your reserved Unknown Country number is{' '}
              <span className="font-mono font-bold text-slate-900 dark:text-white">{ownerNumber}</span> and your
              User ID is <span className="font-mono font-bold text-slate-900 dark:text-white">{OWNER_USER_ID}</span>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void copyValue(ownerNumber, 'Owner phone number copied!')}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold inline-flex items-center gap-1.5 hover:border-sky-400"
            >
              {copiedValue === ownerNumber ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{ownerNumber}</span>
            </button>
            <button
              type="button"
              onClick={() => void copyValue(OWNER_USER_ID, 'Owner User ID copied!')}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold inline-flex items-center gap-1.5 hover:border-sky-400"
            >
              {copiedValue === OWNER_USER_ID ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>ID: {OWNER_USER_ID}</span>
            </button>
          </div>
        </section>

        {/* Live 6-Digit OTP Inbox */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-sky-600" />
                <span>Incoming +888 Verification OTPs</span>
                {activeOtpCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white text-xs font-bold tabular-nums">
                    {activeOtpCount} active
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                When a friend enters a valid +888 number to register or add a number in Settings, their 6-digit OTP appears here automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadData(false)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {otps.length === 0 ? (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500">
              No +888 OTP requests yet. Share an issued +888 number with a friend to receive their 6-digit verification code here.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {otps.map((otp) => {
                const expired = otp.expiresAt <= now;
                const isActive = !otp.used && !expired;
                return (
                  <div
                    key={otp.otpId}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      isActive
                        ? 'border-sky-300 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                          {otp.formattedNumber}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {otp.purpose === 'settings' ? 'Settings Phone Change' : 'Account Registration'} ·{' '}
                          {formatRelativeTime(otp.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                            otp.used
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : expired
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                : 'bg-sky-600 text-white'
                          }`}
                        >
                          {otp.used ? 'Verified' : expired ? 'Expired' : 'Active'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDismissOtp(otp.otpId)}
                          title="Dismiss OTP log"
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-xl px-3.5 py-2 border border-slate-200 dark:border-slate-800">
                      <span className="text-xl font-mono font-bold tracking-[0.25em] text-slate-900 dark:text-white">
                        {otp.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyValue(otp.code, `OTP ${otp.code} copied!`)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 hover:bg-sky-100 dark:hover:bg-sky-900/40"
                      >
                        {copiedValue === otp.code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                      Requester: <span className="font-medium">{otp.requestedByLabel || 'New User'}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Issue New +888 Numbers */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Phone className="w-4 h-4 text-sky-600" />
              <span>Create Unknown Country (+888) Numbers</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Issue custom or random +888 numbers (example: +888 123 456) to share with friends for creating accounts.
            </p>
          </div>

          <form onSubmit={handleCreateCustom} className="grid sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-500 mb-1">Custom Digits after +888</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-500">
                  +888
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={localDigits}
                  onChange={(e) => setLocalDigits(e.target.value.replace(/[^\d\s]/g, ''))}
                  placeholder="123 456"
                  className="w-full pl-12 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-500 mb-1">Friend Label / Note (optional)</label>
              <input
                type="text"
                maxLength={80}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. For Alex"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="sm:col-span-3 flex gap-2">
              <button
                type="submit"
                disabled={creating || !localDigits.trim()}
                className="w-full flex-1 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Create</span>
              </button>
            </div>
          </form>

          <div className="grid sm:grid-cols-12 gap-2.5 items-center pt-3 border-t border-slate-100 dark:border-slate-800">
            <span className="sm:col-span-9 text-xs text-slate-500">Quick random number:</span>
            <div className="sm:col-span-3 flex">
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleGenerateRandom(1)}
                className="w-full flex-1 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Random +888</span>
              </button>
            </div>
          </div>
        </section>

        {/* Issued Numbers Directory */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Issued +888 Numbers ({virtualNumbers.length})
            </h2>
          </div>

          {virtualNumbers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No friend +888 numbers created yet. Create a custom number or generate one above.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {virtualNumbers.map((rec) => (
                <div
                  key={rec.numberNormalized}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-sm text-slate-900 dark:text-white">
                        {rec.formattedNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyValue(rec.formattedNumber, `Copied ${rec.formattedNumber}`)}
                        className="p-1 rounded-md text-slate-400 hover:text-sky-600"
                        title="Copy number"
                      >
                        {copiedValue === rec.formattedNumber ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          rec.status === 'available'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {rec.status === 'available'
                          ? 'Available'
                          : rec.assignedUsername
                            ? `Claimed by @${rec.assignedUsername}`
                            : 'Claimed'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {rec.note ? `${rec.note} · ` : ''}Created {formatRelativeTime(rec.createdAt)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={deletingKey === rec.numberNormalized}
                    onClick={() => {
                      if (rec.status === 'used') {
                        setPendingDeleteNumber(rec);
                      } else {
                        void performDeleteNumber(rec);
                      }
                    }}
                    className="w-full sm:w-auto sm:min-w-[116px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/50 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{deletingKey === rec.numberNormalized ? 'Deleting...' : 'Delete'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteNumber)}
        title="Delete Used +888 Number?"
        message={
          pendingDeleteNumber
            ? `Deleting ${pendingDeleteNumber.formattedNumber} will immediately remove this number from ${
                pendingDeleteNumber.assignedUsername ? `@${pendingDeleteNumber.assignedUsername}'s` : "the user's"
              } account and send them a notification.`
            : ''
        }
        confirmLabel="Delete & Notify"
        destructive
        loading={Boolean(pendingDeleteNumber && deletingKey === pendingDeleteNumber.numberNormalized)}
        onConfirm={() => {
          if (pendingDeleteNumber) void performDeleteNumber(pendingDeleteNumber);
        }}
        onCancel={() => {
          if (!deletingKey) setPendingDeleteNumber(null);
        }}
      />
    </div>
  );
}

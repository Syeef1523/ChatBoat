import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff, KeyRound, Loader2, Phone, ShieldCheck, X } from 'lucide-react';
import { ChatBoatLogo } from '../components/ChatBoatLogo';
import { ApiError, apiFetch, setSessionToken } from '../lib/api';
import { COUNTRY_CODES, parsePhoneInput, UNKNOWN_COUNTRY_CODE } from '../lib/phone';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { UserPrivate } from '../types/chatboat';

export function RegisterPage() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [countryCode, setCountryCode] = useState('+880');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    valid?: boolean;
    available?: boolean;
    reason?: string | null;
  }>({ checking: false });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isOwnerEmail = email.trim().toLowerCase() === 'syeef021@gmail.com';
  const selectedCountry = COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0];
  const parsedPhonePreview = parsePhoneInput(countryCode, phoneNumber);
  const isOwnerReservedNumber =
    isOwnerEmail && parsedPhonePreview.ok && parsedPhonePreview.normalized === '+888000000';
  const requiresUnknownOtp = countryCode === UNKNOWN_COUNTRY_CODE && !isOwnerReservedNumber;

  useEffect(() => {
    setOtpSent(false);
    setOtpCode('');
  }, [countryCode, phoneNumber]);

  useEffect(() => {
    const trimmed = username.trim();
    if (!trimmed) {
      setUsernameStatus({ checking: false });
      return;
    }
    const validFormat = isOwnerEmail ? /^[A-Za-z0-9_]{4,32}$/.test(trimmed) : /^[A-Za-z0-9_]{6}$/.test(trimmed);
    if (!validFormat) {
      setUsernameStatus({
        checking: false,
        valid: false,
        available: false,
        reason: isOwnerEmail
          ? 'Owner username must be 4–32 characters using only letters, numbers, and underscores (_).'
          : 'Must be 6 characters using only letters, numbers, and underscores (_).',
      });
      return;
    }

    setUsernameStatus({ checking: true });
    const timer = setTimeout(() => {
      apiFetch<{ valid: boolean; available: boolean; reason: string | null }>(
        `/api/users/check-username?username=${encodeURIComponent(trimmed)}&email=${encodeURIComponent(email.trim())}`
      )
        .then((res) => setUsernameStatus({ checking: false, ...res }))
        .catch(() => setUsernameStatus({ checking: false }));
    }, 280);
    return () => clearTimeout(timer);
  }, [username, email, isOwnerEmail]);

  const requestUnknownCountryOtp = async () => {
    setError('');
    const parsed = parsePhoneInput(countryCode, phoneNumber);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    setRequestingOtp(true);
    try {
      const res = await apiFetch<{
        otpRequired?: boolean;
        otpSent?: boolean;
        ownerReserved?: boolean;
        message?: string;
      }>('/api/auth/request-phone-otp', {
        method: 'POST',
        body: JSON.stringify({
          countryCode,
          phoneNumber,
          purpose: 'register',
          displayName,
          email,
          username,
        }),
      });
      if (res.otpRequired && res.otpSent) {
        setOtpSent(true);
        showToast('6-digit OTP sent to Admin Panel!', 'success');
      } else {
        setOtpSent(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request OTP');
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const validFormat = isOwnerEmail
      ? /^[A-Za-z0-9_]{4,32}$/.test(username.trim())
      : /^[A-Za-z0-9_]{6}$/.test(username.trim());
    if (!validFormat) {
      setError(
        isOwnerEmail
          ? 'Owner username must be 4–32 characters (letters, numbers, and underscore _ only).'
          : 'Username must be 6 characters (letters, numbers, and underscore _ only).'
      );
      return;
    }

    const parsedPhone = parsePhoneInput(countryCode, phoneNumber);
    if (!parsedPhone.ok) {
      setError(parsedPhone.error);
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (requiresUnknownOtp && !otpSent) {
      await requestUnknownCountryOtp();
      return;
    }

    if (requiresUnknownOtp && !/^\d{6}$/.test(otpCode.trim())) {
      setError('Please enter the 6-digit OTP sent to the Admin Panel.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        user?: UserPrivate;
        sessionToken?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName,
          email,
          username,
          countryCode,
          phoneNumber,
          otpCode: requiresUnknownOtp ? otpCode.trim() : undefined,
          password,
          confirmPassword,
        }),
      });
      if (!res?.user) {
        throw new ApiError('Unable to reach authentication service. Please refresh and retry.', 502, 'NO_BACKEND');
      }
      if (res.sessionToken) {
        setSessionToken(res.sessionToken);
      }
      setUser(res.user);
      showToast('Account created! Complete your profile setup.', 'success');
      navigate('/setup-profile');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center py-10 px-4">
      <div className="max-w-md w-full mx-auto">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <ChatBoatLogo size={40} />
            <span className="text-2xl font-display font-bold text-slate-900 dark:text-white">ChatBoat</span>
          </Link>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Sail Into Conversations — Create your account</p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          {error && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name / Display Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={64}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Alex Rivera"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {isOwnerEmail ? 'Owner Username (4–32 chars)' : '6-Character Username'}
                </label>
                <span className="text-xs text-slate-400">
                  {isOwnerEmail ? 'A–Z, 0–9, _ only' : 'e.g. chat_1, elvan0'}
                </span>
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">@</span>
                <input
                  type="text"
                  required
                  maxLength={isOwnerEmail ? 32 : 6}
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, '').toLowerCase())}
                  placeholder={isOwnerEmail ? 'syeef_1' : 'chat_1'}
                  className="w-full pl-8 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {usernameStatus.checking ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                  ) : usernameStatus.valid && usernameStatus.available ? (
                    <Check className="w-4 h-4 text-emerald-500" />
                  ) : username && usernameStatus.valid === false ? (
                    <X className="w-4 h-4 text-red-500" />
                  ) : null}
                </span>
              </div>
              {usernameStatus.reason && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{usernameStatus.reason}</p>
              )}
              {usernameStatus.valid && usernameStatus.available && (
                <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                  @{username.toLowerCase()} is available.
                </p>
              )}
            </div>

            {/* Phone Number Section */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-sky-600" />
                  <span>Phone Number</span>
                </label>
                <span className="text-xs text-slate-400">
                  Ex: {selectedCountry.code} {selectedCountry.example}
                </span>
              </div>

              <div className="flex gap-2">
                <select
                  aria-label="Country code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-[44%] min-w-[140px] px-2.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.isUnknown ? `${c.code} · Unknown Country` : `${c.code} · ${c.name}`}
                    </option>
                  ))}
                </select>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder={selectedCountry.example}
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>

              {countryCode === UNKNOWN_COUNTRY_CODE && (
                <div className="mt-2 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Unknown Country (+888) Number</span>
                  </div>
                  <p className="leading-relaxed">
                    {isOwnerReservedNumber
                      ? 'Owner reserved number (+888 000 000) detected — no friend OTP required.'
                      : 'Only numbers issued from the ChatBoat Admin Panel work with +888. A 6-digit OTP will be sent to the Admin Panel to verify.'}
                  </p>
                </div>
              )}

              {requiresUnknownOtp && otpSent && (
                <div className="mt-3 p-3.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Enter 6-Digit Admin OTP</span>
                    </label>
                    <button
                      type="button"
                      disabled={requestingOtp}
                      onClick={() => void requestUnknownCountryOtp()}
                      className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline disabled:opacity-50"
                    >
                      {requestingOtp ? 'Sending...' : 'Resend OTP'}
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit OTP from Admin Panel"
                    className="w-full px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                  <p className="text-[11px] text-sky-700 dark:text-sky-300">
                    The 6-digit OTP was sent to the ChatBoat Admin Panel for{' '}
                    <span className="font-mono font-semibold">
                      {parsedPhonePreview.ok ? parsedPhonePreview.formatted : `${countryCode} ${phoneNumber}`}
                    </span>
                    .
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || requestingOtp}
              className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {requestingOtp
                ? 'Sending OTP to Admin...'
                : submitting
                  ? 'Creating Account...'
                  : requiresUnknownOtp && !otpSent
                    ? 'Send OTP to Admin & Continue'
                    : requiresUnknownOtp && otpSent
                      ? 'Verify OTP & Create Account'
                      : 'Create Account'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Already have a ChatBoat account?{' '}
            <Link to="/login" className="text-sky-600 dark:text-sky-400 font-medium hover:underline">
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

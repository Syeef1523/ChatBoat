import React, { useEffect, useState } from 'react';
import { Bell, ShieldCheck, Download, Code, Smartphone, CheckCircle2 } from 'lucide-react';
import { ChatBoatLogo } from '../components/ChatBoatLogo';

export function AndroidAppBuilderGuide() {
  const [fcmToken, setFcmToken] = useState('fcm_token_sample_org_chatboat_messenger_v112');
  const [pushStatus, setPushStatus] = useState<'idle' | 'registered' | 'simulated'>('idle');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  const simulateBackgroundNotification = () => {
    setPushStatus('simulated');
    if (typeof Notification !== 'undefined') {
      if (Notification.permission === 'granted') {
        new Notification('ChatBoat Messenger', {
          body: 'New background message received via chatboat.orgs.bd',
          icon: '/favicon.svg',
        });
      } else {
        Notification.requestPermission().then((perm) => {
          if (perm === 'granted') {
            new Notification('ChatBoat Messenger', {
              body: 'New background message received via chatboat.orgs.bd',
              icon: '/favicon.svg',
            });
          }
        });
      }
    }
    setTimeout(() => setPushStatus('idle'), 4000);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-50 dark:bg-slate-950">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <ChatBoatLogo size={42} />
          <div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              ChatBoat Android App Bundle (v1.1.2)
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Package: <code className="font-mono text-sky-600 dark:text-sky-400">org.chatboat.messenger</code> · Base URL: <code className="font-mono text-sky-600 dark:text-sky-400">chatboat.orgs.bd</code>
            </p>
          </div>
        </div>

        {/* Push Notification Simulator Card */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Background &amp; Offline Push Notification System
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Standard leveled push notification service working even when the app is closed.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">FCM Registration Token:</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(fcmToken);
                  alert('FCM Token copied to clipboard!');
                }}
                className="text-sky-600 dark:text-sky-400 font-semibold hover:underline"
              >
                Copy Token
              </button>
            </div>
            <input
              type="text"
              readOnly
              value={fcmToken}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-700 dark:text-slate-300 select-all"
            />

            <div className="pt-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={simulateBackgroundNotification}
                className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Bell className="w-4 h-4" />
                <span>Test Background Notification</span>
              </button>
              {pushStatus === 'simulated' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 animate-pulse">
                  <CheckCircle2 className="w-4 h-4" /> Notification Dispatched!
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Google AI Studio Android Prompt Card */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Code className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Google AI Studio / Android Studio Generation Prompt
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Copy this prompt and provide the <code className="font-mono">/app</code> folder to generate your .apk and .aab files.
              </p>
            </div>
          </div>

          <div className="relative">
            <textarea
              readOnly
              rows={8}
              value={`You are an expert Android Kotlin & Jetpack Compose engineer. Using the attached ChatBoat project files in the /app folder, generate a production-ready Android application package with the following specifications:
1. App Package Name: org.chatboat.messenger
2. App Version: 1.1.2 (VersionCode: 112)
3. Deep Links & Host: Configured for https://chatboat.orgs.bd with App Links verified.
4. Entry Point: Opens directly to the user registration / onboarding flow (skipping landing page).
5. Offline State: Implements a robust OfflineBanner checking connectivity to chatboat.orgs.bd every 1 second with auto-reconnect.
6. Push Notifications: Integrated Firebase Cloud Messaging (FCM) background service worker with custom app icon (/favicon.svg) and standard notification channels.
7. Output: Build and output the release .apk and .aab bundle files in an /app/outputs folder.`}
              className="w-full p-4 rounded-2xl bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed border border-slate-800 select-all resize-none"
            />
          </div>
        </div>

        {/* APK / AAB Output Folder Info */}
        <div className="rounded-3xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Ready for Build Generation
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                .apk and .aab files will be generated in <code className="font-mono text-sky-600 dark:text-sky-400">/app/outputs/chatboat-v1.1.2.apk</code>
              </p>
            </div>
          </div>
          <Link
            to="/register"
            className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap"
          >
            Launch Registration
          </Link>
        </div>
      </div>
    </div>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ChatBoatLogo } from '../components/ChatBoatLogo';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center">
      <ChatBoatLogo size={52} />
      <p className="mt-5 text-sm font-mono text-sky-600 dark:text-sky-400">404</p>
      <h1 className="mt-1 text-2xl font-display font-bold text-slate-900 dark:text-white">
        Page Not Found
      </h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md">
        The conversation, profile, or channel you are looking for does not exist or has been moved.
      </p>
      <Link
        to="/app"
        className="mt-6 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-2"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to ChatBoat</span>
      </Link>
    </div>
  );
}

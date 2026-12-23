import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Copy, Loader2, Menu, Phone, MapPin, Keyboard, X } from 'lucide-react';
import type {
  BotCommand,
  BotInlineKeyboardButton,
  BotInlineKeyboardMarkup,
  BotKeyboardButton,
  BotReplyKeyboardMarkup,
} from '../types/chatboat';
import { copyTextToClipboard } from '../lib/share';
import { useToast } from '../contexts/ToastContext';

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isInternalAppPath(raw: string): boolean {
  return /^\/(b|u|c|g|docs|app|chats|groups|channels)(\/|$|\?)/.test(raw);
}

export function InlineKeyboardView({
  markup,
  onCallback,
  isMine = false,
}: {
  markup: BotInlineKeyboardMarkup;
  onCallback: (data: string) => Promise<void> | void;
  isMine?: boolean;
}) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (!markup?.inline_keyboard?.length) return null;

  const handlePress = async (btn: BotInlineKeyboardButton, key: string) => {
    if (btn.url) {
      if (isInternalAppPath(btn.url)) {
        navigate(btn.url);
        return;
      }
      if (isSafeExternalUrl(btn.url)) {
        window.open(btn.url, '_blank', 'noopener,noreferrer');
      } else {
        showToast('Blocked unsafe button link.', 'error');
      }
      return;
    }
    if (btn.copy_text) {
      const value = typeof btn.copy_text === 'string' ? btn.copy_text : btn.copy_text.text;
      const ok = await copyTextToClipboard(value);
      showToast(ok ? 'Copied to clipboard!' : value, ok ? 'success' : 'info');
      return;
    }
    if (btn.callback_data) {
      setBusyKey(key);
      try {
        await onCallback(btn.callback_data);
      } finally {
        setBusyKey((prev) => (prev === key ? null : prev));
      }
    }
  };

  const rows = markup.inline_keyboard;

  return (
    <div
      className={`mt-1 w-full min-w-[200px] max-w-full flex flex-col gap-[3px] select-none ${
        isMine ? 'items-end' : 'items-start'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {rows.map((row, rIdx) => (
        <div key={rIdx} className="w-full flex items-stretch gap-[3px]">
          {row.map((btn, cIdx) => {
            const key = `${rIdx}-${cIdx}`;
            const isBusy = busyKey === key;
            const isLastRow = rIdx === rows.length - 1;
            const isFirstCol = cIdx === 0;
            const isLastCol = cIdx === row.length - 1;
            const cornerClass = [
              rIdx === 0 && isFirstCol ? 'rounded-tl-[10px]' : 'rounded-tl-[6px]',
              rIdx === 0 && isLastCol ? 'rounded-tr-[10px]' : 'rounded-tr-[6px]',
              isLastRow && isFirstCol ? 'rounded-bl-[14px]' : 'rounded-bl-[6px]',
              isLastRow && isLastCol ? 'rounded-br-[14px]' : 'rounded-br-[6px]',
            ].join(' ');

            return (
              <button
                key={key}
                type="button"
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  void handlePress(btn, key);
                }}
                className={`relative flex-1 min-w-0 min-h-[36px] px-2.5 py-1.5 ${cornerClass} bg-slate-900/[0.08] hover:bg-slate-900/[0.14] active:bg-slate-900/[0.2] dark:bg-white/[0.12] dark:hover:bg-white/[0.2] dark:active:bg-white/[0.26] backdrop-blur-md text-[13px] font-medium text-slate-900 dark:text-white flex items-center justify-center gap-1 transition-all active:scale-[0.985] cursor-pointer`}
              >
                {isBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600 dark:text-sky-300 shrink-0" />
                ) : (
                  <span className="truncate">{btn.text}</span>
                )}
                {btn.url && (
                  <ArrowUpRight
                    className="w-3 h-3 opacity-65 absolute top-1 right-1 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
                {btn.copy_text && (
                  <Copy
                    className="w-2.5 h-2.5 opacity-65 absolute top-1.5 right-1.5 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function ReplyKeyboardPanel({
  markup,
  onPressButton,
  onDismiss,
}: {
  markup: BotReplyKeyboardMarkup;
  onPressButton: (btn: BotKeyboardButton) => void;
  onDismiss?: () => void;
}) {
  if (!markup?.keyboard?.length) return null;
  const compact = markup.resize_keyboard !== false;

  return (
    <div
      data-composer-banner="true"
      className={`shrink-0 bg-[#ECEFF3] dark:bg-slate-900 border-t border-black/[0.08] dark:border-white/[0.08] px-2 pt-2 pb-2.5 ${
        compact ? 'max-h-[210px]' : 'max-h-[270px]'
      } overflow-y-auto`}
    >
      <div className="flex flex-col gap-1.5 max-w-2xl mx-auto">
        {markup.keyboard.map((row, rIdx) => (
          <div key={rIdx} className="flex items-stretch gap-1.5">
            {row.map((rawBtn, cIdx) => {
              const btn: BotKeyboardButton =
                typeof rawBtn === 'string' ? { text: rawBtn } : rawBtn;
              return (
                <button
                  key={`${rIdx}-${cIdx}`}
                  type="button"
                  onClick={() => onPressButton(btn)}
                  className={`flex-1 min-w-0 ${
                    compact ? 'min-h-[40px] py-2' : 'min-h-[48px] py-2.5'
                  } px-3 rounded-[10px] bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-slate-700 active:scale-[0.98] text-[13.5px] font-medium text-slate-900 dark:text-slate-100 shadow-[0_1px_1px_rgba(0,0,0,0.08)] border border-black/[0.04] dark:border-white/[0.06] flex items-center justify-center gap-1.5 transition-all cursor-pointer`}
                >
                  {btn.request_contact && <Phone className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />}
                  {btn.request_location && <MapPin className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />}
                  <span className="truncate">{btn.text}</span>
                </button>
              );
            })}
          </div>
        ))}
        {onDismiss && (
          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={onDismiss}
              className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 inline-flex items-center gap-1 px-2 py-0.5"
            >
              <X className="w-3 h-3" />
              <span>Hide keyboard</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function BotCommandsPopover({
  commands,
  filterText = '',
  botUsername,
  onSelectCommand,
  onClose,
}: {
  commands: BotCommand[];
  filterText?: string;
  botUsername?: string;
  onSelectCommand: (command: string) => void;
  onClose: () => void;
}) {
  if (!commands.length) return null;
  const query = filterText.trim().replace(/^\//, '').toLowerCase();
  const filtered = query
    ? commands.filter(
        (c) =>
          c.command.toLowerCase().includes(query) ||
          c.description.toLowerCase().includes(query)
      )
    : commands;

  if (filtered.length === 0) return null;

  return (
    <div
      data-composer-banner="true"
      className="shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] max-h-[240px] overflow-y-auto shadow-[0_-8px_24px_rgba(15,23,42,0.08)]"
    >
      <div className="px-3.5 py-2 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        <span>{botUsername ? `@${botUsername} Commands` : 'Bot Commands'}</span>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5"
          aria-label="Close commands menu"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
        {filtered.map((cmd) => (
          <button
            key={cmd.command}
            type="button"
            onClick={() => onSelectCommand(`/${cmd.command}`)}
            className="w-full px-3.5 py-2.5 flex items-baseline gap-2.5 text-left hover:bg-[#007AFF]/[0.06] dark:hover:bg-[#0A84FF]/[0.12] active:bg-[#007AFF]/[0.12] transition-colors cursor-pointer"
          >
            <span className="font-mono text-[13.5px] font-semibold text-[#007AFF] dark:text-[#0A84FF] shrink-0">
              /{cmd.command}
            </span>
            <span className="text-[13px] text-slate-600 dark:text-slate-300 truncate">
              {cmd.description}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Telegram-style three-line Menu button inside the message composer.
 */
export function BotMenuComposerButton({
  active,
  onClick,
  title = 'Commands Menu',
}: {
  active: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-expanded={active}
      className={`h-[30px] sm:h-[32px] px-2 rounded-full inline-flex items-center gap-1 text-[12px] font-semibold shrink-0 transition-all cursor-pointer ${
        active
          ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white'
          : 'bg-[#007AFF]/12 dark:bg-[#0A84FF]/20 text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#007AFF]/20 dark:hover:bg-[#0A84FF]/30'
      }`}
    >
      {active ? <X className="w-3.5 h-3.5 stroke-[2.5]" /> : <Menu className="w-3.5 h-3.5 stroke-[2.5]" />}
      <span className="hidden xs:inline">Menu</span>
    </button>
  );
}

export function BotKeyboardToggleButton({
  open,
  onClick,
}: {
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={open ? 'Hide Bot Keyboard' : 'Show Bot Keyboard'}
      aria-label={open ? 'Hide Bot Keyboard' : 'Show Bot Keyboard'}
      className={`w-[30px] h-[30px] rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
        open
          ? 'bg-[#007AFF]/15 dark:bg-[#0A84FF]/25 text-[#007AFF] dark:text-[#0A84FF]'
          : 'text-slate-500 dark:text-slate-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
      }`}
    >
      <Keyboard className="w-4 h-4" />
    </button>
  );
}

export function BotWelcomeCard({
  username,
  description,
  bio,
}: {
  displayName?: string;
  username: string;
  photoURL?: string;
  isVerified?: boolean;
  isOfficial?: boolean;
  description?: string;
  bio?: string;
}) {
  const body = description || bio || `Start chatting with @${username} to see what this bot can do.`;
  return (
    <div className="my-auto py-10 px-4 flex flex-col items-center justify-center">
      <div className="w-full max-w-[340px] rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-black/[0.06] dark:border-white/[0.08] shadow-sm p-5 space-y-1.5 text-left">
        <p className="text-[12px] font-semibold text-slate-900 dark:text-white">
          What can this bot do?
        </p>
        <p className="text-[13.5px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
          {body}
        </p>
      </div>
    </div>
  );
}

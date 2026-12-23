import React, { useId } from 'react';

export function OfficialBadge({
  size = 16,
  className = '',
  colorClassName = 'text-amber-500 dark:text-amber-400',
}: {
  size?: number;
  className?: string;
  colorClassName?: string;
  fallbackColorClassName?: string;
}) {
  const rawId = useId();
  const maskId = `cb-official-badge-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const resolvedColorClass = colorClassName.replace(/(^|\s)bg-/g, '$1text-');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Official"
      className={`inline-block shrink-0 ${resolvedColorClass} ${className}`}
    >
      <title>Official</title>
      <defs>
        <mask id={maskId}>
          {/* 8-point scalloped seal */}
          <g fill="#ffffff">
            <rect x="7.25" y="7.25" width="49.5" height="49.5" rx="8.5" />
            <rect x="7.25" y="7.25" width="49.5" height="49.5" rx="8.5" transform="rotate(45 32 32)" />
          </g>
          {/* Exact ChatBoat logo cutout */}
          <g transform="translate(32 32) scale(0.68) translate(-32.5 -32.4)" fill="#000000">
            {/* Main Sail */}
            <path d="M31 11C41.5 14.2 48.5 23.8 50.5 36.2L30.5 41.8C34.8 33.4 35.6 22.8 31 11Z" />
            {/* Fore Sail */}
            <path d="M30.5 18.5C27.5 25.4 20.5 33.2 13.5 39.2C19.6 38 24.8 38.4 28.8 39.8C31.8 33.8 32.5 26 30.5 18.5Z" />
            {/* Boat Hull & Ocean Wave */}
            <path d="M11 49.5C15.5 44.5 22.8 42.8 29.8 43.2C38.5 43.6 46.8 39.5 54 40.5C51.2 43.2 47.4 47.4 43.6 50.2C39.2 53.5 33.5 53.8 28.4 51.8C22.4 49.4 16.5 49.8 11 49.5Z" />
          </g>
        </mask>
      </defs>
      <rect width="64" height="64" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

export function OfficialVerificationNotice({ className = '' }: { className?: string }) {
  return (
    <div className={`pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 ${className}`}>
      <OfficialBadge
        size={20}
        colorClassName="text-zinc-400 dark:text-zinc-500"
      />
      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
        This ID has been verified as an official representative of ChatBoat.
      </p>
    </div>
  );
}

export function VerifiedBadge({
  size = 16,
  className = '',
  colorClassName = 'text-sky-600 dark:text-sky-400',
}: {
  size?: number;
  className?: string;
  colorClassName?: string;
}) {
  const rawId = useId();
  const maskId = `cb-verified-badge-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const resolvedColorClass = colorClassName.replace(/(^|\s)bg-/g, '$1text-');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Verified"
      className={`inline-block shrink-0 ${resolvedColorClass} ${className}`}
    >
      <title>Verified</title>
      <defs>
        <mask id={maskId}>
          {/* 16-point scalloped verification seal */}
          <g fill="#ffffff">
            <rect x="9.75" y="9.75" width="44.5" height="44.5" rx="3.6" />
            <rect x="9.75" y="9.75" width="44.5" height="44.5" rx="3.6" transform="rotate(22.5 32 32)" />
            <rect x="9.75" y="9.75" width="44.5" height="44.5" rx="3.6" transform="rotate(45 32 32)" />
            <rect x="9.75" y="9.75" width="44.5" height="44.5" rx="3.6" transform="rotate(67.5 32 32)" />
          </g>
          {/* Checkmark cutout */}
          <path
            d="M17.6 32.2L27 41.6L46.8 22"
            stroke="#000000"
            strokeWidth="7.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <rect width="64" height="64" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

export function RestrictedBadge({
  size = 16,
  className = '',
  colorClassName = 'text-red-500 dark:text-red-400',
}: {
  size?: number;
  className?: string;
  colorClassName?: string;
}) {
  const rawId = useId();
  const maskId = `cb-restricted-badge-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const resolvedColorClass = colorClassName.replace(/(^|\s)bg-/g, '$1text-');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Restricted"
      className={`inline-block shrink-0 ${resolvedColorClass} ${className}`}
    >
      <title>Restricted</title>
      <defs>
        <mask id={maskId}>
          {/* Crisp shield emblem */}
          <path
            d="M32 5.5L53.5 14C54.4 14.35 55 15.2 55 16.2V30.8C55 45.2 45.1 55.1 32.7 59.2C32.25 59.35 31.75 59.35 31.3 59.2C18.9 55.1 9 45.2 9 30.8V16.2C9 15.2 9.6 14.35 10.5 14L32 5.5Z"
            fill="#ffffff"
          />
          {/* Exclamation cutout for Restricted */}
          <path
            d="M32 19.5V34.5"
            stroke="#000000"
            strokeWidth="7.2"
            strokeLinecap="round"
          />
          <circle cx="32" cy="45" r="4" fill="#000000" />
        </mask>
      </defs>
      <rect width="64" height="64" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

interface EntityNameProps {
  name: string;
  isOfficial?: boolean;
  isVerified?: boolean;
  isBanned?: boolean;
  badgeSize?: number;
  className?: string;
  nameClassName?: string;
}

export function EntityName({
  name,
  isOfficial = false,
  isVerified = false,
  isBanned = false,
  badgeSize = 16,
  className = '',
  nameClassName = '',
}: EntityNameProps) {
  const verifiedSize = Math.max(10, Math.round(badgeSize * 0.84));
  return (
    <span className={`inline-flex items-center gap-1 min-w-0 max-w-full ${className}`}>
      {isBanned && <RestrictedBadge size={badgeSize} />}
      {isOfficial && <OfficialBadge size={badgeSize} />}
      <span className={`overflow-x-auto whitespace-nowrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden min-w-0 max-w-full ${nameClassName}`}>{name}</span>
      {isVerified && <VerifiedBadge size={verifiedSize} />}
    </span>
  );
}

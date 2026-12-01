import React, { useEffect, useState } from 'react';
import { useResolvedAssetUrl } from '../lib/api';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const DOT_MAP = {
  xs: 'w-2 h-2 border',
  sm: 'w-2.5 h-2.5 border-2',
  md: 'w-3 h-3 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

const DOT_POS_MAP = {
  xs: 'bottom-0 right-0',
  sm: 'bottom-0 right-0',
  md: 'bottom-0 right-0',
  lg: 'bottom-0.5 right-0.5',
  xl: 'bottom-1 right-1',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function Avatar({ src, name, size = 'md', isOnline = false, className = '' }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  const resolvedSrc = useResolvedAssetUrl(src || '');

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {resolvedSrc && !failed ? (
        <img
          src={resolvedSrc}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className={`${SIZE_MAP[size]} rounded-full object-cover bg-slate-200 dark:bg-slate-800`}
        />
      ) : (
        <div
          className={`${SIZE_MAP[size]} rounded-full bg-gradient-to-br from-sky-500 to-sky-700 text-white font-display font-semibold flex items-center justify-center select-none`}
          aria-label={name}
        >
          {getInitials(name)}
        </div>
      )}
      {isOnline && (
        <span
          title="Online"
          className={`absolute ${DOT_POS_MAP[size]} rounded-full bg-emerald-500 border-white dark:border-slate-900 ${DOT_MAP[size]}`}
        />
      )}
    </div>
  );
}

export function ResolvedImage({
  src,
  ...props
}: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const resolvedSrc = useResolvedAssetUrl(src);
  return <img src={resolvedSrc} {...props} />;
}

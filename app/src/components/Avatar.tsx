import React, { useEffect, useId, useState } from 'react';
import { Ghost } from 'lucide-react';
import { useResolvedAssetUrl } from '../lib/api';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  isDeleted?: boolean;
  storyCount?: number;
  hasUnviewedStories?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const RING_DIM_MAP = {
  xs: { avatar: 28, pad: 3, stroke: 2 },
  sm: { avatar: 36, pad: 3.5, stroke: 2.2 },
  md: { avatar: 44, pad: 4, stroke: 2.5 },
  lg: { avatar: 56, pad: 4.5, stroke: 2.8 },
  xl: { avatar: 80, pad: 5.5, stroke: 3.4 },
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

export function StoryRingSvg({
  size = 'md',
  storyCount,
  hasUnviewed = true,
}: {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  storyCount: number;
  hasUnviewed?: boolean;
}) {
  const rawId = useId();
  const gradId = `cb-story-ring-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const dim = RING_DIM_MAP[size];
  const outer = dim.avatar + dim.pad * 2;
  const cx = outer / 2;
  const cy = outer / 2;
  const r = cx - dim.stroke / 2;
  const circumference = 2 * Math.PI * r;
  const segments = Math.min(Math.max(1, Math.floor(storyCount)), 24);

  const desiredGap = Math.max(2.6, dim.stroke * 1.45);
  const step = circumference / segments;
  const effectiveGap = Math.min(desiredGap, Math.max(1.2, step - dim.stroke - 1.5));
  const dashLen = Math.max(1.5, step - dim.stroke - effectiveGap);

  return (
    <svg
      width={outer}
      height={outer}
      viewBox={`0 0 ${outer} ${outer}`}
      className="absolute inset-0 pointer-events-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1={outer}
          x2={outer}
          y2="0"
        >
          {hasUnviewed ? (
            <>
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="50%" stopColor="#0ea5e9" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#64748b" />
            </>
          )}
        </linearGradient>
      </defs>

      {segments === 1 ? (
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={dim.stroke}
          strokeLinecap="round"
        />
      ) : (
        Array.from({ length: segments }).map((_, i) => {
          const angle =
            -90 + (i * 360) / segments + (((step - dashLen) / 2) / circumference) * 360;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth={dim.stroke}
              strokeLinecap="round"
              strokeDasharray={`${dashLen} ${circumference}`}
              transform={`rotate(${angle} ${cx} ${cy})`}
            />
          );
        })
      )}
    </svg>
  );
}

const DELETED_ICON_MAP = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  xl: 'w-9 h-9',
};

export function Avatar({
  src,
  name,
  size = 'md',
  isOnline = false,
  isDeleted = false,
  storyCount = 0,
  hasUnviewedStories = true,
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  const resolvedSrc = useResolvedAssetUrl(isDeleted ? '' : src || '');

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  const hasStories = !isDeleted && storyCount > 0;
  const dim = RING_DIM_MAP[size];
  const outer = dim.avatar + dim.pad * 2;

  const avatarNode = isDeleted ? (
    <div
      className={`${SIZE_MAP[size]} rounded-full bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center select-none`}
      aria-label="Deleted User"
    >
      <Ghost className={DELETED_ICON_MAP[size]} />
    </div>
  ) : resolvedSrc && !failed ? (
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
  );

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={hasStories ? { width: outer, height: outer } : undefined}
    >
      {hasStories && (
        <StoryRingSvg
          size={size}
          storyCount={storyCount}
          hasUnviewed={hasUnviewedStories}
        />
      )}
      {avatarNode}
      {isOnline && !isDeleted && (
        <span
          title="Online"
          className={`absolute z-10 ${DOT_POS_MAP[size]} rounded-full bg-emerald-500 border-white dark:border-slate-900 ${DOT_MAP[size]}`}
        />
      )}
    </div>
  );
}

export const ResolvedImage = React.forwardRef<
  HTMLImageElement,
  React.ImgHTMLAttributes<HTMLImageElement> & { src: string }
>(function ResolvedImage({ src, ...props }, ref) {
  const resolvedSrc = useResolvedAssetUrl(src);
  if (!resolvedSrc) return null;
  return <img ref={ref} src={resolvedSrc} {...props} />;
});

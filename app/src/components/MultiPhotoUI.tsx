import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImageOff, Loader2, Plus, X } from 'lucide-react';
import { uploadImageWithProgress, validateImageFile } from '../lib/api';
import { ResolvedImage } from './Avatar';

export const MAX_MULTI_PHOTOS = 10;

export interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

export interface MultiUploadProgress {
  current: number;
  total: number;
  percent: number;
}

export function getMessagePhotoList(item: { imageURL?: string; imageURLs?: string[] }): string[] {
  const arr = Array.isArray(item.imageURLs) ? item.imageURLs.filter((u) => typeof u === 'string' && u.length > 0) : [];
  if (arr.length > 0) return arr;
  return item.imageURL ? [item.imageURL] : [];
}

export function getPhotoSummaryText(
  item: { text?: string; imageURL?: string; imageURLs?: string[] },
  singleLabel = 'Photo'
): string {
  if (item.text?.trim()) return item.text.trim();
  const count = getMessagePhotoList(item).length;
  return count > 1 ? `${count} Photos` : singleLabel;
}

export function revokePhotoList(photos: StagedPhoto[]): void {
  for (const p of photos) {
    if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
  }
}

export function stageMultiPhotoFiles(
  fileList: FileList | File[],
  existing: StagedPhoto[],
  onError: (message: string) => void
): StagedPhoto[] {
  const incoming = Array.from(fileList || []);
  if (incoming.length === 0) return existing;

  const remainingSlots = MAX_MULTI_PHOTOS - existing.length;
  if (remainingSlots <= 0) {
    onError(`You can attach up to ${MAX_MULTI_PHOTOS} photos at once.`);
    return existing;
  }

  const next: StagedPhoto[] = [...existing];
  let skippedLimit = false;
  let firstError = '';

  for (const file of incoming) {
    if (next.length >= MAX_MULTI_PHOTOS) {
      skippedLimit = true;
      break;
    }
    const err = validateImageFile(file);
    if (err) {
      if (!firstError) firstError = err;
      continue;
    }
    next.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    });
  }

  if (firstError) {
    onError(firstError);
  } else if (skippedLimit) {
    onError(`Maximum ${MAX_MULTI_PHOTOS} photos per message. Extra files were skipped.`);
  }

  return next;
}

export async function uploadMultipleImagesWithProgress(
  photos: StagedPhoto[],
  context: 'chat' | 'group_chat' | 'channel_post',
  onProgress: (progress: MultiUploadProgress) => void
): Promise<string[]> {
  const total = photos.length;
  const urls: string[] = [];
  for (let i = 0; i < total; i += 1) {
    const item = photos[i];
    onProgress({ current: i + 1, total, percent: 0 });
    const uploaded = await uploadImageWithProgress(item.file, context, (pct) => {
      onProgress({ current: i + 1, total, percent: pct });
    });
    urls.push(uploaded.url);
  }
  return urls;
}

export function StagedPhotosBar({
  photos,
  uploadProgress,
  errorText,
  onAddFiles,
  onRemovePhoto,
  onClearAll,
}: {
  photos: StagedPhoto[];
  uploadProgress: MultiUploadProgress | null;
  errorText?: string;
  onAddFiles: (files: FileList | File[]) => void;
  onRemovePhoto: (id: string) => void;
  onClearAll: () => void;
}) {
  if (photos.length === 0 && !uploadProgress && !errorText) return null;

  return (
    <div
      data-composer-banner="true"
      className="px-3.5 py-2.5 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] space-y-2 text-xs"
    >
      {photos.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {photos.map((photo, idx) => (
            <div key={photo.id} className="relative shrink-0 group">
              <img
                src={photo.previewUrl}
                alt={photo.file.name || `Selected photo ${idx + 1}`}
                className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
              />
              {!uploadProgress && (
                <button
                  type="button"
                  onClick={() => onRemovePhoto(photo.id)}
                  aria-label={`Remove photo ${idx + 1}`}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900/85 hover:bg-red-600 text-white flex items-center justify-center shadow-sm transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}

          {!uploadProgress && photos.length < MAX_MULTI_PHOTOS && (
            <label
              title={`Add more photos (${photos.length}/${MAX_MULTI_PHOTOS})`}
              className="w-14 h-14 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 hover:bg-sky-50/50 dark:hover:bg-sky-950/30 flex flex-col items-center justify-center text-slate-400 hover:text-sky-600 cursor-pointer shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span className="text-[10px] font-medium mt-0.5">Add</span>
              <input
                type="file"
                accept="image/*"
                multiple
                tabIndex={-1}
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = '';
                  if (picked.length > 0) onAddFiles(picked);
                }}
              />
            </label>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {uploadProgress ? (
            <div className="flex items-center gap-2 text-sky-600 font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>
                {uploadProgress.total > 1
                  ? `Uploading photo ${uploadProgress.current}/${uploadProgress.total} (${uploadProgress.percent}%)...`
                  : `Uploading photo (${uploadProgress.percent}%)...`}
              </span>
            </div>
          ) : errorText ? (
            <p className="text-red-600 truncate">{errorText}</p>
          ) : (
            <p className="text-slate-500 dark:text-slate-400 truncate">
              {photos.length === 1
                ? `${photos[0].file.name} · Add more or tap Send`
                : `${photos.length} of ${MAX_MULTI_PHOTOS} photos selected · Add a caption or tap Send`}
            </p>
          )}
        </div>
        {!uploadProgress && photos.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 shrink-0 px-2 py-0.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {photos.length > 1 ? 'Clear all' : 'Remove'}
          </button>
        )}
      </div>
    </div>
  );
}

function ChatPhotoItem({
  src,
  alt,
  imgClassName,
  boxClassName,
  loadedClassName = 'w-fit max-w-full',
  onClick,
  overlayBadge,
}: {
  src: string;
  alt: string;
  imgClassName: string;
  boxClassName: string;
  loadedClassName?: string;
  onClick?: (e: React.MouseEvent<HTMLImageElement>) => void;
  overlayBadge?: React.ReactNode;
}) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const imgElRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const node = imgElRef.current;
    if (node && node.complete && node.naturalWidth > 0) {
      setStatus('loaded');
    } else {
      setStatus('loading');
    }
  }, [src]);

  const setImgRef = useCallback((node: HTMLImageElement | null) => {
    imgElRef.current = node;
    if (node && node.complete && node.naturalWidth > 0) {
      setStatus('loaded');
    }
  }, []);

  return (
    <div
      className={`relative overflow-hidden ${
        status === 'loaded' ? loadedClassName : boxClassName
      }`}
    >
      <ResolvedImage
        ref={setImgRef}
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        data-lightbox={status === 'loaded' ? 'true' : undefined}
        onLoad={() => setStatus('loaded')}
        onError={() => setStatus('error')}
        onClick={status === 'loaded' ? onClick : undefined}
        className={
          status === 'loaded'
            ? imgClassName
            : 'absolute inset-0 w-full h-full object-cover opacity-0 pointer-events-none'
        }
      />

      {status === 'loading' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-200/85 dark:bg-slate-800/90 border border-slate-300/70 dark:border-slate-700/70 rounded-[inherit] pointer-events-none select-none">
          <Loader2 className="w-6 h-6 animate-spin text-sky-500 dark:text-sky-400" />
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Loading...</span>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-200/80 dark:bg-slate-800/85 border border-slate-300/60 dark:border-slate-700/60 rounded-[inherit] text-slate-500 dark:text-slate-400 select-none">
          <ImageOff className="w-5 h-5" />
          <span className="text-[11px] font-medium">Image unavailable</span>
        </div>
      )}

      {overlayBadge}
    </div>
  );
}

export function MessagePhotoGrid({
  images,
  alt,
  singleClassName = 'rounded-[14px] max-h-72 w-auto max-w-full object-cover cursor-pointer block',
  onOpenPhoto,
}: {
  images: string[];
  alt: string;
  singleClassName?: string;
  onOpenPhoto: (images: string[], index: number) => void;
}) {
  if (images.length === 0) return null;

  if (images.length === 1) {
    const isFullWidth = /\bw-full\b/.test(singleClassName);
    const singleBoxClass = isFullWidth
      ? 'w-full max-w-[1024px] aspect-[1024/1024] rounded-xl'
      : 'w-52 h-52 sm:w-72 sm:h-72 md:w-80 md:h-80 shrink-0 aspect-[1024/1024] rounded-[14px]';

    return (
      <ChatPhotoItem
        src={images[0]}
        alt={alt}
        imgClassName={singleClassName}
        boxClassName={singleBoxClass}
        loadedClassName={isFullWidth ? 'w-full rounded-xl' : 'w-fit max-w-full rounded-[14px]'}
        onClick={(e) => {
          e.stopPropagation();
          onOpenPhoto(images, 0);
        }}
      />
    );
  }

  const visibleImages = images.slice(0, 4);
  const extraCount = images.length - 4;

  return (
    <div
      data-lightbox="true"
      className="grid grid-cols-2 gap-0.5 rounded-[14px] overflow-hidden w-52 sm:w-72 md:w-80 shrink-0"
    >
      {visibleImages.map((imgSrc, idx) => {
        const isFirstOfThree = images.length === 3 && idx === 0;
        const isFourthOverflowTile = extraCount > 0 && idx === 3;
        return (
          <button
            key={`${imgSrc}-${idx}`}
            type="button"
            data-lightbox="true"
            onClick={(e) => {
              e.stopPropagation();
              onOpenPhoto(images, idx);
            }}
            className={`relative block overflow-hidden bg-slate-200 dark:bg-slate-800 cursor-pointer focus:outline-none ${
              isFirstOfThree ? 'col-span-2 aspect-[16/10]' : 'aspect-square'
            }`}
          >
            <ChatPhotoItem
              src={imgSrc}
              alt={`${alt} (${idx + 1}/${images.length})`}
              imgClassName="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-150"
              boxClassName="w-full h-full"
              loadedClassName="w-full h-full"
              overlayBadge={
                isFourthOverflowTile ? (
                  <div className="absolute inset-0 bg-slate-950/60 text-white flex items-center justify-center text-lg font-bold tracking-tight">
                    +{extraCount}
                  </div>
                ) : undefined
              }
            />
          </button>
        );
      })}
    </div>
  );
}

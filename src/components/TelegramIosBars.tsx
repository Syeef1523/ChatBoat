import React, { useEffect } from 'react';
import { ArrowUp, Camera, Check, Paperclip, X } from 'lucide-react';

export function IosReplyEditBanner({
  title,
  preview,
  onCancel,
}: {
  title: string;
  preview: string;
  onCancel: () => void;
}) {
  return (
    <div className="shrink-0 px-3.5 py-2 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2.5 text-xs">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="w-[2.5px] self-stretch min-h-[28px] rounded-full bg-[#007AFF] dark:bg-[#0A84FF] shrink-0" />
        <div className="min-w-0">
          <p className="font-semibold text-[#007AFF] dark:text-[#0A84FF] truncate">{title}</p>
          <p className="text-slate-500 dark:text-slate-400 truncate">{preview}</p>
        </div>
      </div>
      <button
        type="button"
        aria-label="Cancel reply or edit"
        onClick={onCancel}
        className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] shrink-0 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function IosMessageComposer({
  inputRef,
  value,
  onChange,
  onSubmit,
  onAttachFiles,
  onOpenCamera,
  placeholder,
  disabled,
  canSend,
  isEditing = false,
  attachTitle = 'Attach Photos (up to 10)',
  noTopBorder = false,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onAttachFiles: (files: FileList) => void;
  onOpenCamera?: () => void;
  placeholder: string;
  disabled: boolean;
  canSend: boolean;
  isEditing?: boolean;
  attachTitle?: string;
  noTopBorder?: boolean;
}) {
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [value, inputRef]);

  return (
    <form
      onSubmit={onSubmit}
      className={`shrink-0 px-2.5 sm:px-3.5 py-2 bg-[#F7F7F8]/95 dark:bg-slate-900/95 backdrop-blur-xl ${
        noTopBorder ? '' : 'border-t border-black/[0.08] dark:border-white/[0.08]'
      } flex items-end gap-1.5 sm:gap-2`}
    >
      <label
        title={attachTitle}
        aria-label={attachTitle}
        className="w-[38px] h-[38px] sm:w-[40px] sm:h-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-[#007AFF] dark:hover:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer shrink-0 transition-colors"
      >
        <Paperclip className="w-[20px] h-[20px] -rotate-45" />
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = e.target.files;
            if (files && files.length > 0) onAttachFiles(files);
            e.target.value = '';
          }}
        />
      </label>

      {onOpenCamera && !isEditing && (
        <button
          type="button"
          onClick={onOpenCamera}
          title="Take Photo with Camera"
          aria-label="Take Photo with Camera"
          className="w-[38px] h-[38px] sm:w-[40px] sm:h-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-[#007AFF] dark:hover:text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] shrink-0 transition-colors"
        >
          <Camera className="w-[20px] h-[20px]" />
        </button>
      )}

      <div className="flex-1 min-w-0 min-h-[40px] rounded-[20px] bg-white dark:bg-slate-800/95 border border-black/[0.1] dark:border-white/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus-within:border-[#007AFF]/55 dark:focus-within:border-[#0A84FF]/60 px-3.5 py-[7px] flex items-center transition-colors">
        <textarea
          ref={inputRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full max-h-32 resize-none bg-transparent text-[15px] sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none overflow-y-auto leading-[22px]"
        />
      </div>

      <button
        type="submit"
        disabled={!canSend || disabled}
        aria-label={isEditing ? 'Save message' : 'Send message'}
        className={`w-[40px] h-[40px] rounded-full shrink-0 flex items-center justify-center transition-all ${
          canSend && !disabled
            ? 'bg-[#007AFF] hover:bg-[#0069DB] dark:bg-[#0A84FF] dark:hover:bg-[#1E8EFF] text-white shadow-sm shadow-[#007AFF]/25 active:scale-95'
            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
        }`}
      >
        {isEditing ? (
          <Check className="w-[19px] h-[19px] stroke-[2.5]" />
        ) : (
          <ArrowUp className="w-[19px] h-[19px] stroke-[2.5]" />
        )}
      </button>
    </form>
  );
}

import React, { useEffect, useRef } from 'react';

interface OtpSixBoxInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  idPrefix?: string;
}

export function OtpSixBoxInput({
  value,
  onChange,
  disabled = false,
  idPrefix = 'otp-box',
}: OtpSixBoxInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const cleanDigits = value.replace(/\D/g, '').slice(0, 6);
  const digits = Array.from({ length: 6 }, (_, idx) => cleanDigits[idx] || '');

  useEffect(() => {
    if (!disabled) {
      const firstEmptyIdx = digits.findIndex((d) => !d);
      const targetIdx = firstEmptyIdx === -1 ? 5 : firstEmptyIdx;
      inputsRef.current[targetIdx]?.focus();
    }
    // Focus only when the 6-box OTP group mounts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusBox = (index: number) => {
    const clamped = Math.max(0, Math.min(5, index));
    inputsRef.current[clamped]?.focus();
  };

  const handleChange = (index: number, raw: string) => {
    const incoming = raw.replace(/\D/g, '');
    if (!incoming) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    if (incoming.length >= 6) {
      onChange(incoming.slice(0, 6));
      focusBox(5);
      return;
    }

    if (incoming.length > 1) {
      const next = [...digits];
      for (let i = 0; i < incoming.length && index + i < 6; i += 1) {
        next[index + i] = incoming[i];
      }
      onChange(next.join(''));
      focusBox(Math.min(5, index + incoming.length));
      return;
    }

    const next = [...digits];
    next[index] = incoming;
    onChange(next.join(''));
    if (index < 5) {
      focusBox(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next.join(''));
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        onChange(next.join(''));
        focusBox(index - 1);
      }
      return;
    }

    if (e.key === 'Delete') {
      e.preventDefault();
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next.join(''));
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusBox(index - 1);
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!pasted) return;
    e.preventDefault();

    if (pasted.length >= 6 || index === 0) {
      const next = Array.from({ length: 6 }, (_, i) => pasted[i] || digits[i] || '');
      onChange(next.join('').slice(0, 6));
      focusBox(Math.min(5, pasted.length));
      return;
    }

    const next = [...digits];
    for (let i = 0; i < pasted.length && index + i < 6; i += 1) {
      next[index + i] = pasted[i];
    }
    onChange(next.join(''));
    focusBox(Math.min(5, index + pasted.length));
  };

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5" role="group" aria-label="6-digit OTP code">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          id={`${idPrefix}-${idx}`}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={digit}
          aria-label={`OTP digit ${idx + 1} of 6`}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={(e) => handlePaste(idx, e)}
          className={`w-full h-12 sm:h-13 rounded-xl border text-center text-lg sm:text-xl font-mono font-bold tabular-nums transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500/40 disabled:opacity-50 ${
            digit
              ? 'border-sky-500 dark:border-sky-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
              : 'border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
          }`}
        />
      ))}
    </div>
  );
}

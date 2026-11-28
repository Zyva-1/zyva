'use client';
import { useEffect, useRef } from 'react';

/** Four dots for a 4-digit PIN. One real (hidden) input underneath, so phones show the number keypad and paste works. */
export function PinInput({ value, onChange, onComplete, autoFocus, disabled, invalid, label = 'PIN' }: {
  value: string; onChange: (v: string) => void; onComplete?: (v: string) => void;
  autoFocus?: boolean; disabled?: boolean; invalid?: boolean; label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  return (
    <div className="relative mx-auto w-fit" onClick={() => ref.current?.focus()}>
      <div className="flex gap-3" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`flex h-14 w-12 items-center justify-center rounded-2xl border text-2xl ${invalid ? 'border-down' : i === value.length ? 'border-brand' : 'border-line'} bg-panel2`}>
            {value[i] ? '●' : ''}
          </div>
        ))}
      </div>
      <input
        ref={ref} value={value} disabled={disabled} aria-label={label}
        type="password" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="off"
        onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); onChange(v); if (v.length === 4) onComplete?.(v); }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}

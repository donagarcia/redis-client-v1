import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { cn } from '../lib/format';

interface ConfirmButtonProps {
  onConfirm: () => Promise<boolean>;
  /** Tooltip / aria-label, e.g. "Delete field". */
  label: string;
  confirmLabel?: string;
  className?: string;
  children?: ReactNode;
  size?: 'sm' | 'md';
}

/**
 * Two-step destructive action: the first click arms it, the second confirms.
 * Disarms automatically after a few seconds or on blur.
 */
export function ConfirmButton({
  onConfirm,
  label,
  confirmLabel = 'Confirm',
  className,
  children,
  size = 'sm',
}: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  function disarm() {
    setArmed(false);
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }

  async function handleClick() {
    if (busy) return;
    if (!armed) {
      setArmed(true);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setArmed(false), 4000);
      return;
    }
    disarm();
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  if (armed) {
    return (
      <span className="inline-flex items-center gap-1">
        {children ?? (
          <button
            type="button"
            className={cn(
              'btn h-7 gap-1 rounded-md px-2 text-xs font-semibold',
              'bg-rose-600 text-white hover:bg-rose-700',
            )}
            disabled={busy}
            onClick={() => void handleClick()}
            onBlur={disarm}
          >
            <Check className="h-3.5 w-3.5" />
            {busy ? 'Working…' : confirmLabel}
          </button>
        )}
        <button
          type="button"
          className="icon-btn h-7 w-7"
          aria-label="Cancel"
          onMouseDown={(event) => event.preventDefault()}
          onClick={disarm}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      className={cn('icon-btn hover:bg-rose-50 hover:text-rose-600', className)}
      aria-label={label}
      title={label}
      onClick={() => void handleClick()}
    >
      <Trash2 className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </button>
  );
}

import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn, formatDuration } from '../lib/format';

interface TtlPillProps {
  /** PTTL captured when the key was read; -1 means no expiry. */
  pttlMs: number;
  /** Date.now() at the moment the value was read, so the countdown stays honest. */
  readAt: number;
  compact?: boolean;
  className?: string;
}

export function TtlPill({ pttlMs, readAt, compact = false, className }: TtlPillProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (pttlMs < 0) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [pttlMs, readAt]);

  if (pttlMs < 0) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500',
          className,
        )}
        title="This key has no expiration"
      >
        <Clock className="h-3 w-3" />
        No expiry
      </span>
    );
  }

  const remaining = pttlMs - (now - readAt);
  const expired = remaining <= 0;
  const urgent = !expired && remaining < 5 * 60 * 1000;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium',
        expired
          ? 'bg-rose-50 text-rose-700'
          : urgent
            ? 'bg-amber-50 text-amber-700'
            : 'bg-teal-50 text-teal-700',
        className,
      )}
      title={expired ? 'Expired' : `Expires in ${formatDuration(remaining)}`}
    >
      <Clock className="h-3 w-3" />
      {expired ? 'Expired' : compact ? formatDuration(remaining) : `Expires in ${formatDuration(remaining)}`}
    </span>
  );
}

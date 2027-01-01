import type { KeyType } from '../api/types';
import { cn, TYPE_META } from '../lib/format';

interface TypeBadgeProps {
  type: KeyType;
  className?: string;
  /** Hide the short code on narrow list rows. */
  shortOnly?: boolean;
}

export function TypeBadge({ type, className, shortOnly = false }: TypeBadgeProps) {
  const meta = TYPE_META[type] ?? { label: type, short: type.toUpperCase().slice(0, 4), badge: 'bg-slate-100 text-slate-600 ring-slate-500/20' };
  return (
    <span
      title={meta.label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide ring-1 ring-inset',
        meta.badge,
        className,
      )}
    >
      {shortOnly ? meta.short : `${meta.short}`}
    </span>
  );
}

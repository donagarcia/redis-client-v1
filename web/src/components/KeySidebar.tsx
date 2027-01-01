import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight, Folder, Loader2, Plus, RefreshCw, Search, X } from 'lucide-react';
import type { KeySummary, TypeFilter } from '../api/types';
import { cn, TYPE_META } from '../lib/format';
import { groupKeys, rowLabel } from '../lib/groupKeys';
import { TtlPill } from './TtlPill';

const TYPE_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'any', label: 'All types' },
  { value: 'string', label: 'String' },
  { value: 'hash', label: 'Hash' },
  { value: 'list', label: 'List' },
  { value: 'set', label: 'Set' },
  { value: 'zset', label: 'Sorted set' },
  { value: 'stream', label: 'Stream' },
];

interface KeySidebarProps {
  pattern: string;
  onPatternChange: (value: string) => void;
  typeFilter: TypeFilter;
  onTypeFilterChange: (value: TypeFilter) => void;
  keys: KeySummary[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  scanning: boolean;
  scanError: string | null;
  hasMore: boolean;
  onLoadMore: () => void;
  onRefresh: () => void;
  onNewKey: () => void;
  readAt: number;
  loadedOnce: boolean;
}

export function KeySidebar({
  pattern,
  onPatternChange,
  typeFilter,
  onTypeFilterChange,
  keys,
  selectedKey,
  onSelect,
  scanning,
  scanError,
  hasMore,
  onLoadMore,
  onRefresh,
  onNewKey,
  readAt,
  loadedOnce,
}: KeySidebarProps) {
  const entries = useMemo(() => groupKeys(keys, pattern), [keys, pattern]);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setCollapsedGroups(new Set());
  }, [pattern, typeFilter]);

  const toggleGroup = (id: string) => {
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderKeyRow = (item: KeySummary, groupLabel?: string) => {
    const selected = item.key === selectedKey;
    const meta = TYPE_META[item.type] ?? { label: item.type, short: item.type.toUpperCase().slice(0, 4), badge: 'bg-slate-100 text-slate-600 ring-slate-500/20' };
    return (
      <li key={item.key}>
        <button
          type="button"
          role="option"
          aria-selected={selected}
          aria-label={item.key}
          onClick={() => onSelect(item.key)}
          className={cn(
            'group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors',
            selected ? 'bg-teal-50 ring-1 ring-teal-600/20 ring-inset' : 'hover:bg-slate-50',
          )}
        >
          <span
            title={meta.label}
            className={cn(
              'inline-flex w-10 shrink-0 items-center justify-center rounded-md px-1 py-0.5 text-[10px] font-bold tracking-wide ring-1 ring-inset',
              meta.badge,
            )}
          >
            {meta.short}
          </span>
          <span
            className={cn(
              'min-w-0 flex-1 truncate font-mono text-[13px]',
              selected ? 'font-medium text-teal-900' : 'text-slate-700',
            )}
            title={item.key}
          >
            {rowLabel(item, groupLabel)}
          </span>
          {item.pttlMs >= 0 && <TtlPill pttlMs={item.pttlMs} readAt={readAt} compact />}
        </button>
      </li>
    );
  };

  return (
    <aside className="flex h-full min-h-0 w-full flex-col border-r border-slate-200 bg-white">
      <div className="shrink-0 space-y-2 border-b border-slate-100 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className="field-mono pr-8 pl-9"
            value={pattern}
            onChange={(event) => onPatternChange(event.target.value)}
            placeholder="Search keys (e.g. user:*)"
            aria-label="Key search pattern"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          {pattern.length > 0 && (
            <button
              type="button"
              className="icon-btn absolute top-1/2 right-1 h-7 w-7 -translate-y-1/2"
              onClick={() => onPatternChange('')}
              aria-label="Clear search"
              title="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <select
            className="field py-1.5 text-[13px]"
            value={typeFilter}
            onChange={(event) => onTypeFilterChange(event.target.value as TypeFilter)}
            aria-label="Filter by key type"
          >
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-primary shrink-0 px-2.5 py-1.5"
            onClick={onNewKey}
            disabled={scanning && !loadedOnce}
            title="New key"
            aria-label="New key"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New</span>
          </button>
          <button
            type="button"
            className="btn-secondary shrink-0 px-2.5 py-1.5"
            onClick={onRefresh}
            disabled={scanning}
            title="Rescan keys"
            aria-label="Rescan keys"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', scanning && 'animate-spin')} />
          </button>
        </div>

        <p className="flex items-center justify-between gap-2 px-0.5 text-xs text-slate-500">
          <span>
            {loadedOnce ? (scanning ? 'Scanning…' : `${keys.length} ${keys.length === 1 ? 'key' : 'keys'}`) : 'Scanning…'}
          </span>
          <span className="truncate font-mono text-[11px] text-slate-400" title="Pattern sent to SCAN MATCH">
            {typeFilter === 'any' ? 'SCAN' : `SCAN TYPE ${typeFilter}`}
          </span>
        </p>
      </div>

      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {scanError && (
          <div
            role="alert"
            className="mx-1 mb-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs leading-5 text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 break-words">{scanError}</span>
          </div>
        )}

        {!loadedOnce && scanning && (
          <ul className="space-y-1 px-1" aria-label="Loading keys">
            {Array.from({ length: 8 }).map((_, index) => (
              <li key={index} className="flex items-center gap-2 rounded-lg px-2 py-2">
                <span className="h-4 w-9 animate-pulse rounded bg-slate-200" />
                <span
                  className="h-4 animate-pulse rounded bg-slate-100"
                  style={{ width: `${55 + ((index * 17) % 35)}%` }}
                />
              </li>
            ))}
          </ul>
        )}

        {loadedOnce && keys.length === 0 && !scanning && (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">No keys match</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {pattern
                ? `Nothing found for pattern "${pattern}"${typeFilter === 'any' ? '' : ` with type ${typeFilter}`}.`
                : typeFilter === 'any'
                  ? 'This database is empty.'
                  : `No ${typeFilter} keys in this database.`}
            </p>
            {(pattern || typeFilter !== 'any') && (
              <button
                type="button"
                className="btn-secondary mt-3 px-2.5 py-1 text-xs"
                onClick={() => {
                  onPatternChange('');
                  onTypeFilterChange('any');
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        {keys.length > 0 && (
          <ul className="space-y-0.5" role="listbox" aria-label="Keys">
            {entries.map((entry) => {
              if (entry.kind === 'key') return renderKeyRow(entry.summary);

              const collapsed = collapsedGroups.has(entry.id);
              const hasSelected = entry.keys.some((item) => item.key === selectedKey);
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    aria-expanded={!collapsed}
                    onClick={() => toggleGroup(entry.id)}
                    className={cn(
                      'flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition-colors',
                      hasSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50',
                    )}
                    title={`${collapsed ? 'Expand' : 'Collapse'} ${entry.label}`}
                  >
                    {collapsed ? (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                    <Folder className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate font-mono text-[13px] font-medium',
                        hasSelected ? 'text-teal-900' : 'text-slate-700',
                      )}
                      title={`${entry.label}:`}
                    >
                      {entry.label}
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500">
                      {entry.keys.length}
                    </span>
                  </button>
                  {!collapsed && (
                    <ul
                      role="group"
                      aria-label={entry.label}
                      className="mt-0.5 ml-2 space-y-0.5 border-l border-slate-200 pl-1.5"
                    >
                      {entry.keys.map((item) => renderKeyRow(item, entry.label))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {hasMore && (
          <div className="px-1 py-2">
            <button
              type="button"
              className="btn-secondary w-full"
              onClick={onLoadMore}
              disabled={scanning}
            >
              {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {scanning ? 'Loading…' : 'Load more keys'}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

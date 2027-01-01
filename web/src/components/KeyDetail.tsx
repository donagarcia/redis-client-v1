import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Database,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { ConnectionConfig, KeyRead } from '../api/types';
import { ApiError, api, errorMessage } from '../api/client';
import { cn, formatBytes, pluralize, TYPE_META } from '../lib/format';
import { useToast } from './Toast';
import { TtlPill } from './TtlPill';
import { DeleteKeyDialog } from './DeleteKeyDialog';
import { RenameKeyDialog } from './RenameKeyDialog';
import { TtlDialog } from './TtlDialog';
import { StringEditor } from './editors/StringEditor';
import { HashEditor } from './editors/HashEditor';
import { ListEditor } from './editors/ListEditor';
import { SetEditor } from './editors/SetEditor';
import { ZSetEditor } from './editors/ZSetEditor';
import { StreamViewer } from './editors/StreamViewer';

interface KeyDetailProps {
  connection: ConnectionConfig;
  keyName: string;
  onKeyRead: (data: KeyRead) => void;
  onKeyGone: (keyName: string) => void;
  onDeleted: (keyName: string) => void;
  onRenamed: (oldName: string, newName: string) => void;
}

export function KeyDetail({ connection, keyName, onKeyRead, onKeyGone, onDeleted, onRenamed }: KeyDetailProps) {
  const toast = useToast();
  const [data, setData] = useState<KeyRead | null>(null);
  const [readAt, setReadAt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ttlOpen, setTtlOpen] = useState(false);
  const [ttlBusy, setTtlBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) setLoading(true);
      try {
        const result = await api.readKey(connection, keyName);
        setData(result);
        setReadAt(Date.now());
        setError(null);
        onKeyRead(result);
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 404) {
          onKeyGone(keyName);
          return;
        }
        setError(errorMessage(caught));
      } finally {
        setLoading(false);
      }
    },
    [connection, keyName, onKeyRead, onKeyGone],
  );

  // Load whenever the selected key or connection changes.
  useEffect(() => {
    setData(null);
    setError(null);
    setTtlOpen(false);
    setDeleteOpen(false);
    setRenameOpen(false);
    setCopied(false);
    void load();
  }, [load]);

  const run = useCallback(
    async (action: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
      try {
        await action();
        toast.success(successMessage);
        await load({ silent: true });
        return true;
      } catch (caught) {
        toast.error(errorMessage(caught));
        return false;
      }
    },
    [load, toast],
  );

  async function applyTtl(ttlSeconds: number | null) {
    setTtlBusy(true);
    try {
      const ok = await run(
        () => api.setTtl(connection, keyName, ttlSeconds),
        ttlSeconds === null ? 'Expiration removed' : 'Expiration updated',
      );
      if (ok) setTtlOpen(false);
    } finally {
      setTtlBusy(false);
    }
  }

  async function confirmDelete() {
    setDeleteBusy(true);
    try {
      await api.deleteKey(connection, keyName, keyName);
      toast.success(`Deleted key "${keyName}"`);
      setDeleteOpen(false);
      onDeleted(keyName);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function copyKeyName() {
    try {
      await navigator.clipboard.writeText(keyName);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy to the clipboard.');
    }
  }

  if (loading && !data) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Reading key…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="card max-w-md p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">Could not read this key</h2>
          <p className="mt-1 text-sm break-words text-slate-600">{error}</p>
          <button type="button" className="btn-secondary mt-4" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const meta = TYPE_META[data.type] ?? { label: data.type, short: data.type.toUpperCase(), badge: '' };
  const isStale = error !== null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <span
              className={cn(
                'mt-0.5 inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide ring-1 ring-inset',
                meta.badge,
              )}
              title={meta.label}
            >
              {meta.short}
            </span>
            <h1 className="min-w-0 font-mono text-[15px] leading-6 font-semibold break-all text-slate-950">
              {data.key}
            </h1>
            <button
              type="button"
              className="icon-btn -mt-0.5 shrink-0"
              onClick={() => void copyKeyName()}
              aria-label="Copy key name"
              title="Copy key name"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              className="icon-btn -mt-0.5 shrink-0"
              onClick={() => setRenameOpen(true)}
              aria-label="Rename key"
              title="Rename key"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <TtlPill pttlMs={data.pttlMs} readAt={readAt} />
            <button
              type="button"
              className="btn-secondary px-2.5 py-1.5 text-xs"
              onClick={() => setTtlOpen(true)}
            >
              <Clock className="h-3.5 w-3.5" />
              Edit TTL
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void load({ silent: true })}
              aria-label="Refresh key"
              title="Refresh key"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="btn-danger-ghost px-2.5 py-1.5 text-xs"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete key
            </button>
          </div>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          {meta.label} · {describeSize(data)}
          {data.truncated && (
            <span className="ml-1 font-medium text-amber-700">· preview truncated to the first items</span>
          )}
        </p>
      </header>

      {isStale && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:px-6"
        >
          <span className="break-words">Refresh failed: {error}. Showing the last loaded value.</span>
          <button type="button" className="btn-secondary shrink-0 px-2 py-1 text-xs" onClick={() => void load({ silent: true })}>
            Retry
          </button>
        </div>
      )}

      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        <div className="mx-auto max-w-4xl">
          {data.type === 'string' && (
            <StringEditor key={`${data.key}:string`} connection={connection} data={data} run={run} />
          )}
          {data.type === 'hash' && (
            <HashEditor key={`${data.key}:hash`} connection={connection} data={data} run={run} />
          )}
          {data.type === 'list' && (
            <ListEditor key={`${data.key}:list`} connection={connection} data={data} run={run} />
          )}
          {data.type === 'set' && (
            <SetEditor key={`${data.key}:set`} connection={connection} data={data} run={run} />
          )}
          {data.type === 'zset' && (
            <ZSetEditor key={`${data.key}:zset`} connection={connection} data={data} run={run} />
          )}
          {data.type === 'stream' && <StreamViewer key={`${data.key}:stream`} data={data} />}
        </div>
      </div>

      <RenameKeyDialog
        open={renameOpen}
        connection={connection}
        keyName={data.key}
        onClose={() => setRenameOpen(false)}
        onRenamed={(oldName, newName) => {
          setRenameOpen(false);
          onRenamed(oldName, newName);
        }}
      />
      <TtlDialog
        open={ttlOpen}
        keyName={data.key}
        currentPttlMs={data.pttlMs}
        busy={ttlBusy}
        onClose={() => setTtlOpen(false)}
        onApply={(seconds) => void applyTtl(seconds)}
      />
      <DeleteKeyDialog
        open={deleteOpen}
        keyName={data.key}
        busy={deleteBusy}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

function describeSize(data: KeyRead): string {
  switch (data.type) {
    case 'string':
      return formatBytes(new TextEncoder().encode(data.stringValue ?? '').length);
    case 'hash':
      return pluralize(data.hashEntries.length, 'field');
    case 'list':
      return pluralize(data.listItems.length, 'item');
    case 'set':
      return pluralize(data.setMembers.length, 'member');
    case 'zset':
      return pluralize(data.zsetEntries.length, 'member');
    case 'stream':
      return pluralize(data.streamEntries.length, 'entry', 'entries');
    default:
      return '';
  }
}

export function EmptyDetail() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 ring-1 ring-teal-600/15">
          <Database className="h-6 w-6 text-teal-700" />
        </div>
        <h2 className="mt-4 text-base font-semibold tracking-tight text-slate-900">
          Select a key to inspect it
        </h2>
        <p className="mt-1.5 text-sm leading-6 text-slate-500">
          Search by pattern (for example <code className="font-mono text-[13px] text-slate-700">user:*</code> or{' '}
          <code className="font-mono text-[13px] text-slate-700">*:session</code>), narrow by type, then pick a
          key to read, edit, set its TTL, or delete it.
        </p>
      </div>
    </div>
  );
}

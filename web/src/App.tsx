import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Database, Loader2, Plug } from 'lucide-react';
import type { ConnectInfo, ConnectionConfig, CreateKeyInput, KeyRead, KeySummary, TypeFilter } from './api/types';
import { api, errorMessage } from './api/client';
import {
  cn,
  DEFAULT_CONNECTION,
  loadSavedConnection,
  saveConnection,
} from './lib/format';
import { ConnectDialog } from './components/ConnectDialog';
import { NewKeyDialog } from './components/NewKeyDialog';
import { ThemeToggle } from './components/ThemeToggle';
import { KeySidebar } from './components/KeySidebar';
import { EmptyDetail, KeyDetail } from './components/KeyDetail';
import { useToast } from './components/Toast';

function mergeKeys(existing: KeySummary[], incoming: KeySummary[]): KeySummary[] {
  const seen = new Set(existing.map((item) => item.key));
  const merged = [...existing];
  for (const item of incoming) {
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    merged.push(item);
  }
  return merged;
}

export default function App() {
  const toast = useToast();
  const initial = useMemo(() => loadSavedConnection(), []);

  const [config, setConfig] = useState<ConnectionConfig | null>(initial?.config ?? null);
  const [rememberPassword, setRememberPassword] = useState(initial?.rememberPassword ?? false);
  const [info, setInfo] = useState<ConnectInfo | null>(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newKeyOpen, setNewKeyOpen] = useState(false);
  const [attemptConfig, setAttemptConfig] = useState<ConnectionConfig | null>(initial?.config ?? null);

  const [patternInput, setPatternInput] = useState('');
  const [pattern, setPattern] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('any');
  const [keys, setKeys] = useState<KeySummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [readAt, setReadAt] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const scanSeq = useRef(0);
  const cursorRef = useRef('0');

  // Debounce the search box before hammering SCAN.
  useEffect(() => {
    const id = window.setTimeout(() => setPattern(patternInput.trim()), 300);
    return () => window.clearTimeout(id);
  }, [patternInput]);

  const connect = useCallback(async (next: ConnectionConfig, remember: boolean) => {
    setConnecting(true);
    setConnectError(null);
    setAttemptConfig(next);
    try {
      const result = await api.connect(next);
      setConfig(next);
      setRememberPassword(remember);
      saveConnection(next, remember);
      setInfo(result);
      setConnected(true);
      setDialogOpen(false);
      setSelectedKey(null);
      setKeys([]);
      cursorRef.current = '0';
      setHasMore(false);
      setLoadedOnce(false);
      setScanError(null);
    } catch (caught) {
      setConnectError(errorMessage(caught));
      setDialogOpen(true);
    } finally {
      setConnecting(false);
    }
  }, []);

  // Try the saved connection once at startup; otherwise ask for one.
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    if (initial) {
      void connect(initial.config, initial.rememberPassword);
    } else {
      setDialogOpen(true);
    }
  }, [initial, connect]);

  const scanPage = useCallback(
    async (cursor: string, reset: boolean) => {
      if (!config || !connected) return;
      const seq = ++scanSeq.current;
      setScanning(true);
      try {
        const response = await api.scan(config, {
          pattern,
          type: typeFilter,
          cursor,
          count: 200,
        });
        if (seq !== scanSeq.current) return;
        setKeys((previous) => (reset ? response.keys : mergeKeys(previous, response.keys)));
        cursorRef.current = response.cursor;
        setHasMore(response.cursor !== '0');
        setLoadedOnce(true);
        setReadAt(Date.now());
        setScanError(null);
      } catch (caught) {
        if (seq !== scanSeq.current) return;
        setScanError(errorMessage(caught));
        if (reset) {
          setKeys([]);
          setHasMore(false);
          setLoadedOnce(true);
        }
      } finally {
        if (seq === scanSeq.current) setScanning(false);
      }
    },
    [config, connected, pattern, typeFilter],
  );

  // New search / filter / connection → start a fresh scan.
  useEffect(() => {
    if (!connected) return;
    cursorRef.current = '0';
    void scanPage('0', true);
  }, [connected, scanPage]);

  const handleLoadMore = useCallback(() => {
    if (scanning || !hasMore) return;
    void scanPage(cursorRef.current, false);
  }, [scanning, hasMore, scanPage]);

  const handleRefresh = useCallback(() => {
    cursorRef.current = '0';
    void scanPage('0', true);
  }, [scanPage]);

  const handleKeyCreated = useCallback(
    (input: CreateKeyInput) => {
      setNewKeyOpen(false);
      toast.success(`Key "${input.key}" created.`);
      handleRefresh();
      setSelectedKey(input.key);
    },
    [handleRefresh, toast],
  );

  const handleKeyRead = useCallback((data: KeyRead) => {
    setKeys((previous) =>
      previous.map((item) =>
        item.key === data.key ? { ...item, type: data.type, pttlMs: data.pttlMs } : item,
      ),
    );
  }, []);

  const removeKeyFromList = useCallback((keyName: string) => {
    setKeys((previous) => previous.filter((item) => item.key !== keyName));
    setSelectedKey((current) => (current === keyName ? null : current));
  }, []);

  const handleKeyGone = useCallback(
    (keyName: string) => {
      removeKeyFromList(keyName);
      toast.error(`"${keyName}" no longer exists in Redis.`);
    },
    [removeKeyFromList, toast],
  );

  const handleDeleted = useCallback(
    (keyName: string) => {
      removeKeyFromList(keyName);
    },
    [removeKeyFromList],
  );

  const handleRenamed = useCallback(
    (oldName: string, newName: string) => {
      setKeys((previous) =>
        previous.map((item) => (item.key === oldName ? { ...item, key: newName } : item)),
      );
      setSelectedKey((current) => (current === oldName ? newName : current));
      toast.success(`Renamed "${oldName}" to "${newName}".`);
    },
    [toast],
  );

  function handleDbChange(db: number) {
    if (!config) return;
    void connect({ ...config, db }, rememberPassword);
  }

  const databases = info?.databases ?? 1;
  const dbOptions = Array.from({ length: Math.max(1, Math.min(databases, 32)) }, (_, index) => index);

  if (!connected && connecting && !dialogOpen) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <div className="card flex items-center gap-3 px-5 py-4 text-sm text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
          Connecting to{' '}
          <span className="font-mono text-[13px] text-slate-900">
            {attemptConfig?.host ?? DEFAULT_CONNECTION.host}:{attemptConfig?.port ?? DEFAULT_CONNECTION.port}
          </span>
          …
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 shadow-xs">
            <Database className="h-4 w-4 text-white" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-slate-950">Redis Client</p>
            {connected && config && (
              <p className="hidden truncate font-mono text-[11px] leading-4 text-slate-500 sm:block">
                {config.host}:{config.port}
                {config.environment ? ` · ${config.environment}` : ''}
                {info ? ` · v${info.serverVersion} · ${info.latencyMs} ms` : ''}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          {connected && config ? (
            <>
            <label className="flex items-center gap-1.5 text-xs text-slate-500" htmlFor="db-select">
              <span className="hidden sm:inline">DB</span>
              <select
                id="db-select"
                className="field-mono w-auto py-1.5 pr-7 text-[13px] disabled:opacity-50"
                value={config.db}
                onChange={(event) => handleDbChange(Number(event.target.value))}
                disabled={connecting}
                title={`Database ${config.db} of ${databases}`}
              >
                {dbOptions.map((db) => (
                  <option key={db} value={db}>
                    {db}
                  </option>
                ))}
                {config.db >= dbOptions.length && <option value={config.db}>{config.db}</option>}
              </select>
            </label>
            <button
              type="button"
              className="btn-secondary px-2.5 py-1.5 text-xs"
              onClick={() => setDialogOpen(true)}
              disabled={connecting}
            >
              <Plug className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Connection</span>
            </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
              Not connected
            </span>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            'min-h-0 w-full shrink-0 md:block md:w-[21.5rem]',
            selectedKey ? 'hidden md:block' : 'block',
          )}
        >
          <KeySidebar
            pattern={patternInput}
            onPatternChange={setPatternInput}
            typeFilter={typeFilter}
            onTypeFilterChange={setTypeFilter}
            keys={keys}
            selectedKey={selectedKey}
            onSelect={setSelectedKey}
            scanning={scanning}
            scanError={scanError}
            hasMore={hasMore}
            onLoadMore={handleLoadMore}
            onRefresh={handleRefresh}
            onNewKey={() => setNewKeyOpen(true)}
            readAt={readAt}
            loadedOnce={loadedOnce}
          />
        </div>

        <main className={cn('min-h-0 min-w-0 flex-1', selectedKey ? 'block' : 'hidden md:block')}>
          {selectedKey && config ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 md:hidden">
                <button
                  type="button"
                  className="btn-ghost px-2 py-1 text-xs"
                  onClick={() => setSelectedKey(null)}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  All keys
                </button>
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-500">{selectedKey}</span>
              </div>
              <div className="min-h-0 flex-1">
                <KeyDetail
                  key={selectedKey}
                  connection={config}
                  keyName={selectedKey}
                  onKeyRead={handleKeyRead}
                  onKeyGone={handleKeyGone}
                  onDeleted={handleDeleted}
                  onRenamed={handleRenamed}
                />
              </div>
            </div>
          ) : (
            <EmptyDetail />
          )}
        </main>
      </div>

      <ConnectDialog
        open={dialogOpen}
        initialConfig={attemptConfig}
        initialRememberPassword={rememberPassword}
        connecting={connecting}
        error={connectError}
        canCancel={connected}
        onSubmit={(next, remember) => void connect(next, remember)}
        onClose={() => {
          setDialogOpen(false);
          setConnectError(null);
        }}
      />

      {config && (
        <NewKeyDialog
          open={newKeyOpen}
          connection={config}
          onClose={() => setNewKeyOpen(false)}
          onCreated={handleKeyCreated}
        />
      )}
    </div>
  );
}

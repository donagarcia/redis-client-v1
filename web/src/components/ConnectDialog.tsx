import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, PlugZap, Server } from 'lucide-react';
import type { ConnectionConfig } from '../api/types';
import { DEFAULT_CONNECTION, cn } from '../lib/format';
import { Modal } from './Modal';

interface ConnectDialogProps {
  open: boolean;
  initialConfig: ConnectionConfig | null;
  initialRememberPassword: boolean;
  connecting: boolean;
  error: string | null;
  canCancel: boolean;
  onSubmit: (config: ConnectionConfig, rememberPassword: boolean) => void;
  onClose: () => void;
}

export function ConnectDialog({
  open,
  initialConfig,
  initialRememberPassword,
  connecting,
  error,
  canCancel,
  onSubmit,
  onClose,
}: ConnectDialogProps) {
  const [host, setHost] = useState(DEFAULT_CONNECTION.host);
  const [port, setPort] = useState(String(DEFAULT_CONNECTION.port));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ssl, setSsl] = useState(false);
  const [allowSelfSigned, setAllowSelfSigned] = useState(false);
  const [db, setDb] = useState('0');
  const [environment, setEnvironment] = useState('');
  const [rememberPassword, setRememberPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Reset the form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    const config = initialConfig ?? DEFAULT_CONNECTION;
    setHost(config.host);
    setPort(String(config.port));
    setUsername(config.username);
    setPassword(config.password);
    setShowPassword(false);
    setSsl(config.ssl);
    setAllowSelfSigned(config.allowSelfSigned);
    setDb(String(config.db));
    setEnvironment(config.environment ?? '');
    setRememberPassword(initialRememberPassword);
    setLocalError(null);
  }, [open, initialConfig, initialRememberPassword]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedHost = host.trim();
    const portNumber = Number(port);
    const dbNumber = Number(db);

    if (!trimmedHost) {
      setLocalError('Enter the Redis host name or IP address.');
      return;
    }
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      setLocalError('Port must be a whole number between 1 and 65535.');
      return;
    }
    if (!Number.isInteger(dbNumber) || dbNumber < 0) {
      setLocalError('Database index must be zero or a positive whole number.');
      return;
    }

    setLocalError(null);
    onSubmit(
      {
        host: trimmedHost,
        port: portNumber,
        username: username.trim(),
        password,
        ssl,
        allowSelfSigned,
        db: dbNumber,
        environment: environment.trim(),
      },
      rememberPassword && password.length > 0,
    );
  }

  const shownError = localError ?? error;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (canCancel && !connecting) onClose();
      }}
      title="Connect to Redis"
      description="Point at any reachable Redis server. Credentials stay on this machine and are sent only to your local API."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_7.5rem]">
          <div>
            <label className="label" htmlFor="redis-host">
              Host
            </label>
            <input
              id="redis-host"
              className="field-mono"
              value={host}
              onChange={(event) => setHost(event.target.value)}
              placeholder="localhost"
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
          </div>
          <div>
            <label className="label" htmlFor="redis-port">
              Port
            </label>
            <input
              id="redis-port"
              className="field-mono"
              value={port}
              onChange={(event) => setPort(event.target.value)}
              inputMode="numeric"
              placeholder="6379"
              autoComplete="off"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="redis-username">
              Username <span className="font-normal normal-case">(optional)</span>
            </label>
            <input
              id="redis-username"
              className="field-mono"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="default"
              autoComplete="username"
              spellCheck={false}
            />
          </div>
          <div>
            <label className="label" htmlFor="redis-password">
              Password <span className="font-normal normal-case">(optional)</span>
            </label>
            <div className="relative">
              <input
                id="redis-password"
                className="field-mono pr-9"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
              />
              <button
                type="button"
                className="icon-btn absolute top-1/2 right-1 h-7 w-7 -translate-y-1/2"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[7.5rem_1fr]">
          <div>
            <label className="label" htmlFor="redis-db">
              Database
            </label>
            <input
              id="redis-db"
              className="field-mono"
              value={db}
              onChange={(event) => setDb(event.target.value)}
              inputMode="numeric"
              autoComplete="off"
            />
          </div>
          <div>
            <label className="label" htmlFor="redis-environment">
              Environment <span className="font-normal normal-case">(optional)</span>
            </label>
            <input
              id="redis-environment"
              className="field-mono"
              list="redis-environment-options"
              value={environment}
              onChange={(event) => setEnvironment(event.target.value)}
              placeholder="Stage/QA, Integration, Production…"
              autoComplete="off"
              spellCheck={false}
            />
            <datalist id="redis-environment-options">
              <option value="Development" />
              <option value="Stage/QA" />
              <option value="Integration" />
              <option value="Production" />
            </datalist>
            <p className="mt-1.5 text-xs text-slate-500">
              A local label saved with this connection. It is never sent to Redis.
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-end gap-2 pb-1">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-teal-700"
                checked={ssl}
                onChange={(event) => {
                  setSsl(event.target.checked);
                  if (!event.target.checked) setAllowSelfSigned(false);
                }}
              />
              Use TLS (rediss://)
            </label>
            {ssl && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-teal-700"
                  checked={allowSelfSigned}
                  onChange={(event) => setAllowSelfSigned(event.target.checked)}
                />
                Allow self-signed certificates
              </label>
            )}
          </div>

        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-teal-700"
            checked={rememberPassword}
            onChange={(event) => setRememberPassword(event.target.checked)}
            disabled={password.length === 0}
          />
          <span>
            Remember password on this device
            <span className="block text-xs leading-5 text-slate-500">
              Off by default: the password is kept in memory for this tab only and is cleared when you close it.
            </span>
          </span>
        </label>

        {shownError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm leading-5 text-rose-800"
          >
            <Server className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{shownError}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          {canCancel && (
            <button type="button" className="btn-ghost" onClick={onClose} disabled={connecting}>
              Cancel
            </button>
          )}
          <button type="submit" className={cn('btn-primary min-w-28')} disabled={connecting}>
            {connecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Connecting…
              </>
            ) : (
              <>
                <PlugZap className="h-4 w-4" />
                Connect
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

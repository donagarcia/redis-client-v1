import type { ConnectionConfig, KeySummary, KeyType } from '../api/types';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** "59s", "12m 5s", "3h 20m", "2d 4h" — compact, for TTL chips. */
export function formatDuration(ms: number): string {
  if (ms <= 0) return '0s';
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24) return remMinutes ? `${hours}h ${remMinutes}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export const TYPE_META: Record<KeyType, { label: string; short: string; badge: string }> = {
  string: { label: 'String', short: 'STR', badge: 'bg-sky-50 text-sky-700 ring-sky-600/20' },
  hash: { label: 'Hash', short: 'HASH', badge: 'bg-violet-50 text-violet-700 ring-violet-600/20' },
  list: { label: 'List', short: 'LIST', badge: 'bg-amber-50 text-amber-700 ring-amber-600/20' },
  set: { label: 'Set', short: 'SET', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' },
  zset: { label: 'Sorted Set', short: 'ZSET', badge: 'bg-pink-50 text-pink-700 ring-pink-600/20' },
  stream: { label: 'Stream', short: 'STRM', badge: 'bg-cyan-50 text-cyan-700 ring-cyan-600/20' },
};

export function describesKey(summary: Pick<KeySummary, 'type'>): string {
  return TYPE_META[summary.type]?.label ?? summary.type;
}

// ---------- Saved connection (localStorage) ----------

const STORAGE_KEY = 'redis-client-v1:connection';

interface SavedConnection {
  host: string;
  port: number;
  username: string;
  ssl: boolean;
  allowSelfSigned: boolean;
  db: number;
  environment?: string;
  rememberPassword: boolean;
  password?: string;
}

export interface SavedConnectionResult {
  config: ConnectionConfig;
  rememberPassword: boolean;
}

export const DEFAULT_CONNECTION: ConnectionConfig = {
  host: 'localhost',
  port: 6379,
  username: '',
  password: '',
  ssl: false,
  allowSelfSigned: false,
  db: 0,
  environment: '',
};

export function loadSavedConnection(): SavedConnectionResult | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedConnection>;
    if (typeof saved.host !== 'string' || typeof saved.port !== 'number') return null;
    const rememberPassword = saved.rememberPassword === true;
    return {
      rememberPassword,
      config: {
        host: saved.host,
        port: saved.port,
        username: typeof saved.username === 'string' ? saved.username : '',
        password: rememberPassword && typeof saved.password === 'string' ? saved.password : '',
        ssl: saved.ssl === true,
        allowSelfSigned: saved.allowSelfSigned === true,
        db: typeof saved.db === 'number' ? saved.db : 0,
        environment: typeof saved.environment === 'string' ? saved.environment : '',
      },
    };
  } catch {
    return null;
  }
}

export function saveConnection(config: ConnectionConfig, rememberPassword: boolean): void {
  const saved: SavedConnection = {
    host: config.host,
    port: config.port,
    username: config.username,
    ssl: config.ssl,
    allowSelfSigned: config.allowSelfSigned,
    db: config.db,
    environment: config.environment?.trim() ?? '',
    rememberPassword,
    password: rememberPassword ? config.password : undefined,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Storage can be unavailable (privacy mode); the session still works.
  }
}

export function clearSavedConnection(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore.
  }
}

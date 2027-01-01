import type {
  ConnectInfo,
  ConnectionConfig,
  CreateKeyInput,
  KeyRead,
  KeySummary,
  ScanResponse,
  TypeFilter,
} from './types';

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Could not reach the API server. Is it running?', 0);
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON error payload (e.g. proxy error page); fall through to status-based message.
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, data);
  }

  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}

export const api = {
  connect(connection: ConnectionConfig): Promise<ConnectInfo> {
    return post<ConnectInfo>('/connect', connection);
  },

  disconnect(connection: ConnectionConfig): Promise<{ ok: boolean }> {
    return post<{ ok: boolean }>('/disconnect', connection);
  },

  scan(
    connection: ConnectionConfig,
    options: { pattern: string; type: TypeFilter; cursor: string; count?: number },
  ): Promise<ScanResponse> {
    return post<ScanResponse>('/keys/scan', { connection, ...options });
  },

  readKey(connection: ConnectionConfig, key: string): Promise<KeyRead> {
    return post<KeyRead>('/key/read', { connection, key });
  },

  createKey(connection: ConnectionConfig, input: CreateKeyInput): Promise<{ ok: boolean }> {
    return post('/key/create', { connection, ...input });
  },

  renameKey(connection: ConnectionConfig, key: string, newKey: string): Promise<{ ok: boolean }> {
    return post('/key/rename', { connection, key, newKey });
  },

  saveString(
    connection: ConnectionConfig,
    key: string,
    value: string,
    ttlSeconds: number | null = null,
  ): Promise<{ ok: boolean }> {
    return post('/key/string', { connection, key, value, ttlSeconds });
  },

  setTtl(
    connection: ConnectionConfig,
    key: string,
    ttlSeconds: number | null,
  ): Promise<{ ok: boolean }> {
    return post('/key/ttl', { connection, key, ttlSeconds });
  },

  deleteKey(
    connection: ConnectionConfig,
    key: string,
    confirm: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/delete', { connection, key, confirm });
  },

  setHashField(
    connection: ConnectionConfig,
    key: string,
    field: string,
    value: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/hash/field', { connection, key, field, value });
  },

  deleteHashField(
    connection: ConnectionConfig,
    key: string,
    field: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/hash/field/delete', { connection, key, field });
  },

  setListItem(
    connection: ConnectionConfig,
    key: string,
    index: number,
    value: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/list/item', { connection, key, index, value });
  },

  pushListItem(
    connection: ConnectionConfig,
    key: string,
    direction: 'left' | 'right',
    value: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/list/push', { connection, key, direction, value });
  },

  deleteListItem(
    connection: ConnectionConfig,
    key: string,
    index: number,
  ): Promise<{ ok: boolean }> {
    return post('/key/list/item/delete', { connection, key, index });
  },

  addSetMember(
    connection: ConnectionConfig,
    key: string,
    member: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/set/member', { connection, key, member });
  },

  removeSetMember(
    connection: ConnectionConfig,
    key: string,
    member: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/set/member/delete', { connection, key, member });
  },

  setZSetEntry(
    connection: ConnectionConfig,
    key: string,
    member: string,
    score: number,
  ): Promise<{ ok: boolean }> {
    return post('/key/zset/entry', { connection, key, member, score });
  },

  removeZSetEntry(
    connection: ConnectionConfig,
    key: string,
    member: string,
  ): Promise<{ ok: boolean }> {
    return post('/key/zset/entry/delete', { connection, key, member });
  },
};

export type { KeySummary };

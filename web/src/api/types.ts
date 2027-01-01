export type KeyType = 'string' | 'hash' | 'list' | 'set' | 'zset' | 'stream';

export type TypeFilter = 'any' | KeyType;

export interface ConnectionConfig {
  host: string;
  port: number;
  username: string;
  /** Kept in memory only unless the user opts in to remembering it on this device. */
  password: string;
  ssl: boolean;
  allowSelfSigned: boolean;
  db: number;
  /** Optional local label (for example Stage/QA, Integration, Production) saved with the connection. */
  environment?: string;
}

export interface ConnectInfo {
  connected: boolean;
  serverVersion: string;
  redisMode: string;
  databases: number;
  dbSize: number;
  latencyMs: number;
}

export interface KeySummary {
  key: string;
  type: KeyType;
  /** Milliseconds until expiry; -1 means the key does not expire. */
  pttlMs: number;
}

export interface CreateKeyInput {
  key: string;
  type: KeyType;
  value?: string | null;
  field?: string | null;
  score?: number;
  ttlSeconds?: number | null;
}

export interface ScanResponse {
  cursor: string;
  keys: KeySummary[];
}

export interface HashEntry {
  field: string;
  value: string;
}

export interface ListItem {
  index: number;
  value: string;
}

export interface ZSetEntry {
  member: string;
  score: number;
}

export interface StreamField {
  field: string;
  value: string;
}

export interface StreamEntry {
  id: string;
  fields: StreamField[];
}

export interface KeyRead {
  key: string;
  type: KeyType;
  pttlMs: number;
  stringValue: string | null;
  length: number;
  truncated: boolean;
  hashEntries: HashEntry[];
  listItems: ListItem[];
  setMembers: string[];
  zsetEntries: ZSetEntry[];
  streamEntries: StreamEntry[];
}

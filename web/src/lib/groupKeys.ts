import type { KeySummary } from '../api/types';

/** One row in the sidebar keys list: either an individual key or a collapsible prefix group. */
export type KeyListEntry =
  | {
      kind: 'group';
      id: string;
      /** Full literal prefix this folder represents (used to shorten child labels). */
      prefix: string;
      /** Display label, relative to the parent folder when nested. */
      label: string;
      /** Every key in this folder and its descendants, in encounter order. */
      keys: KeySummary[];
      /** Child folders and leaf keys, nested by deeper separator segments. */
      children: KeyListEntry[];
    }
  | { kind: 'key'; summary: KeySummary };

const GLOB_META = /[*?[]/;
/** Letters and digits are key content; everything else (:, _, -, |, /, ., space, ...) can separate prefixes. */
const SEPARATOR = /[^\p{L}\p{N}]/u;

function isSeparator(char: string | undefined): boolean {
  return char !== undefined && SEPARATOR.test(char);
}

/** Literal prefix before the first Redis glob metacharacter, without trailing separators. */
function searchScope(pattern: string): string | null {
  const trimmed = pattern.trim();
  const firstMeta = trimmed.search(GLOB_META);
  if (firstMeta < 0) return null;

  let end = firstMeta;
  while (end > 0 && isSeparator(trimmed[end - 1])) end -= 1;
  const literal = trimmed.slice(0, end);
  return literal.length > 0 ? literal : null;
}

function childOfScope(key: string, scope: string): boolean {
  return key.length > scope.length + 1 && key.startsWith(scope) && isSeparator(key[scope.length]);
}

function splitAtLastSeparator(key: string): { prefix: string; leaf: string } | null {
  for (let index = key.length - 1; index > 0; index -= 1) {
    if (isSeparator(key[index])) {
      if (index === key.length - 1) return null;
      return { prefix: key.slice(0, index), leaf: key.slice(index + 1) };
    }
  }
  return null;
}

interface SegmentToken {
  /** Separator plus next segment, e.g. `:orders` under `demo`. */
  token: string;
  /** Next segment alone, e.g. `orders`. */
  segment: string;
  /** Full literal prefix through that segment, e.g. `demo:orders`. */
  prefix: string;
  /** True when the key ends at this segment, making it a leaf in the current folder. */
  leaf: boolean;
}

function nextSegment(key: string, parentPrefix: string): SegmentToken | null {
  if (!key.startsWith(parentPrefix) || key.length <= parentPrefix.length) return null;

  const start = parentPrefix.length;
  if (!isSeparator(key[start])) return null;

  let end = start + 1;
  while (end < key.length && !isSeparator(key[end])) end += 1;

  return {
    token: key.slice(start, end),
    segment: key.slice(start + 1, end),
    prefix: key.slice(0, end),
    leaf: end === key.length,
  };
}

/**
 * Builds the child rows for a folder. Keys that share the next separator-delimited
 * segment become nested folders; keys that end at that segment are leaf rows.
 * The separator is part of each branch identity, so `demo:orders`, `demo_orders`,
 * `demo-orders`, and `demo|orders` stay distinct folders when they coexist.
 */
function buildChildEntries(members: KeySummary[], parentPrefix: string): KeyListEntry[] {
  interface Branch {
    token: string;
    segment: string;
    prefix: string;
    members: KeySummary[];
  }

  const branches = new Map<string, Branch>();
  const order: Array<{ kind: 'leaf'; summary: KeySummary } | { kind: 'branch'; prefix: string }> = [];

  for (const summary of members) {
    const part = nextSegment(summary.key, parentPrefix);
    if (!part || part.leaf) {
      order.push({ kind: 'leaf', summary });
      continue;
    }

    let branch = branches.get(part.prefix);
    if (!branch) {
      branch = {
        token: part.token,
        segment: part.segment,
        prefix: part.prefix,
        members: [],
      };
      branches.set(part.prefix, branch);
      order.push({ kind: 'branch', prefix: part.prefix });
    }
    branch.members.push(summary);
  }

  // Sibling folders that resolve to the same display segment need their
  // separator shown (e.g. `:orders` vs `_orders`) to stay distinguishable.
  const segmentCounts = new Map<string, number>();
  for (const branch of branches.values()) {
    segmentCounts.set(branch.segment, (segmentCounts.get(branch.segment) ?? 0) + 1);
  }

  const entries: KeyListEntry[] = [];
  for (const item of order) {
    if (item.kind === 'leaf') {
      entries.push({ kind: 'key', summary: item.summary });
      continue;
    }

    const branch = branches.get(item.prefix)!;
    const label =
      branch.segment.length > 0 && segmentCounts.get(branch.segment) === 1
        ? branch.segment
        : branch.token;
    entries.push({
      kind: 'group',
      id: `group:${branch.prefix}`,
      prefix: branch.prefix,
      label,
      keys: branch.members,
      children: buildChildEntries(branch.members, branch.prefix),
    });
  }

  return entries;
}

/**
 * Groups keys that share a non-alphanumeric-delimited prefix (colon, underscore,
 * hyphen, pipe, slash, dot, and any other punctuation or whitespace).
 *
 * With a wildcard search such as `demo*`, every result under that literal scope
 * is placed in the root folder (even a single match), and deeper shared segments
 * become nested folders (`demo` -> `orders` -> `2026`). With a bare wildcard or
 * no search, keys are grouped by the prefix before their last separator only
 * when at least two keys share it, so ordinary scans stay flat.
 */
export function groupKeys(keys: KeySummary[], pattern: string): KeyListEntry[] {
  const trimmed = pattern.trim();
  if (trimmed && !GLOB_META.test(trimmed)) {
    // An exact search should show just that key, never collapse it into a folder.
    return keys.map((summary) => ({ kind: 'key', summary }));
  }

  const scope = searchScope(pattern);

  if (scope) {
    const grouped: KeySummary[] = [];
    const entries: KeyListEntry[] = [];

    for (const summary of keys) {
      if (childOfScope(summary.key, scope)) {
        grouped.push(summary);
      } else {
        entries.push({ kind: 'key', summary });
      }
    }

    if (grouped.length === 0) return entries;
    // Keep the group in the position of its first member.
    const firstGroupedIndex = keys.findIndex((item) => childOfScope(item.key, scope));
    const groupEntry: KeyListEntry = {
      kind: 'group',
      id: `scope:${scope}`,
      prefix: scope,
      label: scope,
      keys: grouped,
      children: buildChildEntries(grouped, scope),
    };
    entries.splice(Math.min(firstGroupedIndex, entries.length), 0, groupEntry);
    return entries;
  }

  const groups = new Map<string, KeySummary[]>();
  for (const summary of keys) {
    const parts = splitAtLastSeparator(summary.key);
    if (!parts) continue;
    const bucket = groups.get(parts.prefix);
    if (bucket) bucket.push(summary);
    else groups.set(parts.prefix, [summary]);
  }

  const emitted = new Set<string>();
  const entries: KeyListEntry[] = [];
  for (const summary of keys) {
    const parts = splitAtLastSeparator(summary.key);
    if (!parts) {
      entries.push({ kind: 'key', summary });
      continue;
    }

    const members = groups.get(parts.prefix)!;
    if (members.length < 2) {
      entries.push({ kind: 'key', summary });
      continue;
    }

    if (emitted.has(parts.prefix)) continue;
    emitted.add(parts.prefix);
    entries.push({
      kind: 'group',
      id: `prefix:${parts.prefix}`,
      prefix: parts.prefix,
      label: parts.prefix,
      keys: members,
      children: buildChildEntries(members, parts.prefix),
    });
  }

  return entries;
}

/** The short label shown for a key inside a group (the full key remains the selection target). */
export function rowLabel(summary: KeySummary, groupLabel?: string): string {
  if (!groupLabel) return summary.key;
  if (
    summary.key.length > groupLabel.length + 1 &&
    summary.key.startsWith(groupLabel) &&
    isSeparator(summary.key[groupLabel.length])
  ) {
    return summary.key.slice(groupLabel.length + 1);
  }
  return summary.key;
}

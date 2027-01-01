import type { KeySummary } from '../api/types';

/** One row in the sidebar keys list: either an individual key or a collapsible prefix group. */
export type KeyListEntry =
  | { kind: 'group'; id: string; label: string; keys: KeySummary[] }
  | { kind: 'key'; summary: KeySummary };

const GLOB_META = /[*?[]/;

/** Literal prefix before the first Redis glob metacharacter, without trailing separators. */
function searchScope(pattern: string): string | null {
  const trimmed = pattern.trim();
  const firstMeta = trimmed.search(GLOB_META);
  if (firstMeta < 0) return null;

  const literal = trimmed.slice(0, firstMeta).replace(/:+$/, '');
  return literal.length > 0 ? literal : null;
}

function childOfScope(key: string, scope: string): boolean {
  return key.length > scope.length + 1 && key.startsWith(`${scope}:`);
}

function splitAtLastSeparator(key: string): { prefix: string; leaf: string } | null {
  const index = key.lastIndexOf(':');
  if (index <= 0 || index === key.length - 1) return null;
  return { prefix: key.slice(0, index), leaf: key.slice(index + 1) };
}

/**
 * Groups keys that share a colon-delimited prefix.
 *
 * With a wildcard search such as `app:test*`, every result under the literal
 * scope `app:test:` is placed in that group (even a single match). With a bare
 * wildcard or no search, keys are grouped by the prefix before their last colon
 * only when at least two keys share it, so ordinary scans stay flat.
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
      label: scope,
      keys: grouped,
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
      label: parts.prefix,
      keys: members,
    });
  }

  return entries;
}

/** The short label shown for a key inside a group (the full key remains the selection target). */
export function rowLabel(summary: KeySummary, groupLabel?: string): string {
  if (!groupLabel) return summary.key;
  const prefix = `${groupLabel}:`;
  return summary.key.startsWith(prefix) ? summary.key.slice(prefix.length) : summary.key;
}

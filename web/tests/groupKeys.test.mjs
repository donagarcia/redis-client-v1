import test from 'node:test';
import assert from 'node:assert/strict';
import { groupKeys, rowLabel } from '../src/lib/groupKeys.ts';

const key = (name, type = 'string', pttlMs = -1) => ({ key: name, type, pttlMs });

test('groups keys sharing the searched prefix under app:test', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:test:2027')],
    'app:test*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app:test');
  assert.deepEqual(entries[0].keys.map((item) => item.key), [
    'app:test:2026',
    'app:test:2027',
  ]);
});

test('groups a single result under the searched prefix', () => {
  const entries = groupKeys([key('app:test:2026')], 'app:test*');

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app:test');
  assert.equal(entries[0].keys.length, 1);
});

test('accepts a trailing separator before the wildcard', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:test:2027')],
    'app:test:*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].label, 'app:test');
});

test('groups all results under a broad searched scope', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:prod:api'), key('app:test:2027')],
    'app:*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].label, 'app');
  assert.deepEqual(entries[0].keys.map((item) => item.key), [
    'app:test:2026',
    'app:prod:api',
    'app:test:2027',
  ]);
});

test('keeps a key that equals the searched scope outside the group', () => {
  const entries = groupKeys(
    [key('app:test'), key('app:test:2026')],
    'app:test*',
  );

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'key');
  assert.equal(entries[0].summary.key, 'app:test');
  assert.equal(entries[1].kind, 'group');
  assert.equal(entries[1].label, 'app:test');
});

test('keeps results that fall outside the searched scope flat', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:testX2027')],
    'app:test*',
  );

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[1].kind, 'key');
  assert.equal(entries[1].summary.key, 'app:testX2027');
});

test('preserves the position of the first matching result', () => {
  const entries = groupKeys(
    [key('other:first'), key('app:test:2026'), key('other:second'), key('app:test:2027')],
    'app:test*',
  );

  assert.deepEqual(
    entries.map((entry) => (entry.kind === 'group' ? entry.label : entry.summary.key)),
    ['other:first', 'app:test', 'other:second'],
  );
});

test('keeps a full key in the group for rowLabel to shorten', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:test:2027')],
    'app:test*',
  );
  const group = entries[0];

  assert.equal(group.kind, 'group');
  assert.deepEqual(group.keys.map((item) => rowLabel(item, group.label)), ['2026', '2027']);
});

test('keeps rowLabel full key outside a group', () => {
  assert.equal(rowLabel(key('app:test:2026')), 'app:test:2026');
});

test('groups keys by shared prefix even without a search pattern', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:test:2027'), key('solo:key')],
    '',
  );

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app:test');
  assert.equal(entries[1].kind, 'key');
  assert.equal(entries[1].summary.key, 'solo:key');
});

test('leaves a lone prefixed key flat on a plain scan', () => {
  const entries = groupKeys([key('app:test:2026')], '');

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'key');
});

test('creates separate groups in first-seen order', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:prod:api'), key('app:test:2027'), key('app:prod:web')],
    '',
  );

  assert.deepEqual(
    entries.map((entry) => (entry.kind === 'group' ? entry.label : entry.summary.key)),
    ['app:test', 'app:prod'],
  );
});

test('groups deep keys by the prefix before their last separator', () => {
  const entries = groupKeys(
    [key('app:test:2026:jan'), key('app:test:2026:feb')],
    'app:test*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].label, 'app:test');
  assert.deepEqual(
    entries[0].keys.map((item) => rowLabel(item, entries[0].label)),
    ['2026:jan', '2026:feb'],
  );
});

test('keeps top-level keys without a prefix flat on a plain scan', () => {
  const entries = groupKeys([key('plain'), key('another')], '');

  assert.deepEqual(
    entries.map((entry) => (entry.kind === 'key' ? entry.summary.key : entry.label)),
    ['plain', 'another'],
  );
});

test('falls back to prefix grouping when a wildcard has no literal scope', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:test:2027'), key('app:prod:api')],
    '*:2026*',
  );

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app:test');
  assert.equal(entries[1].kind, 'key');
});

test('does not group keys with empty or trailing separators', () => {
  const entries = groupKeys(
    [key(':leading'), key('trailing:'), key('normal')],
    '',
  );

  assert.deepEqual(
    entries.map((entry) => (entry.kind === 'key' ? entry.summary.key : entry.label)),
    [':leading', 'trailing:', 'normal'],
  );
});

test('does not collapse an exact search with no wildcard', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:test:2027')],
    'app:test:2026',
  );

  assert.equal(entries.length, 2);
  assert.ok(entries.every((entry) => entry.kind === 'key'));
});

test('groups only the searched scope and leaves deeper unrelated matches intact', () => {
  const entries = groupKeys(
    [key('app:test:2026'), key('app:testing:2027')],
    'app:test*',
  );

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[1].kind, 'key');
  assert.equal(entries[1].summary.key, 'app:testing:2027');
});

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

test('groups underscore-delimited keys under the searched scope', () => {
  const entries = groupKeys(
    [key('app_test_2026'), key('app_test_2027')],
    'app_test*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app_test');
  assert.deepEqual(
    entries[0].keys.map((item) => rowLabel(item, entries[0].label)),
    ['2026', '2027'],
  );
});

test('groups hyphen-delimited keys under the searched scope', () => {
  const entries = groupKeys(
    [key('app-test-2026'), key('app-test-2027')],
    'app-test*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app-test');
  assert.deepEqual(
    entries[0].keys.map((item) => rowLabel(item, entries[0].label)),
    ['2026', '2027'],
  );
});

test('groups pipe-delimited keys under the searched scope', () => {
  const entries = groupKeys(
    [key('app|test|2026'), key('app|test|2027')],
    'app|test*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app|test');
  assert.deepEqual(
    entries[0].keys.map((item) => rowLabel(item, entries[0].label)),
    ['2026', '2027'],
  );
});

test('groups slash-, dot-, and other punctuation-delimited keys', () => {
  const cases = [
    ['app/test/2026', 'app/test/2027', 'app/test*', 'app/test'],
    ['app.test.2026', 'app.test.2027', 'app.test*', 'app.test'],
    ['app~test~2026', 'app~test~2027', 'app~test*', 'app~test'],
    ['app test 2026', 'app test 2027', 'app test*', 'app test'],
  ];

  for (const [first, second, pattern, expectedLabel] of cases) {
    const entries = groupKeys([key(first), key(second)], pattern);
    assert.equal(entries.length, 1, `expected one group for ${pattern}`);
    assert.equal(entries[0].kind, 'group');
    assert.equal(entries[0].label, expectedLabel);
    assert.deepEqual(
      entries[0].keys.map((item) => rowLabel(item, entries[0].label)),
      ['2026', '2027'],
    );
  }
});

test('accepts a trailing non-colon separator before the wildcard', () => {
  const hyphen = groupKeys([key('app_test_2026')], 'app_test_*');
  const pipe = groupKeys([key('app|test|2026')], 'app|test|*');

  assert.equal(hyphen[0].kind, 'group');
  assert.equal(hyphen[0].label, 'app_test');
  assert.equal(pipe[0].kind, 'group');
  assert.equal(pipe[0].label, 'app|test');
});

test('keeps similar alphanumeric suffixes outside a non-colon scope', () => {
  const entries = groupKeys(
    [key('app_test_2026'), key('app_testX2026')],
    'app_test*',
  );

  assert.equal(entries.length, 2);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app_test');
  assert.equal(entries[1].kind, 'key');
  assert.equal(entries[1].summary.key, 'app_testX2026');
});

test('groups underscore, hyphen, and pipe keys on a plain scan', () => {
  const entries = groupKeys(
    [
      key('app_test_2026'),
      key('app_test_2027'),
      key('app-prod-2026'),
      key('app-prod-2027'),
      key('app|shared|2026'),
      key('app|shared|2027'),
      key('solo'),
    ],
    '',
  );

  assert.deepEqual(
    entries.map((entry) => (entry.kind === 'group' ? entry.label : entry.summary.key)),
    ['app_test', 'app-prod', 'app|shared', 'solo'],
  );
  assert.deepEqual(
    entries.slice(0, 3).map((entry) =>
      entry.kind === 'group'
        ? entry.keys.map((item) => rowLabel(item, entry.label))
        : [],
    ),
    [
      ['2026', '2027'],
      ['2026', '2027'],
      ['2026', '2027'],
    ],
  );
});

test('groups deep non-colon keys by the prefix before their last separator', () => {
  const entries = groupKeys(
    [key('tenant-a_2026_jan'), key('tenant-a_2026_feb')],
    'tenant-a_2026*',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'tenant-a_2026');
  assert.deepEqual(
    entries[0].keys.map((item) => rowLabel(item, entries[0].label)),
    ['jan', 'feb'],
  );
});

test('groups mixed delimiter keys that share the same last prefix', () => {
  const entries = groupKeys(
    [key('app:test-2026'), key('app:test|2027')],
    '',
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].label, 'app:test');
  assert.deepEqual(
    entries[0].keys.map((item) => rowLabel(item, entries[0].label)),
    ['2026', '2027'],
  );
});

test('leaves non-colon keys with no separator flat', () => {
  const entries = groupKeys([key('plain2026'), key('plain2027')], '');

  assert.deepEqual(
    entries.map((entry) => (entry.kind === 'key' ? entry.summary.key : entry.label)),
    ['plain2026', 'plain2027'],
  );
});

test('nests demo* search results into folders per separator and deeper segments', () => {
  const entries = groupKeys(
    [
      key('demo:orders:2026'),
      key('demo:orders:2027'),
      key('demo_orders_2026'),
      key('demo_orders_2027'),
      key('demo-orders-2026'),
      key('demo-orders-2027'),
      key('demo|orders|2026'),
      key('demo|orders|2027'),
    ],
    'demo*',
  );

  assert.equal(entries.length, 1);
  const root = entries[0];
  assert.equal(root.kind, 'group');
  assert.equal(root.label, 'demo');
  assert.equal(root.keys.length, 8);
  assert.deepEqual(
    root.children.map((child) => (child.kind === 'group' ? child.label : child.summary.key)),
    [':orders', '_orders', '-orders', '|orders'],
  );
  for (const child of root.children) {
    assert.equal(child.kind, 'group');
    assert.deepEqual(
      child.children.map((leaf) =>
        leaf.kind === 'key'
          ? ['key', rowLabel(leaf.summary, child.prefix)]
          : ['group', leaf.label],
      ),
      [
        ['key', '2026'],
        ['key', '2027'],
      ],
    );
  }
});

test('nests multiple shared segments recursively under a prefix search', () => {
  const entries = groupKeys(
    [
      key('app:orders:2026:jan'),
      key('app:orders:2026:feb'),
      key('app:orders:2027:jan'),
    ],
    'app*',
  );

  assert.equal(entries.length, 1);
  const app = entries[0];
  assert.equal(app.kind, 'group');
  assert.equal(app.label, 'app');
  const orders = app.children[0];
  assert.equal(orders.kind, 'group');
  assert.equal(orders.label, 'orders');
  assert.deepEqual(
    orders.children.map((child) => (child.kind === 'group' ? child.label : child.summary.key)),
    ['2026', '2027'],
  );
  const twentySix = orders.children[0];
  assert.deepEqual(
    twentySix.children.map((leaf) =>
      leaf.kind === 'key' ? rowLabel(leaf.summary, twentySix.prefix) : leaf.label,
    ),
    ['jan', 'feb'],
  );
});


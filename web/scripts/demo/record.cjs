/* Records a series of ~30-second narration-free demo clips, one per major feature.
 *
 * Usage:
 *   npm run demo:videos            (record every clip)
 *   npm run demo:videos -- 03 09   (record clips whose id contains 03 or 09)
 *
 * Requires: API on :5195, web dev server on :5174 (or DEMO_BASE_URL), Redis on
 * localhost:6379, ffmpeg on PATH (or FFMPEG=...), and Playwright.
 * Output: web/recordings/<id>.mp4 — 1440x900, H.264, burned-in captions.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium, findChromium, Clip, probeDuration, DURATION_SECONDS } = require('./lib.cjs');
const { COMMANDS } = require('./seed.cjs');
const { spawnSync } = require('node:child_process');

const BASE = process.env.DEMO_BASE_URL || 'http://localhost:5174';
const WEB_ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = process.env.DEMO_OUT_DIR || path.join(WEB_ROOT, 'recordings');
const RAW_DIR = path.join(OUT_DIR, 'raw');

function seedRedis() {
  const result = spawnSync('node', [path.join(__dirname, 'seed.cjs')], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`Seeding failed:\n${result.stderr || result.stdout}`);
}

function option(page, pattern) {
  return page.getByRole('listbox', { name: 'Keys' }).getByRole('option', { name: pattern });
}

const CLIPS = [
  {
    id: '00-overview',
    title: 'Overview',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.caption('One local UI to browse, inspect, and edit Redis — no redis-cli required.', 1200);
      await c.click(option(p, /user:1/), { pause: 250, settle: 300 });
      await p.getByRole('heading', { level: 1, name: 'user:1' }).waitFor();
      await c.caption('Open any key to see its type, size, TTL, and value.', 800);
      await c.move(p.getByRole('cell', { name: 'Staff Engineer', exact: true }));
      await c.sleep(400);

      await c.click(option(p, /config:json/), { pause: 200, settle: 250 });
      await p.getByRole('heading', { level: 1, name: 'config:json' }).waitFor();
      await c.caption('Strings support JSON formatting before you save.', 600);
      await c.click(p.getByRole('button', { name: 'Format JSON' }), { pause: 350, settle: 200 });
      await c.move(p.getByLabel('String value'));
      await c.sleep(600);

      await c.click(option(p, /temp:key/), { pause: 200, settle: 250 });
      await p.getByRole('heading', { level: 1, name: 'temp:key' }).waitFor();
      await c.caption('Set or remove expirations with presets or custom TTLs.', 600);
      await c.click(p.getByRole('button', { name: 'Edit TTL' }), { pause: 250, settle: 300 });
      await c.click(p.getByRole('button', { name: '5 minutes' }), { pause: 450, settle: 300 });
      await c.click(p.getByRole('button', { name: 'Save TTL' }), { pause: 300, settle: 250 });
      await p.getByRole('heading', { name: 'Edit expiration' }).waitFor({ state: 'hidden' });
      await c.sleep(400);

      await c.click(p.getByRole('button', { name: 'Delete key' }), { pause: 200, settle: 250 });
      await p.getByRole('heading', { name: 'Delete key' }).waitFor();
      await c.caption('Destructive actions always ask for confirmation.', 600);
      await c.move(p.locator('#delete-key-confirm'));
      await c.sleep(800);
      await p.keyboard.press('Escape');
      await c.sleep(250);

      await c.click(option(p, /leaderboard/), { pause: 250, settle: 300 });
      await p.getByRole('heading', { level: 1, name: 'leaderboard' }).waitFor();
      await c.caption('Hashes, lists, sets, sorted sets, and streams are all first-class.', 1000);
      await c.move(p.getByRole('cell', { name: 'carol', exact: true }));
      await c.sleep(600);
      await c.caption('Pick any key and get to work.', 1800);
    },
  },
  {
    id: '01-connect-to-redis',
    title: '01 · Connect',
    connected: false,
    async script(c) {
      const p = c.page;
      await c.move(p.locator('#redis-host'));
      await c.caption('Point the client at any Redis server — localhost, Docker, or managed.', 1100);
      await c.typeInto(p.locator('#redis-host'), 'localhost', { delay: 90 });
      await c.typeInto(p.locator('#redis-port'), '6379', { delay: 100 });
      await c.caption('Label the connection by environment — Development, Stage/QA, Integration, or Production.', 800);
      await c.typeInto(p.locator('#redis-environment'), 'Stage/QA', { delay: 90 });
      await c.caption('Username, password, TLS, and a self-signed toggle are all optional.', 700);
      await c.move(p.locator('#redis-password'));
      await c.sleep(300);
      await c.move(p.getByRole('checkbox').first());
      await c.caption('Credentials stay in this tab unless you opt in to remembering them.', 1100);
      await c.move(p.getByRole('button', { name: 'Connect', exact: true }));
      await c.caption('Connect — keys stream in with SCAN, never a blocking KEYS call.', 500);
      await c.click(p.getByRole('button', { name: 'Connect', exact: true }), { settle: 800 });
      await p.getByRole('listbox', { name: 'Keys' }).waitFor({ timeout: 10000 });
      await c.sleep(300);
      await c.move(p.getByText(/localhost:6379/).first());
      await c.caption('The header shows the environment label, server version, key count, and latency.', 1500);
      await c.move(p.locator('#db-select'));
      await c.caption('Switch Redis databases from the header, and reopen Connection to change servers.', 1200);
      await c.click(p.getByRole('button', { name: 'Connection' }));
      await p.getByRole('heading', { name: 'Connect to Redis' }).waitFor();
      await c.sleep(500);
      await c.click(p.getByRole('button', { name: 'Cancel' }), { pause: 600 });
      await c.caption('Reconnect any time — settings are saved locally.', 1100);
    },
  },
  {
    id: '02-search-and-filter-keys',
    title: '02 · Search keys',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.caption('The key list streams in with cursor-based SCAN, never KEYS *.', 1500);
      await c.typeInto(p.getByLabel('Key search pattern'), 'user:*', { delay: 95 });
      await c.sleep(700);
      await c.caption('Glob patterns like user:* or session:* narrow the keyspace.', 1500);
      await c.move(option(p, /user:1/));
      await c.sleep(800);
      await c.click(p.getByRole('button', { name: 'Clear search' }), { pause: 500 });
      await c.click(p.getByLabel('Filter by key type'));
      await p.getByLabel('Filter by key type').selectOption('hash');
      await p.keyboard.press('Escape');
      await c.sleep(700);
      await c.caption('Combine a pattern with a type filter — hash, list, set, sorted set, stream, or string.', 1500);
      await c.move(option(p, /user:1/));
      await c.sleep(1000);
      await p.getByLabel('Filter by key type').selectOption('any');
      await c.sleep(600);
      await c.caption('Rescan picks up keys written by other clients.', 700);
      await c.click(p.getByRole('button', { name: 'Rescan keys' }), { pause: 700 });
      await c.typeInto(p.getByLabel('Key search pattern'), 'demo*', { delay: 95 });
      await c.sleep(700);
      await c.caption('Results update after a short debounce, and shared prefixes group into folders.', 1300);
      await c.move(option(p, /demo:orders:2026:jan/));
      await c.sleep(1000);
      await c.caption('Load more pages through the keyspace as large databases are scanned.', 1300);
      await c.click(p.getByRole('button', { name: 'Clear search' }), { pause: 400, settle: 300 });
      await c.caption('Clear the pattern and every key type returns, still grouped by prefix.', 900);
      await c.move(option(p, /queue:jobs/));
      await c.sleep(700);
      await c.caption('Pick any key to inspect it.', 1500);
    },
  },
  {
    id: '03-strings',
    title: '03 · Strings',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /session:abc/));
      await p.getByRole('heading', { level: 1, name: 'session:abc' }).waitFor();
      await c.caption('Strings are read in full — no truncation, even for large values.', 1300);
      await c.move(p.getByLabel('String value'));
      await c.typeInto(p.getByLabel('String value'), 'theme=dark; user=user:1; step=review', { delay: 50 });
      await c.caption('Edit in place — nothing is written until you click Save.', 600);
      await c.click(p.getByRole('button', { name: 'Save', exact: true }), { pause: 700 });
      await c.caption('Saved to Redis, and the existing TTL is preserved.', 1400);

      await c.click(option(p, /config:json/));
      await p.getByRole('heading', { level: 1, name: 'config:json' }).waitFor();
      await c.caption('Format JSON pretty-prints the value without saving it.', 800);
      await c.click(p.getByRole('button', { name: 'Format JSON' }), { pause: 900 });
      await c.move(p.getByLabel('String value'));
      await c.sleep(1200);
      await c.click(p.getByRole('button', { name: 'Save', exact: true }), { pause: 700 });
      await c.caption('Save writes the formatted JSON back explicitly.', 1200);
      await c.move(p.getByText(/bytes|B\b/).first());
      await c.sleep(700);
      await c.caption('Type and byte size are always shown in the key header.', 1700);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(1000);
      await c.caption('Simple, fast, and the most common Redis type.', 1600);
    },
  },
  {
    id: '04-hashes',
    title: '04 · Hashes',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /user:1/));
      await p.getByRole('heading', { level: 1, name: 'user:1' }).waitFor();
      await c.caption('Hashes open as a field/value table with inline editing.', 800);
      await c.click(p.getByRole('button', { name: 'Edit name' }));
      await c.caption('Edit a field in place, then save it.', 400);
      await c.typeInto(p.getByLabel('Value for name'), 'Ada Byron', { delay: 70 });
      await c.click(p.getByRole('button', { name: 'Save name' }), { pause: 600 });
      await c.caption('Updated with HSET — the rest of the hash is untouched.', 1500);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(700);

      await c.typeInto(p.locator('#hash-new-field'), 'location', { delay: 70 });
      await c.typeInto(p.locator('#hash-new-value'), 'London', { delay: 70 });
      await c.caption('Add a new field, or overwrite an existing one.', 500);
      await c.click(p.getByRole('button', { name: 'Set field' }), { pause: 700 });
      await c.caption('The new field appears with the saved value.', 1100);

      await c.click(p.getByRole('button', { name: 'Delete field plan' }), { pause: 900 });
      await c.caption('Deletes are two-step: the first click arms the confirmation.', 900);
      await c.click(p.getByRole('button', { name: 'Delete', exact: true }), { pause: 700 });
      await c.caption('Confirm inline — no accidental removals.', 1300);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(500);
      await c.caption('Field count updates after every write.', 1800);
    },
  },
  {
    id: '05-lists',
    title: '05 · Lists',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /queue:jobs/));
      await p.getByRole('heading', { level: 1, name: 'queue:jobs' }).waitFor();
      await c.caption('Lists are rendered by index, head to tail.', 700);
      await c.click(p.getByRole('button', { name: 'Edit item 1' }));
      await c.typeInto(p.getByLabel('Value at index 1'), 'job-1042-retry', { delay: 65 });
      await c.caption('Edit an item in place — LSET under the hood.', 400);
      await c.click(p.getByRole('button', { name: 'Save item 1' }), { pause: 600 });
      await c.sleep(800);

      await c.typeInto(p.locator('#list-new-value'), 'job-1000', { delay: 75 });
      await c.caption('LPUSH adds to the head, RPUSH adds to the tail.', 500);
      await c.click(p.getByRole('button', { name: 'Push head' }), { pause: 600 });
      await c.caption('The new head lands at index 0 and every index shifts down.', 1100);
      await c.typeInto(p.locator('#list-new-value'), 'job-1099', { delay: 75 });
      await c.click(p.getByRole('button', { name: 'Push tail' }), { pause: 600 });
      await c.caption('Push tail appends with RPUSH.', 900);

      await c.click(p.getByRole('button', { name: 'Delete item 0' }), { pause: 900 });
      await c.caption('Item removal asks for confirmation first.', 700);
      await c.click(p.getByRole('button', { name: 'Delete', exact: true }), { pause: 700 });
      await c.caption('Removed — the list refreshes from Redis.', 1400);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(900);
      await c.caption('Lists are ideal for queues, stacks, and recent-activity feeds.', 1700);
    },
  },
  {
    id: '06-sets',
    title: '06 · Sets',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /tags:set/));
      await p.getByRole('heading', { level: 1, name: 'tags:set' }).waitFor();
      await c.caption('Sets show their unique members — there is no order.', 900);
      await c.typeInto(p.locator('#set-new-member'), 'delta', { delay: 80 });
      await c.caption('Add members with SADD.', 500);
      await c.click(p.getByRole('button', { name: 'Add member' }), { pause: 700 });
      await c.caption('Adding a member that already exists is a harmless no-op.', 1300);
      await c.click(p.getByRole('button', { name: 'Remove member beta' }), { pause: 900 });
      await c.caption('Removal uses the same two-step confirmation as everywhere else.', 800);
      await c.click(p.getByRole('button', { name: 'Remove', exact: true }), { pause: 700 });
      await c.caption('Removed with SREM — the member list re-reads instantly.', 1300);
      await c.typeInto(p.locator('#set-new-member'), 'zeta', { delay: 80 });
      await c.caption('Press Enter to add a member without reaching for the mouse.', 500);
      await p.locator('#set-new-member').press('Enter');
      await c.sleep(900);
      await c.caption('Every write re-reads the set from Redis.', 1100);
      await c.click(p.getByRole('button', { name: 'Remove member zeta' }), { pause: 900 });
      await c.caption('Even a member you just added needs a confirmation click.', 800);
      await c.click(p.getByRole('button', { name: 'Remove', exact: true }), { pause: 700 });
      await c.caption('zeta is gone — back to the original members.', 1200);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(600);
      await c.caption('The header tracks the current member count.', 1700);
    },
  },
  {
    id: '07-sorted-sets',
    title: '07 · Sorted sets',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /leaderboard/));
      await p.getByRole('heading', { level: 1, name: 'leaderboard' }).waitFor();
      await c.caption('Sorted sets pair every member with a numeric score.', 900);
      await c.click(p.getByRole('button', { name: 'Edit score for bob' }));
      await c.caption('Update a score, then save.', 400);
      await c.typeInto(p.locator('input[aria-label="Score for bob"]'), '99', { delay: 100 });
      await c.click(p.getByRole('button', { name: 'Save score for bob' }), { pause: 700 });
      await c.caption('The table re-sorts the moment the new score lands.', 1400);
      await c.move(p.getByRole('cell', { name: 'bob', exact: true }));
      await c.sleep(900);

      await c.typeInto(p.locator('#zset-new-member'), 'erin', { delay: 75 });
      await c.typeInto(p.locator('#zset-new-score'), '63', { delay: 100 });
      await c.caption('Add a member with a score, or update an existing member.', 500);
      await c.click(p.getByRole('button', { name: 'Set member' }), { pause: 700 });
      await c.caption('erin slots in between carol and bob.', 1200);

      await c.click(p.getByRole('button', { name: 'Remove member dana' }), { pause: 900 });
      await c.click(p.getByRole('button', { name: 'Remove', exact: true }), { pause: 700 });
      await c.caption('Removals use the same guarded confirmation.', 1100);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(700);
      await c.caption('Scores accept integers, decimals, and negative numbers.', 1700);
    },
  },
  {
    id: '08-streams',
    title: '08 · Streams',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /events/));
      await p.getByRole('heading', { level: 1, name: 'events' }).waitFor();
      await c.caption('Streams are read-only in this version. Newest entries are shown first.', 1400);
      const cards = p.locator('.card');
      await c.move(cards.first());
      await c.caption('Each entry begins with its Redis-generated stream ID.', 1700);
      await c.move(cards.nth(1));
      await c.sleep(1000);
      await c.caption('Each entry lists its fields as key/value pairs — several fields per event.', 1800);
      await c.move(cards.nth(2));
      await c.sleep(700);
      await p.mouse.wheel(0, 500);
      await c.sleep(800);
      await c.move(cards.nth(4));
      await c.caption('Scroll through the newest events without loading the whole stream.', 1700);
      await p.mouse.wheel(0, 500);
      await c.sleep(900);
      await c.move(cards.nth(6));
      await c.sleep(900);
      await p.mouse.wheel(0, -4000);
      await c.sleep(500);
      await c.move(p.getByText(/Showing up to/).first());
      await c.caption('The list is capped and clearly labelled, so you always know what you are seeing.', 1300);
      await c.click(p.getByRole('button', { name: 'Refresh key' }), { pause: 600 });
      await c.caption('Refresh re-reads the newest entries from Redis.', 1600);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(600);
      await c.caption('Writes stay in your application via XADD — this view is safe to leave open.', 2200);
    },
  },
  {
    id: '09-expiration-ttl',
    title: '09 · Expiration',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /temp:key/));
      await p.getByRole('heading', { level: 1, name: 'temp:key' }).waitFor();
      await c.caption('Keys with a TTL show a live countdown beside the name.', 1100);
      await c.move(p.getByRole('button', { name: 'Edit TTL' }));
      await c.click(p.getByRole('button', { name: 'Edit TTL' }));
      await p.getByRole('heading', { name: 'Edit expiration' }).waitFor();
      await c.caption('Pick a preset, or type any amount and unit.', 800);
      await c.click(p.getByRole('button', { name: '1 hour' }), { pause: 700 });
      await c.click(p.getByRole('button', { name: 'Save TTL' }), { pause: 500 });
      await p.getByRole('heading', { name: 'Edit expiration' }).waitFor({ state: 'hidden' });
      await c.caption('The countdown resets to one hour the moment it saves.', 1400);

      await c.click(p.getByRole('button', { name: 'Edit TTL' }));
      await p.getByRole('heading', { name: 'Edit expiration' }).waitFor();
      await c.click(p.getByText('No expiration', { exact: true }));
      await c.caption('No expiration removes the TTL — Redis PERSIST.', 700);
      await c.click(p.getByRole('button', { name: 'Save TTL' }), { pause: 500 });
      await p.getByRole('heading', { name: 'Edit expiration' }).waitFor({ state: 'hidden' });
      await c.caption('The pill now reads No expiry.', 1000);

      await c.click(p.getByRole('button', { name: 'Edit TTL' }));
      await p.getByRole('heading', { name: 'Edit expiration' }).waitFor();
      await p.getByLabel('TTL unit').selectOption('seconds');
      await c.typeInto(p.getByLabel('TTL amount'), '45', { delay: 110 });
      await c.caption('Custom durations work in seconds, minutes, hours, or days.', 600);
      await c.click(p.getByRole('button', { name: 'Save TTL' }), { pause: 500 });
      await p.getByRole('heading', { name: 'Edit expiration' }).waitFor({ state: 'hidden' });
      await c.caption('Live countdowns update the header without a refresh.', 1500);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(800);
      await c.caption('Expire temporary keys automatically — no cleanup script needed.', 1700);
    },
  },
  {
    id: '10-delete-safety',
    title: '10 · Delete safety',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /temp:key/));
      await p.getByRole('heading', { level: 1, name: 'temp:key' }).waitFor();
      await c.caption('Deleting a key is deliberately hard to do by accident.', 900);
      await c.click(p.getByRole('button', { name: 'Delete key' }));
      await p.getByRole('heading', { name: 'Delete key' }).waitFor();
      await c.caption('Changed your mind? Cancel closes the dialog and touches nothing.', 900);
      await c.click(p.getByRole('button', { name: 'Cancel' }), { pause: 600 });
      await p.getByRole('heading', { name: 'Delete key' }).waitFor({ state: 'hidden' });
      await c.caption('Opening it again — Delete stays locked until you type the exact key name.', 700);
      await c.click(p.getByRole('button', { name: 'Delete key' }));
      await p.getByRole('heading', { name: 'Delete key' }).waitFor();
      await c.typeInto(p.locator('#delete-key-confirm'), 'temp:ke', { delay: 100 });
      await c.caption('A near miss keeps the confirm button disabled.', 900);
      await c.move(p.getByRole('button', { name: 'Delete key', exact: true }).last());
      await c.sleep(1200);
      await p.locator('#delete-key-confirm').press('End');
      await p.keyboard.type('y', { delay: 150 });
      await c.caption('An exact match unlocks it — no wildcards, no partial names.', 900);
      await c.click(p.getByRole('button', { name: 'Delete key', exact: true }).last(), { pause: 500 });
      await p.getByRole('heading', { name: 'Select a key to inspect it' }).waitFor({ timeout: 8000 });
      await c.caption('Deleted, and the view returns to the empty state.', 1400);
      await c.click(option(p, /user:1/), { pause: 250, settle: 300 });
      await p.getByRole('heading', { level: 1, name: 'user:1' }).waitFor();
      await c.caption('Only the chosen key is gone — everything else is untouched.', 1400);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(500);
      await c.caption('The API enforces the same rule server-side: confirm must equal the key.', 1700);
      await c.sleep(700);
      await c.caption('Safe by default — even when rushed.', 1700);
    },
  },
  {
    id: '11-theme-toggle',
    title: '11 · Theme toggle',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.caption('Light mode is the default — a clean, familiar look for everyday key inspection.', 1200);
      await c.click(option(p, /user:1/), { pause: 250, settle: 300 });
      await p.getByRole('heading', { level: 1, name: 'user:1' }).waitFor();
      await c.caption('The theme toggle sits in the header, always within reach.', 900);
      await c.move(p.getByRole('button', { name: 'Switch to dark mode' }));
      await c.click(p.getByRole('button', { name: 'Switch to dark mode' }), { pause: 800, settle: 300 });
      await c.caption('One click switches the whole interface to dark mode.', 1100);
      await c.move(p.getByRole('cell', { name: 'Staff Engineer', exact: true }));
      await c.sleep(300);

      await c.click(option(p, /config:json/), { pause: 200, settle: 250 });
      await p.getByRole('heading', { level: 1, name: 'config:json' }).waitFor();
      await c.click(p.getByRole('button', { name: 'Format JSON' }), { pause: 350, settle: 200 });
      await c.caption('Cards, tables, inputs, and dialogs all re-theme together — no reload.', 1000);
      await c.move(p.getByLabel('String value'));
      await c.sleep(300);

      await c.click(p.getByRole('button', { name: /Connection/ }), { pause: 300, settle: 400 });
      await p.getByRole('heading', { name: 'Connect to Redis' }).waitFor();
      await c.caption('Even the connection dialog follows the dark theme.', 800);
      await c.move(p.locator('#redis-host'));
      await c.sleep(300);
      await c.click(p.getByRole('button', { name: 'Cancel' }), { pause: 400 });
      await p.getByRole('heading', { name: 'Connect to Redis' }).waitFor({ state: 'hidden' });

      await c.caption('Your choice is saved on this device, so a reload keeps dark mode.', 900);
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.getByRole('listbox', { name: 'Keys' }).waitFor({ timeout: 15000 });
      const persisted = await p.evaluate(() => ({
        dark: document.documentElement.classList.contains('dark'),
        stored: localStorage.getItem('redis-client-theme'),
        bg: getComputedStyle(document.body).backgroundColor,
      }));
      if (!persisted.dark || persisted.stored !== 'dark' || persisted.bg !== 'rgb(11, 18, 32)') {
        throw new Error(`Dark theme did not persist across reload: ${JSON.stringify(persisted)}`);
      }
      await c.sleep(400);
      await c.caption('Dark mode applies before the page paints, so reloads never flash white.', 1400);

      await c.move(p.getByRole('button', { name: 'Switch to light mode' }));
      await c.click(p.getByRole('button', { name: 'Switch to light mode' }), { pause: 500, settle: 250 });
      await c.caption('One more click returns to light.', 900);
      await c.move(option(p, /user:1/));
      await c.sleep(500);
      await c.caption('Light by default, dark when you want it.', 1400);
    },
  },
  {
    id: '12-key-hierarchy',
    title: '12 · Key hierarchy',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.caption('A wildcard search such as demo* folds shared prefixes into folders.', 1100);
      await c.typeInto(p.getByLabel('Key search pattern'), 'demo*', { delay: 90 });
      await c.sleep(700);
      await c.caption('Every result joins the demo folder instead of a flat list.', 1300);
      await c.move(p.getByTitle('Collapse demo'));
      await c.click(p.getByTitle('Collapse demo'), { pause: 500, settle: 300 });
      await c.caption('Collapse a folder to hide everything beneath it.', 1300);
      await c.click(p.getByTitle('Expand demo'), { pause: 500, settle: 300 });
      await c.caption('Expand it again and shared segments nest at every level.', 1300);
      await c.move(p.getByTitle('Collapse orders'));
      await c.click(p.getByTitle('Collapse orders'), { pause: 400, settle: 300 });
      await c.caption('Orders has its own subfolders for 2026 and 2025.', 1100);
      await c.click(p.getByTitle('Expand orders'), { pause: 400, settle: 300 });
      await c.caption('Colon, underscore, hyphen, and pipe separators stay distinct.', 1200);
      await c.click(option(p, /demo:orders:2026:jan/), { pause: 250, settle: 300 });
      await p.getByRole('heading', { level: 1, name: 'demo:orders:2026:jan' }).waitFor();
      await c.caption('Nested keys open with their full name and unchanged value.', 1300);
      await c.click(p.getByRole('button', { name: 'Clear search' }), { pause: 350, settle: 300 });
      await c.caption('Clear the search and ordinary scans stay flat until keys share a prefix.', 1500);
      await c.move(option(p, /user:1/));
      await c.sleep(500);
    },
  },
  {
    id: '13-create-key',
    title: '13 · Create key',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.caption('Create a key without leaving the client.', 1000);
      await c.click(p.getByRole('button', { name: 'New key' }));
      await p.getByRole('heading', { name: 'New key' }).waitFor();
      await c.caption('Choose string, hash, list, set, sorted set, or stream.', 800);
      await c.typeInto(p.locator('#new-key-name'), 'app:feature:checkout', { delay: 65 });
      await c.caption('Name the key using your team’s prefix convention.', 900);
      await p.locator('#new-key-type').selectOption('hash');
      await c.caption('Hash and stream keys ask for an initial field and value.', 1000);
      await c.typeInto(p.locator('#new-key-field'), 'enabled', { delay: 70 });
      await c.typeInto(p.locator('#new-key-value'), 'true', { delay: 80 });
      await c.caption('Add an optional TTL with a preset or a custom value.', 900);
      await c.click(p.getByRole('button', { name: '1h', exact: true }), { pause: 300, settle: 250 });
      await c.caption('Creation is atomic — an existing key is never overwritten.', 900);
      await c.click(p.getByRole('button', { name: 'Create key' }), { pause: 500, settle: 500 });
      await p.getByRole('heading', { level: 1, name: 'app:feature:checkout' }).waitFor();
      await c.caption('The new hash opens automatically with its field and expiry.', 1400);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(500);
      await c.caption('The sidebar picks it up on the next scan.', 1200);
    },
  },
  {
    id: '14-rename-key',
    title: '14 · Rename key',
    connected: true,
    async script(c) {
      const p = c.page;
      await c.click(option(p, /temp:key/), { pause: 250, settle: 300 });
      await p.getByRole('heading', { level: 1, name: 'temp:key' }).waitFor();
      await c.caption('Renaming a key keeps its value, type, and remaining TTL.', 1100);
      await c.click(p.getByRole('button', { name: 'Rename key' }));
      await p.getByRole('heading', { name: 'Rename key' }).waitFor();
      await c.caption('The new name is checked against existing keys before anything changes.', 1000);
      await c.typeInto(p.locator('#rename-key-name'), 'user:1', { delay: 80 });
      await c.click(p.getByRole('button', { name: 'Rename', exact: true }), { pause: 400, settle: 500 });
      await c.caption('A name that already exists is refused — nothing is overwritten.', 1300);
      await c.click(p.getByRole('button', { name: 'Cancel' }), { pause: 350, settle: 300 });
      await c.caption('Pick a fresh name instead.', 800);
      await c.click(p.getByRole('button', { name: 'Rename key' }), { pause: 350, settle: 300 });
      await p.getByRole('heading', { name: 'Rename key' }).waitFor();
      await c.typeInto(p.locator('#rename-key-name'), 'temp:checkout:code', { delay: 70 });
      await c.caption('The old key disappears and the new one stays selected.', 900);
      await c.click(p.getByRole('button', { name: 'Rename', exact: true }), { pause: 500, settle: 500 });
      await p.getByRole('heading', { level: 1, name: 'temp:checkout:code' }).waitFor();
      await c.caption('Rename is atomic, and the countdown carries over to the new name.', 1500);
      await c.move(p.getByRole('heading', { level: 1 }));
      await c.sleep(600);
      await c.caption('No copy, no leftover key — just a safe rename.', 1400);
    },
  },
  {
    id: '15-environments',
    title: '15 · Environments',
    connected: false,
    async script(c) {
      const p = c.page;
      await c.caption('Give each saved connection an optional environment label.', 1100);
      await c.typeInto(p.locator('#redis-host'), 'localhost', { delay: 85 });
      await c.typeInto(p.locator('#redis-port'), '6379', { delay: 95 });
      await c.typeInto(p.locator('#redis-environment'), 'Stage/QA', { delay: 85 });
      await c.caption('Use your team’s names: Development, Stage/QA, Integration, or Production.', 1300);
      await c.caption('The label is stored locally with the connection — never sent to Redis.', 900);
      await c.click(p.getByRole('button', { name: 'Connect', exact: true }), { pause: 500, settle: 700 });
      await p.getByRole('listbox', { name: 'Keys' }).waitFor({ timeout: 10000 });
      await c.move(p.getByText(/localhost:6379/).first());
      await c.caption('The header shows Stage/QA beside the host and port.', 1500);
      await c.click(p.getByRole('button', { name: 'Connection' }));
      await p.getByRole('heading', { name: 'Connect to Redis' }).waitFor();
      await c.caption('Reopen Connection to relabel it for another environment.', 900);
      await c.typeInto(p.locator('#redis-environment'), 'Integration', { delay: 85 });
      await c.click(p.getByRole('button', { name: 'Connect', exact: true }), { pause: 500, settle: 700 });
      await p.getByRole('listbox', { name: 'Keys' }).waitFor({ timeout: 10000 });
      await c.move(p.getByText(/localhost:6379/).first());
      await c.caption('Stage/QA becomes Integration and saves with the config.', 1300);
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.getByRole('listbox', { name: 'Keys' }).waitFor({ timeout: 15000 });
      await c.caption('Reload the page and the environment label is still there.', 1400);
      await c.move(p.getByText(/localhost:6379/).first());
      await c.sleep(800);
      await c.caption('Saved per connection for quicker, less error-prone switching.', 1400);
    },
  },
];

async function main() {
  const filters = process.argv.slice(2);
  const selected = filters.length ? CLIPS.filter((clip) => filters.some((f) => clip.id.includes(f))) : CLIPS;
  if (!selected.length) {
    console.error(`No clips match ${filters.join(', ')}. Available: ${CLIPS.map((c) => c.id).join(', ')}`);
    process.exit(1);
  }
  fs.mkdirSync(RAW_DIR, { recursive: true });
  seedRedis();

  const browser = await chromium.launch({
    executablePath: findChromium(),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
  });

  const results = [];
  try {
    for (const definition of selected) {
      const label = `${definition.id} — ${definition.title}`;
      process.stdout.write(`Recording ${label} ... `);
      seedRedis();
      const clip = new Clip(browser, {
        id: definition.id,
        title: definition.title,
        base: BASE,
        rawDir: RAW_DIR,
        outDir: OUT_DIR,
        connected: definition.connected,
      });
      try {
        await clip.start();
        await definition.script(clip);
      } finally {
        const recorded = clip.elapsed();
        if (recorded > DURATION_SECONDS * 1000) {
          console.warn(`\n  WARNING: ${definition.id} storyboard ran ${(recorded / 1000).toFixed(1)}s (limit ${DURATION_SECONDS}s); tail was trimmed.`);
        }
        const outPath = await clip.finish();
        const duration = probeDuration(outPath);
        const flag = duration >= DURATION_SECONDS - 0.5 && duration <= DURATION_SECONDS + 0.1 ? 'ok' : 'CHECK';
        console.log(`${flag}  ${path.relative(process.cwd(), outPath)} (${duration.toFixed(2)}s, storyboard ${(recorded / 1000).toFixed(1)}s)`);
        results.push({ id: definition.id, outPath, duration });
      }
    }
  } finally {
    await browser.close();
  }

  console.log(`\n${results.length} clip(s) in ${OUT_DIR}`);
}

main().catch((error) => {
  console.error(`\nDemo recording failed: ${error.stack || error.message}`);
  process.exit(1);
});
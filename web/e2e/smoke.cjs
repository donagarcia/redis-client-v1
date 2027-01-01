/* End-to-end smoke test for the Redis Client UI.
 *
 * Usage:
 *   npm run smoke            (requires API on :5195 and web dev server on :5174)
 *
 * Environment overrides:
 *   SMOKE_URL            default http://localhost:5174
 *   SMOKE_REDIS_HOST     default localhost
 *   SMOKE_REDIS_PORT     default 6379
 *   SMOKE_REDIS_CONTAINER  Docker container name for redis-cli verification
 *                          (default redis-client-test); set to empty to skip
 *   PLAYWRIGHT_MODULE    path to the playwright module if it is not resolvable
 *   PLAYWRIGHT_CHROMIUM  path to a Chromium/Chrome executable
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    'playwright',
    path.join(process.env.HOME || '', '.npm/_npx/e41f203b7505f1fb/node_modules/playwright'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      /* try next */
    }
  }
  throw new Error('Could not load playwright. Install it (npm i -D playwright) or set PLAYWRIGHT_MODULE.');
}

function findChromium() {
  if (process.env.PLAYWRIGHT_CHROMIUM) return process.env.PLAYWRIGHT_CHROMIUM;
  const cache = path.join(process.env.HOME || '', '.cache/ms-playwright');
  if (!fs.existsSync(cache)) return undefined;
  // Prefer a full chromium build over the headless shell so we can pass --no-sandbox.
  const dirs = fs
    .readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort()
    .reverse();
  for (const dir of dirs) {
    const exe = path.join(cache, dir, 'chrome-linux64', 'chrome');
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

const { chromium } = loadPlaywright();
const BASE = process.env.SMOKE_URL || 'http://localhost:5174';
const REDIS_HOST = process.env.SMOKE_REDIS_HOST || 'localhost';
const REDIS_PORT = process.env.SMOKE_REDIS_PORT || '6379';
const CONTAINER = process.env.SMOKE_REDIS_CONTAINER ?? 'redis-client-test';
const SHOTS = process.env.SMOKE_SCREENSHOTS || path.join(process.env.TMPDIR || '/tmp', 'redis-client-smoke');

function redisCli(...args) {
  if (CONTAINER) {
    return execFileSync('docker', ['exec', CONTAINER, 'redis-cli', ...args], { encoding: 'utf8' }).trim();
  }
  return execFileSync('redis-cli', ['-h', REDIS_HOST, '-p', String(REDIS_PORT), ...args], { encoding: 'utf8' }).trim();
}

// Verification helper; only active when Docker is available.
function redis(...args) {
  if (!CONTAINER) return null;
  return redisCli(...args);
}

// The smoke test owns its Redis fixtures so it passes on a clean database and
// after any other script (e.g. the demo seeder) has flushed it.
function seedFixtures() {
  const commands = [
    ['FLUSHDB'],
    ['HSET', 'user:1', 'name', 'Ada', 'role', 'engineer'],
    ['HSET', 'user:2', 'name', 'Grace', 'role', 'manager'],
    ['SET', 'session:abc', 'cart=empty', 'EX', '600'],
    ['SET', 'config:json', '{"debug":true,"retries":3}'],
    ['RPUSH', 'queue:jobs', 'job-a', 'job-b'],
    ['SADD', 'tags:set', 'alpha', 'beta', 'gamma'],
    ['ZADD', 'leaderboard', '10', 'alice', '20', 'bob'],
    ['XADD', 'events', '*', 'event', 'signup'],
    ['SET', 'temp:key', 'temporary', 'EX', '600'],
    ['SET', 'app:test:2026', 'v2026'],
    ['SET', 'app:test:2027', 'v2027'],
    ['SET', 'app_test_2026', 'v2026'],
    ['SET', 'app_test_2027', 'v2027'],
  ];
  for (const command of commands) redisCli(...command);
  console.log(`Seeded ${commands.length} smoke fixtures into db 0.`);
}

let passed = 0;
function ok(name) {
  passed += 1;
  console.log(`  PASS  ${name}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  seedFixtures();

  const executablePath = findChromium();
  const browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const keys = () => page.getByRole('listbox', { name: 'Keys' });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
  });

  try {
    // 1. Connect dialog appears on first load.
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Connect to Redis' }).waitFor({ timeout: 10000 });
    ok('connect dialog shown on first load');

    await page.locator('#redis-host').fill(REDIS_HOST);
    await page.locator('#redis-port').fill(String(REDIS_PORT));
    await page.screenshot({ path: path.join(SHOTS, '01-connect.png') });
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.getByRole('heading', { name: 'Select a key to inspect it' }).waitFor({ timeout: 10000 });
    ok('connected and key list loaded');

    // Theme defaults to light on a fresh browser context.
    await page.getByRole('button', { name: 'Switch to dark mode' }).waitFor({ timeout: 5000 });
    const defaultTheme = await page.evaluate(() => ({
      dark: document.documentElement.classList.contains('dark'),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      colorScheme: document.documentElement.style.colorScheme,
      metaTheme: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
      stored: localStorage.getItem('redis-client-theme'),
    }));
    assert(
      !defaultTheme.dark &&
        defaultTheme.bodyBg === 'rgb(248, 250, 252)' &&
        defaultTheme.colorScheme === 'light' &&
        defaultTheme.metaTheme === '#f8fafc' &&
        defaultTheme.stored === 'light',
      `unexpected default theme: ${JSON.stringify(defaultTheme)}`,
    );
    ok('light mode is the default');

    // 2. Search narrows the list.
    const search = page.getByLabel('Key search pattern');
    await search.fill('user:*');
    await keys().getByRole('option', { name: /user:1/ }).waitFor({ timeout: 8000 });
    await page.waitForTimeout(400);
    const optionCount = await keys().getByRole('option').count();
    assert(optionCount === 2, `expected 2 user:* keys, saw ${optionCount}`);
    assert((await keys().getByRole('option', { name: /leaderboard/ }).count()) === 0, 'non-matching key still visible');
    ok('pattern search filters keys with SCAN MATCH');

    // 2b. Prefix search groups matching keys under a collapsible folder.
    await search.fill('app:test*');
    const appGroup = keys().getByRole('button', { name: /^app:test/ });
    await appGroup.waitFor({ timeout: 8000 });
    assert((await appGroup.getAttribute('aria-expanded')) === 'true', 'group should start expanded');
    const groupedOptions = keys().getByRole('option', { name: /^app:test:/ });
    await groupedOptions.first().waitFor({ timeout: 8000 });
    assert((await groupedOptions.count()) === 2, 'expected both app:test:* keys in the group');
    await appGroup.click();
    assert((await appGroup.getAttribute('aria-expanded')) === 'false', 'group should collapse on click');
    assert((await keys().getByRole('option', { name: /^app:test:/ }).count()) === 0, 'collapsed group should hide children');
    await appGroup.click();
    await keys().getByRole('option', { name: 'app:test:2027' }).waitFor({ timeout: 8000 });
    ok('app:test* search groups keys under app:test and collapses/expands');

    // 2c. Non-colon separators also form groups.
    await search.fill('app_test*');
    const underscoreGroup = keys().getByRole('button', { name: /^app_test/ });
    await underscoreGroup.waitFor({ timeout: 8000 });
    await keys().getByRole('option', { name: 'app_test_2026' }).waitFor({ timeout: 8000 });
    const underscoreOptions = keys().getByRole('option', { name: /^app_test_/ });
    assert((await underscoreOptions.count()) === 2, 'expected both app_test_* keys in the group');
    ok('app_test* search groups underscore-delimited keys');

    // 3. Type filter.
    await search.fill('');
    await keys().getByRole('option', { name: /leaderboard/ }).waitFor({ timeout: 8000 });
    await page.getByLabel('Filter by key type').selectOption('hash');
    await page.waitForTimeout(600);
    const hashTypes = await keys().getByRole('option').count();
    assert(hashTypes === 2, `expected 2 hash keys, saw ${hashTypes}`);
    ok('type filter narrows keys (SCAN TYPE)');
    await page.getByLabel('Filter by key type').selectOption('any');
    await page.waitForTimeout(500);

    // 4. Hash: read, edit field, add field, delete field.
    await keys().getByRole('option', { name: /user:1/ }).click();
    await page.getByRole('heading', { level: 1, name: 'user:1' }).waitFor({ timeout: 8000 });
    await page.getByText('Ada', { exact: true }).waitFor({ timeout: 8000 });
    ok('hash key value read');

    await page.getByRole('button', { name: 'Edit name' }).click();
    await page.getByLabel('Value for name').fill('Ada Lovelace');
    await page.getByRole('button', { name: 'Save name' }).click();
    await page.getByText('Ada Lovelace', { exact: true }).waitFor({ timeout: 8000 });
    assert(redis('HGET', 'user:1', 'name') === 'Ada Lovelace', 'hash edit did not persist');
    ok('hash field edited and persisted');

    await page.locator('#hash-new-field').fill('team');
    await page.locator('#hash-new-value').fill('platform');
    await page.getByRole('button', { name: 'Set field' }).click();
    await page.getByText('platform', { exact: true }).waitFor({ timeout: 8000 });
    assert(redis('HGET', 'user:1', 'team') === 'platform', 'hash add did not persist');
    ok('hash field added and persisted');

    await page.getByRole('button', { name: 'Delete field role' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.waitForTimeout(700);
    assert((await page.getByText('engineer', { exact: true }).count()) === 0, 'deleted field still visible');
    assert(redis('HEXISTS', 'user:1', 'role') === '0', 'hash delete did not persist');
    ok('hash field deleted (two-step confirm)');
    await page.screenshot({ path: path.join(SHOTS, '02-hash.png') });

    // 5. String: edit, save, pretty-print JSON, verify TTL preservation.
    await search.fill('session:*');
    await keys().getByRole('option', { name: /session:abc/ }).click();
    await page.getByRole('heading', { level: 1, name: 'session:abc' }).waitFor({ timeout: 8000 });
    const textarea = page.getByLabel('String value');
    await textarea.fill('hello redis');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved · TTL is preserved when you save').waitFor({ timeout: 8000 });
    assert(redis('GET', 'session:abc') === 'hello redis', 'string save did not persist');
    ok('string value edited and persisted');

    await search.fill('config:json');
    await keys().getByRole('option', { name: /config:json/ }).click();
    await page.getByRole('heading', { level: 1, name: 'config:json' }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Format JSON' }).click();
    const pretty = await page.getByLabel('String value').inputValue();
    assert(pretty.includes('\n  "debug": true'), `pretty JSON not applied: ${JSON.stringify(pretty)}`);
    assert(redis('GET', 'config:json') === '{"debug":true,"retries":3}', 'formatting must not save until Save clicked');
    ok('JSON pretty-print works in editor without auto-saving');

    // 6. List: edit item, push head, delete item.
    await search.fill('queue:*');
    await keys().getByRole('option', { name: /queue:jobs/ }).click();
    await page.getByRole('heading', { level: 1, name: 'queue:jobs' }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Edit item 1' }).click();
    await page.getByLabel('Value at index 1').fill('job-b-edited');
    await page.getByRole('button', { name: 'Save item 1' }).click();
    await page.getByText('job-b-edited', { exact: true }).waitFor({ timeout: 8000 });
    assert(redis('LINDEX', 'queue:jobs', '1') === 'job-b-edited', 'list edit did not persist');
    ok('list item edited and persisted');

    await page.locator('#list-new-value').fill('job-zero');
    await page.getByRole('button', { name: 'Push head' }).click();
    await page.getByText('job-zero', { exact: true }).waitFor({ timeout: 8000 });
    assert(redis('LINDEX', 'queue:jobs', '0') === 'job-zero', 'LPUSH did not persist');
    ok('list LPUSH works');

    await page.getByRole('button', { name: 'Delete item 0' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.waitForTimeout(700);
    assert(redis('LINDEX', 'queue:jobs', '0') === 'job-a', 'list delete did not persist');
    ok('list item deleted (index shifted)');
    await page.screenshot({ path: path.join(SHOTS, '03-list.png') });

    // 7. Set: add member, remove member.
    await search.fill('tags:*');
    await keys().getByRole('option', { name: /tags:set/ }).click();
    await page.getByRole('heading', { level: 1, name: 'tags:set' }).waitFor({ timeout: 8000 });
    await page.locator('#set-new-member').fill('delta');
    await page.getByRole('button', { name: 'Add member' }).click();
    await page.getByText('delta', { exact: true }).waitFor({ timeout: 8000 });
    assert(redis('SISMEMBER', 'tags:set', 'delta') === '1', 'SADD did not persist');
    await page.getByRole('button', { name: 'Remove member beta' }).click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.waitForTimeout(700);
    assert(redis('SISMEMBER', 'tags:set', 'beta') === '0', 'SREM did not persist');
    ok('set add/remove persisted');

    // 8. Sorted set: read order, edit score, add member.
    await search.fill('leader*');
    await keys().getByRole('option', { name: /leaderboard/ }).click();
    await page.getByRole('heading', { level: 1, name: 'leaderboard' }).waitFor({ timeout: 8000 });
    await page.getByText('alice', { exact: true }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Edit score for bob' }).click();
    await page.locator('input[aria-label="Score for bob"]').fill('99');
    await page.getByRole('button', { name: 'Save score for bob' }).click();
    await page.waitForTimeout(700);
    assert(redis('ZSCORE', 'leaderboard', 'bob') === '99', 'ZADD score edit did not persist');
    await page.locator('#zset-new-member').fill('dave');
    await page.locator('#zset-new-score').fill('5');
    await page.getByRole('button', { name: 'Set member' }).click();
    await page.getByText('dave', { exact: true }).waitFor({ timeout: 8000 });
    assert(redis('ZSCORE', 'leaderboard', 'dave') === '5', 'ZADD new member did not persist');
    ok('sorted set score edit and add persisted');
    await page.screenshot({ path: path.join(SHOTS, '04-zset.png') });

    // 9. Stream is readable.
    await search.fill('events');
    await keys().getByRole('option', { name: /events/ }).click();
    await page.getByRole('heading', { level: 1, name: 'events' }).waitFor({ timeout: 8000 });
    await page.getByText('signup', { exact: true }).waitFor({ timeout: 8000 });
    await page.getByText('Streams are read-only in this version', { exact: false }).waitFor({ timeout: 8000 });
    ok('stream entries read-only view');
    await page.screenshot({ path: path.join(SHOTS, '05-stream.png') });

    // 10. TTL: edit to 1 hour, then remove expiration.
    await search.fill('temp:*');
    await keys().getByRole('option', { name: /temp:key/ }).click();
    await page.getByRole('heading', { level: 1, name: 'temp:key' }).waitFor({ timeout: 8000 });
    const before = Number(redis('TTL', 'temp:key'));
    assert(before > 0 && before <= 600, `unexpected initial TTL ${before}`);
    await page.getByRole('button', { name: 'Edit TTL' }).click();
    await page.getByRole('heading', { name: 'Edit expiration' }).waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: '1 hour' }).click();
    await page.screenshot({ path: path.join(SHOTS, '06-ttl-dialog.png') });
    await page.getByRole('button', { name: 'Save TTL' }).click();
    await page.waitForTimeout(800);
    const after = Number(redis('TTL', 'temp:key'));
    assert(after > 3500 && after <= 3600, `TTL after edit was ${after}`);
    assert((await page.getByRole('heading', { name: 'Edit expiration' }).count()) === 0, 'TTL dialog stayed open');
    ok('TTL changed and dialog closed');

    await page.getByRole('button', { name: 'Edit TTL' }).click();
    await page.getByRole('heading', { name: 'Edit expiration' }).waitFor({ timeout: 5000 });
    await page.getByText('No expiration', { exact: true }).click();
    await page.getByRole('button', { name: 'Save TTL' }).click();
    await page.waitForTimeout(800);
    assert(redis('TTL', 'temp:key') === '-1', 'PERSIST did not apply');
    await page.getByText('No expiry').first().waitFor({ timeout: 5000 });
    ok('expiration removed (PERSIST)');

    // 11. Delete key requires typing the exact name.
    await page.getByRole('button', { name: 'Delete key' }).click();
    await page.getByRole('heading', { name: 'Delete key' }).waitFor({ timeout: 5000 });
    const deleteButton = page.getByRole('button', { name: 'Delete key', exact: true }).last();
    assert(await deleteButton.isDisabled(), 'Delete key should be disabled before typing');
    await page.locator('#delete-key-confirm').fill('temp:ke');
    assert(await deleteButton.isDisabled(), 'Delete key should stay disabled on partial match');
    await page.screenshot({ path: path.join(SHOTS, '07-delete-dialog.png') });
    await page.locator('#delete-key-confirm').fill('temp:key');
    assert(!(await deleteButton.isDisabled()), 'Delete key should unlock on exact match');
    await deleteButton.click();
    await page.getByRole('heading', { name: 'Select a key to inspect it' }).waitFor({ timeout: 8000 });
    assert(redis('EXISTS', 'temp:key') === '0', 'DELETE did not persist');
    assert((await keys().getByRole('option', { name: /temp:key/ }).count()) === 0, 'deleted key still listed');
    ok('key deleted after exact-name guard, removed from list');

    // 12. Refresh picks up external changes.
    redis('SET', 'external:key', 'created outside the UI');
    await search.fill('');
    await page.getByRole('button', { name: 'Rescan keys' }).click();
    await keys().getByRole('option', { name: /external:key/ }).waitFor({ timeout: 8000 });
    ok('rescan picks up externally created keys');

    // 13. Mobile layout: selecting a key shows detail + back button.
    await page.setViewportSize({ width: 390, height: 844 });
    await keys().getByRole('option', { name: /external:key/ }).click();
    await page.getByRole('button', { name: 'All keys' }).waitFor({ timeout: 8000 });
    await page.screenshot({ path: path.join(SHOTS, '08-mobile-detail.png') });
    await page.getByRole('button', { name: 'All keys' }).click();
    await page.getByLabel('Key search pattern').waitFor({ timeout: 5000 });
    ok('mobile detail view and back navigation');
    await page.setViewportSize({ width: 1440, height: 900 });
    await keys().getByRole('option', { name: /user:1/ }).click();
    await page.getByRole('heading', { level: 1, name: 'user:1' }).waitFor({ timeout: 8000 });
    await page.screenshot({ path: path.join(SHOTS, '09-desktop.png'), fullPage: false });

    // 14. Theme toggle switches to dark, updates metadata, and persists across reload.
    const readTheme = () =>
      page.evaluate(() => ({
        dark: document.documentElement.classList.contains('dark'),
        bodyBg: getComputedStyle(document.body).backgroundColor,
        colorScheme: document.documentElement.style.colorScheme,
        metaTheme: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
        stored: localStorage.getItem('redis-client-theme'),
        toggleLabel: document.querySelector('button[aria-label^="Switch to"]')?.getAttribute('aria-label'),
      }));
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await page.waitForTimeout(250);
    const darkState = await readTheme();
    assert(
      darkState.dark &&
        darkState.bodyBg === 'rgb(11, 18, 32)' &&
        darkState.colorScheme === 'dark' &&
        darkState.metaTheme === '#0b1220' &&
        darkState.stored === 'dark' &&
        darkState.toggleLabel === 'Switch to light mode',
      `dark toggle did not apply: ${JSON.stringify(darkState)}`,
    );
    await page.screenshot({ path: path.join(SHOTS, '10-dark.png') });
    ok('theme toggle switches to dark and updates document metadata/storage');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Select a key to inspect it' }).waitFor({ timeout: 10000 });
    const reloadedState = await readTheme();
    assert(
      reloadedState.dark &&
        reloadedState.bodyBg === 'rgb(11, 18, 32)' &&
        reloadedState.stored === 'dark' &&
        reloadedState.toggleLabel === 'Switch to light mode',
      `dark theme did not persist across reload: ${JSON.stringify(reloadedState)}`,
    );
    ok('dark theme persists across reload');

    // The inline head script applies the dark class before the app bundle runs.
    const bootPage = await context.newPage();
    await bootPage.route('**/*', (route) =>
      route.request().resourceType() === 'script' ? route.abort() : route.continue(),
    );
    await bootPage.goto(BASE, { waitUntil: 'domcontentloaded' });
    const bootState = await bootPage.evaluate(() => ({
      dark: document.documentElement.classList.contains('dark'),
      colorScheme: document.documentElement.style.colorScheme,
    }));
    await bootPage.close();
    assert(bootState.dark && bootState.colorScheme === 'dark', `theme was not applied before app scripts: ${JSON.stringify(bootState)}`);
    ok('saved dark theme is applied before the app bundle executes');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Select a key to inspect it' }).waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    await page.waitForTimeout(250);
    const lightState = await readTheme();
    assert(
      !lightState.dark &&
        lightState.bodyBg === 'rgb(248, 250, 252)' &&
        lightState.colorScheme === 'light' &&
        lightState.metaTheme === '#f8fafc' &&
        lightState.stored === 'light' &&
        lightState.toggleLabel === 'Switch to dark mode',
      `light toggle did not restore: ${JSON.stringify(lightState)}`,
    );
    ok('theme toggle switches back to light');

    // Unknown stored values fall back to the light default.
    await page.evaluate(() => localStorage.setItem('redis-client-theme', 'sepia'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Select a key to inspect it' }).waitFor({ timeout: 10000 });
    const fallbackState = await readTheme();
    assert(
      !fallbackState.dark &&
        fallbackState.bodyBg === 'rgb(248, 250, 252)' &&
        fallbackState.stored === 'light',
      `unknown stored theme did not fall back to light: ${JSON.stringify(fallbackState)}`,
    );
    ok('unknown stored theme falls back to the light default');

    assert(pageErrors.length === 0, `browser reported errors:\n${pageErrors.join('\n')}`);
    ok('no console or page errors');

    console.log(`\nSMOKE OK — ${passed} checks passed. Screenshots in ${SHOTS}`);
  } catch (error) {
    await page.screenshot({ path: path.join(SHOTS, 'failure.png') }).catch(() => {});
    console.error(`\nSMOKE FAILED after ${passed} checks: ${error.message}`);
    if (pageErrors.length > 0) console.error(`Browser errors:\n${pageErrors.join('\n')}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main();

/* Captures the static screenshots used in the README.
 *
 * Usage:
 *   npm run demo:screenshots   (requires API on :5195, web dev server on :5174,
 *                              and the demo Redis container from scripts/dev-up.sh)
 *
 * Output: docs/screenshots/*.png — 1120x720, light and dark themes. The
 * narrower viewport keeps the 14px UI type legible when README renders the
 * images at full width (a 1440px capture is too small in a two-column table).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { chromium, findChromium } = require('./lib.cjs');

const BASE = process.env.DEMO_BASE_URL || 'http://localhost:5174';
const WEB_ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = process.env.SCREENSHOT_OUT_DIR || path.resolve(WEB_ROOT, '..', 'docs', 'screenshots');

function seedRedis() {
  const result = spawnSync('node', [path.join(__dirname, 'seed.cjs')], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`Seeding failed:\n${result.stderr || result.stdout}`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  seedRedis();

  const browser = await chromium.launch({
    executablePath: findChromium(),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1120, height: 720 },
      colorScheme: 'light',
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const keys = () => page.getByRole('listbox', { name: 'Keys' });
    const search = page.getByLabel('Key search pattern');

    async function shot(name) {
      await page.mouse.move(1, 1);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(OUT_DIR, `${name}.png`),
        animations: 'disabled',
      });
      console.log(`Captured docs/screenshots/${name}.png`);
    }

    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Connect to Redis' }).waitFor({ timeout: 10000 });
    await page.locator('#redis-host').fill('localhost');
    await page.locator('#redis-port').fill('6379');
    await page.locator('#redis-environment').fill('Stage/QA');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await page.getByRole('heading', { name: 'Select a key to inspect it' }).waitFor({ timeout: 10000 });

    // Light mode overview: key browser, hash fields, and connection summary.
    await search.fill('user:*');
    await keys().getByRole('option', { name: /user:1/ }).waitFor({ timeout: 8000 });
    await keys().getByRole('option', { name: /user:1/ }).click();
    await page.getByRole('heading', { level: 1, name: 'user:1' }).waitFor({ timeout: 8000 });
    await page.getByRole('cell', { name: 'Staff Engineer', exact: true }).waitFor({ timeout: 8000 });
    await page.getByText(/Connection verified/).waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    await shot('light-overview');

    // Nested key hierarchy: demo* groups shared segments into folders.
    await search.fill('demo*');
    await keys().getByRole('option', { name: /demo:orders:2026:jan/ }).waitFor({ timeout: 8000 });
    await keys().getByRole('option', { name: /demo:orders:2026:jan/ }).click();
    await page.getByRole('heading', { level: 1, name: 'demo:orders:2026:jan' }).waitFor({ timeout: 8000 });
    await shot('light-key-hierarchy');

    // Dark mode: pretty-printed JSON in the string editor.
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    await search.fill('config:json');
    await keys().getByRole('option', { name: /config:json/ }).waitFor({ timeout: 8000 });
    await keys().getByRole('option', { name: /config:json/ }).click();
    await page.getByRole('heading', { level: 1, name: 'config:json' }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Format JSON' }).click();
    await page.waitForFunction(() => {
      const value = document.querySelector('textarea[aria-label="String value"]')?.value || '';
      return value.includes('\n  "featureFlags"');
    });
    await shot('dark-json-editor');

    // Light mode: type-to-confirm delete dialog with a partial key name.
    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
    await search.fill('temp:key');
    await keys().getByRole('option', { name: /temp:key/ }).waitFor({ timeout: 8000 });
    await keys().getByRole('option', { name: /temp:key/ }).click();
    await page.getByRole('heading', { level: 1, name: 'temp:key' }).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Delete key' }).click();
    await page.getByRole('heading', { name: 'Delete key' }).waitFor();
    await page.locator('#delete-key-confirm').fill('temp:ke');
    await page.getByRole('button', { name: 'Delete key', exact: true }).last().waitFor();
    await shot('delete-confirmation');
    await page.getByRole('button', { name: 'Cancel' }).click();
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`\nScreenshot capture failed: ${error.stack || error.message}`);
  process.exit(1);
});

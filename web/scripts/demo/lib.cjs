/* Shared helpers for the recorded product-demo clips.
 *
 * Each clip is a real Playwright session against the running app, recorded to
 * WebM and then transcoded to an exact-length 30 s H.264 MP4 (1440x900).
 * Captions and a click-highlighting cursor are drawn by an overlay injected at
 * page load so they never intercept clicks.
 */
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const DURATION_SECONDS = Number(process.env.DEMO_SECONDS || 30);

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

const VIEWPORT = { width: 1440, height: 900 };

function demoInitScript({ title }) {
  const mount = () => {
    if (document.getElementById('demo-overlay')) return;
    const style = document.createElement('style');
    style.textContent = `
      #demo-cursor{position:fixed;z-index:2147483646;left:-100px;top:-100px;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:9999px;background:rgba(15,23,42,.55);border:2px solid #fff;box-shadow:0 2px 12px rgba(15,23,42,.45);pointer-events:none;transition:background .15s ease}
      #demo-cursor.down{background:rgba(13,148,136,.85)}
      #demo-cursor.ripple::after{content:'';position:absolute;inset:-9px;border-radius:9999px;border:3px solid rgba(13,148,136,.85);animation:demo-ripple .45s ease-out forwards}
      @keyframes demo-ripple{from{transform:scale(.35);opacity:1}to{transform:scale(1.45);opacity:0}}
      #demo-caption{position:fixed;z-index:2147483647;left:32px;bottom:32px;max-width:900px;padding:13px 20px 15px;border-radius:16px;background:rgba(15,23,42,.93);color:#f8fafc;font:500 22px/1.35 'Inter',system-ui,-apple-system,sans-serif;box-shadow:0 14px 36px rgba(15,23,42,.38);border:1px solid rgba(255,255,255,.12);opacity:0;transform:translateY(8px);transition:opacity .18s ease,transform .18s ease;pointer-events:none}
      #demo-caption.show{opacity:1;transform:none}
      #demo-caption .kicker{display:flex;align-items:center;gap:8px;margin-bottom:5px;font:700 12px/1 'Inter',system-ui,-apple-system,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#5eead4}
      #demo-caption .kicker .dot{width:6px;height:6px;border-radius:9999px;background:#2dd4bf;flex:none}
    `;
    document.head.appendChild(style);

    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    document.body.appendChild(cursor);

    const caption = document.createElement('div');
    caption.id = 'demo-caption';
    caption.innerHTML = '<div class="kicker"><span class="dot"></span><span></span></div><div class="text"></div>';
    caption.querySelector('.kicker span:last-child').textContent = 'Redis Client';
    document.body.appendChild(caption);

    window.__demo = {
      caption(text) {
        caption.querySelector('.text').textContent = text;
        caption.classList.add('show');
      },
      hide() {
        caption.classList.remove('show');
      },
      title: undefined,
    };
    // Title stays as the first kicker segment: "REDIS CLIENT · 03 · STRINGS".
    const kicker = caption.querySelector('.kicker span:last-child');
    kicker.textContent = `Redis Client · ${title}`;

    document.addEventListener(
      'mousemove',
      (event) => {
        cursor.style.left = `${event.clientX}px`;
        cursor.style.top = `${event.clientY}px`;
      },
      true,
    );
    document.addEventListener('mousedown', () => cursor.classList.add('down'), true);
    document.addEventListener(
      'mouseup',
      () => {
        cursor.classList.remove('down');
        cursor.classList.remove('ripple');
        void cursor.offsetWidth;
        cursor.classList.add('ripple');
      },
      true,
    );
  };
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
}

class Clip {
  constructor(browser, { id, title, base, rawDir, outDir, connected = true, redisHost = 'localhost', redisPort = 6379 }) {
    this.browser = browser;
    this.id = id;
    this.title = title;
    this.base = base;
    this.rawDir = rawDir;
    this.outDir = outDir;
    this.connected = connected;
    this.redisHost = redisHost;
    this.redisPort = redisPort;
    this.cx = VIEWPORT.width * 0.55;
    this.cy = VIEWPORT.height * 0.5;
    this.startedAt = 0;
  }

  async start() {
    this.context = await this.browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      recordVideo: { dir: this.rawDir, size: VIEWPORT },
    });
    await this.context.addInitScript(demoInitScript, { title: this.title });
    if (this.connected) {
      const saved = JSON.stringify({
        host: this.redisHost,
        port: this.redisPort,
        username: '',
        ssl: false,
        allowSelfSigned: false,
        db: 0,
        environment: 'Stage/QA',
        rememberPassword: false,
      });
      await this.context.addInitScript((value) => {
        try {
          window.localStorage.setItem('redis-client-v1:connection', value);
        } catch {
          /* ignore */
        }
      }, saved);
    }
    this.page = await this.context.newPage();
    this.page.on('pageerror', (error) => console.error(`  [pageerror] ${error.message}`));
    this.startedAt = Date.now();
    await this.page.goto(this.base, { waitUntil: 'domcontentloaded' });
    if (this.connected) {
      await this.page.getByRole('listbox', { name: 'Keys' }).waitFor({ timeout: 15000 });
    } else {
      await this.page.getByRole('heading', { name: 'Connect to Redis' }).waitFor({ timeout: 10000 });
    }
    await this.sleep(300);
    return this;
  }

  elapsed() {
    return Date.now() - this.startedAt;
  }

  sleep(ms) {
    return this.page.waitForTimeout(ms);
  }

  async caption(text, hold = 0) {
    await this.page.evaluate((value) => window.__demo.caption(value), text);
    if (hold > 0) await this.sleep(hold);
  }

  async center(target) {
    const locator = typeof target === 'string' ? this.page.locator(target) : target;
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    const box = await locator.boundingBox({ timeout: 8000 });
    if (!box) throw new Error(`No bounding box for ${String(target)}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  }

  /** Glide the visible cursor to a target without clicking. */
  async move(target, { pause = 250 } = {}) {
    const { x, y } = await this.center(target);
    const distance = Math.hypot(x - this.cx, y - this.cy);
    const steps = Math.max(6, Math.min(48, Math.round(distance / 24)));
    await this.page.mouse.move(x, y, { steps });
    this.cx = x;
    this.cy = y;
    if (pause) await this.sleep(pause);
  }

  async click(target, { pause = 450, settle = 350 } = {}) {
    await this.move(target, { pause: 220 });
    const locator = typeof target === 'string' ? this.page.locator(target) : target;
    await locator.click({ timeout: 8000 });
    if (settle) await this.sleep(settle);
    if (pause) await this.sleep(pause);
  }

  /** Click a field, select its contents, then type at human pace. */
  async typeInto(target, text, { delay = 65, pause = 350 } = {}) {
    const locator = typeof target === 'string' ? this.page.locator(target) : target;
    await this.click(locator, { pause: 150, settle: 150 });
    await this.page.keyboard.press('ControlOrMeta+a');
    await this.sleep(120);
    await locator.pressSequentially(text, { delay });
    if (pause) await this.sleep(pause);
  }

  async finish() {
    const rawPath = await this.page.video().path();
    await this.context.close();
    const outPath = path.join(this.outDir, `${this.id}.mp4`);
    const args = [
      '-y',
      '-i',
      rawPath,
      '-vf',
      `fps=30,tpad=stop_mode=clone:stop_duration=120,scale=${VIEWPORT.width}:${VIEWPORT.height}:flags=lanczos,format=yuv420p`,
      '-t',
      String(DURATION_SECONDS),
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '20',
      '-movflags',
      '+faststart',
      '-an',
      outPath,
    ];
    const result = spawnSync(FFMPEG, args, { encoding: 'utf8' });
    if (result.status !== 0) {
      throw new Error(`ffmpeg failed for ${this.id}: ${result.stderr?.split('\n').slice(-6).join('\n')}`);
    }
    fs.rmSync(rawPath, { force: true });
    return outPath;
  }
}

function probeDuration(file) {
  const out = execFileSync(
    process.env.FFPROBE || 'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nk=1:nw=1', file],
    { encoding: 'utf8' },
  );
  return Number(out.trim());
}

module.exports = { chromium, findChromium, Clip, probeDuration, VIEWPORT, DURATION_SECONDS };

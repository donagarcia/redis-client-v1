/* Re-seeds the demo Redis database with deterministic, non-sensitive sample data.
 *
 * Usage:
 *   npm run demo:seed
 *
 * Environment overrides:
 *   DEMO_REDIS_CONTAINER  Docker container running Redis (default redis-client-test).
 *                         Set to an empty string to use a local redis-cli instead.
 *   DEMO_REDIS_HOST/PORT  Local redis-cli host/port (default localhost:6379).
 */
const { spawnSync } = require('node:child_process');

const CONTAINER = process.env.DEMO_REDIS_CONTAINER ?? 'redis-client-test';
const HOST = process.env.DEMO_REDIS_HOST || 'localhost';
const PORT = process.env.DEMO_REDIS_PORT || '6379';

const COMMANDS = [
  ['FLUSHDB'],
  ['HSET', 'user:1', 'name', 'Ada Lovelace', 'role', 'Staff Engineer', 'team', 'platform', 'plan', 'pro'],
  ['SET', 'session:abc', 'theme=dark; user=user:1; step=checkout'],
  [
    'SET',
    'config:json',
    '{"featureFlags":{"newCheckout":true,"maxUploadMb":25},"region":"us-east-1","retries":3}',
  ],
  ['SET', 'cache:page:home', '<h1>Welcome back</h1><p>Served from cache</p>'],
  ['SET', 'temp:key', 'verification-code-482913', 'EX', '900'],
  ['SET', 'rate:login:10.20.30.40', '4', 'EX', '300'],
  ['SET', 'feature:search_v2', 'on'],
  ['SET', 'app:theme', 'dark'],
  ['SET', 'demo:orders:2026:jan', '{"orders":42,"status":"open"}'],
  ['SET', 'demo:orders:2026:feb', '{"orders":37,"status":"open"}'],
  ['SET', 'demo:orders:2026:mar', '{"orders":51,"status":"open"}'],
  ['SET', 'demo:orders:2025:dec', '{"orders":64,"status":"closed"}'],
  ['SET', 'demo:orders:archive', 'closed-before-2025'],
  ['SET', 'demo:users:1', '{"name":"Ada Lovelace","role":"admin"}'],
  ['SET', 'demo:users:2', '{"name":"Grace Hopper","role":"editor"}'],
  ['SET', 'demo:users:3', '{"name":"Alan Turing","role":"viewer"}'],
  ['SET', 'lock:report:2027-01-01', 'worker-3'],
  ['RPUSH', 'queue:jobs', 'job-1041', 'job-1042', 'job-1043', 'job-1044', 'job-1045'],
  ['SADD', 'tags:set', 'alpha', 'beta', 'gamma', 'epsilon'],
  ['ZADD', 'leaderboard', '88', 'carol', '42', 'alice', '17', 'bob', '5', 'dana'],
  ['XADD', 'events', '*', 'event', 'signup', 'user', 'u-1001'],
  ['XADD', 'events', '*', 'event', 'upgrade', 'plan', 'pro'],
  ['XADD', 'events', '*', 'event', 'purchase', 'amount', '49', 'currency', 'usd'],
  ['XADD', 'events', '*', 'event', 'signup', 'user', 'u-1002'],
  ['XADD', 'events', '*', 'event', 'login', 'user', 'u-1001', 'ip', '203.0.113.7'],
  ['XADD', 'events', '*', 'event', 'cart_add', 'sku', 'SKU-4410', 'qty', '2'],
  ['XADD', 'events', '*', 'event', 'cart_remove', 'sku', 'SKU-4410', 'qty', '1'],
  ['XADD', 'events', '*', 'event', 'purchase', 'amount', '18', 'currency', 'usd'],
  ['XADD', 'events', '*', 'event', 'logout', 'user', 'u-1002'],
  ['XADD', 'events', '*', 'event', 'signup', 'user', 'u-1003', 'source', 'referral'],
];

/** Encode a command as a RESP array so values may contain spaces and quotes. */
function resp(args) {
  return `*${args.length}\r\n${args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join('')}`;
}

function main() {
  const payload = COMMANDS.map(resp).join('');
  const [cmd, args] = CONTAINER
    ? ['docker', ['exec', '-i', CONTAINER, 'redis-cli', '--pipe']]
    : ['redis-cli', ['-h', HOST, '-p', String(PORT), '--pipe']];
  const result = spawnSync(cmd, args, { input: payload, encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    console.error(
      CONTAINER
        ? `Could not seed Redis in container "${CONTAINER}". Start it or set DEMO_REDIS_CONTAINER="".`
        : 'Could not seed Redis with local redis-cli. Install it or set DEMO_REDIS_CONTAINER.',
    );
    process.exit(1);
  }
  const match = result.stdout.match(/errors:\s*(\d+)/);
  const errors = match ? Number(match[1]) : 0;
  console.log(`Seeded ${COMMANDS.length - 1} demo keys (${errors} errors).${errors ? `\n${result.stdout}` : ''}`);
  if (errors) process.exit(1);
}

if (require.main === module) main();

module.exports = { COMMANDS };

/* Adds a female AI voice-over to each recorded demo clip.
 *
 * Usage:
 *   npm run demo:narrate              (narrate every clip in web/recordings)
 *   npm run demo:narrate -- 03 09     (narrate selected clips)
 *   npm run demo:narrate -- --publish (also copy the narrated MP4s to docs/demo-videos)
 *
 * Requires: edge-tts on PATH (pip install edge-tts) and ffmpeg/ffprobe.
 * Env: DEMO_OUT_DIR (default web/recordings), DEMO_VOICE (default en-US-AvaNeural),
 *      FFMPEG, FFPROBE, DEMO_TTS (default edge-tts).
 * The video stream is copied untouched; audio is muxed as AAC and the result is
 * exactly 30 seconds, padded with silence if the narration ends early.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DURATION_SECONDS } = require('./lib.cjs');

const WEB_ROOT = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(WEB_ROOT, '..');
const OUT_DIR = process.env.DEMO_OUT_DIR || path.join(WEB_ROOT, 'recordings');
const VO_DIR = path.join(OUT_DIR, 'vo');
const PUBLISH_DIR = path.join(REPO_ROOT, 'docs', 'demo-videos');
const VOICE = process.env.DEMO_VOICE || 'en-US-AvaNeural';
const RATE = process.env.DEMO_VOICE_RATE || '-4%';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const FFPROBE = process.env.FFPROBE || 'ffprobe';
const TTS = process.env.DEMO_TTS || 'edge-tts';
// Leave a little air before the 30s cut so the last word is never clipped.
const TARGET_SPEECH = DURATION_SECONDS - 0.6;

// Narration is written to be spoken over the clip: ~65-75 words each, matching
// what is on screen at that moment. IDs match the recorded MP4 file names.
const NARRATION = {
  '00-overview':
    'This is Redis Client, a local workspace for browsing and editing Redis without the command line. ' +
    'Open any key to see its type, size, time to live, and value. Format JSON strings before saving. ' +
    'Adjust expirations with presets or a custom TTL. Destructive actions always ask for confirmation first. ' +
    'Keys group into folders by prefix, and hashes, lists, sets, sorted sets, and streams all work the same way.',
  '01-connect-to-redis':
    'This is the connection screen. Point at any Redis server: localhost, Docker, or managed. ' +
    'Enter host and port, and optionally label the environment: Stage QA, Integration, or Production. ' +
    'Username, password, TLS, and self-signed certificates are optional. ' +
    'Credentials stay in this tab unless you choose to remember them. ' +
    'Click Connect, and keys stream in with SCAN. ' +
    'The header shows the environment, version, key count, and latency.',
  '02-search-and-filter-keys':
    'The key list streams in with cursor-based SCAN, so large databases stay responsive. ' +
    'Type a glob pattern, such as user star, to narrow the keyspace, and combine it with a type filter ' +
    'to show only hashes, lists, sets, or strings. Results update after a short debounce, with no submit button. ' +
    'Keys that share a prefix group into folders automatically, so related keys stay together. ' +
    'Rescan picks up keys written by other clients, and Load more pages through the keyspace.',
  '03-strings':
    'Strings are displayed in full, with no truncation. Edit the value in place. ' +
    'Nothing is written until you click Save, and the existing TTL is preserved when you do. ' +
    'For JSON strings, Format JSON pretty-prints the value without saving; click Save to write the formatted text back. ' +
    'Type and byte size are always visible in the key header, along with the live expiration countdown.',
  '04-hashes':
    'Hashes open as a field and value table. Edit a field inline and save it with HSET; the rest of the hash stays untouched. ' +
    'Add a new field, or overwrite an existing one with the same form. ' +
    'Deleting a field is two-step: the first click arms the confirmation, and the second removes it. ' +
    'The field count in the header updates after every write.',
  '05-lists':
    'Lists are rendered by index, from head to tail. Edit an item in place, and Save sends LSET. ' +
    'New values go to either end: Push head uses LPUSH, Push tail uses RPUSH, and indices shift accordingly. ' +
    'Removing an item asks for confirmation first, then the list re-reads from Redis. ' +
    'Lists are ideal for queues, stacks, and recent-activity feeds.',
  '06-sets':
    'Sets show their unique members, with no guaranteed order. Add a member with SADD, or press Enter in the field ' +
    'to add without reaching for the mouse. Adding a member that already exists is a harmless no-op. ' +
    'Removal uses the same two-step confirmation as everywhere else, and the header tracks the current member count. ' +
    'Sets are ideal for tags, memberships, and deduplication, where every value must be unique.',
  '07-sorted-sets':
    'Sorted sets pair every member with a numeric score. Update a score and save it, and the table re-sorts ' +
    'the moment the new value lands. Add a member with its score, or update an existing one, and it slots into place. ' +
    'Scores accept integers, decimals, and negative numbers. ' +
    'Removals use the same guarded confirmation you have seen across the rest of the app.',
  '08-streams':
    'Streams are read-only in this version, showing the newest entries first. ' +
    'Each entry begins with its Redis-generated stream ID, followed by fields as key-value pairs. ' +
    'Scroll through recent events without loading the whole stream. The list is capped and clearly labelled. ' +
    'Refresh re-reads the newest entries from Redis. Writes stay in your application through XADD.',
  '09-expiration-ttl':
    'Keys with a TTL show a live countdown beside their name. Edit TTL offers quick presets, ' +
    'or type any amount and unit: seconds, minutes, hours, or days. ' +
    'Choose No expiration to remove the TTL, which Redis calls PERSIST, and the pill reads No expiry. ' +
    'Save, and the header countdown updates without a refresh. Expire temporary keys automatically, with no cleanup script needed.',
  '10-delete-safety':
    'Deleting a key is deliberately hard to do by accident. Changed your mind? Cancel closes the dialog and touches nothing. ' +
    'Open it again, and Delete stays locked until you type the exact key name. ' +
    'A near miss keeps the button disabled; an exact match unlocks it. ' +
    'Only the chosen key is removed. The API enforces the same rule server-side.',
  '11-theme-toggle':
    'Light mode is the default: clean and familiar for everyday key inspection. ' +
    'The theme toggle sits in the header, always within reach. ' +
    'One click switches the whole interface to dark mode, and cards, tables, inputs, and dialogs all re-theme together. ' +
    'Your choice is saved on this device, so a reload keeps dark mode and never flashes white. ' +
    'One more click returns to light. Light by default, dark when you want it.',
  '12-key-hierarchy':
    'When key names share prefixes, the list becomes a folder tree instead of a flat wall of names. ' +
    'Search with a wildcard, such as demo star, and keys group beneath their shared segments. ' +
    'Colon, underscore, hyphen, and pipe separators are each understood, and every level can nest. ' +
    'Collapse a folder to hide everything beneath it, and expand it again to drill back in. ' +
    'Selecting a nested key opens it with its full name, value, and expiry completely unchanged.',
  '13-create-key':
    'Create a key directly in the client, without crafting a SET or HSET by hand. ' +
    'Choose a type: string, hash, list, set, sorted set, or stream. ' +
    'Hash and stream keys ask for an initial field and value, while the form adapts to the type you pick. ' +
    'Add an optional expiry with a quick preset or a custom time to live. ' +
    'Creation is atomic and never overwrites an existing key; the new key opens automatically once it is written.',
  '14-rename-key':
    'Rename a key while keeping its value, type, and remaining time to live. ' +
    'The client checks the new name against existing keys before changing anything. ' +
    'Try a name that already exists, and the rename is refused, so nothing is ever overwritten by accident. ' +
    'Choose a fresh name and confirm: the rename is atomic, and the countdown carries over. ' +
    'The old key disappears, the new one stays selected, and no copy is left behind.',
  '15-environments':
    'Teams often work across several Redis deployments, so each connection can carry an optional environment label. ' +
    'Use whatever names your team already says out loud: Development, Stage QA, Integration, or Production. ' +
    'The label is saved locally with the connection and shown in the header beside the host and port. ' +
    'Reopen the connection to relabel it for another environment, and the change is saved with the config. ' +
    'Reload the page and the environment label is still there, making it obvious which server you are editing.',
};

function run(command, args, label) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || result.error?.message || '').split('\n').slice(-6).join('\n');
    throw new Error(`${label} failed (${command}):\n${detail}`);
  }
  return result.stdout;
}

function probeDuration(file) {
  const out = run(
    FFPROBE,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
    `ffprobe ${path.basename(file)}`,
  ).trim();
  const value = Number.parseFloat(out);
  if (!Number.isFinite(value)) throw new Error(`Could not read duration of ${file}`);
  return value;
}

function narrateClip(id, publish) {
  const video = path.join(OUT_DIR, `${id}.mp4`);
  if (!fs.existsSync(video)) throw new Error(`Missing clip ${video} — record the videos first.`);
  const text = NARRATION[id];
  if (!text) throw new Error(`No narration text for ${id}.`);

  const mp3 = path.join(VO_DIR, `${id}.mp3`);
  run(TTS, ['--voice', VOICE, `--rate=${RATE}`, '--text', text, '--write-media', mp3], `edge-tts ${id}`);
  const speech = probeDuration(mp3);

  // If the reading runs long, speed it up just enough to fit (capped at 1.25x).
  let atempo = 1;
  if (speech > TARGET_SPEECH) {
    atempo = Math.min(1.25, speech / TARGET_SPEECH);
  }
  const filters = [];
  if (atempo > 1.001) filters.push(`atempo=${atempo.toFixed(3)}`);
  filters.push('apad');

  const tmp = path.join(OUT_DIR, `${id}.narrated.tmp.mp4`);
  run(
    FFMPEG,
    [
      '-y', '-v', 'error',
      '-i', video,
      '-i', mp3,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy',
      '-af', filters.join(','),
      '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
      '-t', String(DURATION_SECONDS),
      '-movflags', '+faststart',
      tmp,
    ],
    `ffmpeg mux ${id}`,
  );
  fs.renameSync(tmp, video);

  if (publish) {
    fs.mkdirSync(PUBLISH_DIR, { recursive: true });
    fs.copyFileSync(video, path.join(PUBLISH_DIR, `${id}.mp4`));
  }

  const finalDuration = probeDuration(video);
  const total = speech / atempo;
  return { speech, atempo, total, finalDuration };
}

function main() {
  const args = process.argv.slice(2);
  const publish = args.includes('--publish');
  const filters = args.filter((a) => !a.startsWith('--'));
  const ids = Object.keys(NARRATION).filter(
    (id) => !filters.length || filters.some((f) => id.includes(f)),
  );
  if (!ids.length) {
    console.error(`No clips match ${filters.join(', ')}. Available: ${Object.keys(NARRATION).join(', ')}`);
    process.exit(1);
  }
  fs.mkdirSync(VO_DIR, { recursive: true });

  let failures = 0;
  for (const id of ids) {
    process.stdout.write(`Narrating ${id} ... `);
    try {
      const r = narrateClip(id, publish);
      const speed = r.atempo > 1.001 ? `, ${r.atempo.toFixed(2)}x` : '';
      const ok = r.finalDuration >= DURATION_SECONDS - 0.05 && r.finalDuration <= DURATION_SECONDS + 0.05;
      console.log(`${ok ? 'ok' : 'CHECK'}  speech ${r.speech.toFixed(1)}s${speed} → ${r.finalDuration.toFixed(2)}s${publish ? ' (published)' : ''}`);
    } catch (error) {
      failures += 1;
      console.log('FAILED');
      console.error(`  ${error.message}`);
    }
  }
  console.log(`\n${ids.length - failures}/${ids.length} clip(s) narrated in ${OUT_DIR}`);
  if (publish) console.log(`Published to ${PUBLISH_DIR}`);
  if (failures) process.exit(1);
}

main();

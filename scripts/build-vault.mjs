// Encrypts the private album for a static host (GitHub Pages).
//
// Reads   private/album.json and private/media/*   (never committed)
// Writes  public/vault/lock.json and public/vault/*.bin   (safe to commit: encrypted)
//
// Every file is encrypted with one random content key (AES-256-GCM). That key is itself
// encrypted with a key derived from the passcode (PBKDF2-SHA256), so only the passcode opens it.
// The content key and file ids are kept in private/vault-state.json, so a rebuild only rewrites
// files that changed, and changing the passcode only re-wraps the key.
//
// Usage: VAULT_PASSCODE=<code> npm run vault   (or put VAULT_PASSCODE=<code> in .env.local)
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const ITERATIONS = 1_000_000;
const SRC = 'private';
const OUT = 'public/vault';
const STATE = join(SRC, 'vault-state.json');

function passcode() {
  if (process.env.VAULT_PASSCODE) return process.env.VAULT_PASSCODE;
  if (existsSync('.env.local')) {
    const m = readFileSync('.env.local', 'utf8').match(/^VAULT_PASSCODE=(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error('Set VAULT_PASSCODE (environment or .env.local).');
}

// [12-byte iv][ciphertext][16-byte tag], the layout WebCrypto's AES-GCM expects.
const seal = (key, data) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]);
};

const pin = passcode();
const album = JSON.parse(readFileSync(join(SRC, 'album.json'), 'utf8'));
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { key: randomBytes(32).toString('base64'), files: {} };
const key = Buffer.from(state.key, 'base64');
mkdirSync(OUT, { recursive: true });

const TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' };
const mediaFiles = readdirSync(join(SRC, 'media'));
const used = new Set();
const types = {};

// Encrypts one media file (by its name in private/media) and returns its random public id.
function ref(name) {
  const file = mediaFiles.find((f) => f.slice(0, -extname(f).length) === name);
  if (!file) throw new Error(`private/media has no file named ${name}`);
  const bytes = readFileSync(join(SRC, 'media', file));
  const hash = createHash('sha256').update(bytes).digest('hex');
  let entry = state.files[name];
  if (!entry || entry.hash !== hash || !existsSync(join(OUT, `${entry.id}.bin`))) {
    entry = { id: randomBytes(12).toString('hex'), hash, type: TYPES[extname(file).toLowerCase()] };
    writeFileSync(join(OUT, `${entry.id}.bin`), seal(key, bytes));
    state.files[name] = entry;
  }
  used.add(entry.id);
  types[entry.id] = entry.type;
  return entry.id;
}

// The album as the page sees it: media referred to only by random ids.
const out = {
  cover: album.cover,
  finale: album.finale,
  background: album.background ? ref(album.background) : undefined,
  stops: album.stops.map((s) => ({
    place: s.place,
    items: s.items.map((it) => it.video
      ? { type: 'video', id: ref(it.video), poster: ref(`${it.video}-poster`), caption: it.caption }
      : { type: 'photo', id: ref(it.photo), icon: it.icon ? ref(it.icon) : undefined, caption: it.caption }),
  })),
};
out.types = types;

const salt = randomBytes(16);
const kek = pbkdf2Sync(pin, salt, ITERATIONS, 32, 'sha256');
const lock = {
  v: 1,
  iterations: ITERATIONS,
  salt: salt.toString('base64'),
  wrapped: seal(kek, key).toString('base64'),
  album: seal(key, Buffer.from(JSON.stringify(out))).toString('base64'),
};
writeFileSync(join(OUT, 'lock.json'), JSON.stringify(lock));

// Remove encrypted files that are no longer part of the album.
for (const f of readdirSync(OUT)) {
  if (f.endsWith('.bin') && !used.has(f.slice(0, -4))) rmSync(join(OUT, f));
}
for (const [name, e] of Object.entries(state.files)) if (!used.has(e.id)) delete state.files[name];
writeFileSync(STATE, JSON.stringify(state, null, 2));
console.log(`Vault built: ${used.size} encrypted files in ${OUT}.`);

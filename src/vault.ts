// Opens the encrypted album (public/vault, made by scripts/build-vault.mjs) in the browser.
// The passcode never leaves the page: it is the key. A wrong code simply fails to decrypt.

export interface VaultPhoto { type: 'photo'; id: string; icon?: string; caption?: string }
export interface VaultVideo { type: 'video'; id: string; poster: string; caption?: string }
export type VaultItem = VaultPhoto | VaultVideo;
export interface VaultStop { place: string; items: VaultItem[] }
export interface FinaleText { message: string; wish: string; lines: string; warning: string; tail: string }
export interface Album {
  cover: { name: string };
  finale: FinaleText;
  background?: string;
  stops: VaultStop[];
  types: Record<string, string>;
}

interface Lock { v: 1; iterations: number; salt: string; wrapped: string; album: string }

// A path inside public/, wherever the site is hosted (e.g. under /repo-name/ on GitHub Pages).
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function open(key: CryptoKey, data: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12)));
}

let contentKey: CryptoKey | null = null;
let types: Record<string, string> = {};
const urls = new Map<string, Promise<string>>();
const made: string[] = [];

// Returns the album if the passcode is right, otherwise null.
export async function unlockVault(pin: string): Promise<Album | null> {
  const res = await fetch(asset('vault/lock.json'), { cache: 'no-store' });
  if (!res.ok) throw new Error('The album could not be loaded.');
  const lock = (await res.json()) as Lock;
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  const kek = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromBase64(lock.salt), iterations: lock.iterations, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = await open(kek, fromBase64(lock.wrapped));
  } catch {
    return null; // wrong passcode
  }
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  raw.fill(0);
  const album = JSON.parse(new TextDecoder().decode(await open(key, fromBase64(lock.album)))) as Album;
  contentKey = key;
  types = album.types;
  return album;
}

async function download(url: string, onProgress?: (fraction: number) => void) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error('A memory could not be loaded.');
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (onProgress && total) onProgress(Math.min(0.99, got / total));
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

// A temporary in-page address for one decrypted photo or video (made once, then reused).
export function vaultUrl(id: string, onProgress?: (fraction: number) => void): Promise<string> {
  const cached = urls.get(id);
  if (cached) return cached;
  const key = contentKey;
  if (!key) return Promise.reject(new Error('The album is locked.'));
  const job = download(asset(`vault/${id}.bin`), onProgress)
    .then((bytes) => open(key, bytes))
    .then((clear) => {
      const url = URL.createObjectURL(new Blob([clear], { type: types[id] || 'application/octet-stream' }));
      made.push(url);
      return url;
    });
  job.catch(() => urls.delete(id));
  urls.set(id, job);
  return job;
}

// Forgets the key and every decrypted file, so nothing stays open after leaving.
export function lockVault() {
  contentKey = null;
  types = {};
  urls.clear();
  made.splice(0).forEach((u) => URL.revokeObjectURL(u));
}

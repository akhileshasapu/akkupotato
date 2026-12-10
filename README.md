# Birthday surprise

A passcode-locked birthday album: a 3D "City of Our Love" you drive through, with photos and videos at each stop.
It is a static site (React + Vite + three.js), hosted on GitHub Pages.

## How the privacy works

GitHub Pages only serves files, so there is no server to check the passcode. Instead, the album is encrypted:

- `private/` (never committed) holds the real photos, videos and captions (`private/album.json`, `private/media/`).
- `npm run vault` encrypts them into `public/vault/` with AES-256-GCM. The key is unlocked only by the passcode
  (PBKDF2-SHA256, 1,000,000 rounds). Files get random names, so nothing in the repo or the site says what they are.
- In the browser, the passcode decrypts the album in memory. Pressing Home or reloading forgets it.

`public/lock-photo.jpg` and the emoji are shown before the passcode, so they are public on purpose.

Limits: anyone who has the passcode can save what they see. A 6-digit passcode can be guessed by a determined
person with a fast computer, because the encrypted files are public; a longer passcode makes that far harder.

## Run locally

```powershell
npm install
npm run dev
```

Open the URL Vite prints, e.g. `http://localhost:5173/`.

## Change photos, captions or the passcode

1. Edit `private/album.json` and put media in `private/media/` (photos `.jpg`/`.png`; each video `name.mp4` needs a `name-poster.jpg`).
2. Run `$env:VAULT_PASSCODE="your-code"; npm run vault` (or put `VAULT_PASSCODE=...` in `.env.local`).
3. Rebuild and publish (below).

## Publish to GitHub Pages

The site is served from the `gh-pages` branch, which holds only the built files:

```bash
npm run build
touch dist/.nojekyll
export GIT_INDEX_FILE=.git/deploy-index
git --work-tree=dist add -A && tree=$(git --work-tree=dist write-tree) && unset GIT_INDEX_FILE
git push origin "$(git commit-tree "$tree" -m "Deploy site")":refs/heads/gh-pages --force
```

import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Browser security rules for the built site. GitHub Pages can't send security headers,
// so they go in the page itself. (Only on build: the dev server needs inline scripts.)
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

function securityMeta(): Plugin {
  return {
    name: 'security-meta',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the site works at https://<user>.github.io/<repo>/ as well as locally.
  base: './',
  plugins: [react(), tailwindcss(), securityMeta()],
  // Don't watch the personal media folders: a big file being copied is locked and crashes the watcher.
  server: { watch: { ignored: ['**/my files/**', '**/private/**', '**/unwanted/**'] } },
})

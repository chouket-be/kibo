import { lookup } from 'node:dns/promises';
import { readFileSync, readdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, relative, sep } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readCalendar } from './functions/lib/calendar-reader.mjs';

/** Local stand-in for `functions/api/calendar.ts`, for this page only. */
async function answerCalendar(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  if (req.method !== 'POST' || req.headers['sec-fetch-site'] !== 'same-origin') return send(403, { ok: false, error: 'Forbidden' });
  try {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8192) return send(413, { ok: false, error: 'Payload too large' });
    }
    const addresses = async (name: string) => (await lookup(name, { all: true })).map((found) => found.address);
    send(200, await readCalendar(JSON.parse(body).url, { lookup: addresses }));
  } catch {
    send(400, { ok: false, error: 'Invalid request' });
  }
}

/** The tag of a release, or the latest version whose news are written: what a feedback is about. */
const version =
  /^v(\d+\.\d+\.\d+)$/.exec(process.env.GITHUB_REF_NAME ?? '')?.[1] ??
  /id="v(\d+\.\d+\.\d+)"/.exec(readFileSync(new URL('./landing/nouveautes.html', import.meta.url), 'utf8'))?.[1] ??
  '0.0.0';

export default defineConfig({
  base: './',
  define: { __TIWI_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    {
      name: 'tiwi-calendar',
      configureServer: (server) => void server.middlewares.use('/api/calendar', (req, res) => void answerCalendar(req, res)),
      configurePreviewServer: (server) => void server.middlewares.use('/api/calendar', (req, res) => void answerCalendar(req, res)),
    },
    {
      name: 'tiwi-offline',
      apply: 'build',
      generateBundle(_, bundle) {
        const files = Object.keys(bundle).filter(file => file.startsWith('assets/'));
        const { publicDir } = this.environment.config;
        for (const entry of readdirSync(publicDir, { recursive: true, withFileTypes: true })) {
          if (!entry.isFile()) continue;
          const path = relative(publicDir, join(entry.parentPath, entry.name)).split(sep);
          if (path.some(part => part.startsWith('.'))) continue;
          if (['cnp3', 'labs', 'figures'].includes(path[0]) || /\.(avif|gif|jpe?g|png|svg|webp)$/i.test(entry.name)) {
            files.push(path.map(encodeURIComponent).join('/'));
          }
        }
        const worker = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `self.TIWI_FILES = ${JSON.stringify(files)};\n${worker}`,
        });
      },
    },
  ],
  build: {
    outDir: 'dist',
    // Keep even small KaTeX fonts on the same origin allowed by the production CSP.
    assetsInlineLimit: (path) => /\.(woff2?|ttf)$/i.test(path) ? false : undefined,
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (/\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
            if (id.includes('/katex/')) return 'vendor-katex';
            if (id.includes('/marked/')) return 'vendor-ui';
          }
          if (id.includes('/src/simulators/')) return 'simulators';
          const chapterMatch = /\/src\/data\/([^/]+)\/chapters\/ch(\d+)\.ts/.exec(id);
          if (chapterMatch) {
            const [, courseId, num] = chapterMatch;
            return `data-${courseId}-${Math.floor(Number(num) / 4)}`;
          }
          return undefined;
        },
      },
    },
  },
});

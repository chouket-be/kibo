import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './api';
import { DATA } from './paths';

const PORT = Number(process.env.SPRINT_PORT ?? 5620);
const WEB = resolve(fileURLToPath(new URL('.', import.meta.url)), 'web');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };

const api = createApi(DATA, { onQuit: () => process.exit(0) });

const server = createServer({ requestTimeout: 0 }, (req, res) => {
  void api.handle(req, res, () => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    let file = join(WEB, path === '/' ? 'index.html' : path);
    if (!file.startsWith(WEB + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(WEB, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': extname(file) === '.html' ? 'no-store' : 'max-age=31536000' });
    createReadStream(file).pipe(res);
  });
});
server.on('error', (e) => {
  console.error(`Sprint ne peut pas démarrer : ${e.message}`);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Sprint : http://127.0.0.1:${PORT}`));

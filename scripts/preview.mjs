// Local preview of dist/ that answers addresses the way the live site does:
// /plan serves plan.html, /conversations/ serves its index, and every page
// carries the site's Content-Security-Policy, so a blocked inline style or
// script shows up here before it does in production.
//   npm run preview            → http://127.0.0.1:8764
//   node scripts/preview.mjs 8765 dist
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const port = Number(process.argv[2] || 8764), root = process.argv[3] || 'dist';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8' };
const headers = await readFile(join(root, '_headers'), 'utf8').catch(() => '');
const CSP = (headers.match(/Content-Security-Policy:\s*(.+)/) || [])[1] || "default-src 'self'";

createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://local').pathname));
  const tries = path.endsWith('/') ? [path + 'index.html'] : extname(path) ? [path] : [path + '.html', path + '/index.html'];
  for (const candidate of tries) {
    const file = join(root, candidate);
    if (!file.startsWith(normalize(root))) break;
    try {
      if ((await stat(file)).isFile()) {
        response.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        response.end(await readFile(file));
        return;
      }
    } catch { /* try the next candidate */ }
  }
  const missing = await readFile(join(root, path.startsWith('/zh/') ? 'zh/404.html' : '404.html')).catch(() => 'Not found');
  response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP });
  response.end(missing);
}).listen(port, '127.0.0.1', () => console.log(`Previewing ${root}/ on http://127.0.0.1:${port}`));

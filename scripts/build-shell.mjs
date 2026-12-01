// Final build step: put the site header and footer on every static page,
// English and Chinese, then write the web-app manifest and the offline worker
// with the list of meeting pages to keep available without a connection.
import { readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { applySiteShell } from '../src/site-navigation.js';

const urlFor = file => {
  const rel = '/' + relative('dist', file).split('\\').join('/');
  if (rel === '/index.html') return '/';
  if (rel.endsWith('/index.html')) return rel.slice(0, -10);
  return rel.slice(0, -5);
};
let changed = 0;
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { await walk(path); continue; }
    if (!entry.name.endsWith('.html')) continue;
    const html = await readFile(path, 'utf8'), next = applySiteShell(html, urlFor(path));
    if (next !== html) { await writeFile(path, next); changed++; }
  }
}
await walk('dist');

for (const file of ['shell.js', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'favicon.svg']) await copyFile('src/' + file, 'dist/' + file);
await writeFile('dist/manifest.webmanifest', JSON.stringify({
  name: 'TickerLantern', short_name: 'TickerLantern', description: 'Investing conversations for advisors and their clients, in English and Traditional Chinese.',
  start_url: '/', scope: '/', display: 'standalone', background_color: '#f8fafc', theme_color: '#102f50',
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }]
}));

// Everything a meeting needs offline: the meeting pages in both languages and the files they load.
const meeting = existsSync('.build/meeting.json') ? JSON.parse(await readFile('.build/meeting.json', 'utf8')).pages : { en: [], zh: [] };
const pages = [...meeting.en, ...meeting.zh.map(path => (path === '/' ? '/zh/' : '/zh' + path))];
const assets = ['/site-theme.css', '/shell.js', '/locale.css', '/locale-preference.js', '/favicon.svg', '/manifest.webmanifest', '/planner-math.js', '/planning-record-high-models.js', '/planning-trend-rule-models.js'];
for (const dir of ['meet', 'meet/vendor', 'fonts']) for (const entry of await readdir('dist/' + dir, { withFileTypes: true })) if (entry.isFile() && /\.(?:js|css|woff2)$/.test(entry.name)) assets.push(`/${dir}/${entry.name}`);
const fileOf = url => 'dist' + (url.endsWith('/') ? url + 'index.html' : /\.[a-z0-9]+$/.test(url) ? url : url + '.html');
const hash = createHash('sha256');
for (const url of [...pages, ...assets]) { if (!existsSync(fileOf(url))) throw Error('Offline list names a missing file: ' + url); hash.update(url).update(await readFile(fileOf(url))); }
const worker = (await readFile('src/sw.js', 'utf8')).replaceAll('__VERSION__', hash.digest('hex').slice(0, 16)).replace('const CORE = __CORE__', 'const CORE = ' + JSON.stringify([...pages, ...assets]));
await writeFile('dist/sw.js', worker);
await writeFile('dist/_headers', await readFile('dist/_headers', 'utf8') + '/sw.js\n  Cache-Control: no-cache\n/manifest.webmanifest\n  Content-Type: application/manifest+json\n/meet/*\n  Cache-Control: no-cache\n');
console.log(`Site header and footer applied to ${changed} pages; ${pages.length} pages and ${assets.length} files listed for offline use`);

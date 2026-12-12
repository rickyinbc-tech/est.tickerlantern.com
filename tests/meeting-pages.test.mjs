// The built meeting pages (dist/), checked as a client or advisor would meet
// them: structure, privacy, brand neutrality, the offline list and addresses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import worker from '../src/worker.js';
import { CARDS, renderCard } from '../src/meet/cards.js';
import { CONTENT, PLAYLISTS } from '../src/meet/content.js';
import { GLOSSARY } from '../src/meet/glossary.js';
import { applySiteShell, siteHeader, siteFooter, sectionOf } from '../src/site-navigation.js';

const read = path => readFile(path, 'utf8');
const fileOf = (path, lang = 'en') => 'dist' + (lang === 'zh' ? '/zh' : '') + (path === '/' ? '/index.html' : path.endsWith('/') ? path + 'index.html' : path + '.html');
const mainOf = html => html.match(/<main\b[\s\S]*<\/main>/)[0];
const visible = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const HUBS = ['/', '/conversations/', '/plan', '/markets', '/meeting', '/glossary', '/sources-and-method'];
const cardPaths = CARDS.map(card => '/conversations/' + CONTENT[card.id].slug);
const MEETING = [...HUBS, ...cardPaths, '/present', '/recap', '/daily-brief', '/sentiment'];

test('every card has a page in English and in Traditional Chinese', async () => {
  for (const card of CARDS) for (const lang of ['en', 'zh']) {
    const info = CONTENT[card.id], path = '/conversations/' + info.slug, html = await read(fileOf(path, lang)), main = mainOf(html), where = `${lang} ${path}`;
    assert.match(html, lang === 'zh' ? /<html lang="zh-Hant"/ : /<html lang="en"/, where);
    // One heading: the client's question. One badge saying what kind of chart this is.
    assert.equal((main.match(/<h1\b/g) || []).length, 1, where);
    assert.ok(main.includes(`<h1 class="ml-ask">${info.q[lang].replace(/&/g, '&amp;')}</h1>`), where);
    assert.equal((main.match(/class="ml-badge ml-badge--/g) || []).length >= 1, true, where);
    assert.ok(main.includes(`ml-badge--${card.kind}`), where);
    // The chart, its takeaway, the numbers behind it, what it assumes and where the figures come from.
    const view = renderCard(card, {}, { lang });
    assert.match(main, /<svg[^>]* role="img"/, where);
    assert.ok(visible(main).includes(view.take.slice(0, 60).replace(/&/g, '&')), `${where}: takeaway`);
    assert.match(main, /data-out="table" hidden>/, where);
    assert.match(main, /<table class="ml-table">\s*<caption>/, where);
    assert.match(main, /data-out="assume">\s*<li>/, where);
    if (info.sources.length) assert.ok((main.match(/class="ml-date" data-asof="\d{4}-\d{2}-\d{2}" data-stale="\d+"/g) || []).length >= 1, `${where}: source dates`);
    // Controls: every input has a label, and there is a way back to the starting numbers.
    for (const input of main.matchAll(/<input\b[^>]*>/g)) { const id = input[0].match(/ id="([^"]+)"/)?.[1]; assert.ok(id ? main.includes(`for="${id}"`) : /type="radio"/.test(input[0]), `${where}: unlabelled ${input[0]}`); }
    if (Object.keys(card.inputs).length) assert.match(main, /<button class="ml-btn ml-btn--quiet" type="reset">/, where);
    // Advisor notes are on the page but closed until the advisor asks for them.
    assert.match(main, /<(?:aside|section|div)\b[^>]*data-advisor[^>]*hidden/, where);
    assert.match(main, /data-view="client" aria-pressed="true"/, where);
    // The other edition is one tap away, at the same card.
    assert.ok(html.includes(`href="${lang === 'zh' ? path : '/zh' + path}"`), `${where}: language link`);
    assert.ok(html.includes(`<link rel="canonical" href="https://tickerlantern.com${lang === 'zh' ? '/zh' : ''}${path}">`), where);
  }
});

test('the home page answers "what did the client just ask?" within two taps', async () => {
  for (const lang of ['en', 'zh']) {
    const html = await read(fileOf('/', lang)), main = mainOf(html), prefix = lang === 'zh' ? '/zh' : '';
    // Tap one: every question is a link on the first page. Tap two is not needed to see the chart.
    for (const path of cardPaths) assert.ok(main.includes(`href="${prefix}${path}"`), `${lang} home is missing ${path}`);
    assert.equal((main.match(/<h1\b/g) || []).length, 1);
    assert.match(main, /data-find>/); assert.match(main, /data-stage="/);
    assert.ok(main.indexOf('markets-dropped') > 0);
  }
  // The card that answers "Markets just dropped. Should I sell?" is a history chart, in both languages.
  const en = await read(fileOf('/conversations/markets-dropped')), zh = await read(fileOf('/conversations/markets-dropped', 'zh'));
  assert.match(mainOf(en), /ml-badge--historical/); assert.match(mainOf(zh), /ml-badge--historical/);
  assert.match(mainOf(en), /Present this card/); assert.match(mainOf(en), /href="\/present\?c=drop"/); assert.match(mainOf(zh), /href="\/zh\/present\?c=drop"/);
});

test('meeting pages name no fund, bank or fund company', async () => {
  const names = /\b(?:RBC|Royal Bank|TD Bank|TD Canada Trust|\bTD\b|BMO|Bank of Montreal|Scotiabank|Bank of Nova Scotia|CIBC|National Bank of Canada|Desjardins|HSBC|Manulife|Sun Life|Canada Life|Vanguard|iShares|BlackRock|Fidelity|Mackenzie|Invesco|AGF|PH&N|Phillips, Hager|Wealthsimple|Questrade|Tangerine|EQ Bank|Select Balanced|Select Growth|Select Conservative|VBAL|VGRO|XBAL|XEQT|ZBAL)\b/;
  for (const lang of ['en', 'zh']) for (const path of [...MEETING, '/design-system']) {
    const file = fileOf(path, lang); if (!existsSync(file)) continue;
    const text = visible(mainOf(await read(file))), found = text.match(names);
    assert.equal(found, null, `${lang} ${path}: "${found && text.slice(Math.max(0, found.index - 40), found.index + 40)}"`);
  }
  // The same holds for what a card can say for any input, and for the glossary.
  for (const card of CARDS) for (const lang of ['en', 'zh']) { const view = renderCard(card, {}, { lang }); assert.doesNotMatch([view.take, ...view.assume, view.table.caption].join(' '), names, card.id); }
  for (const term of GLOSSARY) assert.doesNotMatch([term.en, term.plain.en, term.plain.zh, term.say].join(' '), names, term.en);
});

test('nothing on a meeting page collects, stores or sends personal information', async () => {
  for (const lang of ['en', 'zh']) for (const path of MEETING) {
    const html = await read(fileOf(path, lang)), where = `${lang} ${path}`;
    // No field asks who the client is.
    for (const input of html.matchAll(/<(?:input|textarea|select)\b[^>]*>/g)) {
      assert.doesNotMatch(input[0], /name="(?:name|first|last|email|phone|tel|client|sin|dob|address|notes?)"|type="(?:email|tel|password|file)"|autocomplete="(?:name|email|tel)/i, where);
      // The only typed fields are dollar amounts and the two search boxes; everything else is a slider or a fixed choice.
      if (/type="text"/.test(input[0])) assert.match(input[0], /inputmode="numeric"[^>]*data-type="money"/, where);
      if (/<input/.test(input[0])) assert.match(input[0], /type="(?:text|range|radio|search)"/, where);
    }
    assert.doesNotMatch(html, /<textarea/, where);
    // Forms stay on this site and never POST.
    for (const form of html.matchAll(/<form\b[^>]*>/g)) { assert.doesNotMatch(form[0], /method="post"/i, where); const action = form[0].match(/action="([^"]*)"/)?.[1]; if (action) assert.match(action, /^\/(?:zh\/)?search$/, where); }
    // Everything loads from this site: no third-party scripts, styles, fonts, images or frames.
    for (const tag of html.matchAll(/<(?:script|img|iframe|source|video|audio|embed|object)\b[^>]*\bsrc="([^"]+)"/g)) assert.match(tag[1], /^\/(?!\/)/, `${where}: ${tag[1]}`);
    for (const tag of html.matchAll(/<link\b[^>]*rel="(?:stylesheet|preload|manifest|icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)) assert.match(tag[1], /^\/(?!\/)/, `${where}: ${tag[1]}`);
    assert.doesNotMatch(html, /<iframe|googletagmanager|google-analytics|gtag\(|plausible|segment\.com|hotjar|facebook\.net|doubleclick|clarity\.ms/i, where);
    // Content-Security-Policy: no inline styles, handlers or scripts (structured data aside).
    assert.doesNotMatch(html, / style="/, where);
    assert.doesNotMatch(html, / on(?:click|load|error|change|input|submit)="/i, where);
    for (const script of html.matchAll(/<script\b([^>]*)>/g)) assert.ok(/ src="/.test(script[1]) || /application\/ld\+json/.test(script[1]), `${where}: inline script`);
  }
  // The scripts themselves: no network calls, cookies or databases; only two small keys in local storage.
  for (const name of await readdir('dist/meet')) {
    if (!name.endsWith('.js')) continue;
    const code = await read('dist/meet/' + name);
    assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|document\.cookie|indexedDB|navigator\.(?:geolocation|clipboard\.read)/, name);
  }
  const app = await read('dist/meet/app.js');
  assert.deepEqual([...new Set([...app.matchAll(/(?:read|write)\('([a-z-]+)'/g)].map(m => m[1]))].sort(), ['agenda', 'view']);
  assert.match(app, /localStorage/); assert.match(app, /catch/);
});

test('advisor notes never reach Present mode or the recap', async () => {
  // The browser is sent a small catalogue; the notes stay in the pages that show them.
  assert.ok(!existsSync('dist/meet/content.js')); assert.ok(!existsSync('dist/meet/glossary.js'));
  const catalog = await read('dist/meet/catalog.js');
  for (const card of CARDS) { const notes = CONTENT[card.id].notes; for (const text of [notes.say.en, notes.avoid.en, notes.objections[0][1].en, notes.say.zh]) assert.ok(!catalog.includes(text.slice(0, 40)), `${card.id}: advisor note in the catalogue`); }
  for (const name of ['present.js', 'recap.js']) { const code = await read('dist/meet/' + name); assert.doesNotMatch(code, /data-advisor|objections|\.say\b|\.avoid\b/, name); }
  for (const lang of ['en', 'zh']) {
    const present = await read(fileOf('/present', lang)), recap = await read(fileOf('/recap', lang));
    // Present mode is a bare stage: no site header, no footer, no search.
    assert.doesNotMatch(present, /class="tl-header"|class="tl-foot"|class="tl-nav"/); assert.match(present, /class="ml-deck-shell" data-present/);
    assert.match(present, /<meta name="robots" content="noindex,follow">/); assert.match(recap, /<meta name="robots" content="noindex,follow">/);
    assert.match(recap, /data-recap/); assert.doesNotMatch(recap, /<input|<textarea/);
    assert.match(present, /src="\/meet\/present\.js"/); assert.match(recap, /src="\/meet\/recap\.js"/);
  }
  // Research pages are never offered as cards.
  for (const list of PLAYLISTS) for (const id of list.cards) assert.ok(CARDS.some(card => card.id === id));
  assert.doesNotMatch(catalog, /\/notes\b|\/gics\b|\/research\/banks/);
});

test('print: the recap is one US Letter page with its own stylesheet rules', async () => {
  const css = await read('dist/meet/meet.css');
  assert.match(css, /@page\s*\{[^}]*size:\s*letter/i);
  assert.match(css, /@media print\s*\{/);
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /\.ml-controls[^{]*\{display:none/);
  // The site header and footer are left off every printed page.
  assert.match(await read('dist/site-theme.css'), /@media print\{\.tl-header,\.tl-foot,\.tl-skip\{display:none!important\}\}/);
  const recap = await read('dist/meet/recap.js');
  assert.match(recap, /qrcode/); assert.match(recap, /window\.print\(\)/);
});

test('one header and one footer, the same on every kind of page', async () => {
  const pages = ['/', '/conversations/keep-it-in-a-gic', '/plan', '/markets', '/valuations', '/research/', '/research/annual-bills-sinking-fund', '/research/banks', '/about', '/editorial-policy', '/search', '/glossary', '/analysis'];
  for (const lang of ['en', 'zh']) for (const path of pages) {
    const html = await read(fileOf(path, lang)), where = `${lang} ${path}`, full = (lang === 'zh' ? '/zh' : '') + path;
    assert.equal((html.match(/<header class="tl-header">/g) || []).length, 1, where);
    assert.equal((html.match(/<footer class="tl-foot"/g) || []).length, 1, where);
    assert.ok(html.includes(siteHeader(full)), `${where}: header differs from the shared one`);
    assert.ok(html.includes(siteFooter(full)), `${where}: footer differs from the shared one`);
    assert.doesNotMatch(html, /tl-seo-footer|tl-menu|tl-nav--desktop/, where);
    assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/, where);
    // Applying the shell again changes nothing.
    assert.equal(applySiteShell(html, full), html, where);
  }
  assert.equal(sectionOf('/conversations/keep-it-in-a-gic'), 'conversations'); assert.equal(sectionOf('/zh/plan'), 'plan'); assert.equal(sectionOf('/valuations'), 'markets');
  assert.equal(sectionOf('/research/annual-bills-sinking-fund'), 'library'); assert.equal(sectionOf('/research/banks'), ''); assert.equal(sectionOf('/about'), '');
  const header = siteHeader('/zh/plan');
  assert.match(header, /<a href="\/zh\/plan" aria-current="page">規劃工具<\/a>/); assert.match(header, /href="\/plan" hreflang="en"/); assert.match(header, /class="tl-present" href="\/zh\/present"/);
});

test('the site installs and opens offline', async () => {
  const manifest = JSON.parse(await read('dist/manifest.webmanifest'));
  assert.equal(manifest.start_url, '/'); assert.equal(manifest.display, 'standalone'); assert.equal(manifest.theme_color, '#102f50');
  for (const icon of manifest.icons) assert.ok(existsSync('dist' + icon.src), icon.src);
  assert.ok(manifest.icons.some(icon => icon.sizes === '192x192') && manifest.icons.some(icon => icon.sizes === '512x512'));
  const sw = await read('dist/sw.js');
  assert.doesNotMatch(sw, /__VERSION__|__CORE__/);
  assert.match(sw, /const CACHE = 'tl-[0-9a-f]{12,}'/);
  const core = JSON.parse(sw.match(/const CORE = (\[[^\]]*\])/)[1]);
  // Every meeting page in both languages, and every file a card needs, is saved for offline use.
  for (const path of [...HUBS, ...cardPaths, '/present', '/recap']) for (const prefix of ['', '/zh']) { const address = prefix + (path === '/' && prefix ? '/' : path); assert.ok(core.includes(address === '/zh/' ? '/zh/' : address), `offline list is missing ${address}`); }
  for (const file of ['/site-theme.css', '/meet/meet.css', '/meet/app.js', '/meet/present.js', '/meet/recap.js', '/meet/cards.js', '/meet/models.js', '/meet/facts.js', '/meet/catalog.js', '/meet/vendor/qrcode.js', '/planner-math.js', '/fonts/besley-latin-wght-normal.woff2', '/fonts/source-sans-3-latin-wght-normal.woff2', '/favicon.svg']) assert.ok(core.includes(file), `offline list is missing ${file}`);
  for (const address of core) { const file = /\.[a-z0-9]+$/.test(address) ? 'dist' + address : address.endsWith('/') ? 'dist' + address + 'index.html' : 'dist' + address + '.html'; assert.ok(existsSync(file), `offline list names a missing file: ${address}`); }
  // The worker leaves the research service, the data feed and other sites alone.
  const skip = new RegExp(sw.match(/const SKIP = \/(.+)\/;/)[1]);
  for (const path of ['/api/indices', '/notes', '/notes/research', '/zh/notes/TLN16727', '/gics', '/zh/gics', '/notes-app/app.js', '/downloads/x.csv']) assert.ok(skip.test(path), `${path} should be left to the network`);
  for (const path of ['/', '/zh/', '/conversations/markets-dropped', '/research/', '/valuations', '/meet/app.js', '/sources-and-method']) assert.ok(!skip.test(path), `${path} should be handled`);
  assert.match(sw, /url\.origin !== self\.location\.origin/); assert.match(sw, /request\.method !== 'GET'/);
  // Every module a page imports is on the list, so no card breaks offline.
  const seen = new Set(), walk = async file => { if (seen.has(file)) return; seen.add(file); const code = await read('dist' + file); for (const m of code.matchAll(/(?:from|import)\s*['"](\.{1,2}\/[^'"]+)['"]/g)) await walk(new URL(m[1], 'https://x' + file).pathname); };
  for (const entry of ['/meet/app.js', '/meet/present.js', '/meet/recap.js']) await walk(entry);
  for (const file of seen) assert.ok(core.includes(file), `offline list is missing the module ${file}`);
  const headers = await read('dist/_headers');
  assert.match(headers, /\/sw\.js\n(?:  .*\n)*?  Cache-Control: no-cache/);
  assert.match(headers, /Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'/);
});

test('fonts are served from this site with their licences', async () => {
  const css = await read('dist/site-theme.css');
  for (const font of ['besley-latin-wght-normal.woff2', 'source-sans-3-latin-wght-normal.woff2']) { assert.ok(css.includes(`/fonts/${font}`), font); assert.ok(existsSync('dist/fonts/' + font), font); }
  assert.match(css, /font-display:\s*swap/);
  assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic|https?:\/\//);
  for (const licence of ['LICENSE-besley.txt', 'LICENSE-source-sans-3.txt']) assert.ok(existsSync('dist/fonts/' + licence) || existsSync('src/fonts/' + licence), licence);
});

test('colour: navy ink, one amber light and three validated chart colours', async () => {
  const css = await read('dist/site-theme.css');
  for (const token of ['--ml-ink:#102f50', '--ml-amber:#f2b544', '--ml-s1:#2a5fa5', '--ml-s2:#c9821a', '--ml-s3:#0aa08f', '--ml-s0:#8090a2']) assert.ok(css.includes(token), token);
  // Text contrast against the page (WCAG 2.2 AA needs 4.5:1 for body text).
  const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  for (const [ink, paper, need] of [['#102f50', '#f8fafc', 7], ['#1d3349', '#f8fafc', 7], ['#4d6076', '#f8fafc', 4.5], ['#4d6076', '#ffffff', 4.5], ['#8a5300', '#fff5dd', 4.5], ['#ffffff', '#102f50', 7], ['#102f50', '#fff5dd', 7], ['#2a5fa5', '#ffffff', 4.5]]) assert.ok(contrast(ink, paper) >= need, `${ink} on ${paper}: ${contrast(ink, paper).toFixed(2)}`);
  // Chart marks against the chart surface need 3:1.
  for (const mark of ['#2a5fa5', '#c9821a', '#0aa08f', '#8090a2']) assert.ok(contrast(mark, '#ffffff') >= 3, `${mark}: ${contrast(mark, '#ffffff').toFixed(2)}`);
});

test('new pages keep one address each, and shared meeting links survive the redirect', async () => {
  const env = { ASSETS: { fetch: async request => new Response('asset ' + new URL(request.url).pathname) } };
  for (const [from, to] of [['/conversations', '/conversations/'], ['/conversations/index.html', '/conversations/'], ['/conversations/markets-dropped/', '/conversations/markets-dropped'], ['/conversations/markets-dropped.html', '/conversations/markets-dropped'], ['/plan/', '/plan'], ['/plan.html', '/plan'], ['/markets/index.html', '/markets'], ['/valuations/', '/valuations'], ['/zh/plan/', '/zh/plan'], ['/zh/conversations', '/zh/conversations/'], ['/zh/conversations/keep-it-in-a-gic.html', '/zh/conversations/keep-it-in-a-gic'], ['/present/?c=drop,gic~amount=80000&i=1', '/present?c=drop,gic~amount=80000&i=1'], ['/zh/recap.html?c=gic', '/zh/recap?c=gic'], ['/glossary/', '/glossary'], ['/sources-and-method.html', '/sources-and-method']]) {
    const response = await worker.fetch(new Request('https://tickerlantern.com' + from), env);
    assert.equal(response.status, 308, from);
    assert.equal(response.headers.get('Location'), 'https://tickerlantern.com' + to, from);
  }
  for (const path of ['/', '/conversations/', '/conversations/markets-dropped', '/plan', '/markets', '/meeting', '/present?c=drop', '/recap', '/glossary', '/sources-and-method', '/analysis', '/zh/', '/zh/conversations/', '/zh/plan', '/zh/present', '/valuations', '/research/', '/sw.js', '/manifest.webmanifest', '/meet/app.js']) {
    const response = await worker.fetch(new Request('https://tickerlantern.com' + path), env);
    assert.equal(response.status, 200, path); assert.equal(await response.text(), 'asset ' + path.split('?')[0], path);
  }
  // The old site's other hosts still land on the main one.
  const old = await worker.fetch(new Request('https://est.tickerlantern.com/conversations/markets-dropped?amount=5'), env);
  assert.equal(old.status, 308); assert.equal(old.headers.get('Location'), 'https://tickerlantern.com/conversations/markets-dropped?amount=5');
});

test('every address the earlier site published still exists', async () => {
  // Pages listed in the sitemap before the redesign (kept in data/redirects.json with where each one now leads).
  const map = JSON.parse(await read('data/redirects.json'));
  assert.ok(map.kept.length > 380, `only ${map.kept.length} earlier addresses listed`);
  for (const path of map.kept) assert.ok(existsSync(fileOf(path)) || map.served_elsewhere.includes(path), `earlier address is gone: ${path}`);
  for (const path of map.kept) if (!map.served_elsewhere.includes(path) && path !== '/search') assert.ok(existsSync(fileOf(path, 'zh')), `earlier Chinese address is gone: /zh${path}`);
  // Sections of the earlier one-page home are forwarded by the home page script.
  const app = await read('src/meet/app.js');
  for (const [hash, card] of Object.entries(map.home_sections)) { assert.ok(app.includes(`'${hash}': '${card}'`), hash); assert.ok(CARDS.some(c => c.id === card), card); }
  assert.match(app, /'#sources'\) location\.replace\(href\('\/sources-and-method'/);
  assert.match(app, /has\('index'\)\) location\.replace\(href\('\/valuations'/);
});

test('the sitemap lists the new pages in both languages and leaves the tools out', async () => {
  const sitemap = await read('dist/sitemap.xml'), urls = new Set([...sitemap.matchAll(/<loc>https:\/\/tickerlantern\.com([^<]*)<\/loc>/g)].map(m => m[1]));
  for (const path of [...cardPaths, '/conversations/', '/plan', '/markets', '/daily-brief', '/sentiment', '/glossary', '/sources-and-method', '/analysis', '/valuations', '/research/']) { assert.ok(urls.has(path), path); assert.ok(urls.has('/zh' + path), '/zh' + path); }
  assert.ok(urls.has('/') && urls.has('/zh/'));
  for (const path of ['/present', '/recap', '/meeting', '/design-system', '/search']) assert.ok(!urls.has(path), path);
});

test('the Library can be narrowed by topic, life stage and account in both languages', async () => {
  const tags = JSON.parse(await read('dist/research/library-tags.json')), { planningGuides } = await import('../src/planning-guides.js');
  assert.equal(Object.keys(tags).length, planningGuides.length);
  const TOPICS = ['cash', 'invest', 'tax', 'home', 'debt', 'retire', 'family', 'protect'], STAGES = ['start', 'build', 'pre', 'retired'], ACCOUNTS = ['tfsa', 'rrsp', 'fhsa', 'resp', 'nonreg'];
  const count = {};
  for (const guide of planningGuides) {
    const list = tags[guide.slug]; assert.ok(Array.isArray(list) && TOPICS.includes(list[0]), guide.slug);
    assert.equal(list.filter(tag => TOPICS.includes(tag)).length, 1, guide.slug);
    for (const tag of list) { assert.ok([...TOPICS, ...STAGES, ...ACCOUNTS].includes(tag), `${guide.slug}: ${tag}`); count[tag] = (count[tag] || 0) + 1; }
  }
  // Every choice a visitor can make leads to some guides.
  for (const tag of [...TOPICS, ...STAGES, ...ACCOUNTS]) assert.ok(count[tag] >= 3, `${tag}: ${count[tag] || 0} guides`);
  for (const [slug, tag] of [['rrsp-tfsa-tax-timing', 'tfsa'], ['rrsp-tfsa-tax-timing', 'rrsp'], ['fhsa-contribution-calendar', 'fhsa'], ['resp-basic-cesg-catch-up-calendar', 'resp'], ['cpp-start-age-comparison', 'retire'], ['mortgage-renewal-payment-shock', 'home'], ['rrif-minimum-withdrawal-spending', 'retired']]) assert.ok(tags[slug].includes(tag), `${slug} should be tagged ${tag}`);
  const script = await read('dist/research/library-filter.js');
  for (const tag of [...TOPICS, ...STAGES, ...ACCOUNTS]) assert.ok(script.includes(`'${tag}'`), tag);
  for (const lang of ['en', 'zh']) {
    const html = await read(fileOf('/research/', lang));
    assert.match(html, /<script type="module" src="\/research\/library-filter\.js"><\/script>/);
    assert.equal((html.match(/<article class="planning-topic">/g) || []).length, planningGuides.length, lang);
    assert.match(html, lang === 'zh' ? /<h1>資料庫<\/h1>/ : /<h1>Library<\/h1>/);
    assert.doesNotMatch(html, /planning-topic-number|planning-hub-hero/);
  }
});

test('search leads with the conversation card for the question asked, in each language', async () => {
  const { createSearch } = await import('../src/search-engine.js');
  for (const [file, prefix, cases] of [
    ['dist/search-index.json', '', [['should I sell', 'markets-dropped'], ['GIC', 'keep-it-in-a-gic'], ['CPP', 'when-to-start-cpp'], ['fees', 'what-fees-cost'], ['TFSA or RRSP', 'tfsa-or-rrsp'], ['RESP', 'resp-grant'], ['how long will my money last', 'how-long-money-lasts'], ['賣出', 'markets-dropped']]],
    ['dist/zh/search-index.json', '/zh', [['賣出', 'markets-dropped'], ['GIC', 'keep-it-in-a-gic'], ['收費', 'what-fees-cost'], ['首期', 'first-home-down-payment'], ['should I sell', 'markets-dropped']]]
  ]) {
    const index = JSON.parse(await read(file)), search = createSearch(index.documents);
    // Every card is in the index once, at its address in that edition.
    for (const path of cardPaths) assert.equal(index.documents.filter(doc => doc.url === prefix + path).length, 1, prefix + path);
    for (const [query, slug] of cases) assert.equal(search(query).results[0]?.url, `${prefix}/conversations/${slug}`, `${file}: ${query}`);
  }
  // Guides still lead where no card answers the question.
  const search = createSearch(JSON.parse(await read('dist/search-index.json')).documents);
  assert.equal(search('mortgage renewal').results[0].url, '/research/mortgage-renewal-payment-shock');
});

test('the structured-note application keeps its own header, in step with the site sections', async () => {
  // That application draws its header inside #root. Its styles here are scoped to #root so they cannot reach the site header.
  const css = await read('dist/search.css');
  assert.match(css, /#root \.tl-header \.tl-search-link\{display:flex/);
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const rule of plain.matchAll(/(?:^|[{}])([^{}@]*\.tl-(?:header|search-link)[^{}]*)\{/g)) for (const selector of rule[1].split(',')) assert.match(selector.trim(), /^#root /, selector);
  const script = await read('dist/search-shortcut.js');
  for (const [from, to] of [["'/'", "'/conversations/'"], ["'/valuations'", "'/markets'"], ["'/research/banks'", "'/analysis'"]]) assert.ok(script.includes(`${from}:[${to}`), `${from} → ${to}`);
  assert.match(script, /closest\('#root'\)/);
  // Study pages get a footer that leads back to the meeting pages.
  const { footer } = await import('../src/seo.js');
  assert.match(footer, /<a href="\/">Conversations<\/a><a href="\/research\/">Library<\/a><a href="\/analysis">Research desk<\/a>/);
});

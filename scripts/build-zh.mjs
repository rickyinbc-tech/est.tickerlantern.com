import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { studyPages } from '../src/seo.js';
import { htmlToHant, jsonToHant } from './hant.mjs';
import { fixDictionary, fixPage, fixJson, knownStrings } from './zh-currency.mjs';

const ORIGIN = 'https://tickerlantern.com';
const DIST = 'dist';
const ZH_PAGES = 'src/locales/zh/pages';
const ZH_DICTS = 'src/locales/zh/dicts';
// Pages written directly in Traditional Chinese by build-meeting.mjs, from the same bilingual content as their English editions.
const AUTHORED = '.build/zh';
const metaPath = 'src/locales/zh/meta.json';
const meta = existsSync(metaPath) ? JSON.parse(await readFile(metaPath, 'utf8')) : {};
const revision = (meta.sourceRevision || '').slice(0, 12);
// Page dictionaries (English string -> stored translation), read once. They also tell the currency correction which "美元" came from a plain "dollar".
const DICTS = new Map();
if (existsSync(ZH_DICTS)) for (const entry of await readdir(ZH_DICTS, { withFileTypes: true })) if (entry.isFile() && entry.name.endsWith('.json')) DICTS.set(entry.name.slice(0, -5), JSON.parse(await readFile(join(ZH_DICTS, entry.name), 'utf8')));
const KNOWN = knownStrings(DICTS.values());

function urlFor(file) {
  const rel = '/' + relative(DIST, file).split('\\').join('/');
  if (rel === '/index.html') return '/';
  if (rel.endsWith('/index.html')) return rel.slice(0, -10);
  return rel.slice(0, -5);
}

function zhUrlFor(url) {
  return url === '/' ? '/zh/' : '/zh' + url;
}

function zhRelative(url) {
  if (url === '/') return 'index.html';
  if (url.endsWith('/')) return url.slice(1) + 'index.html';
  return url.slice(1) + '.html';
}

function dictKey(url) {
  if (url === '/') return 'home';
  const clean = url.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-');
  return clean || 'home';
}

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'zh') continue;
      yield* htmlFiles(path);
    } else if (entry.name.endsWith('.html')) {
      yield path;
    }
  }
}

function hasHeader(html) {
  return html.includes('class="tl-header__inner"');
}

function injectAssets(html, zh) {
  if (html.includes('/locale.css')) return html;
  const assets = `<link rel="stylesheet" href="/locale.css"><script src="/locale-preference.js"></script>${zh ? '<script src="/zh-runtime.js" defer></script>' : ''}`;
  return html.replace('</head>', assets + '</head>');
}

function alternateHead(html, enPath, zhPath, zh) {
  if (html.includes('<link rel="alternate" hreflang="zh-Hant"')) return html;
  const alternates = `<link rel="alternate" hreflang="en" href="${ORIGIN}${enPath}"><link rel="alternate" hreflang="zh-Hant" href="${ORIGIN}${zhPath}"><link rel="alternate" hreflang="x-default" href="${ORIGIN}${enPath}">`;
  const locale = zh
    ? '<meta property="og:locale" content="zh_HK"><meta property="og:locale:alternate" content="en_CA">'
    : '<meta property="og:locale" content="en_CA"><meta property="og:locale:alternate" content="zh_HK">';
  const source = zh && revision ? `<meta name="translation-source" content="${revision}"><meta name="translation-method" content="machine-assisted, terminology-reviewed; Traditional Chinese by character conversion">` : '';
  return html.replace('</head>', alternates + locale + source + '</head>');
}

function switcher(href, lang, label, title, menu = false) {
  const hreflang = lang === 'zh' ? 'zh-Hant' : 'en';
  return `<a class="tl-lang${menu ? ' tl-lang--menu' : ''}" href="${href}" hreflang="${hreflang}" lang="${hreflang}" data-tl-lang="${lang}" title="${title}" data-tl-ignore>${label}</a>`;
}

function injectSwitcher(html, href, lang, label, title) {
  if (!hasHeader(html) || html.includes('data-tl-lang="' + lang + '"')) return html;
  const desktop = switcher(href, lang, label, title);
  const mobile = switcher(href, lang, label, title, true).replace('class="tl-lang tl-lang--menu"', 'class="tl-lang tl-lang--menu"');
  html = html.replace('</div></header>', desktop + '</div></header>');
  // The menu's aria-label is translated on Chinese pages and attribute order
  // differs, so find the first nav inside the mobile menu instead.
  return html.replace(/(<details class="tl-menu"><summary>[^<]*<\/summary><nav\b[^>]*>)/, '$1' + mobile);
}

function rewriteInternal(html) {
  // Structured-note and GIC pages have Chinese editions under /zh/ as well.
  const keep = /^\/(?:zh(?:\/|$)|api(?:\/|$)|data(?:\/|$)|downloads(?:\/|$)|notes-app(?:\/|$)|zh-locales(?:\/|$)|favicon|social|sitemap|robots)/;
  const asset = /\.(?:css|js|json|svg|png|jpe?g|webp|gif|xml|txt|csv|pdf|ico|woff2?)$/i;
  return html.replace(/(href|action)="(\/[^"]*)"/g, (match, attr, url) => {
    if (keep.test(url) || asset.test(url) || url.startsWith('//')) return match;
    return `${attr}="/zh${url}"`;
  });
}

function localizeJsonLd(html, zhPath) {
  const zhURL = ORIGIN + zhPath;
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (match, body) => {
    let data;
    try { data = JSON.parse(body); } catch { return match; }
    const local = value => {
      if (typeof value !== 'string' || !value.startsWith(ORIGIN)) return value;
      const rest = value.slice(ORIGIN.length);
      if (!rest || rest === '/' || rest.startsWith('/#')) return value;
      if (/^\/(?:zh|api|data|downloads)\b/.test(rest)) return value;
      if (/\.(?:png|jpe?g|svg|webp|gif|css|js|json|xml|txt|csv|pdf)(?:[?#]|$)/i.test(rest)) return value;
      return ORIGIN + '/zh' + rest;
    };
    const walk = node => {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== 'object') return;
      for (const [key, value] of Object.entries(node)) {
        if (typeof value === 'string' && ['url', '@id', 'mainEntityOfPage', 'image', 'item'].includes(key)) node[key] = local(value);
        else if (typeof value === 'object') walk(value);
      }
    };
    walk(data);
    for (const node of data['@graph'] || []) {
      if (node['@type'] === 'WebPage') { node.url = zhURL; node['@id'] = zhURL + '#page'; }
    }
    return '<script type="application/ld+json">' + JSON.stringify(data) + '</script>';
  });
}

function canonical(html, zhPath) {
  const href = ORIGIN + zhPath;
  if (/<link[^>]*rel="canonical"[^>]*>/i.test(html)) {
    html = html.replace(/<link[^>]*rel="canonical"[^>]*>/i, `<link rel="canonical" href="${href}">`);
  } else {
    html = html.replace('</head>', `<link rel="canonical" href="${href}"></head>`);
  }
  html = html.replace(/<meta[^>]*property="og:url"[^>]*>/gi, `<meta property="og:url" content="${href}">`);
  return html;
}

function zhDocument(html, enPath, zhPath, fallback, dict, authored = false) {
  // The translated homepage is maintained separately from the English build.
  // Match its preview to the English homepage while keeping the library intact.
  if (enPath === '/valuations' && !fallback) {
    const original = html;
    html = html.replace(/(<section\b[^>]*\bid="research-library"[^>]*>[\s\S]*?<div class="valuation-columns">)([\s\S]*?)(<\/div><\/section>)/, (match, start, cards, end) => {
      const articles = cards.match(/<article>[\s\S]*?<\/article>/g);
      if (!articles || articles.length < 6) throw new Error('Chinese homepage research preview is missing its guide cards');
      return start + articles.slice(0, 6).join('') + end;
    });
    if (html === original) throw new Error('Chinese homepage research section was not found');
  }
  if (enPath === '/research/' && !fallback) {
    const original = html;
    html = html.replace(/(<section\b[^>]*\bid="planning-guides"[^>]*>)([\s\S]*?)(<\/section>)/, (match, start, content, end) => {
      const cards = [...content.matchAll(/<article class="planning-topic">[\s\S]*?<\/article>/g)];
      if (cards.length <= 12) throw new Error('Chinese planning library is missing its guide cards');
      const remaining = cards[12].index;
      return start + content.slice(0, remaining) + '<details class="planning-more"><summary>查看更多理財規劃指南</summary>' + content.slice(remaining) + '</details>' + end;
    });
    if (html === original) throw new Error('Chinese planning library was not found');
    // The landing copy is written here in Traditional Chinese to match the English page; the guide list below it is the translated one.
    const guideCount = (html.match(/<article class="planning-topic">/g) || []).length;
    const chartCount = Number(((html.match(/<p class="planning-hub-intro">[^<]*?([\d,]{3,})\s*張圖表/) || [])[1] || '').replace(/,/g, '')).toLocaleString('en-CA').replace(/^0$/, '');
    const swap = (pattern, replacement) => { const next = html.replace(pattern, replacement); if (next === html) throw new Error('Chinese library landing: pattern not found: ' + pattern); html = next; };
    swap(/<header class="planning-hub-hero">[\s\S]*?<\/header>/, `<header class="ml-page-head"><h1>資料庫</h1><p class="ml-deck">會議背後的延伸閱讀。每篇指南用可以調整的圖表，講解一個理財決定。</p><p class="planning-hub-intro">共${guideCount}篇指南${chartCount ? `、${chartCount}張圖表` : ''}。官方統計數據與假設情景分開標示，每張圖表均附數據表。</p></header>`);
    swap(/<span\b[^>]*class="planning-topic-number"[^>]*>[^<]*<\/span>/g, '');
    swap(/(<h2 id="planning-title">)[^<]*(<\/h2>)<p>[^<]*<\/p>/, '$1理財規劃指南$2');
    swap(/<summary>查看更多理財規劃指南<\/summary>/, `<summary>顯示全部${guideCount}篇指南</summary>`);
    swap(/<section\b[^>]*class="guide-existing"[^>]*>[\s\S]*?<\/section>/, '<section class="guide-existing" aria-labelledby="existing-title"><h2 id="existing-title">TickerLantern其他內容</h2><div class="guide-tool-grid"><a href="/conversations/">客戶對話卡<span>客戶常問的問題，每題一張清晰圖表，會議中即可使用。</span></a><a href="/glossary">詞彙與常用說法<span>中英對照的淺白解釋。</span></a><a href="/valuations">市場：專業版<span>指數估值，以及增長和股息情景。</span></a><a href="/analysis">研究專區<span>銀行分析、結構性票據和市場掛鈎GIC。供顧問自行準備，不宜在會議屏幕上展示。</span></a></div></section>');
  }
  if (!authored) html = html.replace(/<html lang="en"/, `<html lang="zh-Hant" data-zh-dict="/zh-locales/${dict}.json"${fallback ? ' data-zh-fallback="true"' : ''}`);
  html = canonical(html, zhPath);
  html = rewriteInternal(html);
  html = injectAssets(html, true);
  html = alternateHead(html, enPath, zhPath, true);
  html = html.replace(/"inLanguage":"en"/g, '"inLanguage":"zh-Hant"');
  html = localizeJsonLd(html, zhPath);
  if (fallback) {
    // An untranslated page stays English; its title says so in Chinese ("English page").
    html = html.replace(/<title>/, '<title>英文頁面：');
    html = html.replace(/<body([^>]*)>/, `<body$1><div class="tl-translation-banner">本頁尚未有完整的中文譯本，以下保留英文原文。<a href="${enPath}" hreflang="en" lang="en">Read in English</a></div>`);
  }
  // The planner toolkit's Chinese page is generated from bilingual source, not machine translated.
  const notice = authored ? '本頁中英文版由同一份雙語內容編寫，數字與用詞已逐項核對；如有出入，以英文版為準。' : fallback ? '' : '中文版為機器輔助翻譯，再轉換為繁體字，術語與數字已校對。';
  const note = notice ? `<aside class="tl-translation-foot" aria-label="翻譯說明" data-tl-ignore><span>${notice}</span><a href="${enPath}" hreflang="en" lang="en">英文原文</a><a href="mailto:support@tickerlantern.com?subject=Translation%20correction">報告翻譯問題</a></aside>` : '';
  return html.replace('</body>', note + '</body>');
}

function englishDocument(html, enPath, zhPath) {
  html = injectAssets(html, false);
  html = alternateHead(html, enPath, zhPath, false);
  return html;
}

async function copyRuntime() {
  for (const file of ['locale.css', 'locale-preference.js', 'zh-runtime.js']) {
    await copyFile('src/' + file, 'dist/' + file);
  }
  if (!DICTS.size) return;
  await mkdir('dist/zh-locales', { recursive: true });
  // Runtime dictionaries map English strings to Chinese; only the Chinese values are corrected and converted.
  for (const [name, dict] of DICTS) await writeFile(join('dist/zh-locales', name + '.json'), JSON.stringify(jsonToHant(fixDictionary(dict))));
}

async function buildSearch() {
  const source = 'src/locales/zh/search-index.json';
  if (!existsSync(source)) return;
  await mkdir('dist/zh', { recursive: true });
  const index = jsonToHant(fixJson(JSON.parse(await readFile(source, 'utf8')), KNOWN));
  // The conversation cards are written in Chinese, so they join the index as they are.
  if (existsSync('.build/meeting.json')) {
    const cards = JSON.parse(await readFile('.build/meeting.json', 'utf8')).search.zh, known = new Set(index.documents.map(doc => doc.url));
    for (const card of cards) if (!known.has(card.url)) { index.documents.push(card); if (index.counts?.[card.type] != null) index.counts[card.type]++; }
  }
  await writeFile('dist/zh/search-index.json', JSON.stringify(index));
}

async function extendSitemap() {
  const path = 'dist/sitemap.xml';
  if (!existsSync(path)) return;
  let xml = await readFile(path, 'utf8');
  if (!xml.includes('/zh/')) {
    const zh = [];
    for (const match of xml.matchAll(/<loc>https:\/\/tickerlantern\.com(\/[^<]*)<\/loc>/g)) {
      const url = match[1];
      if (url === '/search' || studyPages[url]) continue;
      zh.push(`<url><loc>${ORIGIN}${zhUrlFor(url)}</loc></url>`);
    }
    if (zh.length) xml = xml.replace('</urlset>', zh.join('') + '</urlset>');
  }
  await writeFile(path, xml);
}

async function extendHeaders() {
  const path = 'dist/_headers';
  if (!existsSync(path)) return;
  let text = await readFile(path, 'utf8');
  if (!text.includes('/zh-locales/*')) text += '/zh-locales/*\n  Cache-Control: public, max-age=0, must-revalidate\n';
  await writeFile(path, text);
}

await copyRuntime();
await buildSearch();

for await (const file of htmlFiles(DIST)) {
  const enPath = urlFor(file);
  const zhPath = zhUrlFor(enPath);
  const source = join(ZH_PAGES, zhRelative(enPath));
  const own = join(AUTHORED, zhRelative(enPath));
  let zh;
  let fallback = false;
  let authored = false;
  if (existsSync(own)) {
    zh = await readFile(own, 'utf8');
    authored = true;
  } else if (existsSync(source)) {
    // Translated pages are stored in Simplified Chinese and converted here.
    zh = htmlToHant(fixPage(await readFile(source, 'utf8'), knownStrings([DICTS.get(dictKey(enPath))]), KNOWN));
  } else {
    zh = await readFile(file, 'utf8');
    fallback = true;
  }
  const target = join(DIST, 'zh', zhRelative(enPath));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, zhDocument(zh, enPath, zhPath, fallback, dictKey(enPath), authored));
  const english = await readFile(file, 'utf8');
  await writeFile(file, englishDocument(english, enPath, zhPath));
}

await extendSitemap();
await extendHeaders();
console.log(`Chinese edition built for ${meta.pages || '?'} pages${revision ? ' · source ' + revision : ''}`);

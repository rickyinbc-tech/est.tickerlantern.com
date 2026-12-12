// Builds the meeting pages in English (dist/) and Traditional Chinese
// (.build/zh/, published under /zh/ by build-zh.mjs): the home page, every
// conversation card, Plan, Markets, the meeting builder, Present mode, the
// recap, the glossary, sources and method, the research desk and the design
// system page. Every chart is pre-rendered with the same functions the browser
// uses, so each card reads fully before any script runs.
import { libraryTags } from './library-tags.mjs';
import { mkdir, writeFile, copyFile, readFile, readdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CARDS, renderCard, cardById } from '../src/meet/cards.js';
import { CONTENT, CHAPTERS, STAGES, KINDS, PLAYLISTS, PLAN, EXTRA_SOURCES } from '../src/meet/content.js';
import { GLOSSARY } from '../src/meet/glossary.js';
import { UI, href, cardPath } from '../src/meet/i18n.js';
import { stageHTML, assumeHTML, inputLines } from '../src/meet/render.js';
import { esc, formatters, L } from '../src/meet/format.js';
import { FACTS, TAX, MARKET } from '../src/meet/facts.js';
import { planningGuides } from '../src/planning-guides.js';
import { toHant } from './hant.mjs';
import { commentaryHTML } from '../src/meet/commentary.js';
import { dailyBody, dailyTeaser } from '../src/meet/daily.js';
import { sentimentBody, sentimentTeaser, SENTIMENT_TITLE, SENTIMENT_DECK } from '../src/meet/sentiment.js';

const ORIGIN = 'https://tickerlantern.com', LANGS = ['en', 'zh'];
// The Markets page's AI note (scripts/market_commentary.py); shown only while it matches the readings.
const COMMENTARY = existsSync('data/market-commentary.json') ? JSON.parse(await readFile('data/market-commentary.json', 'utf8')) : null;
// The daily brief for long-term investors (scripts/daily_brief.py).
const DAILY = existsSync('data/daily-brief.json') ? JSON.parse(await readFile('data/daily-brief.json', 'utf8')) : null;
// The short-term sentiment gauge (scripts/sentiment_gauge.py, public data, no AI).
const SENTIMENT = existsSync('data/sentiment-gauge.json') ? JSON.parse(await readFile('data/sentiment-gauge.json', 'utf8')) : null;
// The S&P 500 valuation and earnings-growth readings the Markets card already uses (data/indices.json), shown beside the gauge.
const SP500 = (() => { const row = JSON.parse(readFileSync('data/indices.json', 'utf8')).indices.find(r => r.id === 'sp500'); if (!row || row.forwardPE == null) return null; const year = Number((row.asOf || '').slice(0, 4)); const growth = row.growthForecast?.estimates?.find(e => Number(e.year) === year) || null; return { pe: row.forwardPE, mean: row.mean10YearForwardPE, asOf: row.asOf, publisher: row.source?.publisher || '', url: row.source?.url || row.profileUrl, growth: growth && { year, growth: Number(growth.growth) } }; })();
const DAILY_TITLE = { en: 'Daily brief for long-term investors', zh: '每日簡報：長線投資者須知' };
const DAILY_DECK = { en: 'The latest market news, what it means for people investing for years, and why many stay invested. Updated every morning.', zh: '最新的市場新聞、對長線投資者的意義，以及為何很多人選擇繼續投資。每天早上更新。' };
const fileFor = path => (path === '/' ? 'index.html' : path.endsWith('/') ? path.slice(1) + 'index.html' : path.slice(1) + '.html');
const written = { en: [], zh: [] };
async function emit(lang, path, html, { listed = true } = {}) {
  const file = (lang === 'zh' ? '.build/zh/' : 'dist/') + fileFor(path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  // Listed pages go to the sitemap and the offline list; the not-found page does neither.
  if (listed) written[lang].push(path);
}

for (const card of CARDS) if (!CONTENT[card.id]) throw Error('No content for card ' + card.id);
for (const id of Object.keys(CONTENT)) if (!cardById(id)) throw Error('Content without a card: ' + id);
const slugs = new Set(Object.values(CONTENT).map(c => c.slug));
if (slugs.size !== CARDS.length) throw Error('Card slugs must be unique');

// ---- Sources -------------------------------------------------------------------
function sourceOf(key, asOfOverride) {
  if (key.startsWith('tax:')) { const part = TAX[key.slice(4)]; if (!part) throw Error('Unknown tax source ' + key); return { text: `${part.source} (${TAX.tax_year})`, url: part.url, asOf: part.as_of, stale: TAX.stale_after_days }; }
  const fact = FACTS.facts[key] || EXTRA_SOURCES[key];
  if (fact) return { text: fact.source, url: fact.url, asOf: fact.as_of, stale: fact.stale_after_days || 0 };
  const set = FACTS.datasets[key];
  if (set) return { text: `${set.source}: ${set.label}`, url: set.url, asOf: set.as_of === 'feed' ? asOfOverride || MARKET.publishedAt.slice(0, 10) : set.as_of, stale: set.stale_after_days || 0, observed: set.as_of === 'feed' };
  throw Error('Unknown source ' + key);
}
function sourcesFor(id, asOfOverride) {
  const seen = new Set(), out = [];
  for (const key of CONTENT[id].sources) { const s = sourceOf(key, asOfOverride), k = s.text + s.url; if (!seen.has(k)) { seen.add(k); out.push(s); } }
  return out;
}
const sourceItem = (s, lang) => { const u = UI[lang], f = formatters(lang); return `<li>${esc(s.text)} <span class="ml-date" data-asof="${s.asOf}" data-stale="${s.stale}">(${s.observed ? u.asOf : u.readOn} ${f.date(s.asOf)})</span> <a href="${esc(s.url)}" rel="noopener noreferrer">${esc(new URL(s.url).hostname.replace(/^www\d*\./, ''))}</a></li>`; };

// ---- Library links ---------------------------------------------------------------
const zhTitle = new Map();
async function guideTitle(guide, lang) {
  if (lang === 'en') return guide.title;
  if (!zhTitle.has(guide.slug)) {
    const file = `src/locales/zh/pages/research/${guide.slug}.html`;
    const h1 = existsSync(file) ? (await readFile(file, 'utf8')).match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, '').trim() : '';
    zhTitle.set(guide.slug, h1 ? toHant(h1) : guide.title);
  }
  return zhTitle.get(guide.slug);
}
// Further reading for a card: Library guides chosen by hand (CONTENT[id].find lists their addresses).
const related = id => CONTENT[id].find.map(slug => { const guide = planningGuides.find(g => g.slug === slug); if (!guide) throw Error(`Card ${id} points to a Library guide that does not exist: ${slug}`); return guide; });

// ---- Page shell --------------------------------------------------------------------
// The site header and footer are applied to every page by build-shell.mjs; this is only a slot for them.
const HEADER = '<header class="tl-header"><div class="tl-header__inner"></div></header>';
function page({ lang, path, title, description, body, bodyClass = '', bare = false, scripts = ['/meet/app.js'], robots = true }) {
  const full = `${title} | TickerLantern`;
  return `<!doctype html><html lang="${lang === 'zh' ? 'zh-Hant' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#102f50">${path === '/' ? '<meta name="google-site-verification" content="BmfsXlNCdI7LU_Irzf3c8nNsVAi7N7kLzxYcFAf2bJE">' : ''}<title>${esc(full)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${ORIGIN}${path}"><meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website"><meta property="og:url" content="${ORIGIN}${path}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/site-theme.css"><link rel="stylesheet" href="/meet/meet.css">${scripts.map(src => `<script type="module" src="${src}"></script>`).join('')}${robots ? '' : '<meta name="robots" content="noindex,follow">'}</head><body class="ml${bodyClass ? ' ' + bodyClass : ''}" data-lang="${lang}" data-page="${path}">${bare ? '' : `<a class="tl-skip" href="#main">${UI[lang].skip}</a>${HEADER}`}${body}</body></html>`;
}
const badge = (kind, lang) => `<span class="ml-badge ml-badge--${kind}">${esc(L(KINDS[kind].label, lang))}</span>`;
const cardHref = (id, lang) => href(cardPath(CONTENT[id].slug), lang);
const bare = (text) => text.replace(/^[“「]|[”」]$/g, '');

function questionRow(card, lang) {
  const c = CONTENT[card.id], words = [c.q.en, c.q.zh, c.short.en, c.short.zh, card.id, c.slug.replace(/-/g, ' '), ...CHAPTERS.filter(ch => ch.id === c.chapter).flatMap(ch => [ch.title.en, ch.title.zh])].join(' ').toLowerCase();
  return `<li data-stages="${c.stages.join(' ')}" data-words="${esc(words)}"><a class="ml-q" href="${cardHref(card.id, lang)}"><strong>${esc(L(c.q, lang))}</strong><small>${esc(L(c.short, lang))}</small>${badge(card.kind, lang)}</a></li>`;
}
function chapters(lang, level = 'h2') {
  return CHAPTERS.map(ch => `<section class="ml-chapter" id="${ch.id}" data-chapter><div class="ml-chapter__head"><${level}>${esc(L(ch.title, lang))}</${level}><p>${esc(L(ch.blurb, lang))}</p></div><ul class="ml-qlist">${CARDS.filter(card => CONTENT[card.id].chapter === ch.id).map(card => questionRow(card, lang)).join('')}</ul></section>`).join('');
}
function playlists(lang, mode = 'open') {
  const u = UI[lang];
  return `<ul class="ml-lists">${PLAYLISTS.map(p => `<li><div class="ml-list"><h3>${esc(L(p.title, lang))}</h3><ol>${p.cards.map(id => `<li>${esc(bare(L(CONTENT[id].q, lang)))}</li>`).join('')}</ol>${mode === 'use' ? `<button type="button" class="ml-btn ml-btn--quiet ml-btn--small" data-act="use-list" data-list="${p.cards.join(',')}">${u.usePlaylist}</button>` : `<a class="ml-btn ml-btn--quiet ml-btn--small" href="${href('/meeting', lang)}?c=${p.cards.join(',')}">${u.open}</a>`}</div></li>`).join('')}</ul>`;
}

// ---- Conversation cards ---------------------------------------------------------------
const searchDocs = { en: [], zh: [] };
async function cardPage(card, lang) {
  const c = CONTENT[card.id], u = UI[lang], f = formatters(lang), view = renderCard(card, {}, { lang }), chapter = CHAPTERS.find(ch => ch.id === c.chapter), order = CARDS.indexOf(card), prev = CARDS[order - 1], next = CARDS[order + 1];
  const sources = sourcesFor(card.id, view.asOf), guides = related(card.id), notes = c.notes, title = bare(L(c.q, lang));
  const guideLinks = []; for (const g of guides) guideLinks.push(`<li><a href="${href('/research/' + g.slug, lang)}">${esc(await guideTitle(g, lang))}</a></li>`);
  if (card.id === 'expensive' || card.id === 'tenyear') guideLinks.unshift(`<li><a href="${href('/valuations', lang)}">${u.proView}</a></li>`);
  const body = `<main id="main" class="ml-wrap ml-card" data-card="${card.id}">
<header class="ml-card__head">
  <nav class="ml-crumb" aria-label="Breadcrumb"><a href="${href('/conversations/', lang)}">${u.nav.conversations}</a><span aria-hidden="true">/</span><a href="${href('/conversations/', lang)}#${chapter.id}">${esc(L(chapter.title, lang))}</a></nav>
  <h1 class="ml-ask">${esc(L(c.q, lang))}</h1>
  <p class="ml-sub">${esc(L(c.short, lang))}</p>
  <div class="ml-tools">
    <p class="ml-kind">${badge(card.kind, lang)}<span>${esc(L(KINDS[card.kind].note, lang))}</span></p>
    <button type="button" class="ml-btn ml-btn--quiet ml-btn--small" data-act="add" aria-pressed="false">${u.add}</button>
    <a class="ml-btn ml-btn--small" data-act="present" href="${href('/present', lang)}?c=${card.id}">${u.presentCard}</a>
    <div class="ml-switch" role="group" aria-label="${u.view.label}"><button type="button" data-view="client" aria-pressed="true">${u.view.client}</button><button type="button" data-view="advisor" aria-pressed="false">${u.view.advisor}</button></div>
  </div>
</header>
${stageHTML(card, view, lang)}
<section class="ml-fine" aria-label="${u.fine}">
  <div><h2>${u.assumptions}</h2><ul data-out="assume">${assumeHTML(view)}</ul></div>
  <div><h2>${u.sources}</h2>${sources.length ? `<ul class="ml-src">${sources.map(s => sourceItem(s, lang)).join('')}</ul>` : `<ul><li>${u.noSources}</li></ul>`}</div>
</section>
<section class="ml-advisor" data-advisor hidden aria-labelledby="advisor-title">
  <h2 id="advisor-title">${u.advisor} <small>${u.advisorHint}</small></h2>
  <dl>
    <div><dt>${u.say}</dt><dd>${esc(L(notes.say, lang))}</dd></div>
    <div><dt>${u.ask}</dt><dd>${esc(L(notes.ask, lang))}</dd></div>
    <div class="ml-wide"><dt>${u.objections}</dt><dd>${notes.objections.map(([q, a]) => `<p><b>${esc(L(q, lang))}</b> ${esc(L(a, lang))}</p>`).join('')}</dd></div>
    <div><dt>${u.avoid}</dt><dd>${esc(L(notes.avoid, lang))}</dd></div>
    <div><dt>${u.think}</dt><dd>${notes.think.map(q => `<p>${esc(L(q, lang))}</p>`).join('')}</dd></div>
  </dl>
</section>
${guideLinks.length ? `<section class="ml-deeper"><h2>${u.deeper}</h2><ul>${guideLinks.join('')}</ul></section>` : ''}
<nav class="ml-nextprev" aria-label="${u.allConversations}">${prev ? `<a href="${cardHref(prev.id, lang)}"><small>${u.prev}</small><span>${esc(L(CONTENT[prev.id].q, lang))}</span></a>` : `<a href="${href('/conversations/', lang)}"><small>${u.prev}</small><span>${u.allConversations}</span></a>`}${next ? `<a href="${cardHref(next.id, lang)}"><small>${u.next}</small><span>${esc(L(CONTENT[next.id].q, lang))}</span></a>` : `<a href="${href('/conversations/', lang)}"><small>${u.next}</small><span>${u.allConversations}</span></a>`}</nav>
</main>`;
  // Each edition's search finds the card at its own address; the other language's wording is kept as keywords for bilingual searches.
  const otherLang = lang === 'zh' ? 'en' : 'zh';
  searchDocs[lang].push({ url: href(cardPath(c.slug), lang), type: 'tool', topic: 'planning', category: L(chapter.title, lang), keywords: `${c.slug.replace(/-/g, ' ')} ${bare(L(c.q, otherLang))} ${L(c.short, otherLang)}`, title: `${title} ${L(c.short, lang)}`, description: view.take, body: [L(c.short, lang), ...view.assume, ...inputLines(card, view.state, lang)].join(' ') });
  await emit(lang, cardPath(c.slug), page({ lang, path: cardPath(c.slug), title: `${title} ${L(c.short, lang)}`, description: view.take.slice(0, 300), body }));
  return { view, sources };
}

// ---- Other pages ------------------------------------------------------------------------
const head = (title, deck, lang) => `<header class="ml-page-head"><h1>${esc(title)}</h1><p class="ml-deck">${esc(deck)}</p></header>`;
const T = lang => (en, zh) => (lang === 'zh' ? zh : en);

async function homePage(lang) {
  const u = UI[lang], t = T(lang);
  const body = `<main id="main" class="ml-wrap">
<section class="ml-hero" aria-labelledby="home-title">
  <h1 id="home-title">${u.homeTitle}</h1>
  <p class="ml-deck">${u.homeDeck}</p>
  <form action="${href('/search', lang)}" role="search" class="ml-find" data-find><label for="find">${u.findLabel}</label><input id="find" name="q" type="search" autocomplete="off" maxlength="80" placeholder="${u.findPlaceholder}"></form>
  <div class="ml-stages" role="group" aria-label="${t('Life stage', '人生階段')}"><ul class="ml-chips"><li><button type="button" class="ml-chip" data-stage="" aria-pressed="true">${u.everyone}</button></li>${STAGES.map(s => `<li><button type="button" class="ml-chip" data-stage="${s.id}" aria-pressed="false">${esc(L(s.label, lang))}</button></li>`).join('')}</ul></div>
</section>
<div data-questions>${chapters(lang)}</div>
<p class="ml-empty" data-nomatch hidden>${u.noMatch} <a href="${href('/search', lang)}" data-search-all>${u.searchAll}</a></p>
<section class="ml-section" id="playlists" aria-labelledby="lists-title"><h2 id="lists-title">${u.playlists}</h2><p class="ml-deck">${u.playlistsDeck}</p>${playlists(lang)}</section>
<section class="ml-section" aria-labelledby="more-title"><h2 id="more-title">${t('More on TickerLantern', 'TickerLantern的其他內容')}</h2><ul class="ml-linklist">
  <li><a href="${href('/plan', lang)}"><strong>${u.planTitle}</strong><span>${u.planDeck}</span></a></li>
  <li><a href="${href('/markets', lang)}"><strong>${u.marketsTitle}</strong><span>${u.marketsDeck}</span></a></li>
  <li><a href="${href('/daily-brief', lang)}"><strong>${DAILY_TITLE[lang]}</strong><span>${DAILY_DECK[lang]}</span></a></li>
  <li><a href="${href('/sentiment', lang)}"><strong>${SENTIMENT_TITLE[lang]}</strong><span>${SENTIMENT_DECK[lang]}</span></a></li>
  <li><a href="${href('/research/', lang)}"><strong>${u.nav.library}</strong><span>${t(`${planningGuides.length} visual guides to financial planning, each with charts you can change.`, `${planningGuides.length}篇圖解理財規劃指南，圖表中的數字都可以更改。`)}</span></a></li>
  <li><a href="${href('/glossary', lang)}"><strong>${u.glossaryTitle}</strong><span>${u.glossaryDeck}</span></a></li>
</ul></section>
</main>`;
  await emit(lang, '/', page({ lang, path: '/', title: t('Investing conversations for advisors and their clients', '顧問與客戶的投資對話工具'), description: t(`A meeting companion for Canadian financial planners: ${CARDS.length} client questions, each answered with one clear chart, in English and Traditional Chinese.`, `為加拿大理財顧問而設的會議工具：${CARDS.length}個客戶常問的問題，每個都以一張清晰的圖表回答，提供英文和繁體中文。`), body }));
}

async function conversationsPage(lang) {
  const u = UI[lang];
  await emit(lang, '/conversations/', page({ lang, path: '/conversations/', title: u.convTitle, description: u.convDeck(CARDS.length), body: `<main id="main" class="ml-wrap">${head(u.convTitle, u.convDeck(CARDS.length), lang)}${chapters(lang)}</main>` }));
}

async function planPage(lang) {
  const u = UI[lang];
  const body = `<main id="main" class="ml-wrap">${head(u.planTitle, u.planDeck, lang)}<ul class="ml-linklist">${PLAN.map(id => `<li><a href="${cardHref(id, lang)}?plan=1"><strong>${esc(L(CONTENT[id].short, lang))}</strong><span>${esc(L(CONTENT[id].q, lang))}</span>${badge(cardById(id).kind, lang)}</a></li>`).join('')}</ul></main>`;
  await emit(lang, '/plan', page({ lang, path: '/plan', title: u.planTitle, description: u.planDeck, body }));
}

async function marketsPage(lang) {
  const u = UI[lang], t = T(lang), card = cardById('expensive'), view = renderCard(card, {}, { lang }), sources = sourcesFor('expensive', view.asOf);
  const body = `<main id="main" class="ml-wrap ml-card" data-card="expensive">${head(u.marketsTitle, u.marketsDeck, lang)}
<div class="ml-tools"><p class="ml-kind">${badge(card.kind, lang)}<span>${esc(L(KINDS[card.kind].note, lang))}</span></p><a class="ml-btn ml-btn--quiet ml-btn--small" href="${href('/valuations', lang)}">${u.proView}</a></div>
<h2 class="ml-ask">${esc(L(CONTENT.expensive.q, lang))}</h2>
${dailyTeaser(DAILY, lang, href('/daily-brief', lang))}
${stageHTML(card, view, lang, { heading: 'h3' })}
${commentaryHTML(COMMENTARY, MARKET, lang)}
${sentimentTeaser(SENTIMENT, lang, href('/sentiment', lang))}
<section class="ml-fine" aria-label="${u.fine}"><div><h2>${u.assumptions}</h2><ul data-out="assume">${assumeHTML(view)}</ul></div><div><h2>${u.sources}</h2><ul class="ml-src">${sources.map(s => sourceItem(s, lang)).join('')}</ul></div></section>
<section class="ml-section"><h2>${t('Related conversations', '相關的客戶對話')}</h2><ul class="ml-qlist">${['tenyear', 'timing', 'drop', 'range'].map(id => questionRow(cardById(id), lang)).join('')}</ul></section>
<section class="ml-section"><div class="ml-panel"><h3>${t('Pro view: the valuation workbench', '專業版：估值工作台')}</h3><p>${t('All 21 benchmarks with forward price-to-earnings ratios, dividend yields, earnings-growth paths, a ten-year scenario lab and a sensitivity grid. Built for study, not for the meeting table.', '涵蓋全部21個基準指數的預測市盈率、股息率、盈利增長路徑、十年情景分析和敏感度分析。為研究而設，不適合在會議桌上使用。')}</p><p><a class="ml-btn ml-btn--small" href="${href('/valuations', lang)}">${u.proView}</a></p></div></section>
</main>`;
  await emit(lang, '/markets', page({ lang, path: '/markets', title: u.marketsTitle, description: u.marketsDeck, body }));
}

async function dailyPage(lang) {
  const body = `<main id="main" class="ml-wrap">${head(DAILY_TITLE[lang], DAILY_DECK[lang], lang)}
${dailyBody(DAILY, lang)}
</main>`;
  await emit(lang, '/daily-brief', page({ lang, path: '/daily-brief', title: DAILY_TITLE[lang], description: DAILY_DECK[lang], body }));
}

async function sentimentPage(lang) {
  const t = T(lang);
  const body = `<main id="main" class="ml-wrap" data-gauge>${head(SENTIMENT_TITLE[lang], SENTIMENT_DECK[lang], lang)}
${sentimentBody(SENTIMENT, lang, SP500)}
<section class="ml-section"><h2>${t('Related', '相關內容')}</h2><ul class="ml-linklist"><li><a href="${href('/markets', lang)}"><strong>${UI[lang].marketsTitle}</strong><span>${UI[lang].marketsDeck}</span></a></li><li><a href="${href('/daily-brief', lang)}"><strong>${DAILY_TITLE[lang]}</strong><span>${DAILY_DECK[lang]}</span></a></li></ul><ul class="ml-qlist">${['drop', 'timing'].map(id => questionRow(cardById(id), lang)).join('')}</ul></section>
</main>`;
  await emit(lang, '/sentiment', page({ lang, path: '/sentiment', title: SENTIMENT_TITLE[lang], description: SENTIMENT_DECK[lang], body }));
}

async function meetingPage(lang) {
  const u = UI[lang], t = T(lang);
  const body = `<main id="main" class="ml-wrap" data-meeting>${head(u.meetingTitle, u.meetingDeck, lang)}
<section class="ml-section" aria-labelledby="agenda-title"><h2 id="agenda-title">${u.agenda}</h2><ol class="ml-agenda" data-agenda></ol><p class="ml-empty" data-agenda-empty>${u.agendaEmpty}</p>
<div class="ml-actions"><a class="ml-btn ml-btn--light" data-act="go-present" href="${href('/present', lang)}">${u.startPresent}</a><a class="ml-btn ml-btn--quiet" data-act="go-recap" href="${href('/recap', lang)}">${u.printRecap}</a><button type="button" class="ml-btn ml-btn--quiet" data-act="copy-agenda">${u.copy}</button><a class="ml-btn ml-btn--quiet" href="${href('/conversations/', lang)}">${u.addMore}</a><button type="button" class="ml-btn ml-btn--quiet" data-act="clear-agenda">${u.clear}</button></div>
<noscript><p class="ml-empty">${t('The agenda needs JavaScript. Every conversation still works without it.', '議程功能需要啟用JavaScript。各個客戶對話頁面不受影響。')}</p></noscript></section>
<section class="ml-section" aria-labelledby="lists-title"><h2 id="lists-title">${u.playlists}</h2><p class="ml-deck">${u.playlistsDeck}</p>${playlists(lang, 'use')}</section></main>`;
  await emit(lang, '/meeting', page({ lang, path: '/meeting', title: u.meetingTitle, description: u.meetingDeck, body, robots: false }));
}

async function presentPage(lang) {
  const u = UI[lang];
  const body = `<main id="main" class="ml-deck-shell" data-present><noscript><p class="ml-empty">${u.presentHelp}</p></noscript></main>`;
  await emit(lang, '/present', page({ lang, path: '/present', title: u.presentTitle, description: u.presentHelp, body, bodyClass: 'ml-present', bare: true, scripts: ['/meet/present.js'], robots: false }));
}

async function notFoundPage(lang) {
  const u = UI[lang], t = T(lang);
  const body = `<main id="main" class="ml-narrow">${head(t('Page not found', '找不到這一頁'), t('That address is not on the site. Every question a client might ask is one tap from the home page.', '網站上沒有這個地址。客戶可能會問的每一個問題，都可以從主頁一按找到。'), lang)}<div class="ml-actions"><a class="ml-btn" href="${href('/', lang)}">${t('Go to the home page', '返回主頁')}</a><a class="ml-btn ml-btn--quiet" href="${href('/research/', lang)}">${u.nav.library}</a><a class="ml-btn ml-btn--quiet" href="${href('/search', lang)}">${u.search}</a></div></main>`;
  await emit(lang, '/404', page({ lang, path: '/404', title: t('Page not found', '找不到這一頁'), description: t('That address is not on TickerLantern.', 'TickerLantern網站上沒有這個地址。'), body, scripts: [] }), { listed: false });
}
async function recapPage(lang) {
  const u = UI[lang];
  const body = `<main id="main"><div class="ml-recap-tools"><button type="button" class="ml-btn" data-act="print">${u.recapPrint}</button><a class="ml-btn ml-btn--quiet" data-act="back-meeting" href="${href('/meeting', lang)}">${u.meetingTitle}</a></div><div class="ml-recap-frame"><div class="ml-recap" data-recap><noscript><p>${u.recapEmpty}</p></noscript></div></div></main>`;
  await emit(lang, '/recap', page({ lang, path: '/recap', title: u.recapTitle, description: u.recapDeck, body, scripts: ['/meet/recap.js'], robots: false }));
}

async function glossaryPage(lang) {
  const u = UI[lang];
  const items = GLOSSARY.map(g => `<li data-words="${esc([g.en, g.zh, g.short || ''].join(' ').toLowerCase())}"><h2 lang="en">${esc(g.en)}${g.short ? ` (${esc(g.short)})` : ''}<span lang="zh-Hant">${esc(g.zh)}</span></h2><div><p lang="en">${esc(g.plain.en)}</p><p lang="zh-Hant">${esc(g.plain.zh)}</p></div><p class="ml-say" lang="yue-Hant"><b>${u.sayAloud}</b>${esc(g.say)}</p></li>`).join('');
  const body = `<main id="main" class="ml-narrow" data-glossary>${head(u.glossaryTitle, u.glossaryDeck, lang)}<form class="ml-find" role="search" data-find-terms><label for="term">${u.glossaryFind}</label><input id="term" type="search" autocomplete="off" maxlength="40"></form><ul class="ml-terms">${items}</ul><p class="ml-empty" data-nomatch hidden>${u.noMatch}</p></main>`;
  await emit(lang, '/glossary', page({ lang, path: '/glossary', title: u.glossaryTitle, description: u.glossaryDeck, body }));
}

function factValue(key, fact, f) {
  const v = fact.value;
  if (typeof v === 'object') return f.t({ en: 'table by age', zh: '按年齡劃分的列表' });
  // A value below 1 is a rate, whatever its unit says about dollars ("share of the first CAD 500,000").
  if (v < 1) return f.pct(v, Math.round(v * 1000) % 10 ? 2 : Math.round(v * 100) % 1 ? 1 : 0);
  if (/CAD/.test(fact.unit)) return Number.isInteger(v) ? f.money(v) : f.money2(v);
  return f.num(v);
}
async function methodPage(lang) {
  const u = UI[lang], t = T(lang), f = formatters(lang), zh = lang === 'zh';
  const rows = Object.entries(FACTS.facts).map(([k, x]) => `<tr><th scope="row">${esc(L(x.label, lang))}${x.year ? `${zh ? '（' : ' ('}${x.year}${zh ? '年）' : ')'}` : ''}</th><td>${esc(factValue(k, x, f))}</td><td>${esc(zh ? x.unit_zh : x.unit)}${x.note ? `<br><small>${esc(zh ? x.note_zh : x.note)}</small>` : ''}</td><td><a href="${esc(x.url)}" rel="noopener noreferrer">${esc(x.source)}</a></td><td><span class="ml-date" data-asof="${x.as_of}" data-stale="${x.stale_after_days || 0}">${f.date(x.as_of)}</span></td></tr>`).join('');
  const sets = Object.values(FACTS.datasets).map(x => `<tr><th scope="row">${esc(zh ? x.label_zh : x.label)}${x.note && !zh ? `<br><small>${esc(x.note)}</small>` : ''}</th><td><a href="${esc(x.url)}" rel="noopener noreferrer">${esc(x.source)}</a></td><td>${x.as_of === 'feed' ? `<span class="ml-date" data-asof="${MARKET.publishedAt.slice(0, 10)}" data-stale="${x.stale_after_days}">${f.date(MARKET.publishedAt.slice(0, 10))}</span>` : f.date(x.as_of)}</td></tr>`).join('');
  const br = list => list.map(([top, rate], i) => `<tr><th scope="row">${top == null ? t('Above', '以上') + ' ' + f.money(list[i - 1][0]) : (i ? f.money(list[i - 1][0]) + ' ' + t('to', '至') + ' ' : t('Up to', '不超過') + ' ') + f.money(top)}</th><td>${f.pct(rate, 2)}</td></tr>`).join('');
  const body = `<main id="main" class="ml-wrap">${head(u.methodTitle, u.methodDeck, lang)}
<section class="ml-section"><h2>${t(`Figures for tax year ${FACTS.tax_year}`, `${FACTS.tax_year}課稅年度的數字`)}</h2><p class="ml-deck">${t(`Reviewed on ${f.date(FACTS.reviewed)}. A figure past its review date is flagged here and on every card that uses it.`, `覆核日期：${f.date(FACTS.reviewed)}。超過覆核日期的數字，會在這裏和所有引用它的卡片上標示。`)}</p><div class="ml-table-wrap ml-facts" tabindex="0" role="region" aria-label="${u.methodTitle}"><table class="ml-table"><thead><tr><th scope="col">${u.figure}</th><th scope="col">${u.value}</th><th scope="col">${t('Unit and notes', '單位與備註')}</th><th scope="col">${u.source}</th><th scope="col">${u.read}</th></tr></thead><tbody>${rows}</tbody></table></div></section>
<section class="ml-section"><h2>${t(`Income tax brackets, ${TAX.tax_year}`, `${TAX.tax_year}年入息稅稅階`)}</h2><div class="ml-two"><div class="ml-table-wrap"><table class="ml-table"><caption>${t('Federal', '聯邦')}</caption><tbody>${br(TAX.federal.brackets)}</tbody></table></div><div class="ml-table-wrap"><table class="ml-table"><caption>${t('British Columbia', '卑詩省')}</caption><tbody>${br(TAX.bc.brackets)}</tbody></table></div></div><ul class="ml-src ml-prose">${['tax:federal', 'tax:bc', 'tax:dividends', 'tax:capital_gains_inclusion'].map(k => sourceItem(sourceOf(k), lang)).join('')}</ul></section>
<section class="ml-section"><h2>${t('Data series', '數據系列')}</h2><div class="ml-table-wrap ml-facts"><table class="ml-table"><thead><tr><th scope="col">${t('Series', '系列')}</th><th scope="col">${u.source}</th><th scope="col">${u.read}</th></tr></thead><tbody>${sets}</tbody></table></div></section>
<section class="ml-section ml-prose"><h2>${t('How the cards are built', '卡片的製作方法')}</h2>
<ul><li>${t('Every chart wears one of five labels. Historical data and Published data are figures from a named source with a date. Illustration from history is built from public history plus an assumption that is stated on the card. Hypothetical uses only the inputs and assumptions shown. Current rules applies this year’s tax and benefit rules to hypothetical amounts.', '每張圖表都有五種標籤之一。「歷史數據」和「公布數據」是來自指明來源、附有日期的數字。「歷史數據示意」以公開歷史數據為基礎，再加上卡片上列明的假設。「假設例子」只使用所顯示的輸入數字和假設。「現行規則」則把本年度的稅務和福利規則套用在假設金額上。')}</li>
<li>${t('The cards name no fund, product or issuer. Canadian stock history is the S&P/TSX Composite month-end close published by Statistics Canada; the index excludes dividends, so cards that need a total return add an assumed 2.5% a year and say so. The steady part of a mix is the 3-month treasury bill.', '卡片不會提及任何基金、產品或發行機構。加拿大股票的歷史數據採用加拿大統計局公布的S&P/TSX綜合指數月底收市價；該指數不包括股息，因此需要總回報的卡片會加上每年2.5%的假設股息，並在卡片上說明。組合中的穩定部分採用3個月期國庫券。')}</li>
<li>${t('Returns are effective yearly rates. Monthly plans compound monthly; contributions are made at each month-end. Ranges described as “8 in 10” use the middle value ± 1.28 × yearly swing ÷ √years, a normal approximation that understates extreme years.', '回報以實際年率計算。每月供款計劃按月複息計算，並在每月月底供款。「十次有八次」的範圍採用中間值 ± 1.28 × 每年波幅 ÷ √年數，這種正態近似會低估極端年份。')}</li>
<li>${t('All calculations run in the browser. Nothing typed into a card is sent anywhere, and a shared link or QR code carries only the hypothetical numbers.', '所有計算都在瀏覽器內進行。在卡片輸入的任何資料都不會傳送到其他地方；分享連結或二維碼只包含假設數字。')}</li></ul>
<h2>${t('What could not be confirmed', '未能確認的項目')}</h2><ul><li>${t('The federal dividend gross-up and credit rates are taken from Canada Revenue Agency pages that are not yet labelled for 2026; they have not changed since 2019 and agree with published 2026 rate tables.', '聯邦股息的還原率和稅務抵免率取自加拿大稅務局的頁面，該等頁面尚未標明適用於2026年；有關比率自2019年起沒有改變，並與已公布的2026年稅率表一致。')}</li><li>${t('The S&P/TSX series published by Statistics Canada ends in September 2023. Later months are not included in any historical card.', '加拿大統計局公布的S&P/TSX數據系列到2023年9月為止。之後的月份並未包括在任何歷史卡片內。')}</li><li>${t('Published benefit amounts change every quarter (Old Age Security) or year (Canada Pension Plan). Check the linked page for the current figure.', '官方公布的福利金額每季（老年保障金）或每年（加拿大退休金計劃）調整。請到連結的頁面查閱最新數字。')}</li></ul></section></main>`;
  await emit(lang, '/sources-and-method', page({ lang, path: '/sources-and-method', title: u.methodTitle, description: u.methodDeck, body }));
}

async function hubPage(lang) {
  const u = UI[lang], t = T(lang);
  const links = [['/valuations', t('Global index valuations', '環球指數估值'), t('Forward price-to-earnings ratios, dividend yields and ten-year scenarios for 21 benchmarks.', '21個基準指數的預測市盈率、股息率和十年情景分析。')], ['/research/banks', t('Canadian bank research', '加拿大銀行研究'), t('Company analysis with interactive valuation models.', '附有互動估值模型的公司分析。')], ['/notes/research', t('Structured notes', '結構性票據'), t('How conditional coupons, call triggers and barriers work, with scenario tools.', '說明有條件票息、提前贖回條款和保本界限的運作，並附情景工具。')], ['/gics', t('Equity-linked GICs', '股票掛鈎GIC'), t('Payoff mechanics, participation rates and return scenarios.', '回報計算方式、參與率和回報情景。')], ['/research/', u.nav.library, t('Every planning guide, searchable.', '全部理財規劃指南，可供搜尋。')]];
  const body = `<main id="main" class="ml-wrap">${head(u.hub, u.hubDeck, lang)}<ul class="ml-linklist">${links.map(([path, title, text]) => `<li><a href="${href(path, lang)}"><strong>${esc(title)}</strong><span>${esc(text)}</span></a></li>`).join('')}</ul><section class="ml-section ml-prose"><p>${t('These pages name indices, issuers and products because they study them. They are independent educational research, not recommendations, and they are not affiliated with or endorsed by any issuer or index provider.', '這些頁面會提及個別指數、發行機構和產品，因為它們正是研究對象。內容屬獨立的教育性研究，並非建議，與任何發行機構或指數提供者並無關聯，亦未獲其認可。')}</p></section></main>`;
  await emit(lang, '/analysis', page({ lang, path: '/analysis', title: u.hub, description: u.hubDeck, body }));
}

async function designPage() {
  const lang = 'en', card = cardById('monthly'), view = renderCard(card, {}, { lang, id: 'ds-chart' });
  const sw = [['ink', 'Ink #102f50', 'Headings, primary buttons'], ['night', 'Night #0b2238', 'Footer, tooltips, spotlight'], ['amber', 'Lantern #f2b544', 'The one light: focus rings, highlights'], ['soft', 'Glow #fff5dd', 'Takeaway background'], ['paper', 'Paper #f8fafc', 'Page'], ['pale', 'Pale #edf2f7', 'Quiet fills'], ['s1', 'Chart blue #2a5fa5', 'The alternative being compared'], ['s2', 'Chart amber #c9821a', 'The idea the client raised'], ['s3', 'Chart teal #0aa08f', 'Third series, rarely'], ['s0', 'Chart grey #8090a2', 'Reference lines and context']];
  const body = `<main id="main" class="ml-wrap">${head('Design system', 'The tokens and parts every TickerLantern page is built from. Change a token in site-theme.css and it changes everywhere.', lang)}
<section class="ml-section ml-prose"><h2>Two directions were considered</h2><div class="ml-two"><div class="ml-panel"><h3>A. Lantern on paper (built)</h3><p>Cool paper, navy ink and one warm light. Amber appears only on the thing the client should look at: the takeaway, a focus ring, the idea they raised. Questions are set in Besley, a sturdy Clarendon with the feel of old lantern signage; everything else is Source Sans 3, chosen for its open shapes and its clear, conventional numerals. Works in a bright branch, on a shared screen and on paper.</p></div><div class="ml-panel ml-panel--night"><h3>B. Night desk (not built)</h3><p>Navy surfaces with charts on lit panes, as if read by lamplight. More dramatic in Present mode, but weaker in a bright room, heavy on printer ink and harder for older eyes over a long meeting. Its one good idea is kept: the spotlight tool dims the page to night and lights a circle.</p></div></div>
<h2>Principles</h2><ul><li>The client’s words are the interface. Every card leads with a question in quotation marks.</li><li>One light per screen. Amber marks a single thing; the rest stays navy and grey.</li><li>Paper, not a dashboard. Hairlines and space, no shadows, no cards inside cards.</li><li>Built for someone of 70 across the desk: 18px body text or larger, 44px targets, strong contrast, never colour alone.</li><li>Honest by design. Every chart wears its label, every figure its source and date, and poor outcomes are drawn with the same weight as good ones.</li></ul></section>
<section class="ml-section"><h2>Colour</h2><ul class="ml-swatches">${sw.map(([k, name, use]) => `<li><i class="ml-sw-${k}"></i><span><b>${name}</b><br>${use}</span></li>`).join('')}</ul><p class="ml-deck">The three chart colours pass a colour-blind separation check in every pairing on the chart surface, and each clears 3:1 contrast. Charts add direct labels, line keys and a table so colour is never the only signal.</p></section>
<section class="ml-section ml-prose"><h2>Type</h2><h1 class="ml-ask">“Should I just keep it in a GIC?”</h1><p class="ml-sub">Besley 600 for questions and headings</p><p>Source Sans 3 for everything else. Body text is 18px on cards and 24px or more in Present mode. Chinese uses the device’s Hong Kong or Traditional Chinese face.</p><h1 class="ml-ask" lang="zh-Hant">「不如全部放GIC定期就算了？」</h1></section>
<section class="ml-section"><h2>Labels</h2><div class="ml-tools">${Object.keys(KINDS).map(k => `<p class="ml-kind">${badge(k, lang)}<span>${esc(KINDS[k].note.en)}</span></p>`).join('')}</div></section>
<section class="ml-section"><h2>Controls</h2><div class="ml-actions"><button type="button" class="ml-btn">Primary</button><button type="button" class="ml-btn ml-btn--quiet">Quiet</button><button type="button" class="ml-btn ml-btn--light">Lantern</button><button type="button" class="ml-chip" aria-pressed="true">Chip on</button><button type="button" class="ml-chip" aria-pressed="false">Chip off</button><span class="ml-date">(read on 1 January 2020)<span class="ml-stale">${UI.en.stale}</span></span></div></section>
<section class="ml-section" data-card="monthly"><h2>A card stage</h2>${stageHTML(card, view, lang, { prefix: 'ds', heading: 'h3' })}</section>
</main>`;
  await emit(lang, '/design-system', page({ lang, path: '/design-system', title: 'Design system', description: 'Colour, type and components used across TickerLantern.', body, robots: false }));
}

// ---- Run --------------------------------------------------------------------------------
const catalog = { cards: [], chapters: CHAPTERS, kinds: KINDS, playlists: PLAYLISTS };
for (const card of CARDS) {
  const c = CONTENT[card.id]; let sources;
  for (const lang of LANGS) ({ sources } = await cardPage(card, lang));
  catalog.cards.push({ id: card.id, slug: c.slug, chapter: c.chapter, kind: card.kind, q: c.q, short: c.short, think: c.notes.think, sources: sources.map(s => ({ text: s.text, url: s.url, asOf: s.asOf })) });
}
for (const lang of LANGS) {
  await homePage(lang); await conversationsPage(lang); await planPage(lang); await marketsPage(lang); await dailyPage(lang); await sentimentPage(lang); await meetingPage(lang); await presentPage(lang); await recapPage(lang); await notFoundPage(lang); await glossaryPage(lang); await methodPage(lang); await hubPage(lang);
}
await designPage();

await mkdir('dist/meet/vendor', { recursive: true });
for (const entry of await readdir('src/meet', { withFileTypes: true })) if (entry.isFile() && !['content.js', 'glossary.js'].includes(entry.name)) await copyFile('src/meet/' + entry.name, 'dist/meet/' + entry.name);
await copyFile('src/meet/vendor/qrcode.js', 'dist/meet/vendor/qrcode.js');
await writeFile('dist/meet/catalog.js', `// GENERATED by scripts/build-meeting.mjs: the card titles, labels and sources the browser needs.\nexport const CATALOG = ${JSON.stringify(catalog)};\n`);
// Shared calculation modules, at the paths the meeting modules import them from.
for (const file of ['planner-math.js', 'planning-record-high-models.js', 'planning-trend-rule-models.js']) await copyFile('src/' + file, 'dist/' + file);
await mkdir('dist/fonts', { recursive: true });
for (const file of await readdir('src/fonts')) await copyFile('src/fonts/' + file, 'dist/fonts/' + file);
// Library filters (topic, life stage, account): tags for each guide, read by /research/library-filter.js.
const libraryIndex = Object.fromEntries(planningGuides.map(guide => [guide.slug, libraryTags(guide)]));
await mkdir('dist/research', { recursive: true });
await writeFile('dist/research/library-tags.json', JSON.stringify(libraryIndex));
await copyFile('src/library-filter.js', 'dist/research/library-filter.js');
await mkdir('.build', { recursive: true });
await writeFile('.build/meeting.json', JSON.stringify({ pages: written, search: searchDocs }));
console.log(`Meeting pages built: ${CARDS.length} conversation cards, ${written.en.length} English and ${written.zh.length} Chinese pages, ${GLOSSARY.length} glossary terms`);

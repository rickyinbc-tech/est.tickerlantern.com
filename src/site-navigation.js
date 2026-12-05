// The one place that defines the site header and footer. The build applies
// them to every static page, English and Chinese (scripts/build-shell.mjs);
// the worker adds the two meeting links to pages streamed from the
// structured-note service, which renders its own header.
import { UI, href } from './meet/i18n.js';

export const isZhPath = path => /^\/zh(?:\/|$)/.test(path);
/** The English path of any page path. */
export const plainPath = path => path.replace(/^\/zh(?=\/|$)/, '') || '/';
const langOf = path => (isZhPath(path) ? 'zh' : 'en');

/** Which of the four header sections a page belongs to, if any. */
export function sectionOf(path) {
  const p = plainPath(path);
  if (p.startsWith('/conversations')) return 'conversations';
  if (p === '/plan') return 'plan';
  if (p === '/markets' || p === '/valuations' || p === '/daily-brief') return 'markets';
  if (p === '/research/' || p.startsWith('/research/') && !/^\/research\/(?:banks|[a-z-]*bank-valuation|scotiabank-valuation)$/.test(p)) return 'library';
  return '';
}

const SECTIONS = [['conversations', '/conversations/'], ['plan', '/plan'], ['markets', '/markets'], ['library', '/research/']];
const SEARCH_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';

export function mainNav(path) {
  const lang = langOf(path), u = UI[lang], here = sectionOf(path);
  return SECTIONS.map(([key, to]) => `<a href="${href(to, lang)}"${key === here ? ' aria-current="page"' : ''}>${u.nav[key]}</a>`).join('');
}

/** Links that replace the structured-note pages' old "Indices" link. */
export function navLinks(path) {
  const lang = langOf(path), u = UI[lang];
  return `<a href="${href('/conversations/', lang)}">${u.nav.conversations}</a><a href="${href('/markets', lang)}">${u.nav.markets}</a>`;
}

export function siteHeader(path) {
  const lang = langOf(path), u = UI[lang], plain = plainPath(path), other = lang === 'zh' ? 'en' : 'zh', otherPath = href(plain, other);
  return `<header class="tl-header"><div class="tl-header__inner"><a class="tl-brand" href="${href('/', lang)}" aria-label="${u.home}"><img src="/favicon.svg" width="36" height="36" alt=""><span>TickerLantern</span></a><nav class="tl-nav" aria-label="${lang === 'zh' ? '主要導覽' : 'Main navigation'}">${mainNav(path)}</nav><div class="tl-tools"><a class="tl-search-link" href="${href('/search', lang)}" aria-label="${u.search}">${SEARCH_ICON}<span>${u.search}</span></a><a class="tl-lang" href="${otherPath}" hreflang="${other === 'zh' ? 'zh-Hant' : 'en'}" lang="${other === 'zh' ? 'zh-Hant' : 'en'}" data-tl-lang="${other}" title="${u.otherLangTitle}" data-tl-ignore>${u.otherLang}</a><a class="tl-present" href="${href('/present', lang)}">${u.present}</a></div></div></header>`;
}

export function siteFooter(path) {
  const lang = langOf(path), u = UI[lang], f = u.foot, link = (to, text) => `<a href="${href(to, lang)}">${text}</a>`;
  return `<footer class="tl-foot" data-tl-ignore><div class="tl-foot__inner"><div><p class="tl-foot__mark"><img src="/favicon.svg" width="28" height="28" alt="">TickerLantern</p><p>${f.line}</p><small>${f.install}</small></div><nav aria-label="${lang === 'zh' ? '頁尾導覽' : 'Footer'}">${link('/conversations/', u.nav.conversations)}${link('/meeting', u.meetingTitle)}${link('/glossary', f.glossary)}${link('/sources-and-method', f.sources)}${link('/analysis', f.research)}${link('/about', f.about)}${link('/editorial-policy', f.policy)}<a href="mailto:support@tickerlantern.com">${f.contact}</a></nav></div></footer>`;
}

const HEADER = /<header class="tl-header">[\s\S]*?<\/header>/;
const OLD_FOOTER = /<nav\b[^>]*\bclass="tl-seo-footer"[^>]*>[\s\S]*?<\/nav>|<footer\b[^>]*\bclass="tl-foot"[^>]*>[\s\S]*?<\/footer>/g;
const HEAD_EXTRAS = '<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><script src="/shell.js" defer></script>';

/** Put the current header and footer on a static page. Safe to run twice. */
export function applySiteShell(html, path) {
  let out = html.replace(HEADER, () => siteHeader(path)).replace(OLD_FOOTER, '');
  if (!out.includes('class="ml-deck-shell"')) out = out.replace('</body>', () => siteFooter(path) + '</body>');
  if (!out.includes('href="/site-theme.css"')) out = out.replace('</head>', '<link rel="stylesheet" href="/site-theme.css"></head>');
  if (!out.includes('/shell.js')) out = out.replace('</head>', HEAD_EXTRAS + '</head>');
  // The library index gets its filters (topic, life stage, account) from a small script.
  if (plainPath(path) === '/research/' && !out.includes('/research/library-filter.js')) out = out.replace('</head>', '<link rel="stylesheet" href="/meet/meet.css"><script type="module" src="/research/library-filter.js"></script></head>');
  return out;
}
/** Earlier name, kept for callers and tests that apply navigation to one page. */
export const applySiteNavigation = applySiteShell;

/** Streaming equivalent for worker responses (HTMLRewriter). */
export function enrichSiteNavigation(response, path) {
  if (response.status !== 200 || !(response.headers.get('Content-Type') || '').includes('text/html')) return response;
  const replace = { element(e) { e.replace(navLinks(path), { html: true }); } };
  return new HTMLRewriter().on('.tl-nav a[href="/"]', replace).on('.tl-nav a[href="/zh/"]', replace).transform(response);
}

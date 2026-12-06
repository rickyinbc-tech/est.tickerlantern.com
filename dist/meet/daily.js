// The daily brief for long-term investors (/daily-brief). scripts/daily_brief.py
// writes data/daily-brief.json each morning from web-searched news; this module
// turns it into the page body. Risks sit beside the reasons for staying invested,
// in the same size panel, because the site shows bad outcomes as prominently as good.
import { esc, formatters } from './format.js';

export const DAILY_STALE_DAYS = 3;
const KEYS = ['longTerm', 'positives', 'risks', 'habits'];
// Fixed sector keys (scripts/daily_brief.py SECTORS): the 11 GICS sectors plus bonds.
export const SECTORS = {
  energy: ['Energy', '能源'], materials: ['Materials', '原材料'], industrials: ['Industrials', '工業'],
  consumer_discretionary: ['Consumer discretionary', '非必需消費品'], consumer_staples: ['Consumer staples', '必需消費品'],
  health_care: ['Health care', '醫療保健'], financials: ['Financials', '金融'], information_technology: ['Technology', '資訊科技'],
  communication_services: ['Communication services', '通訊服務'], utilities: ['Utilities', '公用事業'], real_estate: ['Real estate', '房地產'],
  bonds: ['Bonds', '債券']
};
const sectorName = (key, lang) => SECTORS[key][lang === 'zh' ? 1 : 0];
const sectorList = items => Array.isArray(items) && items.every(x => x && SECTORS[x.sector] && typeof x.why === 'string');

export function dailyValid(doc) {
  if (!doc || doc.schemaVersion !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(doc.asOf || '') || !Array.isArray(doc.sources)) return false;
  const ids = new Set(doc.sources.filter(s => /^https:\/\//.test(s?.url || '')).map(s => s.id));
  for (const lang of ['en', 'zh']) {
    const part = doc[lang];
    if (!part || typeof part.headline !== 'string' || typeof part.intro !== 'string' || !Array.isArray(part.events) || !part.events.length) return false;
    if (!part.events.every(e => e && typeof e.title === 'string' && typeof e.happened === 'string' && typeof e.meaning === 'string' && Array.isArray(e.sources) && e.sources.length && e.sources.every(id => ids.has(id)))) return false;
    if (!KEYS.every(k => Array.isArray(part[k]) && part[k].length && part[k].every(x => typeof x === 'string'))) return false;
    // Added 5 Dec 2026; briefs written before then do not have them.
    if (part.events.some(e => e.outlook !== undefined && typeof e.outlook !== 'string')) return false;
    if (['tailwinds', 'headwinds'].some(k => part[k] !== undefined && !sectorList(part[k]))) return false;
    if (part.watch !== undefined && !(Array.isArray(part.watch) && part.watch.every(x => typeof x === 'string'))) return false;
  }
  return true;
}

const host = url => new URL(url).hostname.replace(/^www\d*\./, '');
const list = items => items.map(x => `<li>${esc(x)}</li>`).join('');

function sectorItems(items, lang) {
  return items.map(x => `<li><strong>${sectorName(x.sector, lang)}</strong> ${esc(x.why)}</li>`).join('');
}

function sectorsHTML(part, lang) {
  if (!part.tailwinds?.length && !part.headwinds?.length) return '';
  const t = (en, zh) => (lang === 'zh' ? zh : en);
  return `<section class="ml-section" aria-labelledby="wk-sectors"><h2 id="wk-sectors">${t('Sectors this news tends to affect', '這些消息一般會影響哪些板塊')}</h2>
<div class="ml-week__balance">
<div class="ml-panel"><h3>${t('Tend to benefit', '傾向受惠')}</h3><ul class="ml-ai__points ml-week__sectors">${sectorItems(part.tailwinds || [], lang)}</ul></div>
<div class="ml-panel"><h3>${t('Tend to face pressure', '傾向受壓')}</h3><ul class="ml-ai__points ml-week__sectors">${sectorItems(part.headwinds || [], lang)}</ul></div>
</div>
<p class="ml-ai__meta">${t('How this kind of news usually works through each sector: not a forecast, and not on its own a reason to change a portfolio.', '以上說明這類消息一般如何影響各板塊，並非預測，亦不足以單獨構成調整投資組合的理由。')}</p></section>`;
}

// A short card for the Markets page pointing to today's brief.
export function dailyTeaser(doc, lang, url) {
  if (!dailyValid(doc)) return '';
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang), part = doc[lang];
  const names = items => (items || []).map(x => sectorName(x.sector, lang)).join(t(', ', '、'));
  const sectors = part.tailwinds?.length || part.headwinds?.length
    ? `<p class="ml-ai__meta">${part.tailwinds?.length ? `${t('Tend to benefit: ', '傾向受惠：')}${names(part.tailwinds)}` : ''}${part.tailwinds?.length && part.headwinds?.length ? ' · ' : ''}${part.headwinds?.length ? `${t('Tend to face pressure: ', '傾向受壓：')}${names(part.headwinds)}` : ''}</p>` : '';
  return `<section class="ml-section ml-ai" aria-labelledby="ml-daily-title"><div class="ml-panel">
<p class="ml-kind"><span class="ml-badge ml-badge--published">${t('Daily brief', '每日簡報')}</span><span class="ml-date" data-asof="${doc.asOf}" data-stale="${DAILY_STALE_DAYS}">${t('Updated', '更新於')} ${f.date(doc.asOf)}</span></p>
<h2 id="ml-daily-title" class="ml-ai__head">${esc(part.headline)}</h2>
<p class="ml-ai__lead">${esc(part.intro)}</p>
${sectors}
<p><a href="${url}">${t('Read today’s brief: what happened, what it could mean, and the sectors involved', '閱讀今日簡報：發生了甚麼、可能的影響，以及涉及的板塊')}</a></p>
</div></section>`;
}

export function dailyBody(doc, lang) {
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang);
  if (!dailyValid(doc)) {
    return `<section class="ml-section"><div class="ml-panel"><p>${t('The first daily brief appears after the next morning update.', '第一期每日簡報將於下一次早上更新後刊出。')}</p></div></section>`;
  }
  const part = doc[lang], byId = new Map(doc.sources.map(s => [s.id, s]));
  const links = ids => ids.map(id => byId.get(id)).map(s => `<a href="${esc(s.url)}" rel="noopener noreferrer">${esc(host(s.url))}</a>`).join(t(', ', '、'));
  return `<div class="ml-tools"><p class="ml-kind"><span class="ml-badge ml-badge--published">${t('AI summary', 'AI摘要')}</span><span>${t('Written by Claude, an AI model, from the news sources linked on this page. Education, not advice.', '由AI模型Claude根據本頁所列的新聞來源撰寫，僅供教育用途，並非投資建議。')}</span></p></div>
<section class="ml-section ml-week" aria-labelledby="wk-head">
<h2 id="wk-head" class="ml-ask">${esc(part.headline)}</h2>
<p class="ml-deck">${esc(part.intro)}</p>
<p class="ml-ai__meta"><span class="ml-date" data-asof="${doc.asOf}" data-stale="${DAILY_STALE_DAYS}">${t('Updated', '更新於')} ${f.date(doc.asOf)}</span></p>
</section>
<section class="ml-section" aria-labelledby="wk-events"><h2 id="wk-events">${t('What happened', '發生了甚麼事')}</h2>
<ol class="ml-week__events">${part.events.map(e => `<li><h3>${esc(e.title)}</h3><p>${esc(e.happened)}</p>${e.outlook ? `<p class="ml-week__means"><strong>${t('What it could mean ahead:', '對後市可能有何影響：')}</strong> ${esc(e.outlook)}</p>` : ''}<p class="ml-week__means"><strong>${t(e.outlook ? 'How a long-term investor might see it:' : 'For long-term investors:', e.outlook ? '長線投資者可以怎樣看：' : '對長線投資者的意義：')}</strong> ${esc(e.meaning)}</p><p class="ml-week__src">${t('Source', '來源')}: ${links(e.sources)}</p></li>`).join('')}</ol></section>
${sectorsHTML(part, lang)}
${part.watch?.length ? `<section class="ml-section" aria-labelledby="wk-watch"><h2 id="wk-watch">${t('What to watch next', '接下來留意')}</h2><ul class="ml-ai__points">${list(part.watch)}</ul></section>` : ''}
<section class="ml-section" aria-labelledby="wk-long"><h2 id="wk-long">${t('What this means for long-term investors', '這些消息對長線投資者有何意義')}</h2><ul class="ml-ai__points">${list(part.longTerm)}</ul></section>
<section class="ml-section ml-week__balance" aria-label="${t('Reasons and risks', '理由與風險')}">
<div class="ml-panel"><h2>${t('Why many long-term investors stay invested', '為何很多長線投資者選擇繼續投資')}</h2><ul class="ml-ai__points">${list(part.positives)}</ul></div>
<div class="ml-panel"><h2>${t('Risks worth watching', '值得留意的風險')}</h2><ul class="ml-ai__points">${list(part.risks)}</ul></div>
</section>
<section class="ml-section" aria-labelledby="wk-habits"><h2 id="wk-habits">${t('What long-term investors usually do after news like this', '面對這類新聞，長線投資者一般會怎樣做')}</h2><ul class="ml-ai__points">${list(part.habits)}</ul>
<p class="ml-ai__meta">${t('General habits, not a recommendation for any one person. Changes to a plan start from goals and timelines, not headlines.', '以上是一般做法，並非針對任何個人的建議。調整投資計劃應從目標和時間表出發，而不是從新聞標題出發。')}</p></section>
<section class="ml-fine" aria-label="${t('How this page is made', '本頁的製作方法')}"><div><h2>${t('How this page is made', '本頁的製作方法')}</h2><ul>
<li>${t('Written every morning by Claude, an AI model, after searching the latest news.', '每天早上由AI模型Claude搜尋最新新聞後撰寫。')}</li>
<li>${t('Checked automatically before it is published: every figure must appear in a quoted passage from a linked source, the English and Chinese must carry the same figures, and no fund, bank or fund company may be named.', '刊出前會自動核對：每個數字都必須出現在所列來源的引文中，中英文版本的數字必須一致，並且不得提及任何基金、銀行或基金公司。')}</li>
<li>${t('If a draft fails those checks, the previous brief stays up.', '如果草稿未能通過核對，網頁會保留上一期簡報。')}</li>
</ul></div><div><h2>${t('Sources', '資料來源')}</h2><ul class="ml-src">${doc.sources.map(s => `<li>${esc(s.title)}${s.published ? ` <span>(${esc(s.published)})</span>` : ''} <a href="${esc(s.url)}" rel="noopener noreferrer">${esc(host(s.url))}</a></li>`).join('')}</ul></div></section>`;
}

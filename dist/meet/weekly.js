// The weekly brief for long-term investors (/this-week). scripts/weekly_brief.py
// writes data/weekly-brief.json each Monday from web-searched news; this module
// turns it into the page body. Risks sit beside the reasons for staying invested,
// in the same size panel, because the site shows bad outcomes as prominently as good.
import { esc, formatters } from './format.js';

export const WEEKLY_STALE_DAYS = 9;
const KEYS = ['longTerm', 'positives', 'risks', 'habits'];

export function weeklyValid(doc) {
  if (!doc || doc.schemaVersion !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(doc.weekEnding || '') || !Array.isArray(doc.sources)) return false;
  const ids = new Set(doc.sources.filter(s => /^https:\/\//.test(s?.url || '')).map(s => s.id));
  for (const lang of ['en', 'zh']) {
    const part = doc[lang];
    if (!part || typeof part.headline !== 'string' || typeof part.intro !== 'string' || !Array.isArray(part.events) || !part.events.length) return false;
    if (!part.events.every(e => e && typeof e.title === 'string' && typeof e.happened === 'string' && typeof e.meaning === 'string' && Array.isArray(e.sources) && e.sources.length && e.sources.every(id => ids.has(id)))) return false;
    if (!KEYS.every(k => Array.isArray(part[k]) && part[k].length && part[k].every(x => typeof x === 'string'))) return false;
  }
  return true;
}

const host = url => new URL(url).hostname.replace(/^www\d*\./, '');
const list = items => items.map(x => `<li>${esc(x)}</li>`).join('');

export function weeklyBody(doc, lang) {
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang);
  if (!weeklyValid(doc)) {
    return `<section class="ml-section"><div class="ml-panel"><p>${t('The first weekly brief appears after the next Monday update.', '第一期週報將於下一個星期一更新後刊出。')}</p></div></section>`;
  }
  const part = doc[lang], byId = new Map(doc.sources.map(s => [s.id, s]));
  const links = ids => ids.map(id => byId.get(id)).map(s => `<a href="${esc(s.url)}" rel="noopener noreferrer">${esc(host(s.url))}</a>`).join(t(', ', '、'));
  return `<div class="ml-tools"><p class="ml-kind"><span class="ml-badge ml-badge--published">${t('AI summary', 'AI摘要')}</span><span>${t('Written by Claude, an AI model, from the news sources linked on this page. Education, not advice.', '由AI模型Claude根據本頁所列的新聞來源撰寫，僅供教育用途，並非投資建議。')}</span></p></div>
<section class="ml-section ml-week" aria-labelledby="wk-head">
<h2 id="wk-head" class="ml-ask">${esc(part.headline)}</h2>
<p class="ml-deck">${esc(part.intro)}</p>
<p class="ml-ai__meta"><span class="ml-date" data-asof="${doc.weekEnding}" data-stale="${WEEKLY_STALE_DAYS}">${t('Week ending', '截至')} ${f.date(doc.weekEnding)}</span></p>
</section>
<section class="ml-section" aria-labelledby="wk-events"><h2 id="wk-events">${t('What happened', '發生了甚麼事')}</h2>
<ol class="ml-week__events">${part.events.map(e => `<li><h3>${esc(e.title)}</h3><p>${esc(e.happened)}</p><p class="ml-week__means"><strong>${t('For long-term investors:', '對長線投資者的意義：')}</strong> ${esc(e.meaning)}</p><p class="ml-week__src">${t('Source', '來源')}: ${links(e.sources)}</p></li>`).join('')}</ol></section>
<section class="ml-section" aria-labelledby="wk-long"><h2 id="wk-long">${t('What the week means for long-term investors', '這一週對長線投資者有何意義')}</h2><ul class="ml-ai__points">${list(part.longTerm)}</ul></section>
<section class="ml-section ml-week__balance" aria-label="${t('Reasons and risks', '理由與風險')}">
<div class="ml-panel"><h2>${t('Why many long-term investors stay invested', '為何很多長線投資者選擇繼續投資')}</h2><ul class="ml-ai__points">${list(part.positives)}</ul></div>
<div class="ml-panel"><h2>${t('Risks worth watching', '值得留意的風險')}</h2><ul class="ml-ai__points">${list(part.risks)}</ul></div>
</section>
<section class="ml-section" aria-labelledby="wk-habits"><h2 id="wk-habits">${t('What long-term investors usually do after a week like this', '經歷這樣的一週後，長線投資者一般會怎樣做')}</h2><ul class="ml-ai__points">${list(part.habits)}</ul>
<p class="ml-ai__meta">${t('General habits, not a recommendation for any one person. Changes to a plan start from goals and timelines, not headlines.', '以上是一般做法，並非針對任何個人的建議。調整投資計劃應從目標和時間表出發，而不是從新聞標題出發。')}</p></section>
<section class="ml-fine" aria-label="${t('How this page is made', '本頁的製作方法')}"><div><h2>${t('How this page is made', '本頁的製作方法')}</h2><ul>
<li>${t('Written every Monday by Claude, an AI model, after searching the past week’s news.', '每逢星期一由AI模型Claude搜尋過去一週的新聞後撰寫。')}</li>
<li>${t('Checked automatically before it is published: every figure must appear in a quoted passage from a linked source, the English and Chinese must carry the same figures, and no fund, bank or fund company may be named.', '刊出前會自動核對：每個數字都必須出現在所列來源的引文中，中英文版本的數字必須一致，並且不得提及任何基金、銀行或基金公司。')}</li>
<li>${t('If a draft fails those checks, last week’s brief stays up.', '如果草稿未能通過核對，網頁會保留上一期週報。')}</li>
</ul></div><div><h2>${t('Sources', '資料來源')}</h2><ul class="ml-src">${doc.sources.map(s => `<li>${esc(s.title)}${s.published ? ` <span>(${esc(s.published)})</span>` : ''} <a href="${esc(s.url)}" rel="noopener noreferrer">${esc(host(s.url))}</a></li>`).join('')}</ul></div></section>`;
}

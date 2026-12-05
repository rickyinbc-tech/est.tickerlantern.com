// The daily AI-written note on the Markets page. scripts/market_commentary.py writes
// data/market-commentary.json from the same comparable readings the Markets card
// shows; the build prints it only while every reading it used still matches the
// card, so the note can never quote a figure the chart no longer shows. After a
// data refresh the note stays hidden until the next note is written.
import { esc, formatters } from './format.js';

export const COMMENTARY_STALE_DAYS = 7;

const key = row => `${row.id}:${Number(row.pe)}:${Number(row.mean)}`;
export const comparableRows = market => market.rows.filter(row => row.comparable).map(row => ({ id: row.id, pe: row.pe, mean: row.mean }));

export function commentaryMatches(doc, market) {
  if (!doc || doc.schemaVersion !== 1 || !/^\d{4}-\d{2}-\d{2}T/.test(doc.generatedAt || '') || !Array.isArray(doc.inputs?.rows)) return false;
  for (const lang of ['en', 'zh']) if (typeof doc[lang]?.headline !== 'string' || !Array.isArray(doc[lang]?.points) || !doc[lang].points.length) return false;
  const now = comparableRows(market).map(key).sort(), used = doc.inputs.rows.map(key).sort();
  return now.length > 0 && now.length === used.length && now.every((k, i) => k === used[i]);
}

export function commentaryHTML(doc, market, lang) {
  if (!commentaryMatches(doc, market)) return '';
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang), part = doc[lang], day = doc.generatedAt.slice(0, 10);
  return `<section class="ml-section ml-ai" aria-labelledby="ml-ai-title"><div class="ml-panel">
<p class="ml-kind"><span class="ml-badge ml-badge--published">${t('AI summary', 'AI摘要')}</span><span>${t('Written by Claude, an AI model, from the readings on this page. Education, not advice.', '由AI模型Claude根據本頁數據撰寫，僅供教育用途，並非投資建議。')}</span></p>
<h2 id="ml-ai-title" class="ml-ai__head">${esc(part.headline)}</h2>
<ul class="ml-ai__points">${part.points.map(point => `<li>${esc(point)}</li>`).join('')}</ul>
<p class="ml-ai__meta"><span class="ml-date" data-asof="${day}" data-stale="${COMMENTARY_STALE_DAYS}">${t('Written', '撰寫於')} ${f.date(day)}</span> · ${t('Checked automatically: every figure must match the readings above, and no product or company is named.', '已自動核對：每個數字都必須與上面的數據一致，並且不提及任何產品或公司。')}</p>
</div></section>`;
}

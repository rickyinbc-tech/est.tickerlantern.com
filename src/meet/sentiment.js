// The short-term sentiment gauge (/sentiment). scripts/sentiment_gauge.py writes
// data/sentiment-gauge.json every weekday morning from public market data (no AI);
// this module turns it into the page. The history table shows the worst outcome in
// every zone beside the average, because the site shows bad outcomes as prominently
// as good ones.
import { esc, formatters } from './format.js';
import { lineChart, rowChart, dataTable } from './charts.js';

export const SENTIMENT_STALE_DAYS = 5;
export const SENTIMENT_TITLE = { en: 'Short-term sentiment gauge', zh: '短期市場情緒指數' };
export const SENTIMENT_DECK = { en: 'One number from 0 to 100 for how fearful or confident short-term traders look today. Updated every trading day.', zh: '用0至100一個數字，看短線投資者今天有多恐慌或有多樂觀。每個交易日更新。' };
const FAMILIES = {
  price: ['Price trend and momentum', '價格走勢與動力'], putcall: ['Options: puts versus calls', '期權：認沽對認購'], volatility: ['Expected volatility', '預期波幅'],
  survey: ['Investor survey', '投資者調查'], stockbond: ['Stocks versus bonds', '股票對債券'], credit: ['Credit and risk appetite', '信貸與風險胃納'], leveraged: ['Leveraged-fund trading', '槓桿基金交易']
};
const ZONES = ['pessimism', 'neutral', 'optimism'];
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const inRange = v => Number.isFinite(v) && v >= 0 && v <= 100;
const series = list => Array.isArray(list) && list.length >= 20 && list.every(p => Array.isArray(p) && isDate(p[0]) && inRange(p[1]));

export function sentimentValid(doc) {
  if (!doc || doc.schemaVersion !== 1 || !isDate(doc.asOf) || !inRange(doc.value) || !ZONES.includes(doc.zone)) return false;
  if (!Array.isArray(doc.cuts) || doc.cuts.length !== 2 || !(doc.cuts[0] < doc.cuts[1]) || !Number.isFinite(doc.typicalError)) return false;
  if (!series(doc.recent) || !series(doc.weekly) || doc.recent.at(-1)[0] !== doc.asOf) return false;
  if (!doc.families || !Object.keys(doc.families).length || !Object.entries(doc.families).every(([k, v]) => FAMILIES[k] && inRange(v))) return false;
  if (!doc.forward?.['1m'] || !doc.forward?.['3m'] || ![...ZONES, 'all'].every(z => Number.isFinite(doc.forward['3m'][z]?.mean))) return false;
  return isDate(doc.survey?.published) && isDate(doc.inputs?.putCallAsOf) && Number.isFinite(doc.change?.week);
}

const zoneName = (z, lang) => ({ pessimism: ['Pessimism', '悲觀'], neutral: ['Neutral', '中性'], optimism: ['Optimism', '樂觀'] })[z][lang === 'zh' ? 1 : 0];
const zoneRange = (z, cuts, lang) => {
  const t = (en, zh) => (lang === 'zh' ? zh : en);
  return z === 'pessimism' ? t(`below ${cuts[0]}`, `${cuts[0]}以下`) : z === 'optimism' ? t(`above ${cuts[1]}`, `${cuts[1]}以上`) : t(`${cuts[0]} to ${cuts[1]}`, `${cuts[0]}至${cuts[1]}`);
};
const one = v => (Math.round(v * 10) / 10).toFixed(1);
const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + one(Math.abs(v));

/** The plain-words takeaway, shared by the page and the Markets teaser. */
function takeaway(doc, lang) {
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang), near = Math.min(...doc.cuts.map(c => Math.abs(doc.value - c))) <= doc.typicalError;
  const move = doc.change.week === 0 ? t('unchanged from a week earlier', '與一星期前相同') : t(`${doc.change.week > 0 ? 'up' : 'down'} ${one(Math.abs(doc.change.week))} points from a week earlier`, `比一星期前${doc.change.week > 0 ? '上升' : '下跌'}${one(Math.abs(doc.change.week))}點`);
  return t(`On ${f.date(doc.asOf)} the gauge read ${one(doc.value)}, in the ${zoneName(doc.zone, lang).toLowerCase()} zone (${zoneRange(doc.zone, doc.cuts, lang)}), ${move}.`, `${f.date(doc.asOf)}的讀數是${one(doc.value)}，屬於${zoneName(doc.zone, lang)}區（${zoneRange(doc.zone, doc.cuts, lang)}），${move}。`)
    + (near ? t(` It is within ${one(doc.typicalError)} points of a zone line, the gauge’s typical error, so treat the zone as borderline.`, `讀數與分界線相差不到${one(doc.typicalError)}點，即本指數的一般誤差範圍之內，所以應視為邊緣情況。`) : '');
}

function recentChart(doc, lang, ctx, id = 'sg-recent') {
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang), pts = doc.recent.map((p, i) => [i, p[1]]);
  const ticks = [], labels = new Map();
  // Every other month on a wide chart; every fourth on a phone, with the year only on January.
  const narrow = (ctx?.w || 760) < 560, every = narrow ? 4 : 2;
  doc.recent.forEach(([d], i) => {
    const prev = doc.recent[i - 1]?.[0], mo = Number(d.slice(5, 7)), yr = Number(d.slice(0, 4));
    if (!i || d.slice(5, 7) === prev.slice(5, 7) || (mo - 1) % every) return;
    ticks.push(i); labels.set(i, !narrow || mo === 1 ? f.monthOf(mo - 1, yr) : (lang === 'zh' ? `${mo}月` : f.monthOf(mo - 1, yr).slice(0, 3)));
  });
  return lineChart({
    id, title: t('Short-term sentiment gauge, last 12 months', '短期市場情緒指數：過去12個月'), desc: t(`Daily readings from ${f.date(doc.recent[0][0])} to ${f.date(doc.asOf)}. The latest is ${one(doc.value)}.`, `${f.date(doc.recent[0][0])}至${f.date(doc.asOf)}的每日讀數，最新為${one(doc.value)}。`),
    x: { min: 0, max: pts.length - 1, ticks, fmt: i => labels.get(i) || '' },
    y: { min: 0, max: 100, fmt: v => String(v) },
    series: [{ key: 's1', name: SENTIMENT_TITLE[lang], pts, end: one(doc.value) }],
    refs: [{ y: doc.cuts[1], label: t(`Optimism above ${doc.cuts[1]}`, `${doc.cuts[1]}以上：樂觀`) }, { y: doc.cuts[0], label: t(`Pessimism below ${doc.cuts[0]}`, `${doc.cuts[0]}以下：悲觀`) }]
  }, ctx);
}

function longChart(doc, lang, ctx, id = 'sg-long') {
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang), yr = d => Number(d.slice(0, 4)) + (Number(d.slice(5, 7)) - 1) / 12 + (Number(d.slice(8, 10)) - 1) / 365;
  const pts = doc.weekly.map(p => [yr(p[0]), p[1]]), first = Math.ceil(pts[0][0]), last = Math.floor(pts.at(-1)[0]);
  const ticks = []; for (let y = first; y <= last; y += 2) ticks.push(y);
  return lineChart({
    id, title: t('The gauge since 2015, weekly averages', '2015年以來的情緒指數（每週平均）'), desc: t(`Weekly averages from ${f.date(doc.weekly[0][0])}. Lows came in sell-offs such as early 2016, late 2018, March 2020, 2022 and April 2025.`, `由${f.date(doc.weekly[0][0])}起的每週平均。低位出現在2016年初、2018年底、2020年3月、2022年和2025年4月等跌市期間。`),
    x: { min: pts[0][0], max: pts.at(-1)[0], ticks, fmt: v => String(v) },
    y: { min: 0, max: 100, fmt: v => String(v) },
    series: [{ key: 's1', name: SENTIMENT_TITLE[lang], pts, thin: true }],
    refs: [{ y: doc.cuts[1] }, { y: doc.cuts[0] }]
  }, ctx);
}

function familyChart(doc, lang, ctx, id = 'sg-parts') {
  const t = (en, zh) => (lang === 'zh' ? zh : en);
  const rows = Object.entries(doc.families).sort((a, b) => a[1] - b[1]).map(([k, v]) => ({ key: 's1', label: FAMILIES[k][lang === 'zh' ? 1 : 0], value: v, end: String(Math.round(v)) }));
  return rowChart({ id, mode: 'bar', title: t('What is pulling the gauge today', '今天影響讀數的因素'), desc: t('Each group of inputs scored 0 (pessimism) to 100 (optimism); 50 is neutral.', '每組輸入的讀數，0代表悲觀，100代表樂觀，50為中性。'), x: { min: 0, max: 100, fmt: v => String(v) }, ref: { x: 50, label: t('Neutral', '中性') }, rows }, ctx);
}

/** A wide and a narrow drawing of the same chart; the stylesheet shows the one that fits the screen. */
const both = (draw, doc, lang, id) => `<div class="ml-chart"><div class="sg-wide">${draw(doc, lang, { w: 760 }, id)}</div><div class="sg-narrow">${draw(doc, lang, { w: 360 }, id + '-n')}</div></div>`;

function historyTable(doc, lang) {
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang), m = doc.forward['1m'], q = doc.forward['3m'], total = q.all.days;
  const rows = [...ZONES, 'all'].map(z => [z === 'all' ? t('All days', '全部日子') : `${zoneName(z, lang)} (${zoneRange(z, doc.cuts, lang)})`, f.pct(q[z].days / total, 0), f.pct(m[z].mean, 1, true), f.pct(m[z].up, 0), f.pct(q[z].mean, 1, true), f.pct(q[z].up, 0), f.pct(q[z].worst, 1, true)]);
  return dataTable({ caption: t(`S&P 500 price change after each day, by the gauge’s zone that day, ${f.date(doc.statsFrom)} to ${f.date(doc.asOf)}`, `按當日情緒區劃分，之後標普500指數的價格變動（${f.date(doc.statsFrom)}至${f.date(doc.asOf)}）`), head: [t('Gauge zone', '情緒區'), t('Share of days', '日數佔比'), t('Average, 1 month later', '1個月後平均'), t('Higher 1 month later', '1個月後上升的比例'), t('Average, 3 months later', '3個月後平均'), t('Higher 3 months later', '3個月後上升的比例'), t('Worst 3 months', '最差的3個月')], rows });
}

export function sentimentBody(doc, lang) {
  const t = (en, zh) => (lang === 'zh' ? zh : en), f = formatters(lang);
  if (!sentimentValid(doc)) return `<p class="ml-empty">${t('The first reading appears after the next weekday update.', '首個讀數會在下一個工作日更新後顯示。')}</p>`;
  const q = doc.forward['3m'], sv = doc.survey, inp = doc.inputs;
  const surveyLine = sv.bullish != null && sv.bearish != null ? t(`week ending ${f.date(sv.weekEnding)}: ${one(sv.bullish)}% bullish, ${one(sv.bearish)}% bearish`, `截至${f.date(sv.weekEnding)}的一週：${one(sv.bullish)}%看好，${one(sv.bearish)}%看淡`) : t(`week ending ${f.date(sv.weekEnding)}: bullish minus bearish ${signed(sv.spread)} points`, `截至${f.date(sv.weekEnding)}的一週：看好減看淡${signed(sv.spread)}個百分點`);
  return `<div class="ml-tools"><p class="ml-kind"><span class="ml-badge ml-badge--illustrative">${t('Illustration from history', '歷史數據示意')}</span><span>${t('Calculated from public market data each trading day. Education, not advice, and not a forecast.', '每個交易日以公開市場數據計算。僅供教育用途，並非投資建議，亦非預測。')}</span></p></div>
<div class="ml-take"><h2 class="ml-sr">${t('In plain words', '簡單來說')}</h2><p>${esc(takeaway(doc, lang))}</p></div>
<p class="ml-ai__meta"><span class="ml-date" data-asof="${doc.asOf}" data-stale="${SENTIMENT_STALE_DAYS}">${t('Reading for', '讀數日期')} ${f.date(doc.asOf)}</span> · ${t(`Typical error about ±${Math.round(doc.typicalError)} points.`, `一般誤差約±${Math.round(doc.typicalError)}點。`)}${doc.surveyIncluded ? '' : ` ${t('The investor survey is out of date, so today’s reading leaves it out.', '投資者調查數據過時，所以今天的讀數未有計入。')}`}</p>
<figure class="ml-figure">${both(recentChart, doc, lang, 'sg-recent')}</figure>
<section class="ml-section" aria-labelledby="sg-parts-h"><h2 id="sg-parts-h">${t('What is moving it', '甚麼因素在推動讀數')}</h2>
<figure class="ml-figure">${both(familyChart, doc, lang, 'sg-parts')}</figure>
<p class="ml-ai__meta">${t(`Latest inputs: S&P 500 ${inp.sp500.toLocaleString('en-US')}, VIX ${inp.vix.toFixed(1)}, equity put/call ratio ${inp.equityPutCall.toFixed(2)} (${f.date(inp.putCallAsOf)}); AAII survey, ${surveyLine}.`, `最新輸入：標普500指數${inp.sp500.toLocaleString('en-US')}，VIX波幅指數${inp.vix.toFixed(1)}，股票認沽認購比率${inp.equityPutCall.toFixed(2)}（${f.date(inp.putCallAsOf)}）；AAII投資者調查，${surveyLine}。`)}</p></section>
<section class="ml-section" aria-labelledby="sg-history-h"><h2 id="sg-history-h">${t('What came next in the past', '過去之後發生了甚麼')}</h2>
<p class="ml-deck">${t(`Low readings were followed by better-than-usual months on average: ${f.pct(q.pessimism.mean, 1, true)} over 3 months after pessimism days, against ${f.pct(q.all.mean, 1, true)} after all days. But pessimism days also included a 3-month fall of ${f.pct(Math.abs(q.pessimism.worst), 1)}, and high readings were not a reliable warning.`, `讀數偏低之後，平均表現較平常好：悲觀日之後3個月平均${f.pct(q.pessimism.mean, 1, true)}，全部日子則為${f.pct(q.all.mean, 1, true)}。不過悲觀日之後亦曾出現3個月下跌${f.pct(Math.abs(q.pessimism.worst), 1)}的情況，而讀數偏高並不是可靠的警號。`)}</p>
<div class="ml-table-wrap sg-table" tabindex="0" role="region" aria-label="${t('Past S&P 500 changes by zone', '按情緒區劃分的過往標普500指數變動')}">${historyTable(doc, lang)}</div>
<p class="ml-ai__meta">${t('Price change only, without dividends. Days overlap, so a single sell-off counts many times. The weights were set using part of this period, which flatters the table.', '只計價格變動，不包括股息。相鄰日子的期間重疊，一次跌市會被計算多次。權重是用這段期間的部分數據設定的，表中數字因此會偏好。')}</p>
<h3>${t('The gauge since 2015, weekly averages', '2015年以來的情緒指數（每週平均）')}</h3>
<figure class="ml-figure">${both(longChart, doc, lang, 'sg-long')}</figure></section>
<section class="ml-fine" aria-label="${t('How the gauge is made', '指數的計算方法')}"><div><h2>${t('How the gauge is made', '指數的計算方法')}</h2><ul>
<li>${t('Sixty-seven inputs in seven groups: price trend, options put/call ratios, volatility indices, a weekly investor survey, stocks against bonds, credit and risk appetite, and trading in leveraged funds.', '67項輸入，分為七組：價格走勢、期權認沽認購比率、波幅指數、每週投資者調查、股票對債券、信貸與風險胃納，以及槓桿基金的交易。')}</li>
<li>${t('Each input is compared with its own moving average over the past 3, 6 and 12 months and scored 0 (pessimism), 50 (neutral) or 100 (optimism) when it moves more than a set number of standard deviations away. Fixed weights add the scores up; the result is smoothed over two days.', '每項輸入都會與自身過去3個月、6個月和12個月的移動平均比較；偏離超過指定的標準差時，就評為0（悲觀）、50（中性）或100（樂觀）。固定權重把各項分數加起來，再作兩日平滑處理。')}</li>
<li>${t(`The weights were set once, by fitting the gauge to a long-running professional daily sentiment composite for 2012 to 2025. This gauge is independent and is not that composite. On 15 months of data the fit never saw, it was typically within about ${Math.round(doc.typicalError)} points of it, and it reads several points too high at the deepest lows.`, `權重只設定一次，方法是把本指數與一個長期運作的專業每日情緒綜合指數（2012至2025年）擬合。本指數是獨立計算的，並不是該綜合指數。在擬合時未用過的15個月數據中，兩者一般相差約${Math.round(doc.typicalError)}點，而在最低位時本指數會偏高幾點。`)}</li>
<li>${t(`Zones: pessimism below ${doc.cuts[0]} and optimism above ${doc.cuts[1]} are the bottom and top quarter of the gauge’s own readings since 2015.`, `分區：${doc.cuts[0]}以下為悲觀、${doc.cuts[1]}以上為樂觀，即本指數自2015年以來讀數的最低和最高四分之一。`)}</li>
<li>${t('Updated automatically every weekday morning. No AI writes or changes the number.', '每個工作日早上自動更新。數字並非由AI撰寫或修改。')}</li>
</ul></div><div><h2>${t('Sources', '資料來源')}</h2><ul class="ml-src">
<li>${t('Cboe daily options statistics: equity, total and index put/call ratios', 'Cboe每日期權統計：股票、總體和指數認沽認購比率')} <span class="ml-date" data-asof="${inp.putCallAsOf}" data-stale="${SENTIMENT_STALE_DAYS}">(${t('as of', '截至')} ${f.date(inp.putCallAsOf)})</span> <a href="https://www.cboe.com/us/options/market_statistics/daily/" rel="noopener noreferrer">cboe.com</a></li>
<li>${t('Daily closing prices of the S&P 500, its volatility indices and exchange-traded funds used as market measures', '標普500指數、其波幅指數及用作市場指標的交易所買賣基金的每日收市價')} <span class="ml-date" data-asof="${doc.asOf}" data-stale="${SENTIMENT_STALE_DAYS}">(${t('as of', '截至')} ${f.date(doc.asOf)})</span> <a href="https://finance.yahoo.com/" rel="noopener noreferrer">finance.yahoo.com</a></li>
<li>${t('AAII Investor Sentiment Survey, weekly', 'AAII投資者情緒調查（每週）')} <span class="ml-date" data-asof="${sv.published}" data-stale="10">(${t('week ending', '截至')} ${f.date(sv.weekEnding)})</span> <a href="https://www.aaii.com/sentimentsurvey" rel="noopener noreferrer">aaii.com</a></li>
</ul></div></section>`;
}

/** A short panel for /markets that links to the gauge page. */
export function sentimentTeaser(doc, lang, link) {
  if (!sentimentValid(doc)) return '';
  const t = (en, zh) => (lang === 'zh' ? zh : en);
  return `<section class="ml-section" aria-labelledby="sg-teaser"><div class="ml-panel"><h2 id="sg-teaser" class="ml-ai__head">${t('Short-term sentiment gauge:', '短期市場情緒指數：')} ${one(doc.value)} · ${zoneName(doc.zone, lang)}</h2><p>${esc(takeaway(doc, lang))}</p><p><a class="ml-btn ml-btn--small ml-btn--quiet" href="${link}">${t('See the gauge and its history', '查看指數和歷史數據')}</a></p></div></section>`;
}

import { mkdir, copyFile, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { project, DEFAULTS, MODEL_CONVENTION_VERSION } from '../src/model.js';
import { growthCoverage, growthIsStale } from '../src/growth-data.js';
import { fiveYearGrowthPath, growthPathLabel } from '../src/five-year-growth.js';
import { baselineForecast } from '../src/five-year-report.js';
import { updateHealth, checkTime } from '../src/update-status.js';
import { metricDisplay, canCompareHistory, historicalAssessment, valuationReference, valuationReferenceLabel, metricDateBasis } from '../src/valuation-policy.js';
import { validateFeed, historyCoverage } from '../src/index-data.js';
import { buildResearch, publishedAt, planningChartCount } from './build-research.mjs';
import { planningGuides } from '../src/planning-guides.js';
import { buildBankResearch, bankNavigation } from './build-bank-research.mjs';
await rm('dist', { recursive: true, force: true });
await rm('.build', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
const m = project(DEFAULTS);
const pct = x => (x * 100).toFixed(2) + '%';
let html = await readFile('src/valuations.html', 'utf8');
html = html.replace('{{INDEX_EXPLORER}}', await readFile('src/index-explorer.html', 'utf8'));
const feed = validateFeed(JSON.parse(await readFile('data/indices.json', 'utf8')));
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// The full catalogue lives in /research/ and search. Keep the homepage a
// manageable preview so the methodology and footer remain easy to reach.
html = html.replace('{{RESEARCH_GUIDES}}', planningGuides.slice(0, 6).map(guide => `<article><h3><a href="/research/${guide.slug}">${esc(guide.title)}</a></h3><p>${esc(guide.description)}</p></article>`).join(''));
html = html.replaceAll('{{PLANNING_GUIDE_COUNT}}',planningGuides.length).replaceAll('{{PLANNING_CHART_COUNT}}',planningChartCount);
const metric = value => value == null ? '—' : value.toFixed(2) + '×';
const dated = value => value ? new Date(value).toLocaleDateString('en-GB', { timeZone: value.includes('T') ? 'America/Vancouver' : 'UTC', day:'numeric', month:'short', year:'numeric' }) : 'Not connected';
const observed = feed.indices.filter(row => row.forwardPE != null).length;
const indexButtons = feed.indices.map(row => `<button type="button" class="index-choice" data-index="${row.id}" aria-pressed="${row.id === 'sp500'}" disabled><span>${esc(row.name)}<small>${esc(row.region)}</small></span><strong>${metricDisplay(row,'forwardPE')}</strong></button>`).join('');
const tableRows = feed.indices.map(row => `<tr><th scope="row"><button type="button" data-index="${row.id}" disabled>${esc(row.name)}</button></th><td>${metricDisplay(row,'forwardPE')}</td><td>${metricDisplay(row,'mean10YearForwardPE')}${row.meanAsOf ? `<small>${dated(row.meanAsOf)}</small>` : ''}</td><td>${metricDisplay(row,'dividendYield')}</td><td>${row.growthForecast?.estimates.map(p => `${esc(p.periodLabel || p.year)}: ${p.growth}%`).join('<br>') || '—'}${row.growthForecast ? `<small>${esc(row.growthForecast.forecastType)} · ${dated(row.growthForecast.asOf)}</small>` : ''}</td><td>${dated(row.asOf)}</td></tr>`).join('');
const fiveYearRows = feed.indices.map(row => { const model=baselineForecast(row), path=fiveYearGrowthPath(row),ref=valuationReference(row,model?.input || {}); return `<tr><th scope="row">${esc(row.name)}<small>Valuation · ${dated(row.asOf)}</small><small>${growthPathLabel(path)}${!model?" · cash return unavailable":""}</small><small>Exit basis · ${esc(valuationReferenceLabel(ref))}</small></th>${path.points.map(p=>`<td>${p.growth===''||p.growth==null?'—':Number(p.growth).toFixed(2)+'%'}<small>${p.year} · ${esc(p.basis)}</small></td>`).join('')}<td>${metricDisplay(row,'dividendYield')}<small>${dated(row.yieldAsOf)}${row.id==='stoxx600'?' · net spread, reference only':''}</small></td><td>${model?model.input.payout.toFixed(2)+'%':'—'}</td><td>${model?pct(model.epsCAGR):'—'}</td><td>${model?pct(model.cashIRR):'—'}</td><td>${model?model.last.cashWealth.toFixed(2):'—'}</td></tr>`; }).join('');
html=html.replaceAll('{{FIVE_YEAR_ROWS}}',fiveYearRows);
const first = feed.indices.find(row=>row.id==='sp500');
const comparison = canCompareHistory(first) ? 'Assessed compatible current and reported historical forward-P/E definitions. This comparison is not fair value or a forecast.' : historicalAssessment(first).reasons.join(' ');
const firstGrowth = first.growthForecast;
const initial = {DEFAULT_FORWARD_PE:metricDisplay(first,'forwardPE'),DEFAULT_FORWARD_DATE:metricDateBasis(first,'forwardPE')+' '+dated(first.asOf),DEFAULT_MEAN_PE:metricDisplay(first,'mean10YearForwardPE'),DEFAULT_MEAN_DATE:dated(first.meanAsOf),DEFAULT_YIELD:metricDisplay(first,'dividendYield'),DEFAULT_YIELD_NOTE:first.dividendYield==null?'Unavailable for this benchmark':'Separately dated yield · '+dated(first.yieldAsOf),DEFAULT_PREMIUM:canCompareHistory(first)?((first.forwardPE/first.mean10YearForwardPE-1)*100).toFixed(2)+'%':'—',DEFAULT_COMPARISON_NOTE:comparison,DEFAULT_SOURCE_LABEL:(first.source?.publisher||'Unavailable')+' · '+dated(first.asOf),DEFAULT_SOURCE_URL:first.source?.url||first.profileUrl,DEFAULT_GROWTH_STATUS:firstGrowth?firstGrowth.forecastType+' · observed '+dated(firstGrowth.asOf):'Unavailable',MODEL_CONVENTION_VERSION};
for(const [key,value] of Object.entries(initial))html=html.replaceAll('{{'+key+'}}',esc(value));
html=html.replaceAll('{{DEFAULT_GROWTH_ROWS}}',firstGrowth?firstGrowth.estimates.map(point=>`<tr><th scope="row">${esc(point.periodLabel||point.year)}</th><td>${esc(point.growth)}%</td></tr>`).join(''):'<tr><td colspan="2">No verified forecast available.</td></tr>');
for (const [key,value] of Object.entries({ INDEX_BUTTONS:indexButtons, INDEX_TABLE_ROWS:tableRows, COVERAGE_COUNT:`${observed} of ${feed.indices.length} benchmarks have sourced forward P/E`, SOURCE_CHECK_DATE:dated(feed.sourceCheckAt), HISTORY_COVERAGE:historyCoverage(feed), GROWTH_COVERAGE:growthCoverage(feed), SNAPSHOT_STATUS:esc(`Published ${checkTime(feed.publishedAt)}. ${updateHealth(feed).message} Loading a snapshot does not contact publishers.`) })) html = html.replaceAll(`{{${key}}}`, value);
for (const [key, value] of Object.entries({ PRICE_CAGR: pct(m.priceCAGR), CASH_IRR: pct(m.cashIRR), REINVEST_CAGR: pct(m.reinvestedCAGR), FINAL_PRICE: m.last.price.toFixed(2), DIVIDENDS: m.last.cumulativeDividend.toFixed(2), CASH_WEALTH: m.last.cashWealth.toFixed(2), REINVEST_WEALTH: m.last.reinvestedWealth.toFixed(2) })) html = html.replaceAll(`{{${key}}}`, value);
await writeFile('dist/valuations.html', html);
// Figures first (the cards import the generated module), then the meeting pages.
await import('./build-facts.mjs');
await import('./build-meeting.mjs');
const meetingPages = JSON.parse(await readFile('.build/meeting.json', 'utf8')).pages.en.filter(path => !['/', '/meeting', '/present', '/recap', '/design-system'].includes(path));
// Restore only the reviewed public article and its exact supporting assets.
const research = JSON.parse(await readFile('data/rbc-research-restoration.json', 'utf8'));
await mkdir('dist/research', { recursive: true });
for (const { file, sha256 } of research.files) {
  if (!/^(?:royal-bank-valuation\.html|rbc-[a-z-]+\.(?:js|css|csv|json))$/.test(file)) throw Error('Unexpected research asset: ' + file);
  const bytes = await readFile('src/research/' + file);
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('Research restoration hash mismatch: ' + file);
  await writeFile('dist/research/' + file, file === 'royal-bank-valuation.html' ? bytes.toString('utf8').replaceAll('href="/research/royal-bank-valuation" aria-current="page"','href="/research/banks" aria-current="page"').replace('</head>','<link rel="stylesheet" href="/research/banks/banks.css"></head>').replace('<main>', bankNavigation + '<main>') : bytes);
}
for (const file of ['site-theme.css', 'style.css', 'index-desk.css', 'workbench.css', 'growth.css', 'scenario-state.js', 'dividend-policy.js', 'five-year-growth.js', 'five-year-report.js', 'growth-data.js', 'valuation-policy.js', 'snapshot-client.js', 'update-status.js', 'app.js', 'model.js', 'index-data.js', 'favicon.svg', 'social.svg']) await copyFile('src/' + file, 'dist/' + file);
await mkdir('dist/data', { recursive: true });
for (const file of ['indices.json','source-definitions.json','model-conventions.json']) await copyFile('data/'+file,'dist/data/'+file);
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://tickerlantern.com/sitemap.xml\n');
const researchPaths = [...await buildResearch(), ...await buildBankResearch()];
await writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://tickerlantern.com/</loc></url><url><loc>https://tickerlantern.com/valuations</loc></url>'+meetingPages.map(path => `<url><loc>https://tickerlantern.com${path}</loc></url>`).join('')+'<url><loc>https://tickerlantern.com/research/royal-bank-valuation</loc><lastmod>2026-10-18</lastmod></url>'+researchPaths.map(path => `<url><loc>https://tickerlantern.com${path}</loc><lastmod>${publishedAt}</lastmod></url>`).join('')+'</urlset>');
await copyFile('src/404.html', 'dist/404.html');
await writeFile('dist/_headers', '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: default-src \'self\'; script-src \'self\'; style-src \'self\'; img-src \'self\' data:; font-src \'self\'; connect-src \'self\'; object-src \'none\'; base-uri \'self\'; frame-ancestors \'none\'\n');
console.log('Built static report. Illustrative baseline:', JSON.stringify({ priceCAGR: m.priceCAGR, cashIRR: m.cashIRR, reinvestedCAGR: m.reinvestedCAGR }));
await writeFile('dist/_headers', await readFile('dist/_headers', 'utf8') + '/research/*\n  Cache-Control: no-cache\n');

await import('./build-seo.mjs');
await import('./build-search.mjs');
if (!process.env.TL_EN_ONLY) {
  await import('./build-zh.mjs');
}
// Header, footer, manifest and offline worker go on last, over every page.
await import('./build-shell.mjs');

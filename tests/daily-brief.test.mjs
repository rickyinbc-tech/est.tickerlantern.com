// The daily brief page: labelled AI education, every event linked to its source,
// risks beside the reasons to stay invested, escaped, and an empty state until
// the first brief is written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dailyBody as weeklyBody, dailyValid as weeklyValid, dailyTeaser } from '../src/meet/daily.js';

const part = (zh) => ({
  headline: zh ? '利率不變，市場一週平靜' : 'Rates on hold & a calm week <b>',
  intro: zh ? '本週有三件大事。' : 'Three events shaped the week.',
  events: [{ title: zh ? '利率維持' : 'Rate held', happened: zh ? '央行維持利率。' : 'The bank held.', meaning: zh ? '借貸成本不變。' : 'Costs unchanged.', sources: [1] }],
  longTerm: [zh ? '長線計劃不變。' : 'Plans unchanged.'],
  positives: [zh ? '盈利長遠增長。' : 'Earnings grow over time.'],
  risks: [zh ? '通脹可能高企。' : 'Inflation could stay high.'],
  habits: [zh ? '重新平衡。' : 'Rebalance to a target mix.']
});
const doc = () => ({ schemaVersion: 1, generatedAt: '2026-12-07T12:30:00Z', asOf: '2026-12-07', en: part(false), zh: part(true), sources: [{ id: 1, title: 'Policy rate', url: 'https://www.example.ca/rates', published: 'December 3, 2026' }] });

test('the brief is shown only when complete and every event cites a listed https source', () => {
  assert.ok(weeklyValid(doc()));
  for (const broken of [null, { ...doc(), schemaVersion: 2 }, { ...doc(), zh: undefined }, { ...doc(), sources: [{ id: 1, title: 'x', url: 'http://www.example.ca' }] }]) {
    assert.equal(weeklyValid(broken), false);
    assert.match(weeklyBody(broken, 'en'), /first daily brief appears after the next morning update/);
  }
  const d = doc(); d.en.events[0].sources = [7];
  assert.equal(weeklyValid(d), false);
});

test('labelled, dated, escaped, sourced, with risks beside the reasons to stay invested', () => {
  const en = weeklyBody(doc(), 'en'), zh = weeklyBody(doc(), 'zh');
  assert.match(en, /AI summary/); assert.match(en, /Education, not advice/); assert.match(en, /data-asof="2026-12-07" data-stale="3"/);
  assert.match(en, /Rates on hold &amp; a calm week &lt;b&gt;/);
  assert.match(en, /<a href="https:\/\/www\.example\.ca\/rates" rel="noopener noreferrer">example\.ca<\/a>/);
  assert.match(en, /Why many long-term investors stay invested[\s\S]*Risks worth watching/);
  assert.match(zh, /AI摘要/); assert.match(zh, /並非投資建議/); assert.match(zh, /值得留意的風險/);
  assert.doesNotMatch(en + zh, / style="|<script/);
});

test('sectors, outlook and watch list render when present, with both sector panels the same size', () => {
  const d = doc();
  for (const [lang, zh] of [['en', false], ['zh', true]]) {
    d[lang].events[0].outlook = zh ? '如果通脹回落，利率或可維持。' : 'If inflation eases, rates could hold.';
    d[lang].tailwinds = [{ sector: 'financials', why: zh ? '息差穩定。' : 'Margins hold.' }];
    d[lang].headwinds = [{ sector: 'real_estate', why: zh ? '借貸成本高。' : 'Borrowing stays costly.' }];
    d[lang].watch = [zh ? '週三議息。' : 'Wednesday rate decision.'];
  }
  assert.ok(weeklyValid(d));
  const en = weeklyBody(d, 'en'), zh = weeklyBody(d, 'zh');
  assert.match(en, /What it could mean ahead:/); assert.match(en, /How a long-term investor might see it:/);
  assert.match(en, /Tend to benefit[\s\S]*<strong>Financials<\/strong>[\s\S]*Tend to face pressure[\s\S]*<strong>Real estate<\/strong>/);
  assert.match(en, /not a forecast/); assert.match(en, /What to watch next/);
  assert.match(zh, /對後市可能有何影響/); assert.match(zh, /傾向受惠[\s\S]*金融[\s\S]*傾向受壓[\s\S]*房地產/); assert.match(zh, /接下來留意/);
  const teaser = dailyTeaser(d, 'zh', '/zh/daily-brief');
  assert.match(teaser, /每日簡報/); assert.match(teaser, /傾向受惠：金融/); assert.match(teaser, /href="\/zh\/daily-brief"/);
  assert.equal(dailyTeaser(null, 'en', '/daily-brief'), '');
  d.en.tailwinds = [{ sector: 'banks', why: 'x' }];
  assert.equal(weeklyValid(d), false, 'unknown sector keys are refused');
  assert.match(weeklyBody(doc(), 'en'), /For long-term investors:/, 'briefs written before 5 Dec still render');
});

test('the built page exists in both languages and matches the committed brief', async () => {
  if (!existsSync('dist/daily-brief.html')) return;
  const brief = existsSync('data/daily-brief.json') ? JSON.parse(await readFile('data/daily-brief.json', 'utf8')) : null;
  for (const file of ['dist/daily-brief.html', 'dist/zh/daily-brief.html']) {
    const html = await readFile(file, 'utf8');
    assert.equal(html.includes('ml-week__events'), weeklyValid(brief), file);
  }
});

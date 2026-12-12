// The short-term sentiment gauge page (/sentiment): shown only when the data file
// is complete, labelled as a model and not advice, dated and sourced, the worst
// outcome beside the average in the history table, and nothing inline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { sentimentBody, sentimentValid, sentimentTeaser } from '../src/meet/sentiment.js';

const days = n => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2026, 0, 2) + i * 86400000).toISOString().slice(0, 10), 30 + (i % 40)]);
const zone = (mean, worst) => ({ days: 100, mean, up: 0.7, worst, best: 0.2 });
function doc() {
  const recent = days(60), weekly = days(30);
  return {
    schemaVersion: 1, asOf: recent.at(-1)[0], value: 35.9, zone: 'pessimism', cuts: [42, 63], typicalError: 6.2, surveyIncluded: true,
    change: { week: -7.3, month: 1.8 }, families: { price: 6, putcall: 40, survey: 73 },
    survey: { published: '2026-02-26', weekEnding: '2026-02-25', spread: 5.7, bullish: 41.5, bearish: 35.8 },
    inputs: { sp500: 7066.17, vix: 23.25, equityPutCall: 0.58, totalPutCall: 0.91, putCallAsOf: recent.at(-1)[0] },
    recent, weekly, statsFrom: '2015-10-16',
    forward: Object.fromEntries(['1m', '3m'].map(h => [h, { deep: zone(0.08, -0.03), pessimism: zone(0.0595, -0.1766), neutral: zone(0.03, -0.2), optimism: zone(0.02, -0.3), all: zone(0.0328, -0.302) }]))
  };
}

test('the page is shown only for a complete reading', () => {
  assert.ok(sentimentValid(doc()));
  for (const broken of [null, { ...doc(), schemaVersion: 2 }, { ...doc(), value: 120 }, { ...doc(), zone: 'panic' }, { ...doc(), families: { mood: 50 } }, { ...doc(), recent: days(5) }, { ...doc(), asOf: '2026-01-01' }]) {
    assert.equal(sentimentValid(broken), false);
    assert.match(sentimentBody(broken, 'en'), /first reading appears after the next weekday update/);
    assert.equal(sentimentTeaser(broken, 'en', '/sentiment'), '');
  }
});

test('labelled as a model and not advice, dated, sourced, with the worst outcome in the table', () => {
  const en = sentimentBody(doc(), 'en'), zh = sentimentBody(doc(), 'zh');
  assert.match(en, /Illustration from history/); assert.match(en, /Education, not advice, and not a forecast/);
  assert.match(en, /read 35\.9, in the pessimism zone \(below 42\), down 7\.3 points from a week earlier/);
  assert.match(en, /within 6\.2 points of a zone line/, 'a reading near a line is called borderline');
  assert.match(en, new RegExp(`data-asof="${doc().asOf}" data-stale="5"`));
  assert.match(en, /Worst 3 months/); assert.match(en, /−17\.7%/); assert.match(en, /not a reliable warning/);
  assert.match(en, /is not that composite/); assert.match(en, /No AI writes or changes the number/);
  for (const host of ['cboe.com', 'finance.yahoo.com', 'aaii.com']) assert.match(en, new RegExp(`rel="noopener noreferrer">${host.replace('.', '\\.')}</a>`));
  assert.match(zh, /歷史數據示意/); assert.match(zh, /並非投資建議/); assert.match(zh, /屬於悲觀區（42以下）/); assert.match(zh, /最差的3個月/);
  assert.match(en, /<svg[^>]* role="img"/); assert.equal((en.match(/<svg/g) || []).length, 6, "each chart drawn wide and narrow");
  assert.doesNotMatch(en + zh, / style="|<script|data-tip=/);
  const teaser = sentimentTeaser(doc(), 'zh', '/zh/sentiment');
  assert.match(teaser, /短期市場情緒指數：/); assert.match(teaser, /href="\/zh\/sentiment"/);
});

test('the survey line falls back to the spread when the shares are not stored', () => {
  const d = doc(); d.survey.bullish = null; d.survey.bearish = null; d.surveyIncluded = false;
  const en = sentimentBody(d, 'en');
  assert.match(en, /bullish minus bearish \+5\.7 points/); assert.match(en, /investor survey is out of date/);
});

test('the built page matches the committed reading in both languages', async () => {
  if (!existsSync('dist/sentiment.html') || !existsSync('data/sentiment-gauge.json')) return;
  const data = JSON.parse(await readFile('data/sentiment-gauge.json', 'utf8'));
  for (const file of ['dist/sentiment.html', 'dist/zh/sentiment.html']) {
    const html = await readFile(file, 'utf8');
    assert.equal(html.includes('ml-take'), sentimentValid(data), file);
    if (sentimentValid(data)) assert.ok(html.includes(data.value.toFixed(1)), file);
  }
  const markets = await readFile('dist/markets.html', 'utf8');
  assert.equal(markets.includes('href="/sentiment"'), sentimentValid(data));
});

// The AI note on the Markets page: shown only while it matches the readings the
// card shows, labelled as AI-written education, escaped, and in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { commentaryHTML, commentaryMatches, comparableRows } from '../src/meet/commentary.js';
import { MARKET } from '../src/meet/facts.js';

const note = (rows = comparableRows(MARKET)) => ({
  schemaVersion: 1, generatedAt: '2026-12-05T23:40:00Z', model: 'claude-sonnet-5-5',
  en: { headline: 'Most of these markets sit below their ten-year averages', points: ['First point & <b>escaped</b>.', 'A valuation gap says little about the next year or two.'] },
  zh: { headline: '大部分市場的估值低於十年平均', points: ['第一點。', '估值差距對未來一兩年的走勢參考價值不大。'] },
  inputs: { rows }
});

test('the note shows only while every reading it used matches the card', () => {
  assert.ok(commentaryMatches(note(), MARKET));
  const rows = comparableRows(MARKET);
  if (rows.length) {
    assert.equal(commentaryMatches(note(rows.slice(1)), MARKET), false, 'a missing reading hides the note');
    assert.equal(commentaryMatches(note([{ ...rows[0], pe: rows[0].pe + 0.1 }, ...rows.slice(1)]), MARKET), false, 'a changed reading hides the note');
  }
  assert.equal(commentaryHTML(null, MARKET, 'en'), '');
  assert.equal(commentaryHTML({ ...note(), schemaVersion: 2 }, MARKET, 'en'), '');
  assert.equal(commentaryHTML({ ...note(), zh: undefined }, MARKET, 'zh'), '');
});

test('the note is labelled, dated, escaped and written in each language', () => {
  if (!comparableRows(MARKET).length) return;
  const en = commentaryHTML(note(), MARKET, 'en'), zh = commentaryHTML(note(), MARKET, 'zh');
  assert.match(en, /AI summary/); assert.match(en, /Education, not advice/); assert.match(en, /data-asof="2026-12-05" data-stale="7"/);
  assert.match(zh, /AI摘要/); assert.match(zh, /並非投資建議/); assert.match(zh, /大部分市場/);
  assert.match(en, /First point &amp; &lt;b&gt;escaped&lt;\/b&gt;\./);
  assert.doesNotMatch(en + zh, / style="|<script/);
});

test('the built Markets page carries the committed note exactly when it matches', async () => {
  if (!existsSync('data/market-commentary.json') || !existsSync('dist/markets.html')) return;
  const doc = JSON.parse(await readFile('data/market-commentary.json', 'utf8'));
  for (const [lang, file] of [['en', 'dist/markets.html'], ['zh', 'dist/zh/markets.html']]) {
    if (!existsSync(file)) continue;
    const html = await readFile(file, 'utf8'), shown = html.includes('aria-labelledby="ml-ai-title"'); // the daily-brief teaser shares the panel class
    assert.equal(shown, commentaryMatches(doc, MARKET), `${lang}: note shown only when it matches`);
  }
});

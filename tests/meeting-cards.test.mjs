// The conversation cards as data: the registry, the bilingual content written
// for each card, what a card returns for any input, and the helpers that
// carry a meeting in a link.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, cardById, cleanList, renderCard, normalize, changed, encodeList, decodeList } from '../src/meet/cards.js';
import { CONTENT, CHAPTERS, STAGES, KINDS, PLAYLISTS, PLAN, EXTRA_SOURCES } from '../src/meet/content.js';
import { GLOSSARY } from '../src/meet/glossary.js';
import { UI, href, cardPath } from '../src/meet/i18n.js';
import { FACTS, TAX } from '../src/meet/facts.js';
import * as fmt from '../src/meet/format.js';
import { textWidth, niceTicks } from '../src/meet/charts.js';
import { planningGuides } from '../src/planning-guides.js';

const CJK = /[一-鿿]/, both = (value, where) => { assert.ok(value && value.en && value.zh, where); assert.ok(!CJK.test(value.en), `${where}: Chinese in the English text`); assert.ok(CJK.test(value.zh), `${where}: no Chinese in the Chinese text`); };

test('26 cards, each with a unique address, a chapter, life stages and a label', () => {
  assert.equal(CARDS.length, 26);
  assert.equal(new Set(CARDS.map(card => card.id)).size, 26);
  assert.deepEqual(Object.keys(CONTENT).sort(), CARDS.map(card => card.id).sort());
  const slugs = CARDS.map(card => CONTENT[card.id].slug);
  assert.equal(new Set(slugs).size, 26);
  for (const slug of slugs) assert.match(slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  const chapters = new Set(CHAPTERS.map(ch => ch.id)), stages = new Set(STAGES.map(s => s.id));
  assert.equal(CHAPTERS.length, 6);
  for (const ch of CHAPTERS) { both(ch.title, ch.id); both(ch.blurb, ch.id); assert.ok(CARDS.some(card => CONTENT[card.id].chapter === ch.id), `chapter ${ch.id} is empty`); }
  for (const card of CARDS) {
    const info = CONTENT[card.id];
    assert.ok(chapters.has(info.chapter), card.id);
    assert.ok(info.stages.length && info.stages.every(s => stages.has(s)), card.id);
    assert.ok(KINDS[card.kind], `${card.id}: unknown label ${card.kind}`);
    assert.equal(cardById(card.id), card);
  }
  for (const kind of Object.values(KINDS)) { both(kind.label, 'kind'); both(kind.note, 'kind'); }
  // Every life stage has cards to offer.
  for (const stage of STAGES) assert.ok(CARDS.filter(card => CONTENT[card.id].stages.includes(stage.id)).length >= 8, stage.id);
});

test('each card is written out in English and Traditional Chinese, with advisor notes', () => {
  for (const card of CARDS) {
    const info = CONTENT[card.id], n = info.notes;
    both(info.q, card.id); both(info.short, card.id);
    // The headline is the client's own question, in quotation marks of the language.
    assert.match(info.q.en, /^“.+[?.!]”$/, card.id); assert.match(info.q.zh, /^「.+[？。！]」$/, card.id);
    assert.ok(info.q.en.length <= 60, `${card.id}: question too long for a heading`);
    both(n.say, card.id); both(n.ask, card.id); both(n.avoid, card.id);
    assert.ok(n.say.en.split(/\s+/).length <= 140, `${card.id}: talking point too long to say in a minute`);
    assert.ok(n.objections.length >= 2, card.id);
    for (const [question, answer] of n.objections) { both(question, card.id); both(answer, card.id); }
    assert.ok(n.think.length >= 1 && n.think.length <= 3, card.id);
    for (const line of n.think) both(line, card.id);
    // Sources resolve to a published figure, a data series, a tax table or a named extra source.
    // Only a card built purely from the inputs on screen may have no outside source.
    assert.ok(info.sources.length || card.kind === 'hypothetical', card.id);
    for (const key of info.sources) assert.ok(FACTS.facts[key] || FACTS.datasets[key] || key.startsWith('tax:') && TAX[key.slice(4)] || EXTRA_SOURCES[key], `${card.id}: unknown source ${key}`);
    // Further reading: two or three Library guides, chosen by hand, that exist.
    assert.ok(info.find.length >= 2 && info.find.length <= 3, card.id);
    for (const slug of info.find) assert.ok(planningGuides.some(g => g.slug === slug), `${card.id}: no Library guide at ${slug}`);
  }
});

test('nothing in the client-facing wording promises a result or tells anyone to buy or sell', () => {
  const promises = /\bguarantee[ds]? (?:a |an |the )?(?:return|profit|gain)|\bwill (?:definitely|certainly|always) (?:rise|grow|recover|go up)|\brisk-free\b|\bcan(?:'|’)t lose\b|\byou should (?:buy|sell)\b|\bwe recommend (?:buying|selling)\b|\bbest fund\b/i;
  const zhPromises = /保證回報|穩賺|一定會升|必定回升|零風險|包賺|你應該買入|你應該賣出/;
  for (const card of CARDS) for (const lang of ['en', 'zh']) {
    const view = renderCard(card, {}, { lang }), info = CONTENT[card.id];
    const text = [view.take, ...view.assume, info.q[lang], info.short[lang], ...info.notes.think.map(t => t[lang])].join(' ');
    assert.doesNotMatch(text, lang === 'en' ? promises : zhPromises, `${card.id} ${lang}`);
  }
});

test('every card draws a chart, a takeaway, a table and its assumptions in both languages', () => {
  for (const card of CARDS) for (const lang of ['en', 'zh']) for (const w of [1100, 720, 340]) {
    const view = renderCard(card, {}, { lang, w });
    const where = `${card.id} ${lang} ${w}`;
    assert.ok(view.take.length > 40, where);
    if (lang === 'zh') assert.ok(CJK.test(view.take), where); else assert.ok(!CJK.test(view.take), where);
    assert.match(view.chart, /^<svg[^>]* role="img"/, where);
    assert.match(view.chart, /<title[^>]*>[^<]+<\/title><desc[^>]*>[^<]+<\/desc>/, where);
    // CSP: classes only, never inline styles or scripts.
    assert.doesNotMatch(view.chart, / style=|<script|on[a-z]+=/, where);
    assert.doesNotMatch(view.chart + view.take + JSON.stringify(view.table), /NaN|undefined|Infinity|\[object/, where);
    assert.ok(view.table.caption && view.table.head.length >= 2 && view.table.rows.length >= 2, where);
    for (const row of view.table.rows) assert.equal(row.length, view.table.head.length, where);
    assert.ok(view.assume.length >= 2, where);
    // No more than three colours carry data in one chart.
    const colours = new Set([...view.chart.matchAll(/ml-k-(s[0-9])/g)].map(m => m[1]));
    assert.ok(colours.size <= 4, `${where}: ${[...colours]}`);
    assert.ok([...colours].filter(c => c !== 's0').length <= 3, where);
  }
});

test('the same numbers appear in both languages', () => {
  // Dollar amounts and percentages in the takeaway must match between the two editions.
  // Hong Kong Chinese says 兩成 for 20% of a home price; it counts as the same figure.
  const figures = text => [...text.replace(/兩成/g, '20%').matchAll(/\$\d[\d,]*(?:\.\d+)?|[+−-]?\d+(?:\.\d+)?%/g)].map(m => m[0].replace('−', '-').replace(/,$/, '')).sort();
  for (const card of CARDS) {
    const states = [{}]; const first = Object.entries(card.inputs)[0];
    if (first && first[1].type !== 'pick') states.push({ [first[0]]: String(first[1].max) });
    for (const raw of states) assert.deepEqual(figures(renderCard(card, raw, { lang: 'zh' }).take), figures(renderCard(card, raw, { lang: 'en' }).take), `${card.id} ${JSON.stringify(raw)}`);
  }
});

test('a card has at most three controls in view; the rest sit under More settings', () => {
  for (const card of CARDS) {
    const inputs = Object.entries(card.inputs), main = inputs.filter(([, spec]) => !spec.more);
    assert.ok(main.length <= 3, `${card.id} shows ${main.length} controls`);
    for (const [key, spec] of inputs) {
      both(typeof spec.label === 'string' ? { en: spec.label, zh: '中' + spec.label } : spec.label, `${card.id}.${key}`);
      if (spec.type === 'pick') { assert.ok(spec.options.some(o => o.v === spec.def), `${card.id}.${key}`); continue; }
      assert.ok(spec.min <= spec.def && spec.def <= spec.max && spec.step > 0, `${card.id}.${key}`);
      // The default sits on a step, so Reset returns exactly to it.
      assert.ok(Math.abs((spec.def - spec.min) / spec.step - Math.round((spec.def - spec.min) / spec.step)) < 1e-9, `${card.id}.${key}`);
    }
  }
});

test('inputs are clamped, snapped to their step and never trusted', () => {
  const gic = cardById('gic');
  assert.deepEqual(normalize(gic, {}), { amount: 50000, years: 5, ret: 5, account: 'nonreg', gicRate: 3.25, income: 90000 });
  const wild = normalize(gic, { amount: '1e99', years: '-4', ret: 'abc', account: '<script>', gicRate: '3.26', income: '90,000' });
  assert.equal(wild.amount, gic.inputs.amount.max); assert.equal(wild.years, gic.inputs.years.min); assert.equal(wild.ret, 5); assert.equal(wild.account, 'nonreg');
  assert.ok(Math.abs(wild.gicRate - 3.25) < 1e-9); assert.equal(wild.income, 90000);
  assert.deepEqual(changed(gic, normalize(gic, {})), {});
  assert.deepEqual(changed(gic, normalize(gic, { years: '10' })), { years: 10 });
  // Any input still produces a finished card.
  let seed = 5; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const card of CARDS) for (let i = 0; i < 25; i++) {
    const raw = {}; for (const [key, spec] of Object.entries(card.inputs)) raw[key] = spec.type === 'pick' ? spec.options[Math.floor(rand() * spec.options.length)].v : String(i % 5 === 0 ? (rand() < 0.5 ? -1e12 : 1e12) : spec.min + rand() * (spec.max - spec.min));
    const view = renderCard(card, raw, { lang: i % 2 ? 'zh' : 'en', w: 700 });
    assert.doesNotMatch(JSON.stringify(view), /NaN|undefined|Infinity|\[object/, `${card.id} ${JSON.stringify(raw)}`);
    assert.ok(view.take && view.assume.length, card.id);
  }
});

test('a meeting travels in a link: cards and changed numbers only', () => {
  const items = [{ id: 'gic', raw: { amount: 80000, years: 10 } }, { id: 'drop', raw: {} }];
  const text = encodeList(items);
  assert.equal(text, 'gic~amount=80000~years=10,drop');
  assert.deepEqual(decodeList(text), [{ id: 'gic', raw: { amount: '80000', years: '10' } }, { id: 'drop', raw: {} }]);
  // A link carries at most twelve cards; malformed entries are dropped when it is read.
  assert.deepEqual(decodeList('nope,gic~years=3,../etc').map(x => x.id), ['nope', 'gic']);
  assert.equal(decodeList(Array(30).fill('drop').join(',')).length, 12);
  assert.deepEqual(decodeList(''), []); assert.deepEqual(decodeList(null), []);
  // Before a list is used or saved, unknown cards go and only the inputs a card defines survive,
  // as numbers or one of its choices. A link therefore cannot carry free text such as a name.
  assert.deepEqual(cleanList(decodeList('nope,gic~client=Jane~amount=60000~years=5~account=<script>,drop~note=call%20Jane')), [{ id: 'gic', raw: { amount: 60000 } }, { id: 'drop', raw: {} }]);
  assert.equal(encodeList(cleanList(decodeList('gic~client=Jane~amount=60000,drop'))), 'gic~amount=60000,drop');
});

test('seven meeting playlists and the Plan hub use real cards', () => {
  assert.equal(PLAYLISTS.length, 7);
  for (const list of PLAYLISTS) { both(list.title, list.id); assert.ok(list.cards.length >= 4 && list.cards.length <= 8, list.id); for (const id of list.cards) assert.ok(cardById(id), `${list.id}: ${id}`); assert.equal(new Set(list.cards).size, list.cards.length, list.id); }
  for (const id of PLAN) assert.ok(cardById(id), id);
  // Every card can be reached from a playlist or the Plan hub or the home page list (all cards are listed there).
  assert.ok(new Set(PLAYLISTS.flatMap(list => list.cards)).size >= 18);
});

test('glossary and phrasebook: about 80 terms in English, Chinese and spoken Cantonese', () => {
  assert.ok(GLOSSARY.length >= 80 && GLOSSARY.length <= 90);
  assert.equal(new Set(GLOSSARY.map(term => term.en)).size, GLOSSARY.length);
  let cantonese = 0;
  for (const term of GLOSSARY) {
    assert.ok(term.en && CJK.test(term.zh), term.en);
    both(term.plain, term.en);
    assert.ok(CJK.test(term.say), term.en);
    assert.ok(term.plain.en.split(/\s+/).length <= 40, `${term.en}: definition too long`);
    if (/[係嘅唔咗嚟啲喺佢哋冇]/.test(term.say)) cantonese++;
  }
  assert.ok(cantonese >= GLOSSARY.length * 0.9, `only ${cantonese} say-aloud lines read as Cantonese`);
  for (const must of ['TFSA', 'RRSP', 'RRIF', 'FHSA', 'RESP', 'GIC', 'CPP', 'OAS', 'MER']) assert.ok(GLOSSARY.some(term => term.short === must || term.en.includes(must)), must);
});

test('interface wording exists in both languages with the same keys', () => {
  const keys = value => Object.entries(value).flatMap(([key, v]) => (v && typeof v === 'object' ? keys(v).map(k => key + '.' + k) : [key])).sort();
  assert.deepEqual(keys(UI.zh), keys(UI.en));
  const walk = (en, zh, path) => { for (const key of Object.keys(en)) { if (typeof en[key] === 'object') walk(en[key], zh[key], path + key + '.'); else if (!['brand', 'otherLang', 'otherLangTitle'].includes(key)) { assert.ok(!CJK.test(en[key]), path + key); assert.ok(CJK.test(zh[key]) || /^[A-Z0-9 /&·-]+$/.test(zh[key]), path + key); } } };
  walk(UI.en, UI.zh, '');
  assert.equal(href('/plan', 'zh'), '/zh/plan'); assert.equal(href('/', 'zh'), '/zh/'); assert.equal(href('/plan', 'en'), '/plan'); assert.equal(cardPath('x'), '/conversations/x');
});

test('numbers are formatted the Canadian way, identically on every device', () => {
  assert.equal(fmt.money(1234567.4), '$1,234,567'); assert.equal(fmt.money(-2500), '−$2,500'); assert.equal(fmt.money2(1507.65), '$1,507.65'); assert.equal(fmt.money(0), '$0');
  // Computed amounts in a sentence are rounded so they read as estimates.
  assert.equal(fmt.moneyNear(56112.44), '$56,100'); assert.equal(fmt.moneyNear(999.6), '$1,000'); assert.equal(fmt.moneyNear(4321), '$4,320'); assert.equal(fmt.moneyNear(1234567), '$1,235,000'); assert.equal(fmt.moneyNear(87.4), '$87');
  assert.equal(fmt.moneyShort(12000, 'en'), '$12K'); assert.equal(fmt.moneyShort(1250000, 'en'), '$1.25M'); assert.equal(fmt.moneyShort(120000, 'zh'), '$12萬'); assert.equal(fmt.moneyShort(150000000, 'zh'), '$1.5億');
  assert.equal(fmt.pct(0.0325, 2), '3.25%'); assert.equal(fmt.pct(-0.334, 0), '−33%'); assert.equal(fmt.pct(0.05, 0, true), '+5%'); assert.equal(fmt.pct(0, 0, true), '0%');
  assert.equal(fmt.date('2026-11-30', 'en'), '30 November 2026'); assert.equal(fmt.date('2026-11-30', 'zh'), '2026年11月30日');
  assert.equal(fmt.years(1, 'en'), '1 year'); assert.equal(fmt.years(5, 'en'), '5 years'); assert.equal(fmt.years(5, 'zh'), '5年'); assert.equal(fmt.months(1, 'en'), '1 month');
  assert.equal(fmt.span(57, 'en'), '4 years 9 months'); assert.equal(fmt.span(12, 'en'), '1 year'); assert.equal(fmt.span(57, 'zh'), '4年9個月');
  assert.equal(fmt.esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  assert.equal(fmt.L({ en: 'a', zh: '甲' }, 'zh'), '甲'); assert.equal(fmt.L('plain', 'zh'), 'plain');
});

test('chart helpers: readable axis steps and a width estimate for labels', () => {
  for (const [lo, hi] of [[0, 97], [47900, 76400], [-0.41, 0.84], [0, 1], [500, 21000]]) {
    const ticks = niceTicks(lo, hi, 5);
    assert.ok(ticks.length >= 3 && ticks.length <= 8, `${lo}..${hi}: ${ticks}`);
    assert.ok(ticks[0] >= lo - 1e-9 && ticks.at(-1) <= hi + 1e-9, `${lo}..${hi}: ${ticks}`);
    const step = ticks[1] - ticks[0]; for (let i = 2; i < ticks.length; i++) assert.ok(Math.abs(ticks[i] - ticks[i - 1] - step) < 1e-9 * Math.max(1, Math.abs(step)));
  }
  assert.ok(textWidth('資料庫', 16) > textWidth('abc', 16)); assert.ok(textWidth('wide label', 20) > textWidth('wide label', 12));
});

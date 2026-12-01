// The numbers behind the conversation cards, checked against formulas written
// out again here. Nothing in this file calls the function it is checking to
// produce the expected value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as M from '../src/meet/models.js';
import { FACTS, F, TAX } from '../src/meet/facts.js';
import { TAX_2026 } from '../src/planner-math.js';
import { tsxClose, TSX_START as START_YEAR } from '../src/planning-record-high-models.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const T = M.taxTable(TAX);

test('every published figure has a source, a date and both languages', async () => {
  const json = JSON.parse(await readFile('data/meeting/facts.json', 'utf8'));
  assert.equal(json.schema, 'tickerlantern-meeting-facts-v1');
  assert.match(json.reviewed, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Object.keys(json.facts).length >= 30);
  for (const [key, fact] of Object.entries(json.facts)) {
    assert.ok(fact.value != null, key);
    assert.ok(fact.unit && fact.unit_zh && fact.label.en && /[一-鿿]/.test(fact.label.zh), key);
    assert.ok(fact.source.length > 8, key);
    assert.match(fact.url, /^https:\/\/[a-z0-9.-]+\.(?:ca|com|org)\//, key);
    assert.match(fact.as_of, /^\d{4}-\d{2}-\d{2}$/, key);
    assert.ok(fact.as_of <= json.reviewed, `${key} was read after the review date`);
    assert.ok(fact.stale_after_days > 0, key);
    if (fact.note) assert.ok(/[一-鿿]/.test(fact.note_zh), key);
    // The module the cards import carries exactly the value in the JSON.
    assert.deepEqual(F[key], fact.value, key);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(FACTS.facts)), json.facts);
  for (const [key, set] of Object.entries(json.datasets)) assert.ok(set.label && set.label_zh && set.source && /^https:\/\//.test(set.url), key);
});

test('figures agree with the official amounts they were read from', () => {
  // Registered-plan limits for 2026 (CRA) and CESG (Government of Canada).
  assert.equal(F.tfsa_limit, 7000); assert.equal(F.tfsa_limit_next, 7500); assert.equal(F.rrsp_limit, 33810); assert.equal(F.rrsp_limit_next, 35390); assert.equal(F.rrsp_rate, 0.18);
  assert.equal(F.fhsa_annual, 8000); assert.equal(F.fhsa_lifetime, 40000); assert.equal(F.fhsa_lifetime, 5 * F.fhsa_annual); assert.equal(F.hbp_limit, 60000);
  assert.equal(F.cesg_rate * F.cesg_contribution_cap, 500); assert.equal(F.cesg_lifetime, 7200); assert.equal(F.resp_lifetime_contribution, 50000);
  // Starting CPP at 60 costs 36%, starting at 70 adds 42%; OAS deferred to 70 adds 36%.
  near(60 * F.cpp_early_reduction, 0.36); near(60 * F.cpp_late_increase, 0.42); near(60 * F.oas_deferral_increase, 0.36);
  assert.ok(F.cpp_average_65 < F.cpp_max_65); assert.ok(F.oas_65_74 < F.oas_75_plus); near(F.oas_75_plus / F.oas_65_74, 1.1, 1e-3);
  // RRIF minimums rise every year from 5.28% at 71 to 20% at 95.
  assert.equal(F.rrif_factors['71'], 0.0528); assert.equal(F.rrif_factors['95'], 0.2);
  for (let age = 72; age <= 95; age++) assert.ok(F.rrif_factors[age] > F.rrif_factors[age - 1], `RRIF factor at ${age}`);
  assert.equal(F.cdic_limit, 100000); assert.equal(F.inflation_target, 0.02);
});

test('the tax-year file matches the brackets the planner already used, and is in order', () => {
  assert.equal(TAX.tax_year, 2026); assert.equal(FACTS.tax_year, TAX.tax_year);
  for (const key of ['federal', 'bc']) {
    const list = TAX[key].brackets;
    assert.deepEqual(list.map(([top, rate]) => [top ?? Infinity, rate]), TAX_2026[key]);
    for (let i = 1; i < list.length; i++) { assert.ok(list[i][1] > list[i - 1][1], key); if (list[i][0] != null) assert.ok(list[i][0] > list[i - 1][0], key); }
    assert.equal(list.at(-1)[0], null);
    assert.match(TAX[key].url, /^https:\/\//); assert.match(TAX[key].as_of, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.equal(T.capitalGainsInclusion, 0.5);
});

test('progressive tax is the sum of each slice at its own rate', () => {
  // One dollar at a time: every bracket boundary is a whole dollar, so this is exact.
  const slow = (brackets, income) => { let tax = 0; for (let dollar = 0; dollar < income; dollar++) tax += brackets.find(([top]) => dollar < top)[1]; return tax; };
  for (const income of [0, 30000, 58523, 90000, 117045, 181440, 300000]) for (const key of ['federal', 'bc']) near(M.bracketTax(T[key], income), slow(T[key], income), 1e-9);
  // CAD 90,000 in BC: 14% and 20.5% federally, 5.6% and 7.7% provincially.
  near(M.bracketTax(T.federal, 90000), 58523 * 0.14 + (90000 - 58523) * 0.205);
  near(M.bracketTax(T.bc, 90000), 50363 * 0.056 + (90000 - 50363) * 0.077);
});

test('GIC card: the after-tax GIC value is plain compounding at the after-tax rate', () => {
  // Defaults: CAD 50,000 for 5 years at 3.25%, taxable income CAD 90,000 (20.5% + 7.7% on interest).
  const r = M.gicCompare({ amount: 50000, years: 5, gicRate: 0.0325, portfolio: 0.05, account: 'nonreg', income: 90000, T });
  near(r.rates.ordinary, 0.205 + 0.077); near(r.rates.capitalGains, 0.282 / 2);
  near(r.gic.at(-1).value, 50000 * (1 + 0.0325 * (1 - 0.282)) ** 5, 1e-9);
  // In a TFSA nothing is taxed: both sides are plain compounding, and the break-even return is the GIC rate.
  const tfsa = M.gicCompare({ amount: 50000, years: 5, gicRate: 0.0325, portfolio: 0.05, account: 'tfsa', income: 90000, T });
  near(tfsa.gic.at(-1).value, 50000 * 1.0325 ** 5); near(tfsa.mid.at(-1).value, 50000 * 1.05 ** 5); near(tfsa.breakEven, 0.0325, 1e-6);
  // The range is the middle return ± 1.2816 × yearly swing ÷ √years.
  const swing = M.balancedStats().vol;
  near(tfsa.highReturn, 0.05 + 1.2815515655 * swing / Math.sqrt(5)); near(tfsa.lowReturn, 0.05 - 1.2815515655 * swing / Math.sqrt(5));
  near(tfsa.low.at(-1).value, 50000 * (1 + tfsa.lowReturn) ** 5); near(tfsa.high.at(-1).value, 50000 * (1 + tfsa.highReturn) ** 5);
  assert.ok(r.low.at(-1).value < 50000 && r.high.at(-1).value > r.mid.at(-1).value && r.mid.at(-1).value > r.gic.at(-1).value);
  // Taxed yearly, the portfolio needs less than the GIC rate before tax but more than the GIC's after-tax rate.
  assert.ok(r.breakEven < 0.0325 && r.breakEven > 0.0325 * (1 - 0.282));
});

test('balanced portfolio swing comes from the stated weights, swings and correlations', () => {
  const { balanced: w, means, vols, corr } = M.ASSET_CLASSES;
  near(w.reduce((s, x) => s + x, 0), 1);
  let variance = 0, mean = 0;
  for (let i = 0; i < w.length; i++) { mean += w[i] * means[i]; for (let j = 0; j < w.length; j++) variance += w[i] * w[j] * vols[i] * vols[j] * corr[i][j]; }
  const stats = M.balancedStats();
  near(stats.mean, mean); near(stats.vol, Math.sqrt(variance));
  for (let i = 0; i < w.length; i++) { assert.equal(corr[i][i], 1); for (let j = 0; j < w.length; j++) assert.equal(corr[i][j], corr[j][i]); }
});

test('monthly saving: starting now against starting later', () => {
  // CAD 500 at each month-end for 30 years at 5% a year (effective): the future value of an annuity.
  const m = 1.05 ** (1 / 12) - 1, fv = (n) => 500 * ((1 + m) ** n - 1) / m;
  const r = M.waiting({ monthly: 500, delay: 5, rate: 0.05, years: 30 });
  near(r.endNow, fv(360), 1e-9); near(r.endLater, fv(300), 1e-9);
  assert.equal(r.paidNow, 500 * 360); assert.equal(r.paidLater, 500 * 300);
  assert.equal(r.later[5].value, 0); assert.ok(r.later[6].value > 0);
  // Five years of contributions (CAD 30,000) cost far more than CAD 30,000 at the end.
  assert.ok(r.endNow - r.endLater > 3 * (r.paidNow - r.paidLater));
});

test('fees: what a yearly fee leaves after compounding', () => {
  const r = M.feeDrag({ amount: 100000, years: 25, gross: 0.06, feeA: 0.02, feeB: 0.005 });
  near(r.endA, 100000 * 1.04 ** 25); near(r.endB, 100000 * 1.055 ** 25); near(r.endNone, 100000 * 1.06 ** 25);
  near(r.gap, r.endB - r.endA); assert.equal(r.rows.length, 26); assert.equal(r.rows[0].a, 100000);
});

test('accounts: TFSA and RRSP tie when the tax rate is the same going in and coming out', () => {
  const same = M.accountChoice({ pretax: 10000, rateNow: 0.3, rateLater: 0.3, ret: 0.05, years: 20 });
  near(same.tfsa, same.rrsp); near(same.tfsa, 10000 * 0.7 * 1.05 ** 20); near(same.fhsa, 10000 * 1.05 ** 20);
  assert.ok(same.nonreg < same.tfsa);
  near(same.nonreg, 10000 * 0.7 * (1 + 0.05 * (1 - 0.3 * 0.5)) ** 20);
  const lowerLater = M.accountChoice({ pretax: 10000, rateNow: 0.4, rateLater: 0.2, ret: 0.05, years: 20 });
  assert.ok(lowerLater.rrsp > lowerLater.tfsa);
  const higherLater = M.accountChoice({ pretax: 10000, rateNow: 0.2, rateLater: 0.4, ret: 0.05, years: 20 });
  assert.ok(higherLater.tfsa > higherLater.rrsp);
});

test('RESP: 20% grant on the first CAD 2,500 a year, CAD 7,200 for life', () => {
  // CAD 2,500 a year from age 3 to 17 at 4%: 15 contributions, grant capped at 7,200 in the fifteenth year.
  let value = 0, plain = 0, grant = 0;
  for (let age = 3; age <= 17; age++) { const g = Math.min(500, 7200 - grant); grant += g; value = (value + 2500 + g) * 1.04; plain = (plain + 2500) * 1.04; }
  const r = M.respPlan({ yearly: 2500, age: 3, ret: 0.04, F });
  assert.equal(r.paid, 37500); assert.equal(r.grant, 7200); near(r.value, value); near(r.plain, plain);
  // CAD 5,000 a year earns no more grant per year than CAD 2,500 does.
  assert.equal(M.respPlan({ yearly: 5000, age: 10, ret: 0.04, F }).grant, 8 * 500);
  // Contributions stop at the CAD 50,000 lifetime limit.
  assert.equal(M.respPlan({ yearly: 10000, age: 0, ret: 0.04, F }).paid, 50000);
});

test('CPP timing: monthly amounts and break-even ages', () => {
  const r = M.cppTiming({ at65: 900, liveTo: 90, F });
  assert.deepEqual(r.options.map(o => Math.round(o.monthly * 100) / 100), [576, 900, 1278]);
  // Break-even: the age at which the later, larger pension has paid out as much in total.
  near(r.even6065, (900 * 65 - 576 * 60) / (900 - 576)); near(r.even6570, (1278 * 70 - 900 * 65) / (1278 - 900)); near(r.even6070, (1278 * 70 - 576 * 60) / (1278 - 576));
  for (const [age, a, b] of [[r.even6065, 0, 1], [r.even6570, 1, 2], [r.even6070, 0, 2]]) near(r.options[a].monthly * 12 * (age - r.options[a].start), r.options[b].monthly * 12 * (age - r.options[b].start), 1e-9);
  assert.equal(r.best.start, 70);
  assert.equal(M.cppTiming({ at65: 900, liveTo: 72, F }).best.start, 60);
  assert.equal(M.cppTiming({ at65: 900, liveTo: 80, F }).best.start, 65);
});

test('retirement projection: saving, then spending less pensions, in today’s dollars', () => {
  const input = { age: 40, savings: 150000, monthly: 800, retireAge: 65, spend: 60000, pensions: 24000, real: 0.03 };
  const r = M.retirement(input), m = 1.03 ** (1 / 12) - 1;
  const atRetire = 150000 * 1.03 ** 25 + 800 * ((1 + m) ** 300 - 1) / m;
  near(r.mid.atRetire, atRetire, 1e-9); assert.equal(r.need, 36000);
  let value = atRetire, ranOut = null;
  for (let age = 65; age < 95; age++) { if (value < 36000 && ranOut == null) ranOut = age; value = Math.max(0, value - 36000) * 1.03; }
  assert.equal(r.mid.ranOut, ranOut); near(r.mid.end, value, 1e-9);
  near(r.low.rate, 0.015); near(r.high.rate, 0.045);
  assert.ok(r.low.atRetire < r.mid.atRetire && r.mid.atRetire < r.high.atRetire);
  // Pensions that cover the spending mean the savings are never drawn.
  assert.equal(M.retirement({ ...input, pensions: 60000 }).mid.ranOut, null);
});

test('sequence of returns: the same returns in the opposite order', () => {
  const r = M.sequenceRisk({ savings: 500000, withdraw: 30000 });
  assert.equal(M.SEQUENCE.length, 25);
  near(r.average, M.SEQUENCE.reduce((s, x) => s + x, 0) / 25);
  // With nothing taken out, the order of the returns does not matter.
  const idle = M.sequenceRisk({ savings: 500000, withdraw: 0 });
  near(idle.weakFirst.end, idle.strongFirst.end, 1e-9); near(idle.weakFirst.end, 500000 * M.SEQUENCE.reduce((p, x) => p * (1 + x), 1), 1e-9);
  // With withdrawals, weak years first is worse.
  assert.ok(r.weakFirst.end < r.strongFirst.end);
  let value = 500000, ranOut = null; M.SEQUENCE.forEach((x, i) => { if (value < 30000 && ranOut == null) ranOut = i + 1; value = Math.max(0, value - 30000) * (1 + x); });
  assert.equal(r.weakFirst.ranOut, ranOut); near(r.weakFirst.end, value, 1e-9);
});

test('how long savings last at a level withdrawal', () => {
  const r = M.lasting({ savings: 400000, withdraw: 24000, real: 0.03 });
  near(r.startRate, 0.06);
  const years = rate => { let value = 400000, n = 0; while (value >= 24000 && n < 50) { value = (value - 24000) * (1 + rate); n++; } return n >= 50 ? null : n; };
  assert.equal(r.mid.years, years(0.03)); assert.equal(r.low.years, years(0.015)); assert.equal(r.high.years, years(0.045));
  assert.ok(r.low.years < r.mid.years && r.mid.years < r.high.years);
  // A withdrawal no larger than the yearly return never runs out.
  assert.equal(M.lasting({ savings: 400000, withdraw: 10000, real: 0.03 }).mid.years, null);
  // A withdrawal larger than the pot cannot be paid even once.
  assert.equal(M.lasting({ savings: 10000, withdraw: 500000, real: 0.03 }).mid.years, 0);
});

test('RRIF minimum, minimum down payment and BC probate follow the published rules', () => {
  near(M.rrifFactor(65, F), 1 / 25); near(M.rrifFactor(70, F), 1 / 20); assert.equal(M.rrifFactor(71, F), 0.0528); assert.equal(M.rrifFactor(95, F), 0.2); assert.equal(M.rrifFactor(101, F), 0.2);
  // 5% of the first CAD 500,000, 10% of the rest, 20% from CAD 1.5 million.
  assert.equal(M.minDownPayment(400000, F), 20000); assert.equal(M.minDownPayment(500000, F), 25000); assert.equal(M.minDownPayment(700000, F), 45000);
  near(M.minDownPayment(1499999, F), 25000 + 99999.9); assert.equal(M.minDownPayment(1500000, F), 300000); assert.equal(M.minDownPayment(2000000, F), 400000);
  // BC probate: nothing on the first CAD 25,000, CAD 6 per 1,000 to 50,000, CAD 14 per 1,000 above.
  assert.equal(M.bcProbate(25000, F), 0); assert.equal(M.bcProbate(50000, F), 150); assert.equal(M.bcProbate(200000, F), 150 + 150 * 14); assert.equal(M.bcProbate(50001, F), 150 + 14);
});

test('first-home plan: months to the minimum down payment, with and without FHSA refunds', () => {
  const r = M.homePlan({ price: 700000, monthly: 1500, savings: 20000, ret: 0.03, rate: 0.282, F });
  assert.equal(r.minimum, 45000); assert.equal(r.twenty, 140000);
  const m = 1.03 ** (1 / 12) - 1; let plain = 20000, months = 0; while (plain < 45000) { plain = plain * (1 + m) + 1500; months++; }
  assert.equal(r.plainMin, months);
  assert.ok(r.fhsaMin <= r.plainMin && r.fhsaTwenty < r.plainTwenty);
  // Refunds are the tax rate times what went through the FHSA, never more than the CAD 40,000 lifetime room.
  assert.ok(r.refunds <= 40000 * 0.282 + 1e-9); assert.ok(r.refunds > 0);
});

test('estate: tax on the final return and probate on what passes through the estate', () => {
  const input = { tfsa: 100000, rrsp: 300000, nonreg: 200000, gainShare: 0.4, otherIncome: 40000, named: true, spouse: false, T, F };
  const r = M.estate(input), added = 300000 + 200000 * 0.4 * 0.5, tax = x => M.bracketTax(T.federal, x) + M.bracketTax(T.bc, x);
  near(r.taxableAdded, added); near(r.tax, tax(40000 + added) - tax(40000)); assert.equal(r.probate, M.bcProbate(200000, F));
  near(r.net, 600000 - r.tax - r.probate); near(r.rows.reduce((s, x) => s + x.net, 0), r.net);
  assert.equal(r.rows[0].tax, 0); assert.equal(r.rows[0].net, 100000);
  // A spouse rollover defers the tax; no named beneficiary sends every account through probate.
  assert.equal(M.estate({ ...input, spouse: true }).tax, 0);
  assert.equal(M.estate({ ...input, named: false }).probate, M.bcProbate(600000, F));
});

test('history cards use the published month-end closes and nothing else', () => {
  assert.equal(START_YEAR, 1956); assert.equal(tsxClose.length, 813); assert.equal(M.HISTORY.months, 813);
  // Every decline of 20% or more: fall measured from the previous high to the lowest close before a new high.
  const found = M.declines(0.2);
  let peak = tsxClose[0], peakAt = 0, low = peak, lowAt = 0; const mine = [];
  const close = (recoveredAt) => { if (low / peak - 1 <= -0.2) mine.push({ peakAt, lowAt, recoveredAt, fall: low / peak - 1 }); };
  for (let i = 1; i < tsxClose.length; i++) { if (tsxClose[i] >= peak) { close(i); peak = tsxClose[i]; peakAt = i; low = peak; lowAt = i; } else if (tsxClose[i] < low) { low = tsxClose[i]; lowAt = i; } }
  close(null);
  assert.equal(found.length, mine.length);
  found.forEach((episode, i) => { near(episode.fall, mine[i].fall, 1e-12); assert.equal(episode.peak, mine[i].peakAt); assert.equal(episode.trough, mine[i].lowAt); assert.equal(episode.regained, mine[i].recoveredAt); assert.equal(episode.toRecover, mine[i].recoveredAt == null ? null : mine[i].recoveredAt - mine[i].peakAt); });
  assert.ok(found.length >= 8 && found.length <= 12);
  // Calendar years: the share of losing years for a mix falls as the stock share falls.
  const down = share => M.yearStats(M.calendarYears(share).map(x => x.mix)).down;
  assert.ok(down(1) >= down(0.6) && down(0.6) >= down(0.2));
  const all = M.calendarYears(1), year2008 = all.find(x => x.year === 2008), dec = (y) => tsxClose[(y - 1956) * 12 + 11];
  near(year2008.stock, dec(2008) / dec(2007) * 1.025 - 1, 1e-9);
  assert.equal(all[0].year, 1957); assert.equal(all.at(-1).year, 2022);
});

test('holding periods: every rolling window is counted and ranges narrow with time', () => {
  const ranges = M.holdingRanges();
  const one = ranges.find(r => r.years === 1), ten = ranges.find(r => r.years === 10), twenty = ranges.find(r => r.years === 20);
  assert.equal(one.count, 813 - 12); assert.equal(ten.count, 813 - 120); assert.equal(twenty.count, 813 - 240);
  // Worst and best 12 months, rebuilt from the closes with the assumed 2.5% dividend.
  let worst = Infinity, best = -Infinity; for (let i = 12; i < tsxClose.length; i++) { const r = tsxClose[i] / tsxClose[i - 12] * 1.025 - 1; worst = Math.min(worst, r); best = Math.max(best, r); }
  near(one.worst, worst, 1e-9); near(one.best, best, 1e-9);
  assert.ok(ten.best - ten.worst < one.best - one.worst && twenty.best - twenty.worst < ten.best - ten.worst);
  assert.ok(one.negative > 0.2 && twenty.negative === 0);
});

test('missing the best months: the ladder is rebuilt from the monthly changes', () => {
  const start = 407, months = 405, r = M.missedBest(start, 10);
  const changes = []; for (let i = start + 1; i <= start + months && i < tsxClose.length; i++) changes.push(tsxClose[i] / tsxClose[i - 1]);
  const full = changes.reduce((p, x) => p * x, 1), sorted = [...changes].sort((a, b) => b - a), without = n => full / sorted.slice(0, n).reduce((p, x) => p * x, 1);
  near(r.full, full, 1e-9); near(r.missed, without(10), 1e-9);
  assert.ok(r.missed < r.full);
});

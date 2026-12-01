// Calculations behind the conversation cards. Pure functions with no page or
// language knowledge; tests/meeting-models.test.mjs checks each against a hand
// calculation. Historical cards use the public Statistics Canada series already
// held in the planning library (S&P/TSX month-end closes, treasury bill yields
// and the monthly CPI, January 1956 to September 2023).
import { tsxClose, cpiMonthly, TSX_START, drawdowns, underwaterSpells } from '../planning-record-high-models.js';
import { tbillMonthly } from '../planning-trend-rule-models.js';
import { growthSchedule, gicVsFund, breakEvenFundReturn, bcMarginalRates, portfolioStats, annualizedRange, outcomeBands, equalWeightVolatility, twoAssetMix, CPI, cpiEquivalent, cpiAnnualRate } from '../planner-math.js';

export { growthSchedule, bcMarginalRates, outcomeBands, equalWeightVolatility, twoAssetMix, annualizedRange, CPI, cpiEquivalent, cpiAnnualRate, drawdowns };

export const HISTORY = { startYear: TSX_START, months: tsxClose.length, last: tsxClose.length - 1 };
/** Dividend yield added to the price-only index wherever a card needs a total return. An assumption, shown on the card. */
export const ASSUMED_DIVIDEND = 0.025;

const median = values => { const s = [...values].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const quantile = (values, q) => { const s = [...values].sort((a, b) => a - b), pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos); return s[lo] + (s[hi] - s[lo]) * (pos - lo); };
const cache = new Map();
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

/** Monthly growth factors, index i covering the month ending at close i (i >= 1). */
export const stockFactors = (div = ASSUMED_DIVIDEND) => memo('s' + div, () => tsxClose.map((p, i) => i ? p / tsxClose[i - 1] * (1 + div) ** (1 / 12) : 1));
export const billFactors = () => memo('b', () => tbillMonthly.map((_, i) => i ? (1 + tbillMonthly[i - 1] / 100) ** (1 / 12) : 1));

// ---- Risk and feelings -------------------------------------------------------

/** Falls of at least `threshold` from a record month-end close, with the time to regain it. */
export function declines(threshold = 0.2) {
  return underwaterSpells().filter(s => s.fall <= -threshold + 1e-12).map(s => ({ peak: s.peak, trough: s.trough, regained: s.regained, fall: s.fall, toTrough: s.trough - s.peak, toRecover: s.regained == null ? null : s.regained - s.peak }));
}

/** Staying invested from `start` to the last month against missing the n best months (price only). */
export function missedBest(start, n) {
  const end = HISTORY.last, rets = [];
  for (let i = start + 1; i <= end; i++) rets.push({ i, r: tsxClose[i] / tsxClose[i - 1] - 1 });
  const ranked = [...rets].sort((a, b) => b.r - a.r);
  const without = k => { const skip = new Set(ranked.slice(0, k).map(x => x.i)); return rets.reduce((p, x) => skip.has(x.i) ? p : p * (1 + x.r), 1); };
  const best = ranked.slice(0, n), worst = ranked.slice(-n);
  return { start, end, months: rets.length, full: tsxClose[end] / tsxClose[start], missed: without(n), ladder: [5, 10, 20].map(k => ({ k, value: without(k) })), near: best.filter(b => worst.some(w => b.i > w.i && b.i - w.i <= 12)).length, bestMonth: best[0], worstMonth: worst.at(-1) };
}

/** Best, worst and median annualized results of every rolling holding period. */
export function holdingRanges({ real = false, div = ASSUMED_DIVIDEND, periods = [1, 3, 5, 10, 15, 20] } = {}) {
  return memo(`h${real}${div}${periods}`, () => periods.map(years => {
    const out = [], n = 12 * years; let worstStart = 0, bestStart = 0;
    for (let s = 0; s + n <= HISTORY.last; s++) {
      let ratio = tsxClose[s + n] / tsxClose[s] * (1 + div) ** years;
      if (real) ratio /= cpiMonthly[s + n] / cpiMonthly[s];
      const v = ratio ** (1 / years) - 1;
      if (!out.length || v < out[worstStart]) worstStart = out.length;
      if (!out.length || v > out[bestStart]) bestStart = out.length;
      out.push(v);
    }
    return { years, count: out.length, worst: out[worstStart], best: out[bestStart], median: median(out), negative: out.filter(v => v < 0).length / out.length, worstStart, bestStart };
  }));
}

/** Calendar-year returns, 1957 to 2022, of stocks, treasury bills and a mix rebalanced each January. */
export function calendarYears(stockShare, div = ASSUMED_DIVIDEND) {
  const bills = billFactors(), rows = [];
  for (let year = TSX_START + 1; year <= 2022; year++) {
    const dec = (year - TSX_START) * 12 + 11, prev = dec - 12;
    let bill = 1; for (let i = prev + 1; i <= dec; i++) bill *= bills[i];
    const stock = tsxClose[dec] / tsxClose[prev] * (1 + div) - 1;
    rows.push({ year, stock, bill: bill - 1, mix: stockShare * stock + (1 - stockShare) * (bill - 1) });
  }
  return rows;
}

export function yearStats(values) {
  const down = values.filter(v => v < 0).length, growth = values.reduce((p, v) => p * (1 + v), 1);
  return { count: values.length, down, worst: Math.min(...values), best: Math.max(...values), average: growth ** (1 / values.length) - 1 };
}

/** Worst 12 months and the range of annualized results over a horizon, for a mix rebalanced monthly. */
export function mixRisk(stockShare, horizonYears, div = ASSUMED_DIVIDEND) {
  return memo(`m${stockShare}|${horizonYears}|${div}`, () => {
    const s = stockFactors(div), b = billFactors(), wealth = [1];
    for (let i = 1; i <= HISTORY.last; i++) wealth.push(wealth[i - 1] * (stockShare * s[i] + (1 - stockShare) * b[i]));
    let worst12 = Infinity, worst12End = 12; for (let i = 12; i <= HISTORY.last; i++) { const r = wealth[i] / wealth[i - 12] - 1; if (r < worst12) { worst12 = r; worst12End = i; } }
    const n = 12 * horizonYears, over = [];
    for (let i = n; i <= HISTORY.last; i++) over.push((wealth[i] / wealth[i - n]) ** (1 / horizonYears) - 1);
    return { stockShare, worst12, worst12End, worstHorizon: Math.min(...over), medianHorizon: median(over), negativeHorizon: over.filter(v => v < 0).length / over.length, periods: over.length };
  });
}

/** A mix left alone from January of `startYear` against the same mix reset to target each January. */
export function drift(target, startYear, div = ASSUMED_DIVIDEND) {
  const s = stockFactors(div), b = billFactors(), start = (startYear - TSX_START) * 12 - 1;
  let stock = target, bill = 1 - target, reb = 1;
  const points = [{ x: startYear, share: target }], left = [1], kept = [1];
  for (let i = start + 1; i <= HISTORY.last; i++) {
    stock *= s[i]; bill *= b[i]; reb *= target * s[i] + (1 - target) * b[i];
    left.push(stock + bill); kept.push(reb);
    if (i % 12 === 11) points.push({ x: TSX_START + (i + 1) / 12, share: stock / (stock + bill) });
  }
  if (HISTORY.last % 12 !== 11) points.push({ x: TSX_START + (HISTORY.last + 1) / 12, share: stock / (stock + bill) });
  const worst = w => { let m = Infinity; for (let i = 12; i < w.length; i++) m = Math.min(m, w[i] / w[i - 12] - 1); return m; };
  return { points, finalShare: stock / (stock + bill), worstLeft: worst(left), worstKept: worst(kept), endLeft: stock + bill, endKept: reb, endIndex: HISTORY.last };
}

// ---- Why invest ---------------------------------------------------------------

/** All at once against equal parts over k months (the rest earning treasury bills), for every start month. */
export function lumpVsPhased(k, years, div = ASSUMED_DIVIDEND) {
  return memo(`l${k}|${years}|${div}`, () => {
    const g = (1 + div) ** (1 / 12), b = billFactors(), n = 12 * years, diffs = [];
    for (let s = 0; s + n <= HISTORY.last; s++) {
      const e = s + n, lump = tsxClose[e] / tsxClose[s] * g ** n;
      let phased = 0, cash = 1;
      for (let j = 0; j < k; j++) { phased += cash / k * tsxClose[e] / tsxClose[s + j] * g ** (n - j); cash *= b[s + j + 1]; }
      diffs.push(lump / phased - 1);
    }
    const edges = [-0.25, -0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25], bins = Array.from({ length: edges.length + 1 }, (_, i) => ({ lo: i ? edges[i - 1] : -Infinity, hi: i < edges.length ? edges[i] : Infinity, n: 0 }));
    for (const d of diffs) bins[edges.findIndex(x => d < x) === -1 ? edges.length : edges.findIndex(x => d < x)].n++;
    let worstStart = 0; diffs.forEach((d, i) => { if (d < diffs[worstStart]) worstStart = i; });
    return { count: diffs.length, lumpAhead: diffs.filter(d => d >= 0).length / diffs.length, median: median(diffs), p10: quantile(diffs, 0.1), p90: quantile(diffs, 0.9), worst: diffs[worstStart], worstStart, best: Math.max(...diffs), bins };
  });
}

/** Saving monthly from now against starting after `delay` years, both ending after `years`. */
export function waiting({ monthly, delay, rate, years }) {
  const now = growthSchedule({ monthly, annualRate: rate, years }), late = growthSchedule({ monthly, annualRate: rate, years: Math.max(0, years - delay) });
  const laterRows = now.map(r => (r.year <= delay ? { year: r.year, contributed: 0, value: 0 } : { year: r.year, contributed: late[r.year - delay].contributed, value: late[r.year - delay].value }));
  return { now, later: laterRows, endNow: now.at(-1).value, endLater: laterRows.at(-1).value, paidNow: now.at(-1).contributed, paidLater: laterRows.at(-1).contributed };
}

// ---- Building the portfolio ---------------------------------------------------

/** Hypothetical long-run assumptions in Canadian dollars. Teaching inputs: not forecasts, history or data for any index or fund. */
export const ASSET_CLASSES = {
  keys: ['cash', 'gov', 'hy', 'cdn', 'us', 'intl', 'em'],
  means: [0.025, 0.035, 0.055, 0.065, 0.07, 0.065, 0.075],
  vols: [0.01, 0.06, 0.10, 0.15, 0.16, 0.16, 0.22],
  corr: [[1, 0, 0, 0, 0, 0, 0], [0, 1, 0.3, 0.1, 0.1, 0.1, 0.1], [0, 0.3, 1, 0.6, 0.6, 0.6, 0.6], [0, 0.1, 0.6, 1, 0.7, 0.65, 0.65], [0, 0.1, 0.6, 0.7, 1, 0.75, 0.65], [0, 0.1, 0.6, 0.65, 0.75, 1, 0.75], [0, 0.1, 0.6, 0.65, 0.65, 0.75, 1]],
  balanced: [0, 0.40, 0, 0.20, 0.25, 0.10, 0.05]
};
export const balancedStats = () => portfolioStats(ASSET_CLASSES.balanced, ASSET_CLASSES.means, ASSET_CLASSES.vols, ASSET_CLASSES.corr);
/** Assumed stock and bond inputs for the two-asset mix card. */
export const TWO_ASSET = { stocks: { ret: 0.065, vol: 0.16 }, bonds: { ret: 0.035, vol: 0.06 }, rho: 0.2 };
export const MIX_PRESETS = { cautious: { median: 0.04, sigma: 0.06 }, balanced: { median: 0.05, sigma: 0.10 }, growth: { median: 0.065, sigma: 0.15 } };

export function assetRanges(years) {
  const a = ASSET_CLASSES, rows = a.keys.map((key, i) => ({ key, ...annualizedRange(a.means[i], a.vols[i], years) })), bal = balancedStats();
  return [...rows, { key: 'bal', ...annualizedRange(bal.mean, bal.vol, years) }];
}

/** What is left after a yearly fee, for two fee levels, on one amount invested once. */
export function feeDrag({ amount, years, gross, feeA, feeB }) {
  const rows = []; for (let y = 0; y <= years; y++) rows.push({ year: y, a: amount * (1 + gross - feeA) ** y, b: amount * (1 + gross - feeB) ** y, none: amount * (1 + gross) ** y });
  const end = rows.at(-1);
  return { rows, endA: end.a, endB: end.b, endNone: end.none, gap: end.b - end.a, paidA: end.none - end.a };
}

// ---- Accounts and tax ---------------------------------------------------------

/** Tax tables in the shape planner-math expects, from data/meeting/tax-YYYY.json. */
export function taxTable(TAX) {
  const b = list => list.map(([top, rate]) => [top == null ? Infinity : top, rate]), d = x => ({ grossUp: x.gross_up, federal: x.federal_credit, bc: x.bc_credit });
  return { federal: b(TAX.federal.brackets), bc: b(TAX.bc.brackets), dividends: { eligible: d(TAX.dividends.eligible), other: d(TAX.dividends.other) }, capitalGainsInclusion: TAX.capital_gains_inclusion.value, year: TAX.tax_year };
}

/** Progressive tax on `income` from [[upper bound, rate]] brackets (no credits). */
export function bracketTax(brackets, income) {
  let tax = 0, floor = 0;
  for (const [top, rate] of brackets) { if (income <= floor) break; tax += (Math.min(income, top) - floor) * rate; floor = top; }
  return tax;
}

/**
 * Spendable value of the same pre-tax dollars through each account. TFSA and
 * non-registered start from after-tax dollars; RRSP and FHSA from the full
 * amount. The non-registered return is taxed every year at `drag` of today's
 * rate (0.5 = as if all of it were capital gains realized yearly).
 */
export function accountChoice({ pretax, rateNow, rateLater, ret, years, drag = 0.5 }) {
  const grow = (1 + ret) ** years;
  return { tfsa: pretax * (1 - rateNow) * grow, rrsp: pretax * grow * (1 - rateLater), nonreg: pretax * (1 - rateNow) * (1 + ret * (1 - rateNow * drag)) ** years, fhsa: pretax * grow };
}

/** Hypothetical yearly income split of a balanced portfolio's return, for tax (shares of value). */
export const FUND_SPLIT = { interest: 0.01, dividends: 0.008, foreign: 0.006, realized: 0.01 };

/** A GIC against a hypothetical balanced portfolio after tax: middle case and its 8-in-10 range. */
export function gicCompare({ amount, years, gicRate, portfolio, account = 'nonreg', income, withdrawalRate = 0.3, T }) {
  const rates = bcMarginalRates(income, T), income4 = FUND_SPLIT.interest + FUND_SPLIT.dividends + FUND_SPLIT.foreign + FUND_SPLIT.realized;
  const fund = total => ({ ...FUND_SPLIT, growth: total - income4 }), args = { amount, years, gicRate, account, rates, withdrawalRate, sellAtEnd: true, term: years, renewalRate: gicRate };
  const range = annualizedRange(portfolio, balancedStats().vol, years), lo = Math.max(-0.5, range.low), run = total => gicVsFund({ ...args, fund: fund(total) });
  const mid = run(portfolio), low = run(lo), high = run(range.high);
  const pick = (r, key) => r.rows.map(x => ({ year: x.year, value: account === 'rrsp' ? x[key + 'Balance'] : x[key] }));
  return { rates, gic: pick(mid, 'gic'), mid: pick(mid, 'fund'), low: pick(low, 'fund'), high: pick(high, 'fund'), lowReturn: lo, highReturn: range.high, breakEven: breakEvenFundReturn({ ...args, fund: fund(portfolio) }), vol: balancedStats().vol };
}

/** RESP with the basic Canada Education Savings Grant, against the same savings without it. Contributions at the start of each year to age 17. */
export function respPlan({ yearly, age, ret, F }) {
  let value = 0, plain = 0, paid = 0, grant = 0;
  const rows = [{ age, paid: 0, grant: 0, value: 0, plain: 0 }];
  for (let a = age; a <= 17; a++) {
    const c = Math.max(0, Math.min(yearly, F.resp_lifetime_contribution - paid)), g = Math.max(0, Math.min(F.cesg_rate * Math.min(c, F.cesg_contribution_cap), F.cesg_lifetime - grant));
    paid += c; grant += g; value = (value + c + g) * (1 + ret); plain = (plain + c) * (1 + ret);
    rows.push({ age: a + 1, paid, grant, value, plain });
  }
  return { rows, paid, grant, value, plain, growth: value - paid - grant, years: Math.max(0, 18 - age) };
}

// ---- Long-term planning -------------------------------------------------------

/** Savings by age in today's dollars: monthly saving to `retireAge`, then spending less pensions, for a lower, middle and higher real return. */
export function retirement({ age, savings, monthly, retireAge, spend, pensions, real, spread = 0.015, endAge = 95 }) {
  const need = Math.max(0, spend - pensions), run = rate => {
    const rows = growthSchedule({ initial: savings, monthly, annualRate: rate, years: Math.max(0, retireAge - age) }).map(r => ({ age: age + r.year, value: r.value }));
    let value = rows.at(-1).value, ranOut = null; const atRetire = value;
    for (let a = retireAge; a < endAge; a++) {
      if (value < need && ranOut == null) ranOut = a;
      value = Math.max(0, value - need) * (1 + rate);
      rows.push({ age: a + 1, value });
    }
    return { rate, rows, atRetire, ranOut, end: value };
  };
  return { need, low: run(real - spread), mid: run(real), high: run(real + spread) };
}

/** CPP started at 60, 65 or 70: monthly amounts, cumulative totals and break-even ages, in today's dollars. */
export function cppTiming({ at65, liveTo, F }) {
  const factor = a => a < 65 ? 1 - (65 - a) * 12 * F.cpp_early_reduction : 1 + (a - 65) * 12 * F.cpp_late_increase;
  const options = [60, 65, 70].map(start => ({ start, factor: factor(start), monthly: at65 * factor(start), total: at65 * factor(start) * 12 * Math.max(0, liveTo - start) }));
  const even = (a, b) => (b.monthly * b.start - a.monthly * a.start) / (b.monthly - a.monthly);
  return { options, even6065: even(options[0], options[1]), even6570: even(options[1], options[2]), even6070: even(options[0], options[2]), best: [...options].sort((x, y) => y.total - x.total)[0] };
}

/** Invented yearly returns for the sequence card: weak years first. Reversed, the same returns put the strong years first. */
export const SEQUENCE = [-0.14, -0.09, 0.03, -0.04, 0.05, 0.07, 0.09, 0.04, 0.10, 0.06, 0.08, 0.05, 0.11, 0.07, 0.09, 0.06, 0.12, 0.08, 0.10, 0.07, 0.13, 0.09, 0.11, 0.08, 0.12];

/** The same returns in two orders with the same withdrawal taken at the start of each year. */
export function sequenceRisk({ savings, withdraw, returns = SEQUENCE }) {
  const run = order => { let value = savings, ranOut = null; const rows = [{ year: 0, value }]; order.forEach((r, i) => { if (value < withdraw && ranOut == null) ranOut = i + 1; value = Math.max(0, value - withdraw) * (1 + r); rows.push({ year: i + 1, value }); }); return { rows, end: value, ranOut }; };
  return { weakFirst: run(returns), strongFirst: run([...returns].reverse()), average: returns.reduce((s, r) => s + r, 0) / returns.length, compound: returns.reduce((p, r) => p * (1 + r), 1) ** (1 / returns.length) - 1, years: returns.length };
}

/** Years a pot funds a level withdrawal (today's dollars, taken at the start of each year) at three real returns. */
export function lasting({ savings, withdraw, real, spread = 0.015, maxYears = 50 }) {
  const run = rate => { let value = savings, years = 0; const rows = [{ year: 0, value }]; for (let y = 1; y <= maxYears; y++) { if (value >= withdraw && withdraw > 0) years = y; value = Math.max(0, value - withdraw) * (1 + rate); rows.push({ year: y, value }); } return { rate, rows, years: years >= maxYears ? null : years }; };
  return { low: run(real - spread), mid: run(real), high: run(real + spread), startRate: savings > 0 ? withdraw / savings : 0 };
}

/** RRIF minimum withdrawal factor for an age at the start of the year. */
export function rrifFactor(age, F) {
  if (age >= 95) return F.rrif_factors['95'];
  return age >= 71 ? F.rrif_factors[String(age)] : 1 / (90 - age);
}

export function minDownPayment(price, F) {
  if (price >= F.down_payment_full_price) return price * F.down_payment_full_rate;
  return Math.min(price, F.down_payment_tier1_cap) * F.down_payment_tier1_rate + Math.max(0, price - F.down_payment_tier1_cap) * F.down_payment_tier2_rate;
}

/**
 * Months to reach a down payment: plain saving against putting the first
 * $8,000 a year through an FHSA and saving each year's tax refund. Refunds
 * arrive twelve months after the plan year starts. Interest is not taxed here.
 */
export function homePlan({ price, monthly, savings, ret, rate, F, maxMonths = 240 }) {
  const m = (1 + ret) ** (1 / 12) - 1, minimum = minDownPayment(price, F), twenty = price * 0.2;
  let plain = savings, fhsa = savings, room = F.fhsa_lifetime, refunds = 0, pending = 0;
  const rows = [{ month: 0, plain, fhsa }];
  for (let t = 1; t <= maxMonths; t++) {
    if ((t - 1) % 12 === 0) {
      fhsa += pending; refunds += pending;
      const put = Math.min(F.fhsa_annual, room, 12 * monthly + (t === 1 ? savings : 0));
      room -= put; pending = put * rate;
    }
    plain = plain * (1 + m) + monthly; fhsa = fhsa * (1 + m) + monthly;
    rows.push({ month: t, plain, fhsa });
  }
  const reach = (key, goal) => { const hit = rows.find(r => r[key] >= goal); return hit ? hit.month : null; };
  return { rows, minimum, twenty, refunds, plainMin: reach('plain', minimum), fhsaMin: reach('fhsa', minimum), plainTwenty: reach('plain', twenty), fhsaTwenty: reach('fhsa', twenty) };
}

/** BC probate fee on the value passing through the estate: per $1,000 or part of it. */
export function bcProbate(value, F) {
  if (value <= F.bc_probate_free) return 0;
  const mid = Math.ceil((Math.min(value, 50000) - F.bc_probate_free) / 1000), top = Math.ceil(Math.max(0, value - 50000) / 1000);
  return mid * F.bc_probate_mid_rate * 1000 + top * F.bc_probate_top_rate * 1000;
}

/**
 * What reaches heirs from each account. With no spouse rollover the whole
 * RRSP/RRIF and half of the unrealized gain count as income on the final
 * return, taxed here by the federal and BC brackets on top of `otherIncome`
 * (no credits). Probate applies to what passes through the estate.
 */
export function estate({ tfsa, rrsp, nonreg, gainShare, otherIncome, named = true, spouse = false, T, F }) {
  const addR = spouse ? 0 : rrsp, addN = spouse ? 0 : nonreg * gainShare * T.capitalGainsInclusion, add = addR + addN;
  const taxOn = x => bracketTax(T.federal, x) + bracketTax(T.bc, x), tax = taxOn(otherIncome + add) - taxOn(otherIncome);
  const through = { tfsa: named ? 0 : tfsa, rrsp: named ? 0 : rrsp, nonreg }, total = through.tfsa + through.rrsp + through.nonreg, fee = bcProbate(total, F);
  const row = (key, gross, added) => { const t = add ? tax * added / add : 0, p = total ? fee * through[key] / total : 0; return { key, gross, tax: t, probate: p, net: gross - t - p }; };
  const rows = [row('tfsa', tfsa, 0), row('rrsp', rrsp, addR), row('nonreg', nonreg, addN)], gross = tfsa + rrsp + nonreg;
  return { rows, gross, tax, probate: fee, net: gross - tax - fee, averageRate: add ? tax / add : 0, taxableAdded: add };
}

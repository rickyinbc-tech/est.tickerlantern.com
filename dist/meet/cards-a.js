// Conversation cards, chapters A to C: why invest, risk and feelings, building
// the portfolio. Each card turns a few inputs into one chart, one plain-language
// takeaway, a numbers table and its assumptions, in English and Traditional
// Chinese. Colour roles are the same on every card: amber (s2) is the idea the
// client raised, blue (s1) is the alternative, grey (s0) is reference.
import { money, range, pick } from './card-kit.js';
import { legend } from './charts.js';
import * as M from './models.js';
import { tsxClose } from '../planning-record-high-models.js';

const tip = (...lines) => lines.join('\n');
const DECADES = [1960, 1970, 1980, 1990, 2000, 2010].map(v => ({ v, label: String(v) }));
const DIV = `${M.ASSUMED_DIVIDEND * 100}%`;
const LAST = M.HISTORY.last, START = M.HISTORY.startYear;
const yearX = i => START + i / 12;
const hist = t => t('S&P/TSX Composite month-end closes, January 1956 to September 2023 (Statistics Canada). Price only: dividends are not in the index.', 'S&P/TSX綜合指數月底收市價，1956年1月至2023年9月（加拿大統計局）。只計價格，指數不包括股息。');
const divNote = t => t(`Where a total return is needed, ${DIV} a year is added for dividends. That is an assumption, not the dividends actually paid.`, `需要計算總回報時，每年加上${DIV}作為股息。這是假設，並非實際派發的股息。`);
const notAdvice = t => t('Past results do not predict future results.', '過往表現並不預示將來的結果。');

export const CARDS_A = [
  {
    id: 'cash', kind: 'historical',
    inputs: {
      amount: money(10000, 1000, 1000000, 1000, { en: 'Amount in cash', zh: '現金金額' }),
      from: pick(2005, [1990, 1995, 2000, 2005, 2010, 2015, 2020].map(v => ({ v, label: String(v) })), { en: 'Kept since', zh: '由哪一年開始' }),
      rate: range(1.5, 0, 6, 0.25, '%', { en: 'Interest earned', zh: '所賺利息' })
    },
    view(s, c) {
      const { t, f } = c, cpi = M.CPI.canada, last = Math.max(...Object.keys(cpi).map(Number)), r = s.rate / 100, ys = [];
      for (let y = s.from; y <= last; y++) ys.push(y);
      const idle = ys.map(y => [y, s.amount * cpi[s.from] / cpi[y]]), paid = ys.map(y => [y, s.amount * (1 + r) ** (y - s.from) * cpi[s.from] / cpi[y]]);
      const rise = cpi[last] / cpi[s.from] - 1, yearly = M.cpiAnnualRate(s.from, last), a = idle.at(-1)[1], b = paid.at(-1)[1];
      const take = t(`${f.money(s.amount)} kept as cash since ${s.from} now buys only what ${f.near(a)} bought then. Prices rose ${f.pct(rise, 0)} by ${last}, about ${f.pct(yearly)} a year. ${b >= s.amount ? `Earning ${s.rate}% interest, it kept its buying power.` : `Even earning ${s.rate}% interest, it buys what ${f.near(b)} did.`}`,
        `由${s.from}年起一直以現金持有的${f.money(s.amount)}，現在只買到當年${f.near(a)}的東西。到${last}年，物價累計上升了${f.pct(rise, 0)}，平均每年約${f.pct(yearly)}。${b >= s.amount ? `如果每年賺取${s.rate}%利息，購買力就保得住。` : `即使每年賺取${s.rate}%利息，也只買到當年${f.near(b)}的東西。`}`);
      const names = [t('Cash earning nothing', '現金，沒有利息'), t(`Cash earning ${s.rate}% a year`, `現金，年息${s.rate}%`)];
      return {
        take,
        chart: c.line({ title: t('What the cash can still buy', '這筆現金還買到多少東西'), desc: take, x: { min: s.from, max: last, fmt: String }, y: { fmt: f.short, label: t(`What it buys, in ${s.from} dollars`, `購買力（以${s.from}年幣值計）`) },
          series: [{ key: 's2', name: names[0], pts: idle, end: f.short(a) }, { key: 's1', name: names[1], pts: paid, end: f.short(b) }],
          refs: [{ y: s.amount, label: t(`Buying power in ${s.from}`, `${s.from}年的購買力`) }],
          tips: ys.map((y, i) => ({ x: y, text: tip(String(y), `${names[0]}: ${f.money(idle[i][1])}`, `${names[1]}: ${f.money(paid[i][1])}`) })) }),
        legend: legend([{ key: 's2', name: names[0] }, { key: 's1', name: names[1] }]),
        table: { caption: t(`Buying power of ${f.money(s.amount)}, in ${s.from} dollars`, `${f.money(s.amount)}的購買力（以${s.from}年幣值計）`), head: [t('Year', '年份'), ...names], rows: ys.map((y, i) => [String(y), f.money(idle[i][1]), f.money(paid[i][1])]) },
        assume: [t('Consumer Price Index, annual average, all-items, Canada (Statistics Canada). A household’s own prices can rise faster or slower.', '加拿大消費物價指數（所有項目，年度平均；加拿大統計局）。個別家庭面對的物價升幅可能較高或較低。'), t('The interest rate is your input, held level and before tax. Tax on interest would lower the blue line.', '利率是你輸入的數字，假設每年不變，未扣稅。利息如需繳稅，藍線會再低一些。')]
      };
    }
  },
  {
    id: 'waiting', kind: 'hypothetical',
    inputs: {
      monthly: money(500, 50, 10000, 50, { en: 'Monthly saving', zh: '每月儲蓄' }),
      delay: range(5, 1, 20, 1, 'yr', { en: 'Years of waiting', zh: '遲幾年開始' }),
      rate: range(5, 0, 9, 0.25, '%', { en: 'Assumed yearly return', zh: '假設每年回報' }),
      years: range(30, 10, 45, 1, 'yr', { en: 'Years until the money is needed', zh: '距離用錢還有幾年' }, true)
    },
    view(s, c) {
      const { t, f } = c, delay = Math.min(s.delay, s.years - 1), r = M.waiting({ monthly: s.monthly, delay, rate: s.rate / 100, years: s.years });
      const lessPaid = r.paidNow - r.paidLater, lessEnd = r.endNow - r.endLater, names = [t('Start now', '現在開始'), t(`Start in ${f.years(delay)}`, `${delay}年後才開始`)];
      const take = t(`Waiting ${f.years(delay)} means paying in ${f.near(lessPaid)} less, but ending with about ${f.near(lessEnd)} less. The early dollars are the ones with the most time to grow. This assumes ${s.rate}% every year; real returns vary and can be negative.`,
        `遲${delay}年開始，總共少供${f.near(lessPaid)}，但最後大約少了${f.near(lessEnd)}。愈早投入的錢，增長的時間愈長。以上假設每年回報${s.rate}%；實際回報每年不同，也可能是負數。`);
      return {
        take,
        chart: c.line({ title: t('Starting now against starting later', '現在開始與遲些開始的分別'), desc: take, x: { min: 0, max: s.years, fmt: v => String(v), label: t('Years from today', '由今天起計的年數') }, y: { fmt: f.short },
          series: [{ key: 's1', name: names[0], pts: r.now.map(x => [x.year, x.value]), end: f.short(r.endNow) }, { key: 's2', name: names[1], pts: r.later.map(x => [x.year, x.value]), end: f.short(r.endLater) }],
          tips: r.now.map((x, i) => ({ x: x.year, text: tip(t(`Year ${x.year}`, `第${x.year}年`), `${names[0]}: ${f.money(x.value)}`, `${names[1]}: ${f.money(r.later[i].value)}`) })) }),
        legend: legend([{ key: 's1', name: names[0] }, { key: 's2', name: names[1] }]),
        table: { caption: t('Value by year', '逐年價值'), head: [t('Year', '年'), ...names], rows: r.now.filter(x => x.year % 5 === 0 || x.year === s.years).map(x => [String(x.year), f.money(x.value), f.money(r.later[x.year].value)]) },
        assume: [t(`The same ${f.money(s.monthly)} at each month-end, a level ${s.rate}% effective yearly return, before fees, tax and inflation.`, `每月月底供款${f.money(s.monthly)}，假設每年實際回報${s.rate}%不變，未計收費、稅項和通脹。`), t('A hypothetical illustration, not a forecast for any investment.', '這是假設例子，並非對任何投資的預測。')]
      };
    }
  },
  {
    id: 'monthly', kind: 'hypothetical',
    inputs: {
      monthly: money(300, 25, 10000, 25, { en: 'Monthly amount', zh: '每月金額' }),
      years: range(25, 1, 45, 1, 'yr', { en: 'For how long', zh: '供多少年' }),
      rate: range(5, 0, 9, 0.25, '%', { en: 'Assumed yearly return', zh: '假設每年回報' })
    },
    view(s, c) {
      const { t, f } = c, rows = M.growthSchedule({ monthly: s.monthly, annualRate: s.rate / 100, years: s.years }), end = rows.at(-1), share = end.value ? end.growth / end.value : 0;
      const names = [t('What it could be worth', '可能累積的價值'), t('What you paid in', '你供款的總額')];
      const take = t(`${f.money(s.monthly)} a month for ${f.years(s.years)} adds up to ${f.near(end.contributed)} paid in. At ${s.rate}% a year it could grow to about ${f.near(end.value)}, so ${f.pct(share, 0)} of the final amount would be growth rather than your own money. Real returns vary from year to year.`,
        `每月${f.money(s.monthly)}，供${s.years}年，總共供款${f.near(end.contributed)}。假設每年回報${s.rate}%，最後可累積至大約${f.near(end.value)}，當中${f.pct(share, 0)}是增長，而不是你自己放進去的錢。實際回報每年都會不同。`);
      return {
        take,
        chart: c.line({ title: t('A monthly plan over time', '每月供款計劃的累積'), desc: take, x: { min: 0, max: s.years, fmt: v => String(v), label: t('Years', '年') }, y: { fmt: f.short },
          bands: [{ key: 's1', lo: rows.map(x => [x.year, x.contributed]), hi: rows.map(x => [x.year, x.value]) }],
          series: [{ key: 's0', name: names[1], pts: rows.map(x => [x.year, x.contributed]), end: f.short(end.contributed) }, { key: 's1', name: names[0], pts: rows.map(x => [x.year, x.value]), end: f.short(end.value) }],
          tips: rows.map(x => ({ x: x.year, text: tip(t(`Year ${x.year}`, `第${x.year}年`), `${names[0]}: ${f.money(x.value)}`, `${names[1]}: ${f.money(x.contributed)}`) })) }),
        legend: legend([{ key: 's1', name: names[0] }, { key: 's0', name: names[1] }]),
        table: { caption: t('Paid in and value by year', '逐年供款與價值'), head: [t('Year', '年'), names[1], t('Growth', '增長'), names[0]], rows: rows.filter(x => x.year % (s.years > 20 ? 5 : s.years > 10 ? 2 : 1) === 0 || x.year === s.years).map(x => [String(x.year), f.money(x.contributed), f.money(x.growth), f.money(x.value)]) },
        assume: [t(`Contributions at each month-end and a level ${s.rate}% effective yearly return, before fees, tax and inflation.`, `每月月底供款，假設每年實際回報${s.rate}%不變，未計收費、稅項和通脹。`), t('A hypothetical illustration, not a forecast. A real account would be above this line in some years and below it in others.', '這是假設例子，並非預測。真實戶口有些年份會高於這條線，有些年份會低於它。')]
      };
    }
  },
  {
    id: 'lumpsum', kind: 'historical',
    inputs: {
      amount: money(60000, 5000, 5000000, 5000, { en: 'Amount to invest', zh: '準備投資的金額' }),
      months: pick(12, [6, 12, 24].map(v => ({ v, label: { en: `${v} months`, zh: `${v}個月` } })), { en: 'Ease in over', zh: '分多少個月投入' }),
      years: pick(10, [5, 10, 20].map(v => ({ v, label: { en: `${v} years`, zh: `${v}年` } })), { en: 'Then hold for', zh: '持有多久' })
    },
    view(s, c) {
      const { t, f } = c, r = M.lumpVsPhased(s.months, s.years), ahead = r.lumpAhead, names = [t('Investing all at once finished ahead', '一次過投入的結果較好'), t(`Easing in over ${s.months} months finished ahead`, `分${s.months}個月投入的結果較好`)];
      const take = t(`Across ${f.num(r.count)} starting months since 1956, investing all at once finished ahead ${f.pct(ahead, 0)} of the time after ${f.years(s.years)}, by ${f.pct(r.median)} in the middle case. Easing in won ${f.pct(1 - ahead, 0)} of the time, mostly when a fall came soon after the start. At its best it ended ${f.pct(-r.worst, 0)} ahead: on ${f.money(s.amount)}, that is about ${f.near(s.amount * -r.worst)}.`,
        `以1956年以來${f.num(r.count)}個不同的起始月份計算，持有${s.years}年後，一次過投入有${f.pct(ahead, 0)}的時候結果較好，中位數領先${f.pct(r.median)}。分段投入則有${f.pct(1 - ahead, 0)}的時候較好，多數是剛開始不久就遇上大跌。分段投入最有利的一次領先${f.pct(-r.worst, 0)}；以${f.money(s.amount)}計，大約是${f.near(s.amount * -r.worst)}。`);
      const edge = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v * 100));
      const cats = r.bins.map(b => (b.lo === -Infinity ? t('under −25', '低於−25') : b.hi === Infinity ? t('+25 or more', '+25或以上') : `${edge(b.lo)} ${t('to', '至')} ${edge(b.hi)}`));
      return {
        take,
        chart: c.rows({ title: t('How often each approach finished ahead', '兩種做法各有多少次結果較好'), desc: take, mode: 'bar', x: { min: 0, max: 1, fmt: v => f.pct(v, 0), label: t('Share of starting months', '佔全部起始月份的比例') },
          rows: [{ label: t('All at once', '一次過投入'), key: 's1', value: ahead, end: f.pct(ahead, 0), tip: tip(names[0], `${f.pct(ahead, 0)} (${f.num(Math.round(ahead * r.count))} / ${f.num(r.count)})`) }, { label: t(`Over ${s.months} months`, `分${s.months}個月`), key: 's2', value: 1 - ahead, end: f.pct(1 - ahead, 0), tip: tip(names[1], `${f.pct(1 - ahead, 0)} (${f.num(r.count - Math.round(ahead * r.count))} / ${f.num(r.count)})`) }] }),
        legend: '',
        table: { caption: t('How far ahead investing all at once finished, by band (percentage points)', '一次過投入領先多少（按幅度分組，百分點）'), head: [t('All at once ahead by', '一次過投入領先'), t('Starting months', '起始月份數目')], rows: r.bins.map((b, i) => [cats[i], f.num(b.n)]) },
        more: { title: t('How big was the difference?', '相差有多大？'), html: c.bars({ id: c.id + '-more', title: t('Spread of the difference', '差距的分佈'), desc: t('Count of starting months by how far ahead investing all at once finished.', '按一次過投入領先的幅度，統計起始月份數目。'), cats, series: [{ key: 's1', name: '', values: r.bins.map(b => b.n) }], keyOf: (v, i) => (r.bins[i].hi <= 0 ? 's2' : 's1'), y: { fmt: v => f.num(v), label: t('Starting months', '起始月份數目') }, x: { label: t('All at once ahead by (percentage points)', '一次過投入領先的幅度（百分點）') }, xShow: i => i % 2 === 0 || c.narrow === false && r.bins.length < 9, tips: r.bins.map((b, i) => tip(cats[i], `${f.num(b.n)} ${t('starting months', '個起始月份')}`)) }) },
        assume: [hist(t), divNote(t), t('Money waiting to be invested earns the 3-month treasury bill yield of the time (Statistics Canada). No fees, tax or trading costs.', '尚未投入的資金，按當時的3個月期國庫券孳息計算利息（加拿大統計局）。未計收費、稅項和交易成本。'), notAdvice(t)]
      };
    }
  },
  {
    id: 'drop', kind: 'historical',
    inputs: {
      size: pick(20, [10, 20, 30].map(v => ({ v, label: { en: `${v}% or more`, zh: `${v}%或以上` } })), { en: 'Show falls of', zh: '顯示跌幅' }),
      amount: money(100000, 1000, 10000000, 1000, { en: 'Amount invested', zh: '投資金額' })
    },
    view(s, c) {
      const { t, f } = c, falls = M.declines(s.size / 100), dd = M.drawdowns(), done = falls.filter(x => x.toRecover != null), waits = done.map(x => x.toRecover).sort((a, b) => a - b), mid = waits.length ? waits[waits.length >> 1] : 0, longest = waits.at(-1) || 0;
      const deep = [...falls].sort((a, b) => a.fall - b.fall)[0], open = falls.length - done.length;
      const take = t(`Since 1956, Canadian stocks have fallen ${s.size}% or more from a month-end high ${falls.length} times. ${open ? `${done.length} of them were fully recovered by September 2023.` : 'Every one of those falls was later recovered.'} Half of the recoveries took ${f.span(mid)} or less from the high; the longest took ${f.span(longest)}. The deepest, ${f.pct(deep.fall, 0)} to ${f.monthOf(deep.trough, START)}, would have taken ${f.money(s.amount)} down to about ${f.near(s.amount * (1 + deep.fall))} on paper.`,
        `自1956年以來，加拿大股市由月底高位下跌${s.size}%或以上，共有${falls.length}次。${open ? `當中${done.length}次到2023年9月已完全收復失地。` : '每一次最後都完全收復失地。'}由高位起計，一半的情況在${f.span(mid)}內回到原位；最長的一次用了${f.span(longest)}。跌得最深的一次，到${f.monthOf(deep.trough, START)}共跌${f.pct(deep.fall, 0)}，${f.money(s.amount)}在賬面上會變成大約${f.near(s.amount * (1 + deep.fall))}。`);
      // Label the deepest falls beside their low points: earlier ones to the left, the latest to the right.
      const top = [...falls].sort((a, b) => a.fall - b.fall).slice(0, c.narrow ? 2 : 3).sort((a, b) => a.trough - b.trough), step = Math.ceil(dd.length / 90), tips = [];
      for (let i = 0; i < dd.length; i += step) tips.push({ x: yearX(i), text: tip(f.monthOf(i, START), dd[i].dd > -0.0005 ? t('At a record high', '處於歷史新高') : `${f.pct(dd[i].dd)} ${t('below the high', '低於高位')}`) });
      return {
        take,
        chart: c.line({ title: t('How far below its previous high the Canadian market stood', '加拿大股市距離之前高位有多遠'), desc: take, x: { min: START, max: yearX(LAST), fmt: v => String(Math.round(v)), ticks: [1960, 1970, 1980, 1990, 2000, 2010, 2020] }, y: { fmt: v => f.pct(v, 0), max: 0, zero: true, label: t('Below the previous month-end high', '低於之前的月底高位') },
          series: [{ key: 's1', name: t('S&P/TSX Composite', 'S&P/TSX綜合指數'), pts: dd.map(d => [yearX(d.i), d.dd]), area: true, thin: true }],
          notes: top.map((x, i) => ({ x: yearX(x.trough), y: x.fall, mid: true, side: i === top.length - 1 && top.length > 1 ? 'right' : 'left', text: c.narrow ? [f.pct(x.fall, 0)] : [f.pct(x.fall, 0), x.toRecover == null ? t('not yet recovered', '尚未收復') : t(`back in ${f.spanShort(x.toRecover)}`, `${f.span(x.toRecover)}後收復`)] })), tips }),
        legend: '',
        table: { caption: t(`Falls of ${s.size}% or more, from month-end high to full recovery`, `跌幅達${s.size}%或以上：由月底高位到完全收復`), head: [t('High', '高位'), t('Low', '低位'), t('Fall', '跌幅'), t('High to low', '高位到低位'), t('High to full recovery', '高位到完全收復'), t(`${f.money(s.amount)} at the low`, `${f.money(s.amount)}在低位時`)], rows: falls.map(x => [f.monthOf(x.peak, START), f.monthOf(x.trough, START), f.pct(x.fall), f.span(x.toTrough), x.toRecover == null ? t('not by Sep 2023', '到2023年9月仍未收復') : f.span(x.toRecover), f.money(s.amount * (1 + x.fall))]) },
        assume: [hist(t), t('Month-end closes miss the lowest days inside a month, so the worst moments were deeper than shown. With dividends reinvested, recoveries were faster than shown.', '月底收市價反映不到月內最低的日子，所以最差的時刻比圖中更深。若把股息再投資，收復失地的時間會比圖中更短。'), t('A recovery after past falls does not guarantee one after the next. Someone who has to sell during a fall turns a paper loss into a real one.', '過去下跌後能夠回升，並不保證下一次也一樣。在下跌期間被迫賣出的人，賬面虧損就會變成實際虧損。')]
      };
    }
  },
  {
    id: 'timing', kind: 'historical',
    inputs: {
      amount: money(10000, 1000, 10000000, 1000, { en: 'Amount invested', zh: '投資金額' }),
      from: pick(1990, DECADES, { en: 'Starting in January', zh: '由哪一年1月開始' }),
      n: pick(10, [5, 10, 20].map(v => ({ v, label: { en: `${v} best months`, zh: `最好的${v}個月` } })), { en: 'Months missed', zh: '錯過的月份' })
    },
    view(s, c) {
      const { t, f } = c, start = (s.from - START) * 12 - 1, r = M.missedBest(start, s.n), full = s.amount * r.full, missed = s.amount * r.missed;
      const take = t(`From January ${s.from} to September 2023, ${f.money(s.amount)} left alone grew to about ${f.near(full)} before dividends. Missing only the ${s.n} best months out of ${f.num(r.months)} leaves about ${f.near(missed)}. ${r.near} of those ${s.n} best months came within a year after one of the ${s.n} worst, so stepping out after a fall risks missing the rebound.`,
        `由${s.from}年1月到2023年9月，${f.money(s.amount)}一直持有不動，未計股息已增長至大約${f.near(full)}。在${f.num(r.months)}個月當中，只要錯過表現最好的${s.n}個月，就只剩下大約${f.near(missed)}。這${s.n}個最好的月份當中，有${r.near}個出現在最差的${s.n}個月之後一年內，所以大跌後離場，很容易錯過反彈。`);
      const cats = [t('Stayed invested', '一直持有'), ...r.ladder.map(x => t(`Missed the ${x.k} best months`, `錯過最好的${x.k}個月`))], values = [full, ...r.ladder.map(x => s.amount * x.value)], mark = 1 + r.ladder.findIndex(x => x.k === s.n);
      return {
        take,
        chart: c.bars({ title: t('Staying invested against missing the best months', '一直持有與錯過最好月份的比較'), desc: take, cats, wide: true, mark, series: [{ key: 's1', name: '', values }], keyOf: (v, i) => (i ? 's2' : 's1'), y: { fmt: f.short }, labels: v => f.short(v), tips: cats.map((cat, i) => tip(cat, f.money(values[i]))) }),
        legend: '',
        table: { caption: t(`Value of ${f.money(s.amount)} in September 2023`, `${f.money(s.amount)}到2023年9月的價值`), head: [t('What happened', '情況'), t('Value', '價值')], rows: cats.map((cat, i) => [cat, f.money(values[i])]) },
        assume: [hist(t), t('A missed month is counted as earning nothing. No fees, tax or trading costs.', '錯過的月份當作沒有回報。未計收費、稅項和交易成本。'), t('Nobody misses only the best months. Missing the worst months would have helped just as much; the point is that the two arrive close together and cannot be told apart in advance.', '現實中沒有人只會錯過最好的月份。若能避開最差的月份，同樣會有很大幫助；重點是兩者往往接連出現，事前無法分辨。')]
      };
    }
  },
  {
    id: 'range', kind: 'historical',
    inputs: {
      basis: pick('nominal', [{ v: 'nominal', label: { en: 'Before inflation', zh: '未扣除通脹' } }, { v: 'real', label: { en: 'After inflation', zh: '扣除通脹後' } }], { en: 'Returns shown', zh: '顯示的回報' }),
      years: pick(10, [5, 10, 15, 20].map(v => ({ v, label: { en: `${v} years`, zh: `${v}年` } })), { en: 'Compare one year with', zh: '與一年期比較的年期' })
    },
    view(s, c) {
      const { t, f } = c, rows = M.holdingRanges({ real: s.basis === 'real' }), one = rows[0], pickRow = rows.find(x => x.years === s.years);
      const take = t(`Held for a single year, Canadian stocks returned anywhere from ${f.pct(one.worst, 0)} to ${f.pct(one.best, 0, true)}${s.basis === 'real' ? ' after inflation' : ''}, and lost money in ${f.pct(one.negative, 0)} of one-year stretches. Held for ${f.years(s.years)}, the range narrowed to between ${f.pct(pickRow.worst)} and ${f.pct(pickRow.best)} a year, and ${pickRow.negative === 0 ? 'none' : f.pct(pickRow.negative, 0)} of ${f.num(pickRow.count)} such stretches lost money.`,
        `只持有一年，加拿大股票的回報由${f.pct(one.worst, 0)}到${f.pct(one.best, 0, true)}不等${s.basis === 'real' ? '（已扣除通脹）' : ''}，當中${f.pct(one.negative, 0)}的一年期是虧損的。持有${s.years}年，每年回報的範圍收窄至${f.pct(pickRow.worst)}到${f.pct(pickRow.best)}之間；在${f.num(pickRow.count)}個這樣的時期當中，${pickRow.negative === 0 ? '沒有一個' : f.pct(pickRow.negative, 0)}出現虧損。`);
      return {
        take,
        chart: c.rows({ title: t('Worst, middle and best yearly return by holding period', '不同持有年期的最差、中位和最佳每年回報'), desc: take, mode: 'range', x: { fmt: v => f.pct(v, 0), label: t('Return a year', '每年回報') }, ref: { x: 0 },
          rows: rows.map(x => ({ label: f.years(x.years), key: x.worst < 0 ? 's2' : 's1', mark: x.years === s.years, lo: x.worst, hi: x.best, mid: x.median, end: `${f.pct(x.worst)} ${t('to', '至')} ${f.pct(x.best)}`, tip: tip(t(`Held for ${f.years(x.years)}`, `持有${x.years}年`), `${t('Worst', '最差')}: ${f.pct(x.worst)}`, `${t('Middle', '中位')}: ${f.pct(x.median)}`, `${t('Best', '最佳')}: ${f.pct(x.best)}`, `${t('Lost money', '錄得虧損')}: ${f.pct(x.negative, 0)}`) })) }),
        legend: legend([{ key: 's2', name: t('Worst case lost money', '最差情況出現虧損'), shape: 'block' }, { key: 's1', name: t('Worst case still gained', '最差情況仍有增長'), shape: 'block' }]),
        table: { caption: t('Yearly return of every rolling holding period, 1956 to 2023', '1956至2023年所有滾動持有期的每年回報'), head: [t('Held for', '持有年期'), t('Worst', '最差'), t('Middle', '中位'), t('Best', '最佳'), t('Lost money', '錄得虧損'), t('Periods counted', '計算的時期數目')], rows: rows.map(x => [f.years(x.years), f.pct(x.worst), f.pct(x.median), f.pct(x.best), f.pct(x.negative, 0), f.num(x.count)]) },
        assume: [hist(t), divNote(t), s.basis === 'real' ? t('Inflation is taken out with the monthly Consumer Price Index (Statistics Canada).', '以每月消費物價指數（加拿大統計局）扣除通脹。') : t('Before inflation, fees and tax.', '未扣除通脹、收費和稅項。'), t('Overlapping periods are not independent, and 67 years holds only a few separate 20-year stretches. The future can fall outside these ranges.', '重疊的時期並非互相獨立，67年的數據只包含幾個互不重疊的20年期。將來的結果可以超出這些範圍。')]
      };
    }
  },
  {
    id: 'ride', kind: 'illustrative',
    inputs: { share: range(60, 0, 100, 10, '%', { en: 'Share in stocks', zh: '股票比例' }) },
    view(s, c) {
      const { t, f } = c, w = s.share / 100, rows = M.calendarYears(w), mix = M.yearStats(rows.map(x => x.mix)), all = M.yearStats(rows.map(x => x.stock)), worst = rows.find(x => x.mix === mix.worst);
      const take = t(`A mix of ${s.share}% Canadian stocks and ${100 - s.share}% treasury bills ${mix.down ? `lost money in ${mix.down} of ${mix.count} calendar years` : `had no losing year in ${mix.count} calendar years`}. Its ${mix.down ? 'worst' : 'lowest'} year was ${f.pct(mix.worst, 0)} (${worst.year}) and its best ${f.pct(mix.best, 0, true)}, for an average of ${f.pct(mix.average)} a year. ${s.share === 100 ? '' : `All in stocks: ${all.down} losing years, a worst of ${f.pct(all.worst, 0)}, and ${f.pct(all.average)} a year.`}`,
        `${s.share}%加拿大股票加${100 - s.share}%國庫券的組合，在${mix.count}個曆年當中${mix.down ? `有${mix.down}年錄得虧損` : '沒有一年錄得虧損'}。${mix.down ? '最差' : '最低'}的一年是${f.pct(mix.worst, 0)}（${worst.year}年），最好的一年是${f.pct(mix.best, 0, true)}，平均每年${f.pct(mix.average)}。${s.share === 100 ? '' : `全部買股票：${all.down}年虧損，最差一年${f.pct(all.worst, 0)}，平均每年${f.pct(all.average)}。`}`);
      return {
        take,
        chart: c.bars({ title: t('Calendar-year returns of the mix, 1957 to 2022', '組合在1957至2022年的每年回報'), desc: take, cats: rows.map(x => String(x.year)), series: [{ key: 's1', name: '', values: rows.map(x => x.mix) }], keyOf: v => (v < 0 ? 's2' : 's1'), y: { fmt: v => f.pct(v, 0) }, xShow: i => rows[i].year % 10 === 0, tips: rows.map(x => tip(String(x.year), `${t('This mix', '這個組合')}: ${f.pct(x.mix, 1, true)}`, `${t('All stocks', '全部股票')}: ${f.pct(x.stock, 1, true)}`, `${t('Treasury bills', '國庫券')}: ${f.pct(x.bill, 1, true)}`)) }),
        legend: legend([{ key: 's1', name: t('Year with a gain', '錄得增長的年份'), shape: 'block' }, { key: 's2', name: t('Year with a loss', '錄得虧損的年份'), shape: 'block' }]),
        table: { caption: t('Calendar-year returns', '每年回報'), head: [t('Year', '年份'), t('This mix', '這個組合'), t('All stocks', '全部股票'), t('Treasury bills', '國庫券')], rows: rows.map(x => [String(x.year), f.pct(x.mix, 1, true), f.pct(x.stock, 1, true), f.pct(x.bill, 1, true)]) },
        assume: [hist(t), divNote(t), t('The steady part is 3-month treasury bills (Statistics Canada), a stand-in built from public data. Bonds behave differently: they usually pay more than bills and can lose money in a year, as they did when interest rates rose quickly.', '穩定部分採用3個月期國庫券（加拿大統計局），是以公開數據建立的替代品。債券的表現有所不同：一般收益高於國庫券，但也可能在一年內虧損，例如利率急升的時候。'), t('Rebalanced to the chosen mix each January. No fees or tax. Not the record of any fund.', '每年1月調整回所選比例。未計收費和稅項。並非任何基金的業績。')]
      };
    }
  },
  {
    id: 'profile', kind: 'illustrative',
    inputs: {
      limit: range(15, 5, 40, 1, '%', { en: 'Largest one-year fall I could live with', zh: '我可以接受的一年最大跌幅' }),
      years: range(10, 1, 30, 1, 'yr', { en: 'Years until I need the money', zh: '距離用錢還有幾年' })
    },
    view(s, c) {
      const { t, f } = c, mixes = [0.2, 0.4, 0.6, 0.8, 1].map(w => M.mixRisk(w, s.years)), ok = mixes.filter(x => -x.worst12 <= s.limit / 100), top = ok.at(-1), shown = top || mixes[0];
      const take = t(`${top ? `With a limit of ${s.limit}% in one year, a mix with up to ${f.pct(top.stockShare, 0)} in stocks stayed inside it in every 12-month stretch since 1956.` : `Even the 20% stock mix fell ${f.pct(-mixes[0].worst12, 0)} at its worst, more than your ${s.limit}% limit.`} Over ${f.years(s.years)}, the ${f.pct(shown.stockShare, 0)} mix’s worst result was ${f.pct(shown.worstHorizon, 1, true)} a year and its middle result ${f.pct(shown.medianHorizon, 1, true)}. A longer horizon can carry more stocks only if the falls along the way are bearable.`,
        `${top ? `如果一年內最多只能接受${s.limit}%的跌幅，股票比例不超過${f.pct(top.stockShare, 0)}的組合，自1956年以來每一個12個月期間都沒有超出這個限度。` : `即使是20%股票的組合，最差的12個月也跌了${f.pct(-mixes[0].worst12, 0)}，超過你${s.limit}%的限度。`}以${s.years}年計，${f.pct(shown.stockShare, 0)}股票組合最差的結果是每年${f.pct(shown.worstHorizon, 1, true)}，中位結果是每年${f.pct(shown.medianHorizon, 1, true)}。年期愈長，可以承受愈多股票，但前提是中途的跌幅你捱得住。`);
      return {
        take,
        chart: c.rows({ title: t('Worst 12 months of each mix since 1956', '各組合自1956年以來最差的12個月'), desc: take, mode: 'bar', x: { fmt: v => f.pct(v, 0), max: 0, label: t('Worst 12-month result', '最差的12個月回報') }, ref: { x: -s.limit / 100, label: t('Your limit', '你的限度') },
          rows: mixes.map(x => ({ label: t(`${f.pct(x.stockShare, 0)} stocks`, `${f.pct(x.stockShare, 0)}股票`), key: -x.worst12 <= s.limit / 100 ? 's1' : 's2', mark: x === top, value: x.worst12, end: f.pct(x.worst12, 0), tip: tip(t(`${f.pct(x.stockShare, 0)} stocks, ${f.pct(1 - x.stockShare, 0)} treasury bills`, `${f.pct(x.stockShare, 0)}股票、${f.pct(1 - x.stockShare, 0)}國庫券`), `${t('Worst 12 months', '最差的12個月')}: ${f.pct(x.worst12)} (${t('to', '截至')} ${f.monthOf(x.worst12End, START)})`, `${t(`Worst ${f.years(s.years)}, a year`, `最差的${s.years}年期（每年）`)}: ${f.pct(x.worstHorizon, 1, true)}`, `${t(`Middle ${f.years(s.years)}, a year`, `中位的${s.years}年期（每年）`)}: ${f.pct(x.medianHorizon, 1, true)}`) })) }),
        legend: legend([{ key: 's1', name: t('Stayed inside your limit', '沒有超出你的限度'), shape: 'block' }, { key: 's2', name: t('Fell further than your limit', '跌幅超出你的限度'), shape: 'block' }]),
        table: { caption: t('Each mix since 1956', '各組合自1956年以來的表現'), head: [t('Mix', '組合'), t('Worst 12 months', '最差的12個月'), t(`Worst ${f.years(s.years)}, a year`, `最差的${s.years}年期（每年）`), t(`Middle ${f.years(s.years)}, a year`, `中位的${s.years}年期（每年）`)], rows: mixes.map(x => [t(`${f.pct(x.stockShare, 0)} stocks`, `${f.pct(x.stockShare, 0)}股票`), f.pct(x.worst12), f.pct(x.worstHorizon, 1, true), f.pct(x.medianHorizon, 1, true)]) },
        assume: [hist(t), divNote(t), t('Stocks with 3-month treasury bills, rebalanced monthly, before fees and tax.', '股票配合3個月期國庫券，每月調整比例，未計收費和稅項。'), t('A conversation starter, not a risk assessment. Future falls can be larger than any in this record, and your full situation matters more than one number.', '這只是打開話題的工具，並非風險評估。將來的跌幅可以比歷史上任何一次更大，而你的整體情況比單一數字更重要。')]
      };
    }
  },
  {
    id: 'diversify', kind: 'hypothetical',
    inputs: {
      n: range(5, 1, 30, 1, '', { en: 'Number of holdings', zh: '持有多少項投資' }),
      rho: range(0.3, 0, 0.9, 0.05, '', { en: 'How alike they move (0 to 1)', zh: '走勢有多相似（0至1）' }),
      sigma: range(30, 10, 60, 1, '%', { en: 'Yearly swing of one holding', zh: '單一投資的每年波幅' }, true)
    },
    view(s, c) {
      const { t, f } = c, vol = n => M.equalWeightVolatility(n, s.sigma / 100, s.rho), now = vol(s.n), floor = s.sigma / 100 * Math.sqrt(s.rho), pts = Array.from({ length: 30 }, (_, i) => [i + 1, vol(i + 1)]);
      const take = t(`One holding swings about ${s.sigma}% a year. Spread equally across ${s.n} holdings, the swings shrink to about ${f.pct(now)}. Adding more keeps helping, but never below ${f.pct(floor)}: that is the part that moves with the whole market, which diversification cannot remove.`,
        `只持有一項投資，每年波幅大約${s.sigma}%。平均分散到${s.n}項，波幅減少到大約${f.pct(now)}。再增加項目仍然有幫助，但不會低於${f.pct(floor)}：這部分是隨整個市場一起升跌的風險，分散投資也消除不了。`);
      return {
        take,
        chart: c.line({ title: t('Swings shrink as holdings are added', '持有的項目愈多，波幅愈小'), desc: take, x: { min: 1, max: 30, fmt: v => String(v), ticks: [1, 5, 10, 15, 20, 25, 30], label: t('Number of equal holdings', '平均持有的項目數目') }, y: { fmt: v => f.pct(v, 0), label: t('Yearly swing (volatility)', '每年波幅') },
          series: [{ key: 's1', name: t('Portfolio swing', '組合波幅'), pts }], refs: [{ y: floor, label: t('Market risk that stays', '消除不了的市場風險') }], notes: [{ x: s.n, y: now, text: [t(`${s.n} holdings`, `${s.n}項`), f.pct(now)] }],
          tips: pts.map(p => ({ x: p[0], text: tip(t(`${p[0]} holdings`, `${p[0]}項投資`), `${t('Yearly swing', '每年波幅')}: ${f.pct(p[1])}`) })) }),
        legend: '',
        table: { caption: t('Yearly swing by number of holdings', '按持有項目數目劃分的每年波幅'), head: [t('Holdings', '項目數目'), t('Yearly swing', '每年波幅')], rows: [1, 2, 3, 5, 10, 20, 30].map(n => [String(n), f.pct(vol(n))]) },
        assume: [t('Equal amounts in each holding, the same swing for each, and the same likeness between every pair: swing × √(1/n + (1 − 1/n) × likeness).', '每項投資金額相同、波幅相同，任何兩項之間的相似程度也相同：波幅 × √(1/n + (1 − 1/n) × 相似程度)。'), t('An arithmetic illustration with your inputs, not data for any real holdings. In a market-wide fall, holdings move more alike than usual.', '這是以你輸入的數字作出的算術示意，並非任何真實投資的數據。當整體市場下跌，各項投資的走勢會比平時更相似。')]
      };
    }
  },
  {
    id: 'assets', kind: 'hypothetical',
    inputs: { years: range(5, 1, 20, 1, 'yr', { en: 'Holding period', zh: '持有年期' }) },
    view(s, c) {
      const { t, f } = c, names = { cash: t('Cash (treasury bills)', '現金（國庫券）'), gov: t('Canadian government bonds', '加拿大政府債券'), hy: t('High-yield bonds', '高收益債券'), cdn: t('Canadian stocks', '加拿大股票'), us: t('US stocks', '美國股票'), intl: t('International stocks', '國際股票'), em: t('Emerging-market stocks', '新興市場股票'), bal: t('Balanced portfolio (60% stocks)', '均衡組合（60%股票）') };
      const rows = M.assetRanges(s.years), bal = rows.at(-1), cdn = rows.find(x => x.key === 'cdn'), gov = rows.find(x => x.key === 'gov');
      const take = t(`Over ${f.years(s.years)}, the assumed range for the balanced portfolio is ${f.pct(bal.low, 1, true)} to ${f.pct(bal.high, 1, true)} a year in 8 cases out of 10. That is narrower than Canadian stocks alone (${f.pct(cdn.low, 1, true)} to ${f.pct(cdn.high, 1, true)}) and wider than government bonds (${f.pct(gov.low, 1, true)} to ${f.pct(gov.high, 1, true)}). Narrower is not the same as safe${bal.low < 0 ? ': the low end is still a loss' : ''}.`,
        `以${s.years}年計，均衡組合的假設回報範圍是每年${f.pct(bal.low, 1, true)}至${f.pct(bal.high, 1, true)}（十次有八次落在這個範圍內）。這比單獨持有加拿大股票（${f.pct(cdn.low, 1, true)}至${f.pct(cdn.high, 1, true)}）窄，但比政府債券（${f.pct(gov.low, 1, true)}至${f.pct(gov.high, 1, true)}）闊。範圍較窄並不等於安全${bal.low < 0 ? '：範圍的下限仍然是虧損' : ''}。`);
      return {
        take,
        chart: c.rows({ title: t('Assumed range of yearly returns by type of investment', '各類投資的假設每年回報範圍'), desc: take, mode: 'range', x: { fmt: v => f.pct(v, 0), label: t(`Average return a year over ${f.years(s.years)}`, `${s.years}年的平均每年回報`) }, ref: { x: 0 },
          rows: rows.map(x => ({ label: names[x.key], key: x.key === 'bal' ? 's2' : 's1', mark: x.key === 'bal', lo: x.low, hi: x.high, mid: x.mid, end: `${f.pct(x.low, 0, true)} ${t('to', '至')} ${f.pct(x.high, 0, true)}`, tip: tip(names[x.key], `${t('Low end', '下限')}: ${f.pct(x.low, 1, true)}`, `${t('Assumed average', '假設平均')}: ${f.pct(x.mid, 1, true)}`, `${t('High end', '上限')}: ${f.pct(x.high, 1, true)}`) })) }),
        legend: '',
        table: { caption: t('Assumed 8-in-10 range of the average yearly return', '平均每年回報的假設範圍（十次有八次）'), head: [t('Investment', '投資類別'), t('Low end', '下限'), t('Assumed average', '假設平均'), t('High end', '上限')], rows: rows.map(x => [names[x.key], f.pct(x.low, 1, true), f.pct(x.mid, 1, true), f.pct(x.high, 1, true)]) },
        assume: [t('Hypothetical assumptions in Canadian dollars, before fees and tax. Not historical returns, not forecasts, and not data for any index or fund.', '以加元計算的假設數字，未計收費和稅項。並非歷史回報，並非預測，也不是任何指數或基金的數據。'), t('The range is the assumed average ± 1.28 × yearly swing ÷ √years. The balanced portfolio holds 40% government bonds, 20% Canadian, 25% US, 10% international and 5% emerging-market stocks; its swing uses assumed links between them.', '範圍的計算方法：假設平均 ± 1.28 × 每年波幅 ÷ √年數。均衡組合持有40%政府債券、20%加拿大股票、25%美國股票、10%國際股票和5%新興市場股票；其波幅按各類資產之間的假設關聯計算。'), t('Real returns have more extreme years than this approximation allows.', '真實回報出現極端年份的機會，比這個近似計算所顯示的更高。')]
      };
    }
  },
  {
    id: 'sits', kind: 'hypothetical',
    inputs: {
      share: range(60, 0, 100, 5, '%', { en: 'Share in stocks', zh: '股票比例' }),
      years: range(1, 1, 20, 1, 'yr', { en: 'Holding period', zh: '持有年期' })
    },
    view(s, c) {
      const { t, f } = c, a = M.TWO_ASSET, at = w => { const m = M.twoAssetMix(w, a.stocks, a.bonds, a.rho), r = M.annualizedRange(m.ret, m.vol, s.years); return { w, ...m, ...r }; }, grid = Array.from({ length: 21 }, (_, i) => at(i / 20)), now = at(s.share / 100);
      const take = t(`With ${s.share}% in stocks and the rest in bonds, the assumed average is ${f.pct(now.ret)} a year. Over ${f.years(s.years)}, 8 results in 10 would fall between ${f.pct(now.low, 1, true)} and ${f.pct(now.high, 1, true)} a year. More stocks raise the average and widen the range, so the middle of the scale is a trade-off, not a guarantee.`,
        `${s.share}%股票、其餘買債券，假設平均每年回報是${f.pct(now.ret)}。以${s.years}年計，十次有八次的結果會落在每年${f.pct(now.low, 1, true)}至${f.pct(now.high, 1, true)}之間。股票愈多，平均回報愈高，範圍也愈闊；所以取中間比例是一種取捨，而不是保證。`);
      return {
        take,
        chart: c.line({ title: t('Average return and its range by share in stocks', '不同股票比例的平均回報和範圍'), desc: take, x: { min: 0, max: 100, fmt: v => `${v}%`, ticks: [0, 20, 40, 60, 80, 100], label: t('Share in stocks', '股票比例') }, y: { fmt: v => f.pct(v, 0), label: t(`Return a year over ${f.years(s.years)}`, `${s.years}年的每年回報`) },
          bands: [{ key: 's1', lo: grid.map(g => [g.w * 100, g.low]), hi: grid.map(g => [g.w * 100, g.high]) }], series: [{ key: 's1', name: t('Assumed average', '假設平均'), pts: grid.map(g => [g.w * 100, g.ret]) }], vrefs: [{ x: s.share, label: t(`${s.share}% stocks`, `${s.share}%股票`) }], notes: [{ x: s.share, y: now.ret, text: [f.pct(now.ret)] }],
          tips: grid.map(g => ({ x: g.w * 100, text: tip(t(`${Math.round(g.w * 100)}% stocks`, `${Math.round(g.w * 100)}%股票`), `${t('Assumed average', '假設平均')}: ${f.pct(g.ret)}`, `${t('8 in 10 between', '十次有八次介乎')}: ${f.pct(g.low, 1, true)} ${t('and', '至')} ${f.pct(g.high, 1, true)}`) })) }),
        legend: legend([{ key: 's1', name: t('Assumed average', '假設平均') }, { key: 's1', name: t('8 in 10 results', '十次有八次的結果'), shape: 'wash' }]),
        table: { caption: t(`Assumed yearly return over ${f.years(s.years)}`, `${s.years}年的假設每年回報`), head: [t('Stocks', '股票比例'), t('Low end', '下限'), t('Average', '平均'), t('High end', '上限')], rows: grid.filter((_, i) => i % 2 === 0).map(g => [`${Math.round(g.w * 100)}%`, f.pct(g.low, 1, true), f.pct(g.ret), f.pct(g.high, 1, true)]) },
        assume: [t('Assumed inputs, not forecasts: stocks 6.5% a year with a 16% yearly swing, bonds 3.5% with 6%, and a link of 0.2 between them.', '以下為假設數字，並非預測：股票每年回報6.5%、波幅16%；債券每年回報3.5%、波幅6%；兩者的關聯系數為0.2。'), t('The range is the average ± 1.28 × swing ÷ √years. In some years stocks and bonds have fallen together, which this simple model understates.', '範圍 = 平均 ± 1.28 × 波幅 ÷ √年數。有些年份股票和債券會同時下跌，這個簡單模型會低估這種情況。')]
      };
    }
  },
  {
    id: 'rebalance', kind: 'illustrative',
    inputs: {
      target: range(60, 20, 80, 10, '%', { en: 'Chosen share in stocks', zh: '選定的股票比例' }),
      from: pick(1980, DECADES, { en: 'Set up in January', zh: '在哪一年1月建立' })
    },
    view(s, c) {
      const { t, f } = c, r = M.drift(s.target / 100, s.from), higher = r.endLeft > r.endKept;
      const take = t(`A mix set at ${s.target}% stocks in ${s.from} and never touched would have been ${f.pct(r.finalShare, 0)} stocks by September 2023. Its worst 12 months lost ${f.pct(-r.worstLeft, 0)}, against ${f.pct(-r.worstKept, 0)} for the same mix reset each January. ${higher ? 'The untouched mix ended with more money, because it held more stocks and carried more risk.' : 'The reset mix also ended with more money.'} Rebalancing keeps the risk you chose; it is not a way to raise returns.`,
        `在${s.from}年設定${s.target}%股票、之後從不調整的組合，到2023年9月股票比例會變成${f.pct(r.finalShare, 0)}。它最差的12個月虧損${f.pct(-r.worstLeft, 0)}；而每年1月調整回原來比例的同一組合，最差只虧損${f.pct(-r.worstKept, 0)}。${higher ? '不調整的組合最後金額較多，因為它持有較多股票，承受的風險也較大。' : '定期調整的組合最後金額也較多。'}重新平衡的作用，是維持你當初選定的風險水平，而不是提高回報。`);
      return {
        take,
        chart: c.line({ title: t('Share in stocks when the mix is left alone', '不調整時，股票比例的變化'), desc: take, x: { min: s.from, max: yearX(LAST), fmt: v => String(Math.round(v)) }, y: { fmt: v => f.pct(v, 0), min: 0, max: 1, label: t('Share in stocks', '股票比例') },
          series: [{ key: 's2', name: t('Left alone', '從不調整'), pts: r.points.map(p => [p.x, p.share]), end: f.pct(r.finalShare, 0) }], refs: [{ y: s.target / 100, label: t(`Chosen mix: ${s.target}%`, `選定比例：${s.target}%`) }],
          tips: r.points.map(p => ({ x: p.x, text: tip(t(`Start of ${Math.floor(p.x)}`, `${Math.floor(p.x)}年初`), `${t('Share in stocks', '股票比例')}: ${f.pct(p.share, 0)}`) })) }),
        legend: '',
        table: { caption: t('Left alone against reset each January', '從不調整與每年1月調整的比較'), head: ['', t('Left alone', '從不調整'), t('Reset each January', '每年1月調整')], rows: [[t('Share in stocks, September 2023', '2023年9月的股票比例'), f.pct(r.finalShare, 0), f.pct(s.target / 100, 0)], [t('Worst 12 months', '最差的12個月'), f.pct(r.worstLeft), f.pct(r.worstKept)], [t(`Value of $1 invested in ${s.from}`, `${s.from}年投入$1的價值`), '$' + f.num(r.endLeft, 2), '$' + f.num(r.endKept, 2)]] },
        assume: [hist(t), divNote(t), t('The steady part is 3-month treasury bills (Statistics Canada). No fees, tax or trading costs; in a taxable account, selling to rebalance can trigger tax.', '穩定部分採用3個月期國庫券（加拿大統計局）。未計收費、稅項和交易成本；在應課稅戶口賣出資產作調整，可能要繳稅。')]
      };
    }
  },
  {
    id: 'fees', kind: 'hypothetical',
    inputs: {
      amount: money(100000, 1000, 10000000, 1000, { en: 'Amount invested', zh: '投資金額' }),
      years: range(20, 1, 40, 1, 'yr', { en: 'Years', zh: '年期' }),
      fee: range(2, 0, 3, 0.05, '%', { en: 'Yearly fee', zh: '每年收費' }),
      low: range(0.5, 0, 3, 0.05, '%', { en: 'Fee to compare with', zh: '用作比較的收費' }, true),
      gross: range(5, 0, 9, 0.25, '%', { en: 'Assumed return before fees', zh: '扣除收費前的假設回報' }, true)
    },
    view(s, c) {
      const { t, f } = c, r = M.feeDrag({ amount: s.amount, years: s.years, gross: s.gross / 100, feeA: s.fee / 100, feeB: s.low / 100 }), names = [t(`With a ${s.fee}% fee`, `收費${s.fee}%`), t(`With a ${s.low}% fee`, `收費${s.low}%`), t('Before any fee', '未扣任何收費')];
      const take = t(`${f.money(s.amount)} for ${f.years(s.years)} at ${s.gross}% before fees: a ${s.fee}% yearly fee leaves about ${f.near(r.endA)}, and a ${s.low}% fee about ${f.near(r.endB)}. The ${f.near(Math.abs(r.gap))} difference is the price of what the higher fee pays for, such as advice, planning and management. The useful question is whether you are getting that.`,
        `${f.money(s.amount)}投資${s.years}年，扣除收費前每年回報${s.gross}%：每年收費${s.fee}%，最後剩下大約${f.near(r.endA)}；收費${s.low}%則剩下大約${f.near(r.endB)}。相差的${f.near(Math.abs(r.gap))}，就是較高收費所換來的東西的代價，例如理財建議、規劃和管理。真正值得問的是：你有沒有得到這些服務。`);
      return {
        take,
        chart: c.line({ title: t('What is left after fees', '扣除收費後剩下多少'), desc: take, x: { min: 0, max: s.years, fmt: v => String(v), label: t('Years', '年') }, y: { fmt: f.short },
          bands: [{ key: 's2', lo: r.rows.map(x => [x.year, Math.min(x.a, x.b)]), hi: r.rows.map(x => [x.year, Math.max(x.a, x.b)]) }],
          series: [{ key: 's0', name: names[2], pts: r.rows.map(x => [x.year, x.none]), dash: true, thin: true }, { key: 's1', name: names[1], pts: r.rows.map(x => [x.year, x.b]), end: f.short(r.endB) }, { key: 's2', name: names[0], pts: r.rows.map(x => [x.year, x.a]), end: f.short(r.endA) }],
          tips: r.rows.map(x => ({ x: x.year, text: tip(t(`Year ${x.year}`, `第${x.year}年`), `${names[0]}: ${f.money(x.a)}`, `${names[1]}: ${f.money(x.b)}`, `${names[2]}: ${f.money(x.none)}`) })) }),
        legend: legend([{ key: 's2', name: names[0] }, { key: 's1', name: names[1] }, { key: 's0', name: names[2], dash: true }]),
        table: { caption: t('Value by year', '逐年價值'), head: [t('Year', '年'), names[0], names[1], names[2]], rows: r.rows.filter(x => x.year % (s.years > 20 ? 5 : s.years > 10 ? 2 : 1) === 0 || x.year === s.years).map(x => [String(x.year), f.money(x.a), f.money(x.b), f.money(x.none)]) },
        assume: [t(`One amount invested once, a level ${s.gross}% yearly return before fees, and each fee taken as a percentage of the balance every year. Before tax.`, `一次過投入，假設扣除收費前每年回報${s.gross}%不變，收費每年按結餘的百分比扣除。未計稅項。`), t('A hypothetical illustration. A fund’s own Fund Facts shows its actual management expense ratio and what it covers.', '這是假設例子。個別基金的《基金概況》（Fund Facts）會列明實際的管理費用比率（MER）及其涵蓋的服務。')]
      };
    }
  }
];

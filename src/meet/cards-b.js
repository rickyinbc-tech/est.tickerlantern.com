// Conversation cards, chapters D to F: accounts and tax (Canada and British
// Columbia), long-term planning, and markets now. Tax and benefit figures come
// from data/meeting/*.json through the context (c.F facts, c.T tax tables).
import { money, range, pick } from './card-kit.js';
import { legend } from './charts.js';
import * as M from './models.js';

const tip = (...lines) => lines.join('\n');
const YESNO = [{ v: 'no', label: { en: 'No', zh: '否' } }, { v: 'yes', label: { en: 'Yes', zh: '是' } }];
const flat = t => t('Tax uses the federal and BC brackets for the tax year at one marginal rate. Credits and benefits that depend on income, such as the OAS recovery tax and GIS, are not counted and can change the answer.', '稅項按該課稅年度的聯邦及卑詩省稅階、以單一邊際稅率計算。按收入計算的稅務優惠和福利（例如老年保障金（OAS）追回稅和保證收入補助金（GIS））並未計算在內，而這些因素可能改變結果。');
const hypo = t => t('A hypothetical illustration, not a forecast and not advice for your situation.', '這是假設例子，並非預測，也不是針對你個人情況的建議。');

export const CARDS_B = [
  {
    id: 'accounts', kind: 'rules',
    inputs: {
      income: money(90000, 0, 500000, 5000, { en: 'Taxable income now', zh: '現時應課稅收入' }),
      later: money(50000, 0, 500000, 5000, { en: 'Expected income in retirement', zh: '預計退休後收入' }),
      years: range(20, 1, 40, 1, 'yr', { en: 'Years invested', zh: '投資年期' }),
      pretax: money(5000, 500, 50000, 500, { en: 'Pay set aside, before tax', zh: '撥出的稅前收入' }, true),
      ret: range(5, 0, 9, 0.25, '%', { en: 'Assumed yearly return', zh: '假設每年回報' }, true),
      home: pick('no', YESNO, { en: 'Saving for a first home?', zh: '是否為首次置業儲蓄？' }, true)
    },
    view(s, c) {
      const { t, f, F } = c, now = M.bcMarginalRates(s.income, c.T).ordinary, later = M.bcMarginalRates(s.later, c.T).ordinary, r = M.accountChoice({ pretax: s.pretax, rateNow: now, rateLater: later, ret: s.ret / 100, years: s.years });
      const names = { tfsa: 'TFSA', rrsp: 'RRSP', nonreg: t('Non-registered', '非註冊賬戶'), fhsa: 'FHSA' }, keys = s.home === 'yes' ? ['fhsa', 'rrsp', 'tfsa', 'nonreg'] : ['rrsp', 'tfsa', 'nonreg'], gap = r.rrsp - r.tfsa, best = [...keys].sort((a, b) => r[b] - r[a])[0];
      const why = Math.abs(gap) < 1 ? t('They tie, because the rate you save at now matches the rate you would pay later.', '兩者打和，因為現在節省的稅率與將來要付的稅率相同。') : gap > 0 ? t(`The RRSP comes out ${f.money(gap)} ahead, because you deduct at a higher rate now than you would pay later.`, `RRSP多出${f.money(gap)}，因為你現在扣稅的稅率，高於將來提款時要付的稅率。`) : t(`The TFSA comes out ${f.money(-gap)} ahead, because your rate later would be higher than the rate you save at now.`, `TFSA多出${f.money(-gap)}，因為你將來的稅率會高於現在可節省的稅率。`);
      const take = t(`At ${f.money(s.income)} of income, each extra dollar is taxed at ${f.pct(now)} in BC; at ${f.money(s.later)} in retirement it would be ${f.pct(later)}. After ${f.years(s.years)} at ${s.ret}%, ${f.money(s.pretax)} of pay is worth ${f.money(r.rrsp)} to spend through an RRSP and ${f.money(r.tfsa)} through a TFSA. ${why}${s.home === 'yes' ? ` For a first home, the FHSA gives both the deduction and a tax-free withdrawal: ${f.money(r.fhsa)}.` : ''}`,
        `收入${f.money(s.income)}時，在卑詩省每多賺一元要付${f.pct(now)}的稅；退休後收入${f.money(s.later)}，稅率則是${f.pct(later)}。以每年回報${s.ret}%計，${s.years}年後，${f.money(s.pretax)}的稅前收入經RRSP可以用到${f.money(r.rrsp)}，經TFSA則是${f.money(r.tfsa)}。${why}${s.home === 'yes' ? `如果是首次置業，FHSA既可扣稅，提款又免稅：${f.money(r.fhsa)}。` : ''}`);
      return {
        take,
        chart: c.bars({ title: t('Money left to spend from the same pay, by account', '同一筆收入經不同賬戶後可動用的金額'), desc: take, cats: keys.map(k => names[k]), wide: true, mark: keys.indexOf(best), series: [{ key: 's1', name: '', values: keys.map(k => r[k]) }], keyOf: (v, i) => (keys[i] === 'nonreg' ? 's0' : 's1'), y: { fmt: f.short }, labels: v => f.money(v), tips: keys.map(k => tip(names[k], f.money(r[k]))) }),
        legend: '',
        table: { caption: t(`After-tax value of ${f.money(s.pretax)} of pay after ${f.years(s.years)}`, `${f.money(s.pretax)}稅前收入在${s.years}年後的稅後價值`), head: [t('Account', '賬戶'), t('Invested at the start', '開始時投入'), t('Tax when taken out', '提款時的稅項'), t('Left to spend', '可動用金額')], rows: keys.map(k => [names[k], f.money(k === 'tfsa' || k === 'nonreg' ? s.pretax * (1 - now) : s.pretax), k === 'rrsp' ? f.pct(later) : k === 'nonreg' ? t('taxed along the way', '期間已逐年課稅') : t('none', '沒有'), f.money(r[k])]) },
        assume: [t(`${c.T.year} limits: TFSA ${f.money(F.tfsa_limit)} a year; RRSP 18% of last year’s earned income up to ${f.money(F.rrsp_limit)}; FHSA ${f.money(F.fhsa_annual)} a year and ${f.money(F.fhsa_lifetime)} in a lifetime. For ${c.T.year + 1} the TFSA limit is ${f.money(F.tfsa_limit_next)} and the RRSP limit ${f.money(F.rrsp_limit_next)}. Unused room carries forward under each plan’s rules.`, `${c.T.year}年限額：TFSA每年${f.money(F.tfsa_limit)}；RRSP為上年度勞動收入的18%，上限${f.money(F.rrsp_limit)}；FHSA每年${f.money(F.fhsa_annual)}，終身上限${f.money(F.fhsa_lifetime)}。${c.T.year + 1}年的TFSA限額為${f.money(F.tfsa_limit_next)}，RRSP上限為${f.money(F.rrsp_limit_next)}。未用的供款額可按各計劃的規定結轉。`), t('The RRSP refund is treated as invested too. In the non-registered account the yearly return is taxed at half of today’s rate, as if it were all capital gains.', '假設RRSP的退稅也一併投資。非註冊賬戶每年的回報按現時稅率的一半課稅，即當作全部是資本增值。'), flat(t), hypo(t)]
      };
    }
  },
  {
    id: 'gic', kind: 'hypothetical',
    inputs: {
      amount: money(50000, 1000, 10000000, 1000, { en: 'Amount', zh: '金額' }),
      years: range(5, 1, 20, 1, 'yr', { en: 'Years', zh: '年期' }),
      ret: range(5, -2, 9, 0.25, '%', { en: 'Assumed portfolio return a year', zh: '假設組合每年回報' }),
      account: pick('nonreg', [{ v: 'nonreg', label: { en: 'Non-registered', zh: '非註冊賬戶' } }, { v: 'tfsa', label: 'TFSA' }, { v: 'rrsp', label: { en: 'RRSP or RRIF', zh: 'RRSP或RRIF' } }], { en: 'Account', zh: '賬戶' }, true),
      gicRate: range(3.25, 0, 8, 0.05, '%', { en: 'GIC rate', zh: 'GIC利率' }, true),
      income: money(90000, 0, 1000000, 5000, { en: 'Taxable income', zh: '應課稅收入' }, true)
    },
    view(s, c) {
      const { t, f, F } = c, r = M.gicCompare({ amount: s.amount, years: s.years, gicRate: s.gicRate / 100, portfolio: s.ret / 100, account: s.account, income: s.income, T: c.T }), g = r.gic.at(-1).value, mid = r.mid.at(-1).value, lo = r.low.at(-1).value, hi = r.high.at(-1).value;
      const names = [t(`GIC at ${s.gicRate}%`, `GIC，利率${s.gicRate}%`), t(`Balanced portfolio averaging ${s.ret}%`, `均衡組合，平均${s.ret}%`), t('8 in 10 portfolio outcomes', '組合十次有八次的結果')], an = /^(?:8|11|18)/.test(String(s.gicRate)) ? 'an' : 'a', after = s.account === 'nonreg' ? t(`After tax, ${an}`, '扣稅後，') : s.account === 'tfsa' ? t(`In a TFSA, with no tax on either, ${an}`, '在TFSA內兩者都不用課稅，') : t(`Inside an RRSP or RRIF, before tax on withdrawal, ${an}`, '在RRSP或RRIF內（未計提款時的稅項），');
      const take = t(`${after} ${s.gicRate}% GIC turns ${f.money(s.amount)} into about ${f.near(g)} in ${f.years(s.years)}, and you know that on day one. A balanced portfolio averaging ${s.ret}% a year would reach about ${f.near(mid)}, but 8 times in 10 it would land between ${f.near(lo)} and ${f.near(hi)}${lo < s.amount ? ', so it can end below where it started' : ''}. ${r.breakEven == null ? '' : `It needs to average ${f.pct(r.breakEven)} a year to match the GIC.`}`,
        `${after}利率${s.gicRate}%的GIC，${s.years}年後會把${f.money(s.amount)}變成大約${f.near(g)}，而且第一天就知道結果。平均每年回報${s.ret}%的均衡組合，會達到大約${f.near(mid)}；但十次有八次，結果會落在${f.near(lo)}至${f.near(hi)}之間${lo < s.amount ? '，也就是說最後可能比開始時還要少' : ''}。${r.breakEven == null ? '' : `組合平均每年要有${f.pct(r.breakEven)}的回報，才追得上GIC。`}`);
      const pts = rows => rows.map(x => [x.year, x.value]);
      return {
        take,
        chart: c.line({ title: t('A GIC against a balanced portfolio', 'GIC與均衡組合的比較'), desc: take, x: { min: 0, max: s.years, fmt: v => String(v), label: t('Years', '年') }, y: { fmt: f.short, zero: false },
          bands: [{ key: 's1', lo: pts(r.low), hi: pts(r.high) }], series: [{ key: 's1', name: names[1], pts: pts(r.mid), end: f.short(mid) }, { key: 's2', name: names[0], pts: pts(r.gic), end: f.short(g) }], refs: [{ y: s.amount, label: t('Starting amount', '開始時的金額') }],
          tips: r.gic.map((x, i) => ({ x: x.year, text: tip(t(`Year ${x.year}`, `第${x.year}年`), `GIC: ${f.money(x.value)}`, `${t('Portfolio, middle case', '組合（中間情況）')}: ${f.money(r.mid[i].value)}`, `${t('8 in 10 between', '十次有八次介乎')}: ${f.money(r.low[i].value)} ${t('and', '至')} ${f.money(r.high[i].value)}`) })) }),
        legend: legend([{ key: 's2', name: names[0] }, { key: 's1', name: names[1] }, { key: 's1', name: names[2], shape: 'wash' }]),
        table: { caption: t('Value by year', '逐年價值'), head: [t('Year', '年'), 'GIC', t('Portfolio, lower', '組合（較低）'), t('Portfolio, middle', '組合（中間）'), t('Portfolio, higher', '組合（較高）')], rows: r.gic.map((x, i) => [String(x.year), f.money(x.value), f.money(r.low[i].value), f.money(r.mid[i].value), f.money(r.high[i].value)]) },
        assume: [t(`The portfolio is hypothetical. Its return is your input, already after fund costs; the lower and higher lines are the 8-in-10 range of its average yearly return (± 1.28 × an assumed ${f.pct(r.vol)} yearly swing ÷ √years). It is not any fund’s record or forecast.`, `組合屬假設性質。回報是你輸入的數字，已扣除基金成本；較低和較高兩條線，是平均每年回報十次有八次的範圍（± 1.28 × 假設每年波幅${f.pct(r.vol)} ÷ √年數）。這並非任何基金的業績或預測。`), s.account === 'nonreg' ? t(`Tax at ${f.money(s.income)} of income in BC: interest at ${f.pct(r.rates.ordinary)} every year; the portfolio’s return is split, for tax only, into interest, Canadian dividends, foreign income and capital gains, with growth taxed when sold at the end.`, `以卑詩省收入${f.money(s.income)}計算稅項：利息每年按${f.pct(r.rates.ordinary)}課稅；組合的回報（只為計稅）拆分為利息、加拿大股息、海外收入和資本增值，增值部分在期末賣出時課稅。`) : t('Inside a registered account neither is taxed as it grows.', '在註冊賬戶內，兩者在增長期間都不用課稅。'), t(`Eligible GICs at a CDIC member are protected up to ${f.money(F.cdic_limit)}, principal and interest together, per insured category at each institution. Investment funds are not covered by deposit insurance.`, `在加拿大存款保險公司（CDIC）成員機構持有的合資格GIC，每間機構每個受保類別的本金連利息最多保障${f.money(F.cdic_limit)}。投資基金不受存款保險保障。`), flat(t)]
      };
    }
  },
  {
    id: 'resp', kind: 'rules',
    inputs: {
      yearly: money(2500, 0, 5000, 100, { en: 'Saved each year', zh: '每年儲蓄' }),
      age: range(3, 0, 15, 1, 'age', { en: 'Child’s age now', zh: '孩子現在的年齡' }),
      ret: range(4, 0, 8, 0.25, '%', { en: 'Assumed yearly return', zh: '假設每年回報' })
    },
    view(s, c) {
      const { t, f, F } = c, r = M.respPlan({ yearly: s.yearly, age: s.age, ret: s.ret / 100, F }), extra = r.value - r.plain, names = [t('Your contributions', '你的供款'), t('Government grant', '政府補助金'), t('Growth', '增長')];
      const take = t(`Saving ${f.money(s.yearly)} a year from age ${s.age} to 17, you would put in ${f.money(r.paid)} and the federal grant would add ${f.money(r.grant)}. At ${s.ret}% a year the plan could reach ${f.money(r.value)} by age 18, which is ${f.money(extra)} more than the same savings without the grant. The grant is 20% on the first ${f.money(F.cesg_contribution_cap)} each year, up to ${f.money(F.cesg_lifetime)} in a lifetime.`,
        `由${s.age}歲到17歲每年儲蓄${f.money(s.yearly)}，你總共供款${f.money(r.paid)}，聯邦政府補助金再加上${f.money(r.grant)}。以每年回報${s.ret}%計，到18歲時計劃可累積至${f.money(r.value)}，比沒有補助金的同一筆儲蓄多出${f.money(extra)}。補助金是每年首${f.money(F.cesg_contribution_cap)}供款的20%，終身上限${f.money(F.cesg_lifetime)}。`);
      const cats = [t('RESP with the grant', 'RESP連補助金'), t('Same savings, no grant', '同一筆儲蓄，沒有補助金')];
      return {
        take,
        chart: c.bars({ title: t('Value at age 18, with and without the grant', '18歲時的價值：有補助金與沒有補助金'), desc: take, cats, wide: true, stacked: true, series: [{ key: 's0', name: names[0], values: [r.paid, r.paid] }, { key: 's2', name: names[1], values: [r.grant, 0] }, { key: 's1', name: names[2], values: [r.growth, r.plain - r.paid] }], y: { fmt: f.short }, labels: v => f.money(v), tips: [tip(cats[0], `${names[0]}: ${f.money(r.paid)}`, `${names[1]}: ${f.money(r.grant)}`, `${names[2]}: ${f.money(r.growth)}`), tip(cats[1], `${names[0]}: ${f.money(r.paid)}`, `${names[2]}: ${f.money(r.plain - r.paid)}`)] }),
        legend: legend([{ key: 's0', name: names[0], shape: 'block' }, { key: 's2', name: names[1], shape: 'block' }, { key: 's1', name: names[2], shape: 'block' }]),
        table: { caption: t('The plan by age', '按年齡顯示的計劃價值'), head: [t('Age', '年齡'), t('Paid in so far', '累計供款'), t('Grant so far', '累計補助金'), t('Plan value', '計劃價值'), t('Without the grant', '沒有補助金')], rows: r.rows.map(x => [String(x.age), f.money(x.paid), f.money(x.grant), f.money(x.value), f.money(x.plain)]) },
        assume: [t(`Basic Canada Education Savings Grant only: 20% of the first ${f.money(F.cesg_contribution_cap)} contributed each year, lifetime maximum ${f.money(F.cesg_lifetime)}. Lower-income families may get more, and unused grant room can be caught up, within limits. Grants for ages 16 and 17 have extra conditions.`, `只計算基本的加拿大教育儲蓄補助金（CESG）：每年首${f.money(F.cesg_contribution_cap)}供款的20%，終身上限${f.money(F.cesg_lifetime)}。收入較低的家庭可獲額外補助，未用的補助額也可在限額內補回。16和17歲的補助金另有附加條件。`), t(`Contributions at the start of each year, a level ${s.ret}% return, no fees. Lifetime contributions are limited to ${f.money(F.resp_lifetime_contribution)} for each child. Growth and grants are taxed in the student’s hands when paid out for education.`, `每年年初供款，假設回報${s.ret}%不變，未計收費。每名孩子的終身供款上限為${f.money(F.resp_lifetime_contribution)}。增長和補助金在用作教育開支提取時，計入學生的應課稅收入。`), hypo(t)]
      };
    }
  },
  {
    id: 'location', kind: 'rules',
    inputs: { income: money(90000, 0, 1000000, 5000, { en: 'Taxable income', zh: '應課稅收入' }) },
    view(s, c) {
      const { t, f } = c, r = M.bcMarginalRates(s.income, c.T), cats = [t('Interest', '利息'), t('Capital gains', '資本增值'), t('Canadian dividends', '加拿大股息')], tax = [r.ordinary * 1000, r.capitalGains * 1000, Math.max(0, r.eligible * 1000)];
      const take = t(`At ${f.money(s.income)} of taxable income in BC, ${f.money(1000)} of interest costs about ${f.near(tax[0])} in tax. The same ${f.money(1000)} as a capital gain costs ${f.near(tax[1])}, and as eligible Canadian dividends about ${f.near(tax[2])}. Inside a TFSA or RRSP none of it is taxed as it is earned, which is why interest-paying investments are often the first to be sheltered.`,
        `在卑詩省，應課稅收入${f.money(s.income)}時，每${f.money(1000)}利息大約要付${f.near(tax[0])}稅。同樣${f.money(1000)}如果是資本增值，稅款是${f.near(tax[1])}；如果是合資格加拿大股息，大約是${f.near(tax[2])}。在TFSA或RRSP內，這些收入在賺取時都不用課稅，所以收取利息的投資通常最先放進註冊賬戶。`);
      return {
        take,
        chart: c.bars({ title: t('Tax on $1,000 of each kind of investment income', '每$1,000各類投資收入的稅款'), desc: take, cats, wide: true, series: [{ key: 's2', name: '', values: tax }], y: { fmt: v => f.money(v), label: t('Tax in a non-registered account', '在非註冊賬戶內的稅款') }, labels: v => f.money(v), tips: cats.map((cat, i) => tip(cat, `${f.money(tax[i])} ${t('per $1,000', '（每$1,000）')}`)) }),
        legend: '',
        table: { caption: t(`Marginal tax rates at ${f.money(s.income)} in BC, ${c.T.year}`, `卑詩省${c.T.year}年收入${f.money(s.income)}的邊際稅率`), head: [t('Income type', '收入類別'), t('Non-registered', '非註冊賬戶'), 'TFSA', 'RRSP / RRIF'], rows: [[cats[0], f.pct(r.ordinary), t('none', '沒有'), t('taxed as income when withdrawn', '提款時當作收入課稅')], [cats[1], f.pct(r.capitalGains), t('none', '沒有'), t('taxed as income when withdrawn', '提款時當作收入課稅')], [cats[2], f.pct(Math.max(0, r.eligible)), t('none', '沒有'), t('taxed as income when withdrawn', '提款時當作收入課稅')]] },
        assume: [flat(t), t('Half of a capital gain is taxable. Eligible dividends are grossed up by 38% and then reduced by the federal and BC dividend tax credits. Foreign dividends are taxed like interest, and some foreign tax withheld inside a TFSA cannot be recovered.', '資本增值的一半須課稅。合資格股息先加計38%，再扣減聯邦及卑詩省的股息稅務抵免。海外股息的稅務處理與利息相同；在TFSA內被預扣的部分海外稅款無法取回。'), t('Which account suits which investment also depends on your time horizon, how much room you have and your whole plan.', '哪類投資適合放在哪個賬戶，還要考慮你的投資年期、可用的供款額和整體計劃。')]
      };
    }
  },
  {
    id: 'enough', kind: 'hypothetical',
    inputs: {
      age: range(45, 20, 64, 1, 'age', { en: 'Age now', zh: '現在年齡' }),
      savings: money(150000, 0, 10000000, 5000, { en: 'Saved so far', zh: '現有儲蓄' }),
      monthly: money(1000, 0, 20000, 50, { en: 'Monthly saving', zh: '每月儲蓄' }),
      retire: range(65, 55, 70, 1, 'age', { en: 'Retire at', zh: '退休年齡' }, true),
      spend: money(60000, 10000, 500000, 1000, { en: 'Yearly spending in retirement', zh: '退休後每年開支' }, true),
      pensions: money(20000, 0, 200000, 1000, { en: 'Yearly pensions (CPP, OAS, employer)', zh: '每年退休金（CPP、OAS、僱主）' }, true),
      real: range(3, 0, 6, 0.25, '%', { en: 'Return after inflation', zh: '扣除通脹後的回報' }, true)
    },
    view(s, c) {
      const { t, f } = c, retire = Math.max(s.retire, s.age + 1), r = M.retirement({ age: s.age, savings: s.savings, monthly: s.monthly, retireAge: retire, spend: s.spend, pensions: s.pensions, real: s.real / 100 });
      const until = x => (x.ranOut ? t(`to about age ${x.ranOut}`, `到大約${x.ranOut}歲`) : t('past age 95', '到95歲以後')), pts = x => x.rows.map(y => [y.age, y.value]);
      const take = t(`In today’s dollars, you could have about ${f.near(r.mid.atRetire)} at ${retire}, or between ${f.near(r.low.atRetire)} and ${f.near(r.high.atRetire)} if returns are 1.5 points lower or higher. Spending ${f.money(s.spend)} a year with ${f.money(s.pensions)} from pensions, the savings would last ${until(r.mid)} in the middle case, ${until(r.low)} if returns are lower and ${until(r.high)} if they are higher.`,
        `以今天的幣值計算，到${retire}歲時你大約會有${f.near(r.mid.atRetire)}；如果回報高或低1.5個百分點，則介乎${f.near(r.low.atRetire)}至${f.near(r.high.atRetire)}。退休後每年開支${f.money(s.spend)}，當中${f.money(s.pensions)}來自退休金，在中間情況下儲蓄可以用${until(r.mid)}；回報較低時可用${until(r.low)}，回報較高時可用${until(r.high)}。`);
      const names = [t(`Middle case, ${s.real}% after inflation`, `中間情況：扣除通脹後${s.real}%`), t('Returns 1.5 points lower to higher', '回報低或高1.5個百分點')];
      return {
        take,
        chart: c.line({ title: t('Savings by age, in today’s dollars', '按年齡顯示的儲蓄（今天的幣值）'), desc: take, x: { min: s.age, max: 95, fmt: v => String(v), label: t('Age', '年齡') }, y: { fmt: f.short },
          bands: [{ key: 's1', lo: pts(r.low), hi: pts(r.high) }], series: [{ key: 's1', name: names[0], pts: pts(r.mid) }], vrefs: [{ x: retire, label: t(`Retire at ${retire}`, `${retire}歲退休`) }], notes: [{ x: retire, y: r.mid.atRetire, text: [f.short(r.mid.atRetire)], side: 'left' }],
          tips: r.mid.rows.map((x, i) => ({ x: x.age, text: tip(t(`Age ${x.age}`, `${x.age}歲`), `${t('Middle case', '中間情況')}: ${f.money(x.value)}`, `${t('Lower to higher', '較低至較高')}: ${f.money(r.low.rows[i].value)} ${t('to', '至')} ${f.money(r.high.rows[i].value)}`) })) }),
        legend: legend([{ key: 's1', name: names[0] }, { key: 's1', name: names[1], shape: 'wash' }]),
        table: { caption: t('Savings by age, in today’s dollars', '按年齡顯示的儲蓄（今天的幣值）'), head: [t('Age', '年齡'), t('Lower', '較低'), t('Middle', '中間'), t('Higher', '較高')], rows: r.mid.rows.filter(x => (x.age - s.age) % 5 === 0 || x.age === retire || x.age === 95).map(x => { const i = x.age - s.age; return [String(x.age), f.money(r.low.rows[i].value), f.money(x.value), f.money(r.high.rows[i].value)]; }) },
        assume: [t('Everything is in today’s dollars, so the return is what is left after inflation. Saving stops at retirement; each year’s spending, less pensions, is then taken at the start of the year.', '所有數字均以今天的幣值計算，所以回報是指扣除通脹後的回報。退休後不再儲蓄；每年的開支扣除退休金後，在年初從儲蓄提取。'), t('Before income tax: withdrawals from an RRSP or RRIF are taxable, so the spending figure should be the before-tax amount you need. Returns are level each year; real markets are not, and a weak start to retirement matters more than a weak finish.', '未計入息稅：從RRSP或RRIF提款須課稅，所以開支數字應該是你需要的稅前金額。假設每年回報不變；真實市場並非如此，而且退休初期表現欠佳的影響，比後期欠佳更大。'), hypo(t)]
      };
    }
  },
  {
    id: 'cpp', kind: 'rules',
    inputs: {
      at65: money(900, 100, 1600, 25, { en: 'Monthly CPP at 65', zh: '65歲時每月CPP' }),
      liveTo: range(90, 70, 100, 1, 'age', { en: 'Compare totals at age', zh: '比較到哪個年齡的總額' })
    },
    view(s, c) {
      const { t, f, F } = c, r = M.cppTiming({ at65: s.at65, liveTo: s.liveTo, F }), [a, b, d] = r.options, low = [...r.options].sort((x, y) => x.total - y.total)[0], ages = Array.from({ length: 36 }, (_, i) => 60 + i);
      const line = o => ages.map(age => [age, o.monthly * 12 * Math.max(0, age - o.start)]), names = r.options.map(o => t(`Start at ${o.start}: ${f.money(o.monthly)} a month`, `${o.start}歲開始：每月${f.money(o.monthly)}`));
      const take = t(`With ${f.money(s.at65)} a month at 65, starting at 60 pays ${f.money(a.monthly)} for life and waiting until 70 pays ${f.money(d.monthly)}. Starting at 60 has collected more in total until about age ${Math.round(r.even6070)}; after that, 70 pulls ahead. By ${s.liveTo}, starting at ${r.best.start} has paid the most, about ${f.near(r.best.total - low.total)} more than starting at ${low.start}. Amounts are in today’s dollars.`,
        `如果65歲開始每月可領${f.money(s.at65)}：60歲開始領取，終身每月${f.money(a.monthly)}；等到70歲才領，每月${f.money(d.monthly)}。在大約${Math.round(r.even6070)}歲之前，60歲開始領取的累計總額較多；之後就由70歲開始的領先。到${s.liveTo}歲時，${r.best.start}歲開始領取的總額最多，比${low.start}歲開始多大約${f.near(r.best.total - low.total)}。金額以今天的幣值計算。`);
      return {
        take,
        chart: c.line({ title: t('Total CPP collected by age, for three starting ages', '三個開始領取年齡的累計CPP總額'), desc: take, x: { min: 60, max: 95, fmt: v => String(v), ticks: [60, 65, 70, 75, 80, 85, 90, 95], label: t('Age', '年齡') }, y: { fmt: f.short, label: t('Total collected so far', '累計已領取金額') },
          series: [{ key: 's2', name: names[0], pts: line(a), end: t('from 60', '60歲起') }, { key: 's0', name: names[1], pts: line(b), end: t('from 65', '65歲起') }, { key: 's1', name: names[2], pts: line(d), end: t('from 70', '70歲起') }], vrefs: [{ x: s.liveTo, label: t(`Age ${s.liveTo}`, `${s.liveTo}歲`) }],
          tips: ages.map(age => ({ x: age, text: tip(t(`Age ${age}`, `${age}歲`), ...r.options.map(o => `${t(`From ${o.start}`, `${o.start}歲起`)}: ${f.money(o.monthly * 12 * Math.max(0, age - o.start))}`)) })) }),
        legend: legend([{ key: 's2', name: names[0] }, { key: 's0', name: names[1] }, { key: 's1', name: names[2] }]),
        table: { caption: t('Three starting ages compared', '三個開始領取年齡的比較'), head: [t('Start at', '開始年齡'), t('Change from 65', '與65歲相比'), t('Monthly', '每月金額'), t(`Total by ${s.liveTo}`, `到${s.liveTo}歲的總額`)], rows: r.options.map(o => [String(o.start), f.pct(o.factor - 1, 0, true), f.money2(o.monthly), f.money(o.total)]) },
        more: { title: t('How this compares with the published amounts', '與官方公布金額的比較'), html: c.table({ caption: t('Published monthly amounts', '官方公布的每月金額'), head: [t('Benefit', '福利'), t('Monthly amount', '每月金額')], rows: [[t('CPP at 65, maximum for a new recipient (January 2026)', '65歲領取CPP的新領取人最高金額（2026年1月）'), f.money2(F.cpp_max_65)], [t('CPP at 65, average for new recipients (July 2026)', '65歲領取CPP的新領取人平均金額（2026年7月）'), f.money2(F.cpp_average_65)], [t('Old Age Security at 65 to 74, maximum (October to December 2026)', '65至74歲老年保障金（OAS）最高金額（2026年10月至12月）'), f.money2(F.oas_65_74)], [t('Old Age Security at 75 and over, maximum (October to December 2026)', '75歲及以上老年保障金（OAS）最高金額（2026年10月至12月）'), f.money2(F.oas_75_plus)]] }) + `<p>${t('Old Age Security can also be delayed: each month after 65 adds 0.6%, up to 36% more at 70. It cannot start before 65.', '老年保障金（OAS）同樣可以延遲領取：65歲後每延遲一個月增加0.6%，到70歲最多增加36%。OAS不能在65歲前開始領取。')}</p>` },
        assume: [t('CPP is reduced by 0.6% for each month it starts before 65 (36% less at 60) and increased by 0.7% for each month after 65 (42% more at 70). Your own amount at 65 is on your My Service Canada statement of contributions.', '在65歲前開始領取CPP，每提早一個月減少0.6%（60歲開始即減少36%）；65歲後才領取，每延遲一個月增加0.7%（70歲開始即增加42%）。你個人在65歲可領取的金額，可在My Service Canada的供款記錄查閱。'), t('Totals add up payments in today’s dollars and ignore tax, investment returns on money collected early, further contributions and survivor benefits. Health, other income and the need for the money matter as much as the arithmetic.', '總額是把以今天幣值計算的款項相加，並未考慮稅項、提早領取的款項可賺取的投資回報、繼續供款的影響和遺屬福利。健康狀況、其他收入和是否急需用錢，與這些計算同樣重要。')]
      };
    }
  },
  {
    id: 'income', kind: 'hypothetical',
    inputs: {
      savings: money(500000, 50000, 10000000, 10000, { en: 'Savings at retirement', zh: '退休時的儲蓄' }),
      withdraw: money(30000, 1000, 500000, 1000, { en: 'Taken out each year', zh: '每年提取' })
    },
    view(s, c) {
      const { t, f, F } = c, r = M.sequenceRisk({ savings: s.savings, withdraw: s.withdraw }), names = [t('Weak years first', '先遇上差的年份'), t('Strong years first', '先遇上好的年份')], out = x => (x.ranOut ? t(`runs out in year ${x.ranOut}`, `在第${x.ranOut}年用完`) : t(`ends at about ${f.near(x.end)}`, `最後剩下大約${f.near(x.end)}`));
      const take = t(`Both lines use the same ${r.years} yearly returns, averaging ${f.pct(r.average)}, and the same ${f.money(s.withdraw)} taken out each year. With the weak years first, the money ${out(r.weakFirst)}. With the strong years first, it ${out(r.strongFirst)}. The order of returns matters most in the first years of withdrawals, which is why the plan for those years deserves the most care.`,
        `兩條線採用相同的${r.years}個年度回報（平均${f.pct(r.average)}），每年同樣提取${f.money(s.withdraw)}。如果先遇上差的年份，這筆錢${out(r.weakFirst)}。如果先遇上好的年份，則${out(r.strongFirst)}。回報出現的先後次序，在開始提款的頭幾年影響最大，所以這幾年的安排最需要小心計劃。`);
      const ages = [65, 71, 75, 80, 85, 90, 95];
      return {
        take,
        chart: c.line({ title: t('Same returns, different order', '相同的回報，不同的次序'), desc: take, x: { min: 0, max: r.years, fmt: v => String(v), label: t('Years into retirement', '退休後的年數') }, y: { fmt: f.short },
          series: [{ key: 's1', name: names[1], pts: r.strongFirst.rows.map(x => [x.year, x.value]), end: f.short(r.strongFirst.end) }, { key: 's2', name: names[0], pts: r.weakFirst.rows.map(x => [x.year, x.value]), end: f.short(r.weakFirst.end) }],
          tips: r.weakFirst.rows.map((x, i) => ({ x: x.year, text: tip(t(`Year ${x.year}`, `第${x.year}年`), `${names[0]}: ${f.money(x.value)}`, `${names[1]}: ${f.money(r.strongFirst.rows[i].value)}`) })) }),
        legend: legend([{ key: 's2', name: names[0] }, { key: 's1', name: names[1] }]),
        table: { caption: t('Balance by year', '逐年結餘'), head: [t('Year', '年'), t('Return, weak years first', '回報（差的年份在先）'), names[0], names[1]], rows: r.weakFirst.rows.slice(1).map((x, i) => [String(x.year), f.pct(M.SEQUENCE[i], 0, true), f.money(x.value), f.money(r.strongFirst.rows[i + 1].value)]) },
        more: { title: t('RRIF minimum withdrawals', 'RRIF最低提款額'), html: c.table({ caption: t('Share of the 1 January value that must be taken out each year', '每年必須提取的比例（按1月1日的價值計算）'), head: [t('Age at the start of the year', '年初的年齡'), t('Minimum', '最低提款比例'), t(`On ${f.money(s.savings)}`, `以${f.money(s.savings)}計`)], rows: ages.map(age => [age === 95 ? t('95 and over', '95歲及以上') : String(age), f.pct(M.rrifFactor(age, F), 2), f.money(s.savings * M.rrifFactor(age, F))]) }) + `<p>${t('An RRSP must be converted by the end of the year you turn 71. The minimum is a floor, not a spending plan: it is taxable income whether or not you need the money.', 'RRSP必須在你年滿71歲那一年的年底前轉換。最低提款額只是下限，並非開支計劃：不論你是否需要這筆錢，它都屬於應課稅收入。')}</p>` },
        assume: [t('The yearly returns are invented for teaching and are the same in both lines, only reversed. They are not the record of any market or fund.', '年度回報是為教學而虛構的，兩條線採用相同的數字，只是次序相反。並非任何市場或基金的紀錄。'), t('The same dollar amount is taken at the start of every year, with no adjustment for inflation or tax.', '每年年初提取相同的金額，沒有按通脹或稅項調整。'), hypo(t)]
      };
    }
  },
  {
    id: 'last', kind: 'hypothetical',
    inputs: {
      savings: money(400000, 10000, 10000000, 10000, { en: 'Savings', zh: '儲蓄' }),
      withdraw: money(24000, 1000, 500000, 1000, { en: 'Taken out each year', zh: '每年提取' }),
      real: range(3, 0, 6, 0.25, '%', { en: 'Return after inflation', zh: '扣除通脹後的回報' })
    },
    view(s, c) {
      const { t, f } = c, r = M.lasting({ savings: s.savings, withdraw: s.withdraw, real: s.real / 100 }), yrs = x => (x.years == null ? t('more than 50 years', '超過50年') : x.years < 1 ? t('less than a year', '不足一年') : t(`about ${f.years(x.years)}`, `大約${x.years}年`)), horizon = Math.min(50, Math.max(10, (r.high.years ?? 50) + 3)), cut = x => x.rows.filter(y => y.year <= horizon).map(y => [y.year, y.value]);
      const names = [t(`At ${s.real}% a year`, `每年${s.real}%`), t(`At ${f.pct(r.low.rate)}`, `每年${f.pct(r.low.rate)}`), t(`At ${f.pct(r.high.rate)}`, `每年${f.pct(r.high.rate)}`)];
      const take = t(`${f.money(s.withdraw)} a year from ${f.money(s.savings)} is ${f.pct(r.startRate)} of the starting amount. At ${s.real}% a year after inflation it lasts ${yrs(r.mid)}; at ${f.pct(r.low.rate)}, ${yrs(r.low)}; at ${f.pct(r.high.rate)}, ${yrs(r.high)}. A lower withdrawal is the lever that buys the most time.`,
        `每年從${f.money(s.savings)}提取${f.money(s.withdraw)}，相當於開始時金額的${f.pct(r.startRate)}。扣除通脹後每年回報${s.real}%，可以用${yrs(r.mid)}；回報${f.pct(r.low.rate)}，可用${yrs(r.low)}；回報${f.pct(r.high.rate)}，可用${yrs(r.high)}。想用得更久，最有效的方法是減少每年的提款。`);
      return {
        take,
        chart: c.line({ title: t('How long the savings last', '儲蓄可以用多久'), desc: take, x: { min: 0, max: horizon, fmt: v => String(v), label: t('Years', '年') }, y: { fmt: f.short },
          series: [{ key: 's0', name: names[2], pts: cut(r.high) }, { key: 's1', name: names[0], pts: cut(r.mid) }, { key: 's2', name: names[1], pts: cut(r.low) }],
          notes: [r.low, r.mid, r.high].filter((x, i, all) => x.years != null && x.years <= horizon && all.findIndex(y => y.years === x.years) === i).map(x => ({ x: x.years, y: 0, side: 'over', text: [f.years(x.years)] })),
          tips: r.mid.rows.filter(y => y.year <= horizon).map((x, i) => ({ x: x.year, text: tip(t(`Year ${x.year}`, `第${x.year}年`), `${names[1]}: ${f.money(r.low.rows[i].value)}`, `${names[0]}: ${f.money(x.value)}`, `${names[2]}: ${f.money(r.high.rows[i].value)}`) })) }),
        legend: legend([{ key: 's2', name: names[1] }, { key: 's1', name: names[0] }, { key: 's0', name: names[2] }]),
        table: { caption: t('Balance by year, in today’s dollars', '逐年結餘（今天的幣值）'), head: [t('Year', '年'), names[1], names[0], names[2]], rows: r.mid.rows.filter(y => y.year <= horizon && y.year % 5 === 0).map(x => [String(x.year), f.money(r.low.rows[x.year].value), f.money(x.value), f.money(r.high.rows[x.year].value)]) },
        assume: [t('In today’s dollars: the withdrawal keeps its buying power and the return is what is left after inflation. Each withdrawal is taken at the start of the year. Before tax.', '以今天的幣值計算：提款額維持相同的購買力，回報是指扣除通脹後的回報。每年年初提款。未計稅項。'), t('Returns are level each year. Real markets are uneven, and falls early in retirement shorten these periods.', '假設每年回報不變。真實市場起伏不定，退休初期遇上下跌會令儲蓄更快用完。'), hypo(t)]
      };
    }
  },
  {
    id: 'home', kind: 'rules',
    inputs: {
      price: money(700000, 200000, 3000000, 25000, { en: 'Home price', zh: '樓價' }),
      monthly: money(1500, 100, 20000, 100, { en: 'Monthly saving', zh: '每月儲蓄' }),
      savings: money(20000, 0, 2000000, 1000, { en: 'Saved so far', zh: '現有儲蓄' }),
      ret: range(3, 0, 6, 0.25, '%', { en: 'Return on savings', zh: '儲蓄回報' }, true),
      income: money(90000, 0, 1000000, 5000, { en: 'Taxable income', zh: '應課稅收入' }, true)
    },
    view(s, c) {
      const { t, f, F } = c, rate = M.bcMarginalRates(s.income, c.T).ordinary, r = M.homePlan({ price: s.price, monthly: s.monthly, savings: s.savings, ret: s.ret / 100, rate, F }), full = s.price >= F.down_payment_full_price;
      const when = m => (m == null ? t('more than 20 years', '超過20年') : m === 0 ? t('today', '現在') : f.span(m)), sooner = r.plainTwenty != null && r.fhsaTwenty != null ? r.plainTwenty - r.fhsaTwenty : 0, horizon = Math.min(240, Math.max(24, (r.plainTwenty ?? 240) + 12)), rows = r.rows.filter(x => x.month <= horizon);
      const names = [t('Saving only', '只靠儲蓄'), t('With FHSA refunds saved', '加上FHSA退稅')];
      const take = t(`The minimum down payment on ${f.money(s.price)} is ${f.near(r.minimum)}${full ? '' : `; 20% down, which avoids mortgage insurance, is ${f.near(r.twenty)}`}. Saving ${f.money(s.monthly)} a month from ${f.money(s.savings)}, you would reach the minimum in ${when(r.plainMin)}${full ? '' : ` and 20% in ${when(r.plainTwenty)}`}. ${sooner > 0 ? `Putting the first ${f.money(F.fhsa_annual)} a year through an FHSA and saving the tax refunds gets to 20% about ${f.span(sooner)} sooner.` : `An FHSA adds tax refunds of about ${f.near(r.refunds)} over the period shown.`}`,
        `${f.money(s.price)}的物業，最低首期是${f.near(r.minimum)}${full ? '' : `；付兩成首期（${f.near(r.twenty)}）就不用買按揭保險`}。現有${f.money(s.savings)}，每月再儲${f.money(s.monthly)}，${when(r.plainMin)}後可達到最低首期${full ? '' : `，${when(r.plainTwenty)}後可達到兩成首期`}。${sooner > 0 ? `如果每年首${f.money(F.fhsa_annual)}經FHSA儲蓄，並把退稅也儲起來，可以提早大約${f.span(sooner)}儲夠兩成首期。` : `在圖中的期間，使用FHSA可多得大約${f.near(r.refunds)}退稅。`}`);
      return {
        take,
        chart: c.line({ title: t('Savings on the way to a down payment', '邁向首期的儲蓄進度'), desc: take, x: { min: 0, max: horizon / 12, fmt: v => String(v), label: t('Years from today', '由今天起計的年數') }, y: { fmt: f.short, max: Math.max(r.twenty, r.minimum) * 1.12 },
          series: [{ key: 's2', name: names[0], pts: rows.map(x => [x.month / 12, Math.min(x.plain, r.twenty * 1.12)]) }, { key: 's1', name: names[1], pts: rows.map(x => [x.month / 12, Math.min(x.fhsa, r.twenty * 1.12)]) }],
          refs: full ? [{ y: r.minimum, label: t(`20% down: ${f.short(r.minimum)}`, `兩成首期：${f.short(r.minimum)}`) }] : [{ y: r.minimum, label: t(`Minimum: ${f.short(r.minimum)}`, `最低首期：${f.short(r.minimum)}`) }, { y: r.twenty, label: t(`20% down: ${f.short(r.twenty)}`, `兩成首期：${f.short(r.twenty)}`) }],
          tips: rows.filter(x => x.month % 3 === 0).map(x => ({ x: x.month / 12, text: tip(when(x.month), `${names[0]}: ${f.money(x.plain)}`, `${names[1]}: ${f.money(x.fhsa)}`) })) }),
        legend: legend([{ key: 's2', name: names[0] }, { key: 's1', name: names[1] }]),
        table: { caption: t('Time to reach each target', '達到各個目標所需的時間'), head: [t('Target', '目標'), t('Amount', '金額'), names[0], names[1]], rows: [[t('Minimum down payment', '最低首期'), f.money(r.minimum), when(r.plainMin), when(r.fhsaMin)], ...(full ? [] : [[t('20% down payment', '兩成首期'), f.money(r.twenty), when(r.plainTwenty), when(r.fhsaTwenty)]])] },
        assume: [t(`Minimum down payment: 5% of the first ${f.money(F.down_payment_tier1_cap)} and 10% of the rest, for homes under ${f.money(F.down_payment_full_price)}; 20% at that price or more. With less than 20% down, mortgage loan insurance is required and its premium is added to the mortgage.`, `最低首期：樓價首${f.money(F.down_payment_tier1_cap)}的5%，餘額的10%，適用於${f.money(F.down_payment_full_price)}以下的物業；樓價達到或超過這個金額則須付20%。首期不足兩成，必須購買按揭貸款保險，保費會加進按揭貸款內。`), t(`FHSA: up to ${f.money(F.fhsa_annual)} a year and ${f.money(F.fhsa_lifetime)} in a lifetime for eligible first-time buyers; contributions are deductible and a qualifying withdrawal is tax-free. Here each year’s refund, at a ${f.pct(rate)} tax rate, arrives a year later and is saved. The Home Buyers’ Plan separately allows up to ${f.money(F.hbp_limit)} from an RRSP, to be repaid.`, `FHSA：合資格的首次置業人士每年最多供款${f.money(F.fhsa_annual)}，終身上限${f.money(F.fhsa_lifetime)}；供款可以扣稅，合資格提款免稅。這裏假設每年的退稅（按${f.pct(rate)}稅率計算）在一年後收到並儲起來。另外，置業者計劃（HBP）容許從RRSP提取最多${f.money(F.hbp_limit)}，日後須分期歸還。`), t(`Savings earn a level ${s.ret}% a year, with no tax on the interest. Closing costs, land transfer tax and price changes are not included.`, `儲蓄每年賺取${s.ret}%回報，利息不計稅項。未計成交費用、物業轉讓稅和樓價變動。`)]
      };
    }
  },
  {
    id: 'heirs', kind: 'rules',
    inputs: {
      tfsa: money(100000, 0, 5000000, 10000, { en: 'In a TFSA', zh: 'TFSA內的金額' }),
      rrsp: money(300000, 0, 10000000, 10000, { en: 'In an RRSP or RRIF', zh: 'RRSP或RRIF內的金額' }),
      nonreg: money(200000, 0, 10000000, 10000, { en: 'Non-registered investments', zh: '非註冊投資' }),
      gain: range(40, 0, 90, 5, '%', { en: 'Share of that which is untaxed gain', zh: '當中尚未課稅的增值比例' }, true),
      other: money(40000, 0, 1000000, 5000, { en: 'Other income in the final year', zh: '最後一年的其他收入' }, true),
      named: pick('yes', YESNO, { en: 'Beneficiaries named on TFSA and RRSP?', zh: 'TFSA和RRSP有否指定受益人？' }, true),
      spouse: pick('no', YESNO, { en: 'Left to a spouse?', zh: '是否留給配偶？' }, true)
    },
    view(s, c) {
      const { t, f, F } = c, r = M.estate({ tfsa: s.tfsa, rrsp: s.rrsp, nonreg: s.nonreg, gainShare: s.gain / 100, otherIncome: s.other, named: s.named === 'yes', spouse: s.spouse === 'yes', T: c.T, F });
      const names = { tfsa: 'TFSA', rrsp: t('RRSP or RRIF', 'RRSP或RRIF'), nonreg: t('Non-registered', '非註冊投資') }, parts = [t('Reaches your heirs', '家人實際收到'), t('Income tax', '入息稅'), t('Probate fee', '遺囑認證費')], rr = r.rows[1];
      const take = s.spouse === 'yes' ? t(`Left to a spouse, the RRSP or RRIF and the unrealized gains can roll over, so no income tax is due now: about ${f.near(r.net)} of ${f.near(r.gross)} passes on. The tax is deferred, not cancelled. It comes due when the surviving spouse withdraws the money or dies.`, `如果留給配偶，RRSP或RRIF以及未變現的增值可以轉移給配偶，現階段不用繳入息稅：${f.near(r.gross)}當中大約${f.near(r.net)}可以傳承下去。稅項只是延後，並非取消；到在生配偶提款或離世時仍須繳付。`)
        : t(`Of ${f.near(r.gross)} in total, about ${f.near(r.net)} would reach your heirs. The RRSP or RRIF gives up the most: all of it counts as income in the final year, taxed here at an average of ${f.pct(r.averageRate, 0)}, leaving ${f.near(rr.net)} of ${f.near(rr.gross)}. The TFSA passes on untaxed${r.probate ? `, and probate takes about ${f.near(r.probate)}` : ''}.`, `合共${f.near(r.gross)}當中，家人實際大約收到${f.near(r.net)}。RRSP或RRIF被扣得最多：全數當作最後一年的收入，這裏的平均稅率是${f.pct(r.averageRate, 0)}，${f.near(rr.gross)}只剩下${f.near(rr.net)}。TFSA可以免稅傳承${r.probate ? `；遺囑認證費大約是${f.near(r.probate)}` : ''}。`);
      const cats = r.rows.map(x => names[x.key]);
      return {
        take,
        chart: c.bars({ title: t('What reaches heirs from each account', '各賬戶實際傳給家人的金額'), desc: take, cats, wide: true, stacked: true, series: [{ key: 's1', name: parts[0], values: r.rows.map(x => x.net) }, { key: 's2', name: parts[1], values: r.rows.map(x => x.tax) }, { key: 's0', name: parts[2], values: r.rows.map(x => x.probate) }], y: { fmt: f.short }, labels: (v, i) => f.short(r.rows[i].gross), tips: r.rows.map(x => tip(names[x.key], `${parts[0]}: ${f.money(x.net)}`, `${parts[1]}: ${f.money(x.tax)}`, `${parts[2]}: ${f.money(x.probate)}`)) }),
        legend: legend([{ key: 's1', name: parts[0], shape: 'block' }, { key: 's2', name: parts[1], shape: 'block' }, { key: 's0', name: parts[2], shape: 'block' }]),
        table: { caption: t('By account', '按賬戶劃分'), head: [t('Account', '賬戶'), t('Value', '價值'), parts[1], parts[2], parts[0]], rows: [...r.rows.map(x => [names[x.key], f.money(x.gross), f.money(x.tax), f.money(x.probate), f.money(x.net)]), [t('Total', '總計'), f.money(r.gross), f.money(r.tax), f.money(r.probate), f.money(r.net)]] },
        assume: [t(`With no spouse rollover, the whole RRSP or RRIF and half of the unrealized gain are added to income on the final tax return. Tax here uses the ${c.T.year} federal and BC brackets on top of the other income entered, with no credits.`, `如果沒有轉移給配偶，RRSP或RRIF的全數金額，以及未變現增值的一半，會計入最後一份報稅表的收入。這裏的稅項按${c.T.year}年聯邦及卑詩省稅階，在所輸入的其他收入之上計算，未計任何稅務抵免。`), t(`BC probate fees: none on the first ${f.money(F.bc_probate_free)}, then $6 per $1,000 up to $50,000 and $14 per $1,000 above that, plus a court filing fee. Accounts with a named beneficiary pass outside the estate and are not counted.`, `卑詩省遺囑認證費：首${f.money(F.bc_probate_free)}免費，其後至$50,000每$1,000收$6，$50,000以上每$1,000收$14，另加法院存檔費。已指定受益人的賬戶不經遺產處理，不計算在內。`), t('A principal residence is usually exempt from capital gains tax. Estates differ, and this is an illustration, not legal or tax advice.', '主要住所一般可豁免資本增值稅。每份遺產的情況不同，這只是示意例子，並非法律或稅務意見。')]
      };
    }
  },
  {
    id: 'expensive', kind: 'published',
    inputs: { group: pick('matched', [{ v: 'matched', label: { en: 'Matching history only', zh: '只顯示定義一致的市場' } }, { v: 'all', label: { en: 'All markets tracked', zh: '所有追蹤的市場' } }], { en: 'Show', zh: '顯示' }) },
    view(s, c) {
      // Only markets whose current and ten-year figures share one definition are compared. The rest can be shown, marked †, but never counted.
      const { t, f } = c, gapOf = x => ({ ...x, gap: x.pe / x.mean - 1 }), rows = c.MARKET.rows.filter(x => x.comparable).map(gapOf).sort((a, b) => b.gap - a.gap), rough = s.group === 'all' ? c.MARKET.rows.filter(x => !x.comparable).map(gapOf).sort((a, b) => b.gap - a.gap) : [];
      const above = rows.filter(x => x.gap > 0).length, top = rows[0], bottom = rows.at(-1), shown = [...rows, ...rough], dates = shown.map(x => x.asOf).sort();
      const n = rows.length, below = n - above, high = x => t(`${x.name} stands furthest above, at ${f.num(x.pe, 1)} times expected earnings against an average of ${f.num(x.mean, 1)}`, `${x.name}高出最多：股價相當於預期盈利的${f.num(x.pe, 1)}倍，十年平均是${f.num(x.mean, 1)}倍`), low = x => t(`${x.name} sits furthest below, at ${f.num(x.pe, 1)} times expected earnings against an average of ${f.num(x.mean, 1)}`, `${x.name}低出最多：股價相當於預期盈利的${f.num(x.pe, 1)}倍，十年平均是${f.num(x.mean, 1)}倍`);
      const count = !above ? t(`None of these ${n} markets is priced above its own ten-year average. ${low(bottom)}.`, `這${n}個市場的估值全部持平或低於本身的十年平均。${low(bottom)}。`)
        : !below ? t(`All ${n} of these markets are priced above their own ten-year averages. ${high(top)}.`, `這${n}個市場的估值全部高於本身的十年平均。${high(top)}。`)
        : t(`${above} of these ${n} markets ${above === 1 ? 'is' : 'are'} priced above ${above === 1 ? 'its' : 'their'} own ten-year average, and ${below} ${below === 1 ? 'is' : 'are'} at or below. ${high(top)}. ${low(bottom)}.`, `這${n}個市場當中，有${above}個的估值高於本身的十年平均，${below}個持平或低於平均。${high(top)}。${low(bottom)}。`);
      const take = n ? count + t(' A high price shows what investors already expect. It does not say when prices will change.', '估值高，反映投資者已經預期了甚麼，卻不能告訴我們價格何時會變。') : t('No comparable readings are available right now.', '目前沒有可作比較的數據。');
      return {
        take,
        chart: rows.length ? c.rows({ title: t('Price against expected earnings, now and on average', '股價相對預期盈利：現在與平均'), desc: take, mode: 'dumbbell', x: { zero: false, fmt: v => `${f.num(v, 0)}×`, label: t('Price ÷ expected earnings for the next 12 months', '股價 ÷ 未來12個月的預期盈利') },
          rows: shown.map(x => ({ label: x.comparable ? x.name : x.name + ' †', key: !x.comparable ? 's0' : x.gap > 0 ? 's2' : 's1', from: x.mean, to: x.pe, end: `${f.num(x.pe, 1)}× (${f.pct(x.gap, 0, true)})`, tip: tip(x.name, `${t('Now', '現在')}: ${f.num(x.pe, 1)}× (${f.date(x.asOf)})`, `${t('Ten-year average', '十年平均')}: ${f.num(x.mean, 1)}×`, `${t('Difference', '相差')}: ${f.pct(x.gap, 0, true)}`) })) }) : '',
        legend: legend([{ key: 's0', name: t('Ten-year average', '十年平均'), shape: 'dot' }, { key: 's2', name: t('Now, above its average', '現在：高於平均'), shape: 'dot' }, { key: 's1', name: t('Now, at or below its average', '現在：持平或低於平均'), shape: 'dot' }]),
        table: { caption: t('Forward price-to-earnings ratios', '預測市盈率'), head: [t('Market', '市場'), t('Now', '現在'), t('Ten-year average', '十年平均'), t('Difference', '相差'), t('Reading dated', '數據日期')], rows: shown.map(x => [x.comparable ? x.name : x.name + ' †', `${f.num(x.pe, 1)}×`, `${f.num(x.mean, 1)}×`, f.pct(x.gap, 0, true), f.date(x.asOf)]) },
        asOf: dates[0],
        assume: [rows.length ? t(`Readings are dated ${f.date(dates[0])} to ${f.date(dates.at(-1))} and come from each publisher’s own factsheet or report; averages can carry an earlier date. The comparison counts only markets whose current and ten-year figures share one definition and source.${rough.length ? ' Markets marked † do not: their average comes from a different document or an older date, so read the gap as rough.' : ''}`, `數據日期由${f.date(dates[0])}至${f.date(dates.at(-1))}，來自各發布機構本身的資料或報告；平均值的日期可能較早。比較時只計算現時與十年數據採用相同定義和來源的市場。${rough.length ? '標有†的市場並不符合這個條件：其平均值來自另一份文件或較早的日期，相差幅度只可作粗略參考。' : ''}`) : '', t('The forward price-to-earnings ratio divides the index level by the earnings analysts expect over the next 12 months. Those forecasts are often revised.', '預測市盈率是把指數水平除以分析員預期未來12個月的盈利。這些預測經常會被修訂。'), t('Valuation is a poor guide to the next year or two. Index names identify what was measured; this is not a recommendation to buy or sell any market.', '估值對未來一兩年的走勢參考價值不大。指數名稱只用來說明量度的對象；這並非買賣任何市場的建議。')].filter(Boolean)
      };
    }
  },
  {
    id: 'tenyear', kind: 'hypothetical',
    inputs: {
      amount: money(100000, 1000, 10000000, 1000, { en: 'Amount invested', zh: '投資金額' }),
      mix: pick('balanced', [{ v: 'cautious', label: { en: 'Cautious example', zh: '保守例子' } }, { v: 'balanced', label: { en: 'Balanced example', zh: '均衡例子' } }, { v: 'growth', label: { en: 'Growth example', zh: '增長例子' } }], { en: 'Type of portfolio', zh: '組合類型' }),
      years: range(10, 1, 30, 1, 'yr', { en: 'Years', zh: '年期' })
    },
    view(s, c) {
      const { t, f } = c, p = M.MIX_PRESETS[s.mix], rows = M.outcomeBands({ median: p.median, sigma: p.sigma, years: s.years }), end = rows.at(-1), v = k => s.amount * end[k], kind = { cautious: t('cautious', '保守'), balanced: t('balanced', '均衡'), growth: t('growth', '增長') }[s.mix];
      const take = t(`For ${f.money(s.amount)} in the ${kind} example over ${f.years(s.years)}, the middle outcome is about ${f.near(v('p50'))}. Eight outcomes in ten fall between ${f.near(v('p10'))} and ${f.near(v('p90'))}. The model puts the chance of ending below the starting amount at about ${f.pct(end.lossChance, 0)}. Nobody can know which of these paths the next ${f.years(s.years)} will take.`,
        `以${kind}例子投資${f.money(s.amount)}，${s.years}年後的中位結果大約是${f.near(v('p50'))}。十次有八次，結果會落在${f.near(v('p10'))}至${f.near(v('p90'))}之間。按這個模型計算，最後低於開始金額的機會大約是${f.pct(end.lossChance, 0)}。沒有人能預知未來${s.years}年會走哪一條路。`);
      const names = [t('Middle outcome', '中位結果'), t('8 in 10 outcomes', '十次有八次的結果')];
      return {
        take,
        chart: c.line({ title: t('The range of outcomes widens with time', '時間愈長，結果的範圍愈闊'), desc: take, x: { min: 0, max: s.years, fmt: v2 => String(v2), label: t('Years', '年') }, y: { fmt: f.short, zero: false },
          bands: [{ key: 's1', lo: rows.map(x => [x.year, s.amount * x.p10]), hi: rows.map(x => [x.year, s.amount * x.p90]) }], series: [{ key: 's1', name: names[0], pts: rows.map(x => [x.year, s.amount * x.p50]), end: f.short(v('p50')) }], refs: [{ y: s.amount, label: t('Starting amount', '開始時的金額') }],
          tips: rows.map(x => ({ x: x.year, text: tip(t(`Year ${x.year}`, `第${x.year}年`), `${names[0]}: ${f.money(s.amount * x.p50)}`, `${t('8 in 10 between', '十次有八次介乎')}: ${f.money(s.amount * x.p10)} ${t('and', '至')} ${f.money(s.amount * x.p90)}`, `${t('Chance of being below the start', '低於開始金額的機會')}: ${f.pct(x.lossChance, 0)}`) })) }),
        legend: legend([{ key: 's1', name: names[0] }, { key: 's1', name: names[1], shape: 'wash' }]),
        table: { caption: t('Range of outcomes by year', '逐年的結果範圍'), head: [t('Year', '年'), t('Lower (1 in 10 below)', '較低（十次有一次更低）'), names[0], t('Higher (1 in 10 above)', '較高（十次有一次更高）'), t('Chance below the start', '低於開始金額的機會')], rows: rows.filter(x => x.year && (s.years <= 12 || x.year % 5 === 0 || x.year === s.years)).map(x => [String(x.year), f.money(s.amount * x.p10), f.money(s.amount * x.p50), f.money(s.amount * x.p90), f.pct(x.lossChance, 0)]) },
        assume: [t(`Assumed inputs for the ${kind} example: a middle return of ${f.pct(p.median)} a year and a yearly swing of ${f.pct(p.sigma, 0)}. These are teaching assumptions, not forecasts or the record of any portfolio.`, `${kind}例子的假設數字：中位回報每年${f.pct(p.median)}，每年波幅${f.pct(p.sigma, 0)}。這些是教學用的假設，並非預測，也不是任何組合的業績。`), t('A statistical model with independent yearly returns. Real markets have more extreme years than it expects, so the true range is wider. Before fees, tax and inflation.', '這是統計模型，假設每年回報互相獨立。真實市場出現極端年份的次數比模型預期的多，所以實際範圍會更闊。未計收費、稅項和通脹。')]
      };
    }
  }
];

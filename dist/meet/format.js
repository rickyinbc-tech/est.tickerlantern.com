// Number, money and date formatting for the meeting pages, in English and
// Traditional Chinese. Written by hand rather than with Intl so the build
// prints identical text on every Node and browser version.

export const LANGS = ['en', 'zh'];
const MINUS = '−';

const group = whole => String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Plain number with thousands separators and a fixed number of decimals. */
export function num(value, digits = 0) {
  if (!Number.isFinite(value)) return '–';
  const neg = value < 0, fixed = Math.abs(value).toFixed(digits), [whole, frac] = fixed.split('.');
  const body = group(whole) + (frac ? '.' + frac : '');
  return (neg && Number(fixed) !== 0 ? MINUS : '') + body;
}

/** Whole dollars: $12,345 or −$1,200. */
export function money(value) {
  if (!Number.isFinite(value)) return '–';
  const rounded = Math.round(value);
  return (rounded < 0 ? MINUS : '') + '$' + group(Math.abs(rounded));
}

/** Dollars for a sentence: rounded so that "about $56,100" reads as an estimate. Round inputs are unchanged. */
export function moneyNear(value) {
  if (!Number.isFinite(value)) return '–';
  const a = Math.abs(value), step = a < 1000 ? 1 : a < 10000 ? 10 : a < 1e6 ? 100 : 1000;
  return money(Math.round(value / step) * step);
}

/** Dollars and cents, for monthly benefit amounts. */
export function money2(value) {
  if (!Number.isFinite(value)) return '–';
  return (value < 0 ? MINUS : '') + '$' + num(Math.abs(value), 2);
}

const trim = text => text.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');

/**
 * Short dollars for axes and labels. English: $950, $12K, $1.25M.
 * Chinese counts in 萬 and 億: $950, $1.2萬, $125萬, $1.2億.
 */
export function moneyShort(value, lang = 'en') {
  if (!Number.isFinite(value)) return '–';
  const a = Math.abs(value), sign = value < 0 ? MINUS : '';
  if (lang === 'zh') {
    if (a >= 1e8) return sign + '$' + trim((a / 1e8).toFixed(a >= 1e9 ? 0 : 2)) + '億';
    if (a >= 1e4) return sign + '$' + trim((a / 1e4).toFixed(a >= 1e6 ? 0 : 1)) + '萬';
    return sign + '$' + group(Math.round(a));
  }
  if (a >= 1e6) return sign + '$' + trim((a / 1e6).toFixed(a >= 1e7 ? 1 : 2)) + 'M';
  if (a >= 1e4) return sign + '$' + trim((a / 1e3).toFixed(0)) + 'K';
  if (a >= 1e3) return sign + '$' + trim((a / 1e3).toFixed(1)) + 'K';
  return sign + '$' + group(Math.round(a));
}

/** A ratio as a percentage: pct(0.0525, 1) is "5.3%"; signed adds + or −. */
export function pct(ratio, digits = 1, signed = false) {
  if (!Number.isFinite(ratio)) return '–';
  const v = ratio * 100, fixed = Math.abs(v).toFixed(digits), zero = Number(fixed) === 0;
  const sign = v < 0 && !zero ? MINUS : signed && !zero ? '+' : '';
  return sign + fixed + '%';
}

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** ISO date (YYYY-MM-DD) as "30 November 2026" or "2026年11月30日". */
export function date(iso, lang = 'en') {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  if (!m) return String(iso);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return lang === 'zh' ? `${y}年${mo}月${d}日` : `${d} ${EN_MONTHS[mo - 1]} ${y}`;
}

/** Month index counted from January of `startYear`: "Sep 2023" or "2023年9月". */
export function monthOf(index, startYear, lang = 'en', long = false) {
  const y = startYear + Math.floor(index / 12), mo = index % 12;
  return lang === 'zh' ? `${y}年${mo + 1}月` : `${(long ? EN_MONTHS : EN_SHORT)[mo]} ${y}`;
}

export function years(n, lang = 'en') {
  const v = Number.isInteger(n) ? String(n) : trim(n.toFixed(1));
  return lang === 'zh' ? `${v}年` : `${v} year${n === 1 ? '' : 's'}`;
}

export function months(n, lang = 'en') {
  return lang === 'zh' ? `${n}個月` : `${n} month${n === 1 ? '' : 's'}`;
}

/** "2 years 3 months" / "2年3個月", for recovery times. */
export function span(totalMonths, lang = 'en') {
  const y = Math.floor(totalMonths / 12), m = totalMonths % 12;
  if (!y) return months(m, lang);
  if (!m) return years(y, lang);
  return lang === 'zh' ? `${y}年${m}個月` : `${years(y)} ${months(m)}`;
}

/** Compact form for chart labels: "6 yrs 1 mo"; Chinese is already short. */
export function spanShort(totalMonths, lang = 'en') {
  if (lang === 'zh') return span(totalMonths, lang);
  const y = Math.floor(totalMonths / 12), m = totalMonths % 12;
  return [y ? `${y} yr${y === 1 ? '' : 's'}` : '', m ? `${m} mo` : ''].filter(Boolean).join(' ');
}

export const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Pick the string for a language from {en, zh}; plain strings pass through. */
export const L = (value, lang) => (value && typeof value === 'object' && 'en' in value ? (value[lang] ?? value.en) : value);

/** One formatter bundle per language, handed to every card. */
export function formatters(lang = 'en') {
  return {
    lang, num, money, money2, esc, near: moneyNear,
    short: v => moneyShort(v, lang),
    pct, date: iso => date(iso, lang), years: n => years(n, lang), months: n => months(n, lang), span: n => span(n, lang), spanShort: n => spanShort(n, lang),
    monthOf: (i, start, long) => monthOf(i, start, lang, long),
    t: value => L(value, lang)
  };
}

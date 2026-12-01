// The machine translation of the library wrote "美元" (US dollars) for every
// "dollar" and "$", although the guides are in Canadian dollars. This module
// corrects those strings wherever the English source does not name the US
// dollar. Amounts become the neutral "元"; "dollar" used as a measure
// ("dollar amount", "today's dollars") becomes "金額" or "幣值".
// Input and output are the stored Simplified strings; conversion to
// Traditional characters happens afterwards.

/** English text that really is about US dollars keeps "美元". */
const US_DOLLARS = /US\s?\$|USD|U\.S\.|\bUS\b|United States|American|greenback/;
/** Chinese text with no known English source is left alone when it names the US market, an exchange rate or Canadian dollars alongside. */
const AMBIGUOUS = /美国|美股|美联储|汇率|外币|外汇|兑|货币|加元|加币|CAD|USD|US\$/;

const AMOUNT = /(\d[\d,.]*\s*(?:k|K|m|M|bn|千|百万|万亿|万|亿)?)(\s*)美元/g;

function everyUse(zh) {
  return zh
    .replace(/平均美元成本|美元成本平均/g, '平均成本')
    .replace(AMOUNT, '$1$2元')
    .replace(/([（(])\s*美元\s*([）)])/g, '$1元$2')
    .replace(/(每一|下一|上一|每|一)(\s*)美元/g, '$1$2元')
    .replace(/(今天的|今日的|当前的?|现在的|未来的?|不变的?|起始日期的?|购买力的?|名义|实际|年)(\s*)美元/g, '$1$2币值')
    .replace(/美元(?:金额|数额|价值|数字)/g, '金额')
    .replace(/美元/g, '金额');
}

/** Corrected translation of one English string, or the same string when nothing needs changing. */
export function fixCurrency(en, zh) {
  if (!zh.includes('美元') || US_DOLLARS.test(en)) return zh;
  return everyUse(zh);
}

/** Corrects every entry of a page dictionary ({translations: {english: chinese}}). */
export function fixDictionary(dict) {
  if (!dict || typeof dict.translations !== 'object') return dict;
  const translations = {};
  for (const [en, zh] of Object.entries(dict.translations)) translations[en] = typeof zh === 'string' ? fixCurrency(en, zh) : zh;
  return { ...dict, translations };
}

const squash = text => text.replace(/\s+/g, ' ').trim();

/** Every translated string that mentions "美元", across the given dictionaries, with its corrected form. A string seen with and without a US-dollar source is left unchanged. */
export function knownStrings(dicts) {
  const known = new Map();
  for (const dict of dicts) for (const [en, zh] of Object.entries(dict?.translations || {})) {
    if (typeof zh !== 'string' || !zh.includes('美元')) continue;
    const key = squash(zh), fixed = squash(fixCurrency(en, zh));
    known.set(key, known.has(key) && known.get(key) !== fixed ? key : fixed);
  }
  return known;
}

/** Corrects one run of plain text: from its English source when the translation is a known string, otherwise only when nothing in it suggests US dollars or a currency comparison. */
export function fixText(text, ...maps) {
  if (!text.includes('美元')) return text;
  const key = squash(text);
  for (const map of maps) if (map?.has(key)) return text.replace(text.trim(), () => map.get(key));
  if (AMBIGUOUS.test(text)) return text;
  return everyUse(text);
}

const decode = text => text.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
const encodeText = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encodeAttr = text => encodeText(text).replace(/"/g, '&quot;');

/** Corrects a stored translated page: visible text, described attributes and the structured data. */
export function fixPage(html, ...maps) {
  if (!html.includes('美元')) return html;
  return html.replace(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)|(<[^>]+>)|([^<]+)/g, (match, raw, tag, text) => {
    if (raw) return raw.includes('application/ld+json') && raw.includes('美元') ? raw.replace(/"((?:[^"\\]|\\.)*)"/g, (whole, value) => value.includes('美元') && !value.includes('\\') ? `"${fixText(value, ...maps)}"` : whole) : raw;
    if (tag) return tag.includes('美元') ? tag.replace(/\b(content|aria-label|title|alt|placeholder)="([^"]*)"/g, (whole, name, value) => value.includes('美元') ? `${name}="${encodeAttr(fixText(decode(value), ...maps))}"` : whole) : tag;
    return text.includes('美元') ? encodeText(fixText(decode(text), ...maps)) : text;
  });
}

/** Corrects every string inside a JSON value (used for the Chinese search index). */
export function fixJson(value, ...maps) {
  if (typeof value === 'string') return fixText(value, ...maps);
  if (Array.isArray(value)) return value.map(item => fixJson(item, ...maps));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fixJson(item, ...maps)]));
  return value;
}

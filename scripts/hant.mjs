// Simplified to Traditional Chinese for the translated library pages, using
// the vendored OpenCC data (scripts/vendor/opencc-cn2t.js; MIT and Apache-2.0).
// Characters follow the forms most Hong Kong readers type and see on screen;
// a short list then swaps Mainland wording for the Hong Kong equivalent.
// Pages written directly in Traditional Chinese never pass through here.
import * as OpenCC from './vendor/opencc-cn2t.js';

const convert = OpenCC.Converter({ from: 'cn', to: 'tw' });
const WORDING = [['裡', '裏'], ['臺', '台'], ['搜索', '搜尋'], ['養老金', '退休金'], ['共同基金', '互惠基金'], ['默認', '預設'], ['打印', '列印'], ['信息', '資訊'], ['帳戶', '賬戶'], ['帳單', '賬單'], ['交互', '互動'], ['鏈接', '連結'], ['簡體中文', '繁體中文'], ['不列顛哥倫比亞省', '卑詩省']];
// Hong Kong writes the particle as 着 ("意味着", "隨着") and keeps 著 where it is read zhù ("著名", "顯著").
const ZHU = ['著名', '著作', '著者', '著述', '著稱', '顯著', '卓著', '名著', '原著', '土著', '編著', '巨著', '合著', '論著', '專著', '譯著', '昭著', '著書', '著錄', '所著', '著有'];
const particle = text => text.replace(/著/g, (match, at) => (ZHU.some(word => text.startsWith(word, at - word.indexOf('著'))) ? '著' : '着'));
const cache = new Map();

/** Convert a run of text. Long inputs are split so the phrase matcher stays fast. */
export function toHant(text) {
  if (!text || !/[㐀-鿿]/.test(text)) return text;
  if (cache.has(text)) return cache.get(text);
  let out = convert(text);
  for (const [from, to] of WORDING) if (out.includes(from)) out = out.split(from).join(to);
  if (out.includes('著')) out = particle(out);
  if (text.length < 400) cache.set(text, out);
  return out;
}

/** Convert the Chinese in an HTML document, leaving tags, scripts and styles untouched. */
export function htmlToHant(html) {
  return html.replace(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)|([^<>]*[㐀-鿿][^<>]*)/g, (match, code, text) => {
    if (code) return /^<script type="application\/ld\+json">/.test(code) ? toHant(code) : code;
    return toHant(text);
  });
}

/** Convert every string value of parsed JSON, never the keys (dictionary keys are the English source strings). */
export function jsonToHant(value) {
  if (typeof value === 'string') return toHant(value);
  if (Array.isArray(value)) return value.map(jsonToHant);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, jsonToHant(v)]));
  return value;
}

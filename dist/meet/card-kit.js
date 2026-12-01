// Shared pieces for the conversation cards: input definitions, state
// handling, the compact link format used by Present mode and the recap, and
// small helpers every card's view uses.
import { formatters, L } from './format.js';
import { lineChart, barChart, rowChart, dataTable } from './charts.js';

/** Input builders. Labels are {en, zh}. `more: true` moves an input under "More settings". */
export const money = (def, min, max, step, label, more) => ({ type: 'money', def, min, max, step, label, more });
export const range = (def, min, max, step, unit, label, more) => ({ type: 'range', def, min, max, step, unit, label, more });
export const pick = (def, options, label, more) => ({ type: 'pick', def, options, label, more });

/** Clamp raw values (strings from a form or a link) to a card's inputs. */
export function normalize(card, raw = {}) {
  const state = {};
  for (const [key, spec] of Object.entries(card.inputs)) {
    const value = raw[key];
    if (spec.type === 'pick') { const hit = spec.options.find(o => String(o.v) === String(value)); state[key] = hit ? hit.v : spec.def; continue; }
    const n = typeof value === 'number' ? value : value == null || value === '' ? NaN : Number(value);
    if (!Number.isFinite(n)) { state[key] = spec.def; continue; }
    const snapped = spec.type === 'range' ? Math.round((n - spec.min) / spec.step) * spec.step + spec.min : n;
    state[key] = Math.min(spec.max, Math.max(spec.min, +snapped.toFixed(6)));
  }
  return state;
}

/** Only the values that differ from a card's defaults, for short links. */
export function changed(card, state) {
  const out = {};
  for (const [key, spec] of Object.entries(card.inputs)) if (state[key] !== spec.def) out[key] = state[key];
  return out;
}

/** "gic~amount=80000~years=10,drop" ⇄ [{id, raw}]. Unknown cards are dropped by the caller. */
export function encodeList(items) {
  return items.map(({ id, raw = {} }) => [id, ...Object.entries(raw).map(([k, v]) => `${k}=${v}`)].join('~')).join(',');
}
export function decodeList(text) {
  return String(text || '').split(',').map(part => part.trim()).filter(Boolean).map(part => {
    const [id, ...pairs] = part.split('~'), raw = {};
    for (const pair of pairs) { const at = pair.indexOf('='); if (at > 0) raw[pair.slice(0, at)] = pair.slice(at + 1); }
    return { id, raw };
  }).filter(item => /^[a-z0-9-]{1,24}$/.test(item.id)).slice(0, 12);
}

/** How one input's value reads in a sentence or the recap. */
export function showValue(spec, value, f) {
  if (spec.type === 'money') return f.money(value);
  if (spec.type === 'pick') return f.t(spec.options.find(o => o.v === value)?.label ?? String(value));
  if (spec.unit === '%') return `${value}%`;
  if (spec.unit === 'yr') return f.years(value);
  if (spec.unit === 'age') return f.lang === 'zh' ? `${value}歲` : `age ${value}`;
  return String(value);
}

/** The context handed to a card's view. */
export function context({ lang = 'en', w = 760, h, big = false, id = 'ml-chart', F, T, MARKET }) {
  const f = formatters(lang), ctx = { w, h, big };
  return {
    lang, f, F, T, MARKET, id,
    t: (en, zh) => (lang === 'zh' ? zh : en),
    line: o => lineChart({ id, ...o }, ctx), bars: o => barChart({ id, ...o }, ctx), rows: o => rowChart({ id, ...o }, ctx),
    table: dataTable, narrow: w < 560
  };
}

export const label = (value, lang) => L(value, lang);
export const yearsOf = n => Array.from({ length: n + 1 }, (_, i) => i);

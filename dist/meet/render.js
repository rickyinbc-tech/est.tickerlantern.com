// HTML for the parts of a conversation card that the build pre-renders and the
// browser updates: the controls and the stage (chart, takeaway, numbers).
// Shared so that a card looks the same on its own page and in Present mode.
import { esc, formatters, num } from './format.js';
import { UI } from './i18n.js';
import { showValue } from './card-kit.js';
import { dataTable } from './charts.js';

const echo = (spec, value, f) => (spec.unit === '%' ? `${value}%` : spec.unit === 'yr' ? f.years(value) : String(value));

function control(card, key, state, lang, prefix) {
  const spec = card.inputs[key], f = formatters(lang), id = `${prefix}-${card.id}-${key}`, label = esc(f.t(spec.label)), value = state[key];
  if (spec.type === 'money') return `<div class="ml-field"><label for="${id}">${label}</label><div class="ml-money"><span aria-hidden="true">$</span><input id="${id}" name="${key}" type="text" inputmode="numeric" autocomplete="off" value="${num(value)}" data-type="money"></div></div>`;
  if (spec.type === 'range') return `<div class="ml-field ml-field--range"><label for="${id}"><span>${label}</span><output data-echo="${key}">${esc(echo(spec, value, f))}</output></label><input id="${id}" name="${key}" type="range" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${value}" data-type="range"></div>`;
  if (spec.options.length > 4) return `<div class="ml-field"><label for="${id}">${label}</label><select id="${id}" name="${key}" data-type="pick">${spec.options.map(o => `<option value="${esc(o.v)}"${o.v === value ? ' selected' : ''}>${esc(f.t(o.label))}</option>`).join('')}</select></div>`;
  return `<fieldset class="ml-field ml-seg"><legend>${label}</legend><div>${spec.options.map(o => `<label><input type="radio" name="${key}" value="${esc(o.v)}"${o.v === value ? ' checked' : ''} data-type="pick"><span>${esc(f.t(o.label))}</span></label>`).join('')}</div></fieldset>`;
}

/** The controls form: up to three inputs up front, the rest under "More settings". */
export function controlsHTML(card, state, lang, { prefix = 'in', openMore = false } = {}) {
  const u = UI[lang], keys = Object.keys(card.inputs), first = keys.filter(k => !card.inputs[k].more), rest = keys.filter(k => card.inputs[k].more);
  return `<form class="ml-controls" data-controls novalidate>${first.map(k => control(card, k, state, lang, prefix)).join('')}${rest.length ? `<details class="ml-moreset"${openMore ? ' open' : ''}><summary>${u.settings}</summary><div>${rest.map(k => control(card, k, state, lang, prefix)).join('')}</div></details>` : ''}<button class="ml-btn ml-btn--quiet" type="reset">${u.reset}</button></form>`;
}

export const tableHTML = view => (view.table ? `<div class="ml-table-wrap" tabindex="0" role="region" aria-label="${esc(view.table.caption)}">${dataTable(view.table)}</div>` : '');
export const moreHTML = view => (view.more ? `<h3>${esc(view.more.title)}</h3>${view.more.html}` : '');
export const assumeHTML = view => view.assume.map(line => `<li>${esc(line)}</li>`).join('');

/** Chart, takeaway and controls. `view` comes from renderCard(). */
export function stageHTML(card, view, lang, { prefix = 'in', openMore = false, heading = 'h2' } = {}) {
  const u = UI[lang], uid = `${prefix}-${card.id}`;
  return `<div class="ml-stage" data-stage="${card.id}">
  <div class="ml-stage__main">
    <figure class="ml-figure"><div class="ml-chart" data-out="chart">${view.chart}</div><figcaption data-out="legend">${view.legend || ''}</figcaption></figure>
    <div class="ml-under"><button type="button" class="ml-btn ml-btn--quiet" data-act="numbers" aria-expanded="false" aria-controls="${uid}-numbers">${u.numbers}</button>${view.more ? `<button type="button" class="ml-btn ml-btn--quiet" data-act="more" aria-expanded="false" aria-controls="${uid}-more">${u.more}</button>` : ''}</div>
    <div class="ml-numbers" id="${uid}-numbers" data-out="table" hidden>${tableHTML(view)}</div>
    ${view.more ? `<div class="ml-more" id="${uid}-more" data-out="more" hidden>${moreHTML(view)}</div>` : ''}
  </div>
  <div class="ml-stage__side">
    <div class="ml-take"><${heading} class="ml-sr">${u.takeaway}</${heading}><p data-out="take" aria-live="polite">${esc(view.take)}</p></div>
    ${controlsHTML(card, view.state, lang, { prefix, openMore })}
  </div>
</div>`;
}

/** "Amount: $50,000" lines for the recap: the up-front inputs, plus any other input that was changed. */
export function inputLines(card, state, lang) {
  const f = formatters(lang);
  return Object.entries(card.inputs).filter(([key, spec]) => !spec.more || state[key] !== spec.def).map(([key, spec]) => `${f.t(spec.label)}: ${showValue(spec, state[key], f)}`);
}

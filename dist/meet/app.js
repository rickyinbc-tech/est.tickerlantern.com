// Browser behaviour for the meeting pages: live cards, the home page finder,
// the meeting builder and the glossary filter. Every card works without this
// file (the build pre-renders it); this makes the numbers move.
import { CARDS, cardById, cleanList, renderCard, normalize, changed, encodeList, decodeList } from './cards.js';
import { tableHTML, moreHTML, assumeHTML } from './render.js';
import { UI, href, cardPath } from './i18n.js';
import { CATALOG } from './catalog.js';
import { num } from './format.js';

export const lang = document.body.dataset.lang === 'zh' ? 'zh' : 'en';
const u = UI[lang];
const $ = (sel, root = document) => root.querySelector(sel), $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---- Agenda and view, kept in this browser only -----------------------------
let memory = { agenda: '', view: 'client' };
const read = key => { try { return localStorage.getItem('tl-' + key) ?? memory[key]; } catch { return memory[key]; } };
const write = (key, value) => { memory[key] = value; try { localStorage.setItem('tl-' + key, value); } catch { /* private mode */ } };
export const getAgenda = () => cleanList(decodeList(read('agenda')));
export const setAgenda = items => write('agenda', encodeList(items));
export const listParam = () => cleanList(decodeList(new URLSearchParams(location.search).get('c')));

export function toast(text) {
  $('.ml-toast')?.remove();
  const el = document.createElement('p'); el.className = 'ml-toast'; el.setAttribute('role', 'status'); el.textContent = text;
  document.body.append(el); setTimeout(() => el.remove(), 2600);
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(u.copied); } catch { prompt(u.copy, text); }
}

// ---- Figures past their review date -------------------------------------------
export function flagStale(root = document) {
  const now = Date.now();
  for (const el of $$('.ml-date[data-asof]', root)) {
    const days = Number(el.dataset.stale), at = Date.parse(el.dataset.asof + 'T00:00:00Z');
    if (!days || !Number.isFinite(at) || (now - at) / 864e5 <= days || el.querySelector('.ml-stale')) continue;
    const flag = document.createElement('span'); flag.className = 'ml-stale'; flag.title = u.staleHelp; flag.textContent = u.stale; el.append(flag);
  }
}

// ---- Chart tooltips --------------------------------------------------------------
export function tooltips(chart) {
  let tip;
  const hide = () => { tip?.remove(); tip = null; chart.querySelector('.ml-cross')?.setAttribute('visibility', 'hidden'); };
  const show = (hit, x, y) => {
    if (!tip) { tip = document.createElement('div'); tip.className = 'ml-tip'; tip.setAttribute('role', 'tooltip'); chart.append(tip); }
    const [first, ...rest] = hit.dataset.tip.split('\n'); tip.textContent = '';
    const b = document.createElement('b'); b.textContent = first; tip.append(b, rest.join('\n'));
    const box = chart.getBoundingClientRect(), left = Math.min(Math.max(8, x - box.left + 14), box.width - tip.offsetWidth - 8);
    tip.style.left = left + 'px'; tip.style.top = Math.max(4, y - box.top - tip.offsetHeight - 14) + 'px';
    const cross = chart.querySelector('.ml-cross');
    if (cross && hit.dataset.cx) { cross.setAttribute('x1', hit.dataset.cx); cross.setAttribute('x2', hit.dataset.cx); cross.setAttribute('visibility', 'visible'); }
  };
  chart.addEventListener('pointermove', e => { const hit = e.target.closest?.('.ml-hit'); if (hit) show(hit, e.clientX, e.clientY); else hide(); });
  chart.addEventListener('pointerdown', e => { const hit = e.target.closest?.('.ml-hit'); if (hit) show(hit, e.clientX, e.clientY); });
  chart.addEventListener('pointerleave', hide);
}

// ---- A live card ----------------------------------------------------------------------
/** Wire one stage. Returns {state(), raw()} so callers can read what is on screen. */
export function liveCard(stage, card, { big = false, raw = {}, onChange } = {}) {
  const form = $('[data-controls]', stage), chart = $('[data-out="chart"]', stage), scope = stage.closest('[data-card]') || stage;
  let state = normalize(card, raw), width = 0;
  const out = name => $(`[data-out="${name}"]`, scope);
  const echo = (spec, v) => (spec.unit === '%' ? `${v}%` : spec.unit === 'yr' ? (lang === 'zh' ? `${v}年` : `${v} year${v === 1 ? '' : 's'}`) : String(v));
  function fill() {
    for (const [key, spec] of Object.entries(card.inputs)) {
      const els = $$(`[name="${key}"]`, form);
      if (spec.type === 'pick') for (const el of els) { if (el.type === 'radio') el.checked = el.value === String(state[key]); else el.value = String(state[key]); }
      else if (spec.type === 'money') { if (document.activeElement !== els[0]) els[0].value = num(state[key]); }
      else { els[0].value = state[key]; const o = $(`[data-echo="${key}"]`, form); if (o) o.textContent = echo(spec, state[key]); }
    }
  }
  function draw(all = true) {
    width = Math.max(280, Math.round(chart.clientWidth)) || 760;
    const view = renderCard(card, state, { lang, w: width, big, id: 'ml-' + card.id + (big ? '-p' : '') });
    chart.querySelector('svg')?.remove(); chart.insertAdjacentHTML('afterbegin', view.chart);
    if (!all) return;
    out('legend').innerHTML = view.legend || ''; out('take').textContent = view.take; out('table').innerHTML = tableHTML(view);
    if (out('more')) out('more').innerHTML = moreHTML(view);
    if (out('assume')) out('assume').innerHTML = assumeHTML(view);
  }
  function collect() {
    const next = {};
    for (const [key, spec] of Object.entries(card.inputs)) {
      const els = $$(`[name="${key}"]`, form);
      next[key] = spec.type === 'pick' ? (els.find(el => el.checked) || els[0]).value : spec.type === 'money' ? els[0].value.replace(/[^\d.]/g, '') : els[0].value;
    }
    state = normalize(card, next);
  }
  form.addEventListener('input', () => { collect(); fill(); draw(); onChange?.(changed(card, state)); });
  form.addEventListener('change', e => { if (e.target.dataset.type === 'money') e.target.value = num(state[e.target.name]); });
  form.addEventListener('reset', e => { e.preventDefault(); state = normalize(card, {}); fill(); draw(); onChange?.({}); });
  form.addEventListener('submit', e => e.preventDefault());
  stage.addEventListener('click', e => {
    const btn = e.target.closest('[data-act="numbers"],[data-act="more"]'); if (!btn) return;
    const panel = document.getElementById(btn.getAttribute('aria-controls')), open = panel.hidden;
    panel.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    btn.textContent = btn.dataset.act === 'numbers' ? (open ? u.numbersHide : u.numbers) : (open ? u.moreHide : u.more);
  });
  tooltips(chart);
  let timer; new ResizeObserver(() => { if (Math.abs(chart.clientWidth - width) > 12) { clearTimeout(timer); timer = setTimeout(() => draw(false), 80); } }).observe(chart);
  fill(); draw();
  return { state: () => state, raw: () => changed(card, state) };
}

// ---- Conversation card pages ---------------------------------------------------------------
function cardPage(main) {
  const card = cardById(main.dataset.card), stage = $('.ml-stage', main), params = new URLSearchParams(location.search), raw = Object.fromEntries(params);
  const entry = CATALOG.cards.find(c => c.id === card.id), base = href(cardPath(entry.slug), lang), isCard = location.pathname.replace(/\/$/, '') === base;
  const add = $('[data-act="add"]', main), present = $('[data-act="present"]', main);
  const sync = now => {
    const list = getAgenda(), at = list.findIndex(i => i.id === card.id);
    if (at >= 0 && now) { list[at].raw = now; setAgenda(list); }
    if (add) { add.setAttribute('aria-pressed', String(at >= 0)); add.textContent = at >= 0 ? u.added : u.add; }
    if (present) present.href = `${href('/present', lang)}?c=${encodeList([{ id: card.id, raw: now || live.raw() }])}`;
    if (isCard && now) history.replaceState(null, '', base + (Object.keys(now).length ? '?' + new URLSearchParams(now) : '') + location.hash);
  };
  const live = liveCard(stage, card, { raw, onChange: sync });
  if (params.get('plan') === '1') $('.ml-moreset', stage)?.setAttribute('open', '');
  add?.addEventListener('click', () => { const list = getAgenda(), at = list.findIndex(i => i.id === card.id); if (at >= 0) list.splice(at, 1); else list.push({ id: card.id, raw: live.raw() }); setAgenda(list); sync(); });
  sync();
  // Client view is the default; Advisor view shows the notes and is remembered on this device.
  const notes = $('[data-advisor]', main), buttons = $$('[data-view]', main);
  const setView = view => { if (notes) notes.hidden = view !== 'advisor'; for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.view === view)); };
  for (const b of buttons) b.addEventListener('click', () => { write('view', b.dataset.view); setView(b.dataset.view); });
  setView(read('view') === 'advisor' ? 'advisor' : 'client');
}

// ---- Home: find a question -------------------------------------------------------------------
function home(box) {
  const form = $('[data-find]'), input = $('input', form), rows = $$('li[data-words]', box), empty = $('[data-nomatch]'), chips = $$('[data-stage]'), all = $('[data-search-all]');
  let stage = '';
  const apply = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean); let shown = 0;
    for (const row of rows) { const ok = (!stage || row.dataset.stages.split(' ').includes(stage)) && words.every(w => row.dataset.words.includes(w)); row.hidden = !ok; if (ok) shown++; }
    for (const ch of $$('[data-chapter]', box)) ch.hidden = !$('li[data-words]:not([hidden])', ch);
    empty.hidden = shown > 0; if (all) all.href = `${href('/search', lang)}?q=${encodeURIComponent(input.value)}`;
    return shown;
  };
  input.addEventListener('input', apply);
  for (const chip of chips) chip.addEventListener('click', () => { stage = chip.dataset.stage; for (const c of chips) c.setAttribute('aria-pressed', String(c === chip)); apply(); });
  form.addEventListener('submit', e => { const hits = rows.filter(r => !r.hidden); if (apply() === 1) { e.preventDefault(); location.assign($('a', hits[0]).href); } else if (hits.length > 1 && input.value.trim()) { e.preventDefault(); $('a', hits[0]).focus(); } });
}

// ---- Meeting builder ---------------------------------------------------------------------------
function meeting(main) {
  const list = $('[data-agenda]', main), empty = $('[data-agenda-empty]', main), incoming = listParam();
  if (incoming.length) { setAgenda(incoming); history.replaceState(null, '', location.pathname); }
  const draw = () => {
    const items = getAgenda(); list.textContent = '';
    items.forEach((item, i) => {
      const entry = CATALOG.cards.find(c => c.id === item.id), li = document.createElement('li'), text = document.createElement('div'), a = document.createElement('a'), strong = document.createElement('strong'), small = document.createElement('small'), tools = document.createElement('div');
      a.href = href(cardPath(entry.slug), lang) + (Object.keys(item.raw).length ? '?' + new URLSearchParams(item.raw) : ''); strong.textContent = entry.q[lang]; a.append(strong); small.textContent = entry.short[lang]; text.append(a, small);
      tools.className = 'ml-row-tools';
      for (const [act, label, sign, off] of [['up', u.up, '↑', i === 0], ['down', u.down, '↓', i === items.length - 1], ['remove', u.remove, '×', false]]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ml-icon'; b.dataset.row = act; b.dataset.i = i; b.setAttribute('aria-label', `${label}: ${entry.q[lang]}`); b.textContent = sign; b.disabled = off; tools.append(b); }
      li.append(text, tools); list.append(li);
    });
    empty.hidden = items.length > 0;
    const q = items.length ? '?c=' + encodeList(items) : '';
    $('[data-act="go-present"]', main).href = href('/present', lang) + q; $('[data-act="go-recap"]', main).href = href('/recap', lang) + q;
  };
  main.addEventListener('click', e => {
    const row = e.target.closest('[data-row]'), act = e.target.closest('[data-act]')?.dataset.act, items = getAgenda();
    if (row) { const i = Number(row.dataset.i); if (row.dataset.row === 'remove') items.splice(i, 1); else { const j = row.dataset.row === 'up' ? i - 1 : i + 1; [items[i], items[j]] = [items[j], items[i]]; } setAgenda(items); draw(); }
    else if (act === 'use-list') { setAgenda(decodeList(e.target.closest('[data-list]').dataset.list)); draw(); $('#agenda-title').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    else if (act === 'clear-agenda') { setAgenda([]); draw(); }
    else if (act === 'copy-agenda') copy(location.origin + href('/meeting', lang) + (items.length ? '?c=' + encodeList(items) : ''));
  });
  draw();
}

// ---- Glossary filter ----------------------------------------------------------------------------
function glossary(main) {
  const input = $('[data-find-terms] input', main), rows = $$('li[data-words]', main), empty = $('[data-nomatch]', main);
  $('[data-find-terms]', main).addEventListener('submit', e => e.preventDefault());
  input.addEventListener('input', () => { const words = input.value.toLowerCase().split(/\s+/).filter(Boolean); let shown = 0; for (const row of rows) { row.hidden = !words.every(w => row.dataset.words.includes(w)); if (!row.hidden) shown++; } empty.hidden = shown > 0; });
}

// Bookmarks to sections of the earlier one-page toolkit and the valuation workbench still land in the right place.
const OLD_SECTIONS = { '#why': 'cash', '#contributions': 'monthly', '#volatility': 'drop', '#balanced-example': 'ride', '#diversification': 'diversify', '#asset-classes': 'assets', '#gic-vs-fund': 'gic' };
const TO_VALUATIONS = ['#indices', '#model', '#return-bridge', '#sensitivity', '#thesis', '#dividends', '#valuation', '#methodology', '#model-conventions', '#wealth-chart', '#research-library'];
if (document.body.dataset.page === '/' && (location.hash || location.search)) {
  const old = OLD_SECTIONS[location.hash], entry = old && CATALOG.cards.find(c => c.id === old);
  if (entry) location.replace(href(cardPath(entry.slug), lang));
  else if (location.hash === '#sources') location.replace(href('/sources-and-method', lang));
  // A shared workbench scenario (?index=…) was once a home-page address.
  else if (TO_VALUATIONS.includes(location.hash) || new URLSearchParams(location.search).has('index')) location.replace(href('/valuations', lang) + location.search + location.hash);
}

if (document.querySelector('[data-present],[data-recap]') == null) {
  for (const main of $$('[data-card]')) {
    if (main.matches('main.ml-card')) cardPage(main);
    else { const stage = $('.ml-stage', main); if (stage) liveCard(stage, cardById(main.dataset.card)); }
  }
  const questions = $('[data-questions]'); if (questions && $('[data-find]')) home(questions);
  const m = $('[data-meeting]'); if (m) meeting(m);
  const gl = $('[data-glossary]'); if (gl) glossary(gl);
  flagStale();
  // With an empty agenda, the header's Present button presents the card on screen.
  const top = $('.tl-present'), card = $('main.ml-card');
  if (top) top.addEventListener('click', e => { const items = getAgenda(); if (items.length) { e.preventDefault(); location.assign(href('/present', lang) + '?c=' + encodeList(items)); } else if (card) { e.preventDefault(); location.assign($('[data-act="present"]', card)?.href || href('/present', lang) + '?c=' + card.dataset.card); } });
}
export { CARDS };

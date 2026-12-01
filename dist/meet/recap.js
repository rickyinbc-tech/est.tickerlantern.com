// The meeting recap: one printable US Letter page (for up to six cards) of the
// cards shown, the hypothetical numbers used, each takeaway, questions to think
// about and the sources. The QR
// code reopens the same cards with the same numbers. Advisor notes never appear
// here, and nothing about the client is asked for or stored.
import { lang, getAgenda, listParam } from './app.js';
import { cardById, renderCard, encodeList } from './cards.js';
import { inputLines } from './render.js';
import { UI, href, cardPath } from './i18n.js';
import { CATALOG } from './catalog.js';
import { date } from './format.js';
import qrcode from './vendor/qrcode.js';

const u = UI[lang], root = document.querySelector('[data-recap]'), linked = listParam(), items = linked.length ? linked : getAgenda();
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };

function qr(text) {
  const code = qrcode(0, 'M'); code.addData(text); code.make();
  const n = code.getModuleCount(), quiet = 2, size = n + quiet * 2; let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (code.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${u.recapScan}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#102f50"/></svg>`;
}

root.textContent = '';
if (!items.length) {
  const p = el('p', 'ml-empty', u.recapEmpty + ' '), a = el('a', '', u.toMeeting); a.href = href('/meeting', lang); p.append(a); root.append(p);
} else {
  // One US Letter page holds up to six cards. One to three cards get roomy rows; four to six get compact rows; more run onto a second page.
  const roomy = items.length <= 3, size = roomy ? { w: 430, h: 215 } : { w: 330, h: 150 };
  root.classList.add(roomy ? 'ml-recap--roomy' : items.length <= 6 ? 'ml-recap--compact' : 'ml-recap--long');
  const link = location.origin + href('/recap', lang) + '?c=' + encodeList(items), today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const header = el('header'), intro = el('div'), code = el('div', 'ml-recap__qr');
  intro.append(el('h1', '', u.recapTitle), el('p', '', `${u.recapDate}: ${date(iso, lang)}`), el('p', '', u.recapDeck));
  code.innerHTML = qr(link); code.append(el('span', '', u.recapScan)); header.append(intro, code); root.append(header);
  const sources = new Map(), questions = [], sep = lang === 'zh' ? '；' : '; ', colon = lang === 'zh' ? '：' : ': ';
  for (const item of items) {
    const card = cardById(item.id), info = CATALOG.cards.find(c => c.id === item.id), view = renderCard(card, item.raw, { lang, ...size, id: 'rc-' + card.id });
    const article = el('article'), left = el('div', 'ml-recap__chart'), right = el('div', 'ml-recap__text'), chart = el('div', 'ml-chart'), open = el('a', 'ml-recap__open', u.recapOpen);
    // The colour key sits with the text, where each row has room to spare, so the chart column stays short.
    chart.innerHTML = view.chart; left.append(chart);
    right.append(el('h2', '', info.q[lang]), el('p', 'ml-recap__take', view.take)); if (view.legend) right.insertAdjacentHTML('beforeend', view.legend);
    const lines = inputLines(card, view.state, lang);
    if (lines.length) { const used = el('p', 'ml-recap__used'); used.append(el('b', '', u.recapInputs + colon), lines.join(sep)); right.append(used); }
    if (roomy) { const think = el('p', 'ml-recap__used'); think.append(el('b', '', u.recapThink + colon), info.think.map(q => q[lang]).join(' ')); right.append(think); } else questions.push(info.think[0][lang]);
    open.href = href(cardPath(info.slug), lang) + (Object.keys(item.raw).length ? '?' + new URLSearchParams(item.raw) : '');
    right.append(open); article.append(left, right); root.append(article);
    for (const s of info.sources) sources.set(s.text + s.url, s);
  }
  const footer = el('footer');
  if (questions.length) { const box = el('div', 'ml-recap__think'), list = el('ul'); for (const q of questions) list.append(el('li', '', q)); box.append(el('h2', '', u.recapThink), list); footer.append(box); }
  if (sources.size) { const box = el('div', 'ml-recap__sources'), ol = el('ol'); for (const s of sources.values()) { const li = el('li', '', `${s.text} (${u.readOn} ${date(s.asOf, lang)}) `), a = el('a', '', new URL(s.url).hostname.replace(/^www\d*\./, '')); a.href = s.url; li.append(a); ol.append(li); } box.append(el('h2', '', u.sources), ol); footer.append(box); }
  footer.append(el('p', 'ml-recap__note', u.recapNote));
  root.append(footer);
  document.querySelector('[data-act="back-meeting"]')?.setAttribute('href', href('/meeting', lang) + '?c=' + encodeList(items));
  // Fit to the page. A hidden copy of the sheet is laid out at the printed width (8.5 in with half-inch margins),
  // whatever the screen is, and the type is shrunk a step at a time until up to six cards fit on one page
  // (never below 78%). The printable area is 10 inches tall; a quarter inch is kept in hand because print and
  // screen line breaks can differ by a line.
  const fit = () => {
    if (items.length > 6) return;
    const frame = el('div', 'ml-recap-frame ml-recap-measure'), copy = root.cloneNode(true), limit = 9.75 * 96;
    copy.removeAttribute('data-recap'); frame.setAttribute('aria-hidden', 'true'); frame.append(copy); document.body.append(frame);
    let scale = 1;
    for (; scale > 0.78; scale -= 0.02) { copy.style.setProperty('--rs', scale.toFixed(2)); const box = getComputedStyle(copy); if (copy.scrollHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom) <= limit) break; }
    frame.remove();
    root.style.setProperty('--rs', Math.max(0.78, scale).toFixed(2));
  };
  fit(); document.fonts?.ready.then(fit);
}
document.querySelector('[data-act="print"]')?.addEventListener('click', () => window.print());

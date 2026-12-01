// Present mode: one card per screen, large type, no advisor notes. Arrow keys
// or a swipe move between cards, B blanks the screen, S turns on the lantern
// spotlight and F goes full screen. The cards and their numbers travel in the
// link, so a presentation can be reopened or handed to a second screen.
import { lang, liveCard, getAgenda, listParam, flagStale } from './app.js';
import { cardById, renderCard, encodeList } from './cards.js';
import { stageHTML } from './render.js';
import { UI, href, cardPath } from './i18n.js';
import { CATALOG } from './catalog.js';

const u = UI[lang], root = document.querySelector('[data-present]');
const params = new URLSearchParams(location.search), fromLink = listParam();
const items = fromLink.length ? fromLink : getAgenda();
let index = Math.min(Math.max(0, Number(params.get('i')) - 1 || 0), Math.max(0, items.length - 1));
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
const button = (label, act, cls = 'ml-btn ml-btn--quiet') => { const b = el('button', cls, label); b.type = 'button'; b.dataset.act = act; return b; };
const entry = id => CATALOG.cards.find(c => c.id === id);
const query = () => `?c=${encodeList(items)}${items.length > 1 ? `&i=${index + 1}` : ''}`;
const exitHref = () => (fromLink.length === 1 && !getAgenda().length ? href(cardPath(entry(items[0].id).slug), lang) + (Object.keys(items[0].raw).length ? '?' + new URLSearchParams(items[0].raw) : '') : href('/meeting', lang));

if (!items.length) {
  const box = el('div', 'ml-wrap'), p = el('p', 'ml-empty', u.presentEmpty + ' '), a = el('a', '', u.toMeeting);
  a.href = href('/meeting', lang); p.append(a); box.append(p); root.append(box);
} else {
  const bar = el('div', 'ml-pbar'), count = el('span', 'ml-count'), stageBox = el('div', 'ml-pstage'), foot = el('div', 'ml-pfoot'), dots = el('ol', 'ml-dots');
  const other = el('a', 'ml-btn ml-btn--quiet', u.otherLang); other.lang = lang === 'zh' ? 'en' : 'zh-Hant'; other.dataset.tlLang = lang === 'zh' ? 'en' : 'zh';
  const exit = el('a', 'ml-btn ml-btn--quiet', u.exit); exit.dataset.act = 'exit';
  const blankBtn = button(u.blank, 'blank'), spotBtn = button(u.spotlight, 'spot'), fullBtn = button(u.full, 'full'); for (const b of [blankBtn, fullBtn]) b.classList.add('ml-opt');
  bar.append(count, spotBtn, blankBtn, fullBtn, other, exit);
  const prev = button(u.prev, 'prev'), next = button(u.next, 'next', 'ml-btn'); foot.append(prev, dots, next);
  root.append(bar, stageBox, foot);
  const spot = el('div', 'ml-spot'); spot.hidden = true; document.body.append(spot);
  const blank = el('div', 'ml-blank'); blank.hidden = true; const mark = el('img'); mark.src = '/favicon.svg'; mark.alt = ''; blank.append(mark); document.body.append(blank);
  blank.addEventListener('click', () => { blank.hidden = true; });

  function show() {
    const item = items[index], card = cardById(item.id), info = entry(item.id), kind = CATALOG.kinds[card.kind];
    stageBox.textContent = '';
    const kindLine = el('p', 'ml-kind'), badge = el('span', `ml-badge ml-badge--${card.kind}`, kind.label[lang]); kindLine.append(badge, el('span', '', kind.note[lang]));
    const ask = el('h1', 'ml-ask', info.q[lang]);
    stageBox.append(kindLine, ask);
    stageBox.insertAdjacentHTML('beforeend', stageHTML(card, renderCard(card, item.raw, { lang, big: true, id: 'ml-' + card.id + '-p' }), lang, { prefix: 'p' }));
    liveCard(stageBox.querySelector('.ml-stage'), card, { big: true, raw: item.raw, onChange: raw => { item.raw = raw; history.replaceState(null, '', location.pathname + query()); other.href = href('/present', lang === 'zh' ? 'en' : 'zh') + query(); } });
    count.textContent = u.of(index + 1, items.length);
    dots.textContent = ''; items.forEach((_, i) => { const d = el('li'); if (i === index) d.setAttribute('aria-current', 'true'); dots.append(d); });
    dots.hidden = items.length < 2; prev.disabled = index === 0; next.disabled = index === items.length - 1; prev.hidden = next.hidden = items.length < 2;
    document.title = `${info.q[lang].replace(/^[“「]|[”」]$/g, '')} | TickerLantern`;
    history.replaceState(null, '', location.pathname + query());
    other.href = href('/present', lang === 'zh' ? 'en' : 'zh') + query(); exit.href = exitHref();
    stageBox.scrollTop = 0;
  }
  const go = step => { const to = Math.min(items.length - 1, Math.max(0, index + step)); if (to !== index) { index = to; show(); } };
  const toggleSpot = on => { spot.hidden = on === undefined ? !spot.hidden : !on; document.body.classList.toggle('ml-spot-on', !spot.hidden); spotBtn.setAttribute('aria-pressed', String(!spot.hidden)); };
  const moveSpot = e => { if (spot.hidden) return; spot.style.setProperty('--sx', e.clientX + 'px'); spot.style.setProperty('--sy', e.clientY + 'px'); };
  const full = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
  root.addEventListener('click', e => { const act = e.target.closest('[data-act]')?.dataset.act; if (act === 'prev') go(-1); else if (act === 'next') go(1); else if (act === 'blank') blank.hidden = false; else if (act === 'spot') toggleSpot(); else if (act === 'full') full(); });
  document.addEventListener('pointermove', moveSpot); document.addEventListener('pointerdown', moveSpot);
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    const typing = e.target instanceof Element && e.target.closest('input,select,textarea'), key = e.key.toLowerCase();
    if (key === 'escape') { if (!blank.hidden) blank.hidden = true; else if (!spot.hidden) toggleSpot(false); else if (!document.fullscreenElement) location.assign(exit.href); return; }
    if (typing) return;
    if (key === 'arrowright' || key === 'pagedown' || key === ' ') { e.preventDefault(); go(1); }
    else if (key === 'arrowleft' || key === 'pageup') { e.preventDefault(); go(-1); }
    else if (key === 'b' || key === '.') blank.hidden = !blank.hidden;
    else if (key === 's') toggleSpot();
    else if (key === 'f') full();
  });
  // Swipe between cards, unless the touch starts on a control or the spotlight is on.
  let startX = null, startY = 0;
  stageBox.addEventListener('touchstart', e => { startX = e.target.closest('input,select,button,.ml-table-wrap') || !spot.hidden ? null : e.touches[0].clientX; startY = e.touches[0].clientY; }, { passive: true });
  stageBox.addEventListener('touchend', e => { if (startX == null) return; const dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1); startX = null; }, { passive: true });
  show(); flagStale();
}

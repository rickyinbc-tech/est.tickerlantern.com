// SVG charts for the conversation cards: line (with bands), column and row
// charts. Pure string builders, used by the build to pre-render every card and
// by the browser to redraw on input. Colour comes only from CSS classes
// (ml-k-s1 blue, ml-k-s2 amber, ml-k-s3 teal, ml-k-s0 neutral), so there are no
// inline styles and the page's Content-Security-Policy stays strict.
import { esc } from './format.js';

/** Approximate rendered width of a label: CJK glyphs are square, Latin about 0.56 em. */
export const textWidth = (text, size) => [...String(text)].reduce((w, c) => w + (/[⺀-鿿＀-￯]/.test(c) ? 1 : /[A-Z0-9$%MW]/.test(c) ? 0.62 : 0.52), 0) * size;

/** Evenly spaced round tick values covering [min, max]. */
export function niceTicks(min, max, count = 5) {
  if (!(max > min)) { max = min + 1; }
  const raw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(raw)), norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const first = Math.ceil(min / step - 1e-9) * step, ticks = [];
  for (let v = first; v <= max + step * 1e-9; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  return ticks;
}

function sizes(ctx = {}) {
  const w = Math.max(280, Math.round(ctx.w || 760)), big = ctx.big ? 1.22 : 1, narrow = w < 560;
  return { w, narrow, h: Math.round((ctx.h || (w >= 640 ? 400 : w >= 440 ? 340 : 300)) * (ctx.big ? 1.08 : 1)), tick: Math.round((narrow ? 13 : 14) * big), label: Math.round((narrow ? 13.5 : 15) * big), note: Math.round((narrow ? 13.5 : 15.5) * big) };
}

const r1 = v => Math.round(v * 10) / 10;
const text = (x, y, value, cls, anchor = 'start', size = 14, extra = '') => `<text x="${r1(x)}" y="${r1(y)}" class="${cls}" text-anchor="${anchor}" font-size="${size}"${extra}>${esc(value)}</text>`;
const open = (id, s, title, desc, h = s.h) => `<svg class="ml-svg" viewBox="0 0 ${s.w} ${h}" width="${s.w}" height="${h}" role="img" aria-labelledby="${id}-t ${id}-d"><title id="${id}-t">${esc(title)}</title><desc id="${id}-d">${esc(desc)}</desc>`;
const hit = (x, y, w, h, tip, cx) => `<rect class="ml-hit" x="${r1(x)}" y="${r1(y)}" width="${r1(Math.max(1, w))}" height="${r1(Math.max(1, h))}" data-tip="${esc(tip)}"${cx == null ? '' : ` data-cx="${r1(cx)}"`} tabindex="-1"/>`;

/** Push labels apart vertically so none overlap; returns adjusted y positions in input order. */
function spread(ys, gap, lo, hi) {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) if (order[k].y - order[k - 1].y < gap) order[k].y = order[k - 1].y + gap;
  const over = order.length ? order.at(-1).y - hi : 0;
  if (over > 0) for (const o of order) o.y -= over;
  for (let k = order.length - 2; k >= 0; k--) if (order[k + 1].y - order[k].y < gap) order[k].y = order[k + 1].y - gap;
  const out = []; for (const o of order) out[o.i] = Math.max(lo, o.y);
  return out;
}

/**
 * Line chart. series: [{key, name, pts:[[x,y]], dash, area, end}], bands:
 * [{key, lo:[[x,y]], hi:[[x,y]]}], refs: [{y, label}], vrefs: [{x, label}],
 * notes: [{x, y, text, side}], tips: [{x, text}].
 */
export function lineChart(o, ctx) {
  const s = sizes(ctx), id = o.id || 'ml-chart';
  const all = [...o.series.flatMap(z => z.pts), ...(o.bands || []).flatMap(b => [...b.lo, ...b.hi])];
  const xs = all.map(p => p[0]), ys = [...all.map(p => p[1]), ...(o.refs || []).map(r => r.y)];
  const xMin = o.x.min ?? Math.min(...xs), xMax = o.x.max ?? Math.max(...xs);
  let yLo = o.y.min ?? Math.min(...ys), yHi = o.y.max ?? Math.max(...ys);
  if (o.y.zero !== false) { yLo = Math.min(0, yLo); yHi = Math.max(0, yHi); }
  if (yHi === yLo) yHi = yLo + 1;
  const pad = (yHi - yLo) * 0.06; if (o.y.max == null) yHi += pad; if (o.y.min == null && yLo < 0) yLo -= pad;
  const yTicks = niceTicks(yLo, yHi, s.h < 330 ? 4 : 5), yMin = Math.min(yLo, yTicks[0]), yMax = Math.max(yHi, yTicks.at(-1));
  const ends = s.narrow ? [] : o.series.filter(z => z.end);
  const ml = Math.max(...yTicks.map(t => textWidth(o.y.fmt(t), s.tick))) + 14, mr = ends.length ? Math.min(s.w * 0.3, Math.max(...ends.map(z => textWidth(z.end, s.label))) + 18) : 18;
  const mt = o.y.label ? s.tick + 16 : 14, mb = s.tick + (o.x.label ? s.tick + 22 : 16);
  const pw = s.w - ml - mr, ph = s.h - mt - mb;
  const X = v => ml + (v - xMin) / (xMax - xMin || 1) * pw, Y = v => mt + (1 - (v - yMin) / (yMax - yMin)) * ph;
  const path = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${r1(X(p[0]))} ${r1(Y(p[1]))}`).join('');
  let g = open(id, s, o.title, o.desc);
  for (const t of yTicks) g += `<line class="ml-grid${t === 0 ? ' ml-grid--zero' : ''}" x1="${ml}" x2="${r1(ml + pw)}" y1="${r1(Y(t))}" y2="${r1(Y(t))}"/>` + text(ml - 8, Y(t) + s.tick * 0.35, o.y.fmt(t), 'ml-tick', 'end', s.tick);
  if (o.y.label) g += text(0, s.tick, o.y.label, 'ml-axis', 'start', s.tick);
  const xTicks = o.x.ticks || niceTicks(xMin, xMax, s.narrow ? 4 : 6).filter(t => t >= xMin && t <= xMax);
  for (const t of xTicks) g += text(X(t), mt + ph + s.tick + 6, o.x.fmt(t), 'ml-tick', t === xMin ? 'start' : t === xMax ? 'end' : 'middle', s.tick);
  if (o.x.label) g += text(ml + pw / 2, s.h - 4, o.x.label, 'ml-axis', 'middle', s.tick);
  for (const b of o.bands || []) g += `<path class="ml-band ml-k-${b.key}" d="${path(b.hi)}${[...b.lo].reverse().map(p => `L${r1(X(p[0]))} ${r1(Y(p[1]))}`).join('')}Z"/>`;
  for (const z of o.series) if (z.area) g += `<path class="ml-area ml-k-${z.key}" d="${path(z.pts)}L${r1(X(z.pts.at(-1)[0]))} ${r1(Y(Math.max(yMin, Math.min(0, yMax))))}L${r1(X(z.pts[0][0]))} ${r1(Y(Math.max(yMin, Math.min(0, yMax))))}Z"/>`;
  let refLabels = '';
  for (const r of o.refs || []) {
    g += `<line class="ml-ref" x1="${ml}" x2="${r1(ml + pw)}" y1="${r1(Y(r.y))}" y2="${r1(Y(r.y))}"/>`;
    if (!r.label) continue;
    // Sit the label where the lines are furthest from the reference: left or right, above or below.
    const gap = (pick) => Math.min(...o.series.map(z => Math.abs(Y(pick(z.pts)[1]) - Y(r.y)))), right = gap(p => p.at(-1)) > gap(p => p[0]) + 4;
    const near = o.series.map(z => (right ? z.pts.at(-1) : z.pts[0])[1]), below = near.filter(v => v > r.y).length > near.filter(v => v < r.y).length && Y(r.y) + s.tick + 8 < mt + ph;
    refLabels += text(right ? ml + pw - 6 : ml + 6, below ? Y(r.y) + s.tick + 5 : Y(r.y) - 7, r.label, 'ml-ref-t', right ? 'end' : 'start', s.tick);
  }
  for (const v of o.vrefs || []) g += `<line class="ml-ref ml-ref--v" x1="${r1(X(v.x))}" x2="${r1(X(v.x))}" y1="${mt}" y2="${r1(mt + ph)}"/>` + (v.label ? text(X(v.x) + (X(v.x) > ml + pw * 0.7 ? -6 : 6), mt + s.tick, v.label, 'ml-ref-t', X(v.x) > ml + pw * 0.7 ? 'end' : 'start', s.tick) : '');
  for (const z of o.series) g += `<path class="ml-line ml-k-${z.key}${z.dash ? ' ml-line--dash' : ''}${z.thin ? ' ml-line--thin' : ''}" d="${path(z.pts)}"/>`;
  g += refLabels;
  if (ends.length) {
    const want = ends.map(z => Y(z.pts.at(-1)[1])), placed = spread(want, s.label * 1.25, mt + s.label * 0.5, mt + ph);
    ends.forEach((z, i) => {
      const ex = X(z.pts.at(-1)[0]), ey = want[i];
      g += `<circle class="ml-dot ml-k-${z.key}" cx="${r1(ex)}" cy="${r1(ey)}" r="4.5"/>`;
      if (Math.abs(placed[i] - ey) > 3) g += `<line class="ml-leader" x1="${r1(ex + 5)}" y1="${r1(ey)}" x2="${r1(ex + 10)}" y2="${r1(placed[i])}"/>`;
      g += text(ex + 12, placed[i] + s.label * 0.35, z.end, 'ml-end', 'start', s.label);
    });
  }
  for (const n of o.notes || []) {
    const nx = X(n.x), ny = Y(n.y), left = n.side ? n.side === 'left' : nx > ml + pw * 0.62, lines = [].concat(n.text), up = n.below ? 1 : -1, anchor = n.side === 'over' ? 'middle' : left ? 'end' : 'start', ax = n.side === 'over' ? nx : nx + (left ? -10 : 10);
    g += `<circle class="ml-note-dot" cx="${r1(nx)}" cy="${r1(ny)}" r="5"/>`;
    // `mid` centres the lines beside the dot; otherwise they stack above it (or below with `below`).
    lines.forEach((line, k) => { const dy = n.mid ? s.note * (0.35 + (k - (lines.length - 1) / 2) * 1.2) : up * (n.below ? s.note * (1.1 + k * 1.2) : s.note * (0.55 + (lines.length - 1 - k) * 1.2)); g += text(ax, ny + dy + (n.side === 'over' ? -4 : 0), line, k ? 'ml-note ml-note--sub' : 'ml-note', anchor, k ? s.tick : s.note); });
  }
  const tips = o.tips || [];
  tips.forEach((t, i) => {
    const a = i ? (X(tips[i - 1].x) + X(t.x)) / 2 : ml, b = i < tips.length - 1 ? (X(t.x) + X(tips[i + 1].x)) / 2 : ml + pw;
    g += hit(a, mt, b - a, ph, t.text, X(t.x));
  });
  return g + `<line class="ml-cross" x1="0" x2="0" y1="${mt}" y2="${r1(mt + ph)}" visibility="hidden"/></svg>`;
}

/** A column with a rounded data-end and a square end on the baseline. */
function column(x, y0, y1, w, cls, extra = '') {
  const r = Math.min(4, w / 2, Math.abs(y1 - y0)), up = y1 < y0, a = up ? 1 : -1;
  if (Math.abs(y1 - y0) < 0.5) return `<rect class="${cls}" x="${r1(x)}" y="${r1(Math.min(y0, y1))}" width="${r1(w)}" height="1"${extra}/>`;
  return `<path class="${cls}" d="M${r1(x)} ${r1(y0)}L${r1(x)} ${r1(y1 + a * r)}Q${r1(x)} ${r1(y1)} ${r1(x + r)} ${r1(y1)}L${r1(x + w - r)} ${r1(y1)}Q${r1(x + w)} ${r1(y1)} ${r1(x + w)} ${r1(y1 + a * r)}L${r1(x + w)} ${r1(y0)}Z"${extra}/>`;
}

/**
 * Column chart. cats: [label]; series: [{key, name, values}]; stacked;
 * keyOf(value, catIndex, seriesIndex) overrides a column's colour key; xShow(i)
 * prints only some category labels (long year axes);
 * labels: 'top' prints the (total) value above each column; tips: [text].
 */
export function barChart(o, ctx) {
  const s = sizes(ctx), id = o.id || 'ml-chart', n = o.cats.length, k = o.series.length;
  const totals = o.cats.map((_, i) => o.stacked ? o.series.reduce((sum, z) => sum + Math.max(0, z.values[i]), 0) : Math.max(...o.series.map(z => z.values[i])));
  const lows = o.cats.map((_, i) => o.stacked ? o.series.reduce((sum, z) => sum + Math.min(0, z.values[i]), 0) : Math.min(...o.series.map(z => z.values[i])));
  let yHi = o.y.max ?? Math.max(0, ...totals, ...(o.refs || []).map(r => r.y)), yLo = o.y.min ?? Math.min(0, ...lows);
  if (yHi === yLo) yHi = yLo + 1;
  const span = yHi - yLo; if (o.y.max == null) yHi += span * (o.labels ? 0.12 : 0.05); if (o.y.min == null && yLo < 0) yLo -= span * (o.labels ? 0.1 : 0.04);
  const yTicks = niceTicks(yLo, yHi, s.h < 330 ? 4 : 5), yMin = Math.min(yLo, yTicks[0]), yMax = Math.max(yHi, yTicks.at(-1));
  const ml = Math.max(...yTicks.map(t => textWidth(o.y.fmt(t), s.tick))) + 14, mr = 12, mt = o.y.label ? s.tick + 16 : 14;
  const wrapAt = Math.max(60, (s.w - ml - mr) / n - 8), lines = o.cats.map(c => wrap(c, wrapAt, s.tick)), deep = o.xShow ? 1 : Math.max(...lines.map(l => l.length));
  const mb = 10 + deep * (s.tick * 1.22) + (o.x?.label ? s.tick + 8 : 0), pw = s.w - ml - mr, ph = s.h - mt - mb;
  const Y = v => mt + (1 - (v - yMin) / (yMax - yMin)) * ph, band = pw / n, groupW = Math.min(band * 0.78, (o.stacked ? 1 : k) * 26 + (o.stacked ? 0 : (k - 1) * 2) + (n > 20 ? 0 : 20));
  const colW = Math.max(1.5, Math.min(o.wide ? 64 : 24, o.stacked ? groupW : (groupW - (k - 1) * 2) / k, band - 2));
  const inner = o.stacked ? colW : colW * k + (k - 1) * 2;
  let g = open(id, s, o.title, o.desc);
  for (const t of yTicks) g += `<line class="ml-grid${t === 0 ? ' ml-grid--zero' : ''}" x1="${ml}" x2="${r1(ml + pw)}" y1="${r1(Y(t))}" y2="${r1(Y(t))}"/>` + text(ml - 8, Y(t) + s.tick * 0.35, o.y.fmt(t), 'ml-tick', 'end', s.tick);
  if (o.y.label) g += text(0, s.tick, o.y.label, 'ml-axis', 'start', s.tick);
  for (const r of o.refs || []) g += `<line class="ml-ref" x1="${ml}" x2="${r1(ml + pw)}" y1="${r1(Y(r.y))}" y2="${r1(Y(r.y))}"/>` + (r.label ? text(ml + pw - 4, Y(r.y) - 6, r.label, 'ml-ref-t', 'end', s.tick) : '');
  o.cats.forEach((cat, i) => {
    const x0 = ml + band * i + (band - inner) / 2, mark = o.mark === i ? ' ml-bar--mark' : '';
    if (o.stacked) {
      let pos = 0, neg = 0;
      o.series.forEach((z, j) => {
        const v = z.values[i]; if (!v) return;
        const from = v > 0 ? pos : neg, to = from + v, last = !o.series.slice(j + 1).some(q => Math.sign(q.values[i]) === Math.sign(v) && q.values[i]);
        const ya = Y(from) - (from > 0 ? 1 : from < 0 ? -1 : 0), yb = Y(to) + (last ? 0 : v > 0 ? 1 : -1);
        g += last ? column(x0, ya, yb, colW, `ml-bar ml-k-${o.keyOf?.(v, i, j) || z.key}${mark}`) : `<rect class="ml-bar ml-k-${o.keyOf?.(v, i, j) || z.key}${mark}" x="${r1(x0)}" y="${r1(Math.min(ya, yb))}" width="${r1(colW)}" height="${r1(Math.max(0.5, Math.abs(ya - yb)))}"/>`;
        if (v > 0) pos = to; else neg = to;
      });
    } else o.series.forEach((z, j) => { const v = z.values[i]; g += column(x0 + j * (colW + 2), Y(0), Y(v), colW, `ml-bar ml-k-${o.keyOf?.(v, i, j) || z.key}${mark}`); });
    if (o.labels) { const v = o.stacked ? totals[i] + lows[i] : null; (o.stacked ? [[v, totals[i], lows[i]]] : o.series.map(z => [z.values[i], Math.max(0, z.values[i]), Math.min(0, z.values[i])])).forEach(([val, top, bottom], j) => { const cx = o.stacked ? x0 + colW / 2 : x0 + j * (colW + 2) + colW / 2; g += text(cx, val >= 0 ? Y(top) - 7 : Y(bottom) + s.label + 3, o.labels(val, i, j), 'ml-val', 'middle', k > 2 && !o.stacked ? s.tick : s.label); }); }
    if (!o.xShow || o.xShow(i)) (o.xShow ? [cat] : lines[i]).forEach((line, q) => { g += text(ml + band * (i + 0.5), mt + ph + 8 + s.tick * (1 + q * 1.22), line, o.mark === i ? 'ml-tick ml-tick--mark' : 'ml-tick', 'middle', s.tick); });
    if (o.tips) g += hit(ml + band * i, mt, band, ph, o.tips[i]);
  });
  if (o.x?.label) g += text(ml + pw / 2, s.h - 4, o.x.label, 'ml-axis', 'middle', s.tick);
  return g + '</svg>';
}

/** Break a label into lines no wider than `width`. Chinese breaks between characters. */
export function wrap(label, width, size) {
  const value = String(label);
  if (textWidth(value, size) <= width) return [value];
  const parts = /[⺀-鿿]/.test(value) && !value.includes(' ') ? [...value] : value.split(' '), glue = parts.length && parts[0].length === 1 && /[⺀-鿿]/.test(parts[0]) ? '' : ' ';
  const out = []; let line = '';
  for (const part of parts) {
    const next = line ? line + glue + part : part;
    if (line && textWidth(next, size) > width) { out.push(line); line = part; } else line = next;
  }
  if (line) out.push(line);
  return out.slice(0, 3);
}

/**
 * Row chart. rows: [{label, key, value} | {label, key, lo, hi, mid} |
 * {label, key, from, to}], with optional `end` text printed after the mark and
 * `tip`. mode: 'bar' | 'range' | 'dumbbell'. ref: {x, label} draws a vertical line.
 */
export function rowChart(o, ctx) {
  // On a narrow chart each label sits above its bar. When a height is asked for (the one-page recap) and that would not fit, labels go beside the bars and the rows close up.
  const s = sizes(ctx), id = o.id || 'ml-chart', wanted = ctx && ctx.h ? ctx.h : null, tight = wanted != null && (s.label * 1.3 + 30) * o.rows.length + 60 > wanted, stackLabels = s.w < 520 && !tight;
  const vals = o.rows.flatMap(r => [r.value, r.lo, r.hi, r.mid, r.from, r.to].filter(v => v != null)).concat(o.ref ? [o.ref.x] : []);
  let lo = o.x.min ?? Math.min(o.x.zero === false ? Infinity : 0, ...vals), hi = o.x.max ?? Math.max(o.x.zero === false ? -Infinity : 0, ...vals);
  if (hi === lo) hi = lo + 1;
  const ticks = niceTicks(lo, hi, s.narrow ? 4 : 6), xMin = Math.min(lo, ticks[0]), xMax = Math.max(hi, ticks.at(-1));
  const labelW = stackLabels ? 0 : Math.min(s.w * 0.36, Math.max(...o.rows.map(r => textWidth(r.label, s.label))) + 16);
  const endW = Math.max(0, ...o.rows.map(r => r.end ? textWidth(r.end, s.label) + 12 : 0));
  const ml = labelW + (o.mode === 'bar' ? 6 : 16), mr = Math.min(s.w * 0.3, endW) + 14, mt = o.ref?.label ? s.tick + 14 : 8, mb = s.tick + (o.x.label ? s.tick + 22 : 14), rowH = stackLabels ? s.label * 1.3 + 30 : tight ? Math.min(Math.max(40, s.label * 2.5), Math.max(s.label + 6, (wanted - mt - mb) / o.rows.length)) : Math.max(40, s.label * 2.5);
  const pw = s.w - ml - mr, h = mt + rowH * o.rows.length + mb, X = v => ml + (v - xMin) / (xMax - xMin) * pw;
  let g = open(id, s, o.title, o.desc, h);
  for (const t of ticks) g += `<line class="ml-grid${t === 0 ? ' ml-grid--zero' : ''}" x1="${r1(X(t))}" x2="${r1(X(t))}" y1="${mt}" y2="${r1(h - mb)}"/>` + text(X(t), h - mb + s.tick + 5, o.x.fmt(t), 'ml-tick', 'middle', s.tick);
  if (o.x.label) g += text(ml + pw / 2, h - 4, o.x.label, 'ml-axis', 'middle', s.tick);
  o.rows.forEach((r, i) => {
    const top = mt + rowH * i, cy = stackLabels ? top + s.label * 1.3 + 14 : top + rowH / 2, cls = `ml-k-${r.key}${r.mark && o.mode === 'bar' ? ' ml-bar--mark' : ''}`;
    g += stackLabels ? text(ml, top + s.label * 1.05, r.label, r.mark ? 'ml-rowlab ml-rowlab--mark' : 'ml-rowlab', 'start', s.label) : text(labelW, cy + s.label * 0.35, r.label, r.mark ? 'ml-rowlab ml-rowlab--mark' : 'ml-rowlab', 'end', s.label);
    let right = X(0);
    if (o.mode === 'range') {
      g += `<line class="ml-range${r.mark ? ' ml-range--mark' : ''} ${cls}" x1="${r1(X(r.lo))}" x2="${r1(X(r.hi))}" y1="${r1(cy)}" y2="${r1(cy)}"/>`;
      if (r.mid != null) g += `<circle class="ml-dot ml-dot--mid ${cls}" cx="${r1(X(r.mid))}" cy="${r1(cy)}" r="6"/>`;
      right = X(r.hi) + 12;
    } else if (o.mode === 'dumbbell') {
      g += `<line class="ml-link" x1="${r1(X(r.from))}" x2="${r1(X(r.to))}" y1="${r1(cy)}" y2="${r1(cy)}"/><circle class="ml-dot ml-k-s0" cx="${r1(X(r.from))}" cy="${r1(cy)}" r="6"/><circle class="ml-dot ${cls}" cx="${r1(X(r.to))}" cy="${r1(cy)}" r="7"/>`;
      right = Math.max(X(r.from), X(r.to)) + 14;
    } else {
      const x0 = X(0), x1 = X(r.value), rad = Math.min(4, Math.abs(x1 - x0)), dir = x1 >= x0 ? 1 : -1, t = cy - 10, b = cy + 10;
      g += Math.abs(x1 - x0) < 0.5 ? `<rect class="ml-bar ${cls}" x="${r1(x0)}" y="${r1(t)}" width="1" height="20"/>` : `<path class="ml-bar ${cls}" d="M${r1(x0)} ${r1(t)}L${r1(x1 - dir * rad)} ${r1(t)}Q${r1(x1)} ${r1(t)} ${r1(x1)} ${r1(t + rad)}L${r1(x1)} ${r1(b - rad)}Q${r1(x1)} ${r1(b)} ${r1(x1 - dir * rad)} ${r1(b)}L${r1(x0)} ${r1(b)}Z"/>`;
      right = Math.max(x0, x1) + 6;
    }
    if (r.end) g += text(Math.min(right + 2, s.w - mr + 4), cy + s.label * 0.35, r.end, 'ml-val', 'start', s.label);
    if (r.tip) g += hit(0, top, s.w, rowH, r.tip);
  });
  if (o.ref) g += `<line class="ml-ref ml-ref--v ml-ref--strong" x1="${r1(X(o.ref.x))}" x2="${r1(X(o.ref.x))}" y1="${mt - 2}" y2="${r1(h - mb)}"/>` + (o.ref.label ? text(X(o.ref.x), mt - 6, o.ref.label, 'ml-ref-t ml-ref-t--strong', X(o.ref.x) > s.w * 0.7 ? 'end' : X(o.ref.x) < s.w * 0.3 ? 'start' : 'middle', s.tick) : '');
  return g + '</svg>';
}

/** Legend items as HTML, mirroring the mark: a line key for lines, a block for fills. */
export const legend = items => items.length < 2 ? '' : `<ul class="ml-legend">${items.map(i => `<li><i class="ml-key ml-key--${i.shape || 'line'} ml-k-${i.key}${i.dash ? ' ml-key--dash' : ''}" aria-hidden="true"></i>${esc(i.name)}</li>`).join('')}</ul>`;

/** Accessible data table with a caption; rows are arrays of already-formatted cells. */
export function dataTable({ caption, head, rows }) {
  return `<table class="ml-table"><caption>${esc(caption)}</caption><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody></table>`;
}

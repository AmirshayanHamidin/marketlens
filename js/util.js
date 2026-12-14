const d3 = window.d3;
export const SECTOR_COLORS = ['#4e79a7', '#f28e2b', '#59a14f', '#b07aa1', '#e15759', '#76b7b2', '#edc948', '#9c755f', '#ff9da7', '#7f7f7f', '#17becf'];
let sectorScale = () => '#888';
export function setSectors(list) { sectorScale = d3.scaleOrdinal(list, SECTOR_COLORS); }
export const sectorColor = s => sectorScale(s);
export const SHORT = { 'Communication Services': 'Comm. Services', 'Consumer Discretionary': 'Cons. Discretionary', 'Consumer Staples': 'Cons. Staples', 'Information Technology': 'Info. Technology' };
export const short = s => SHORT[s] || s;

// diverging blue and orange red scale for returns, readable with color blindness
export const retColor = d3.scaleLinear().domain([-0.5, 0, 0.5]).range(['#d9482b', '#f1efea', '#2166ac']).clamp(true);
export const pct = (v, n = 1) => v == null || isNaN(v) ? 'n/a' : (v > 0 ? '+' : '') + (v * 100).toFixed(n) + '%';
export const pct0 = (v, n = 1) => v == null || isNaN(v) ? 'n/a' : (v * 100).toFixed(n) + '%';
export const num = (v, n = 2) => v == null || isNaN(v) ? 'n/a' : (+v).toFixed(n);
export function money(v) {
  if (v == null || isNaN(v)) return 'n/a';
  const a = Math.abs(v);
  return '$' + (a >= 1e12 ? (v / 1e12).toFixed(2) + 'T' : a >= 1e9 ? (v / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(0) + 'M' : d3.format(',.0f')(v));
}
export const cls = v => v == null ? '' : v >= 0 ? 'pos' : 'neg';
export const parseDate = d3.timeParse('%Y-%m-%d');
export const fmtDate = d3.timeFormat('%b %d, %Y');

const tipEl = () => document.getElementById('tip');
export function tip(ev, html) {
  const t = tipEl(); t.innerHTML = html; t.style.opacity = 1;
  const w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = Math.min(window.innerWidth - w - 8, ev.clientX + 14) + 'px';
  t.style.top = Math.max(4, Math.min(window.innerHeight - h - 8, ev.clientY + 14)) + 'px';
}
export function untip() { tipEl().style.opacity = 0; }

export function panel(parent, title, sub, style) {
  const p = d3.select(parent).append('div').attr('class', 'panel').attr('style', style || null);
  p.append('h3').text(title);
  if (sub != null) p.append('div').attr('class', 'sub').html(sub);
  return p;
}
export function svgIn(sel, h, w) {
  w = w || Math.max(200, sel.node().clientWidth - 28);
  return { svg: sel.append('svg').attr('width', w).attr('height', h).attr('viewBox', `0 0 ${w} ${h}`), w, h };
}
export function axes(g, x, y, w, h, m, opt = {}) {
  const ax = (a, n, f) => typeof f === 'function' ? a.ticks(n).tickFormat(f) : a.ticks(n, f);
  g.append('g').attr('class', 'axis gridl').attr('transform', `translate(${m.l},0)`).call(ax(d3.axisLeft(y), opt.yTicks || 5, opt.yFmt).tickSize(-(w - m.l - m.r)));
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${h - m.b})`).call(ax(d3.axisBottom(x), opt.xTicks || 8, opt.xFmt).tickSizeOuter(0));
  if (opt.xLabel) g.append('text').attr('class', 'lbl muted').attr('x', w - m.r).attr('y', h - 4).attr('text-anchor', 'end').text(opt.xLabel);
  if (opt.yLabel) g.append('text').attr('class', 'lbl muted').attr('x', 4).attr('y', 10).text(opt.yLabel);
}
// highlight one sector across every element in a view that carries data-sec
export function hoverSector(root, s) {
  d3.select(root).selectAll('[data-sec]').classed('dim', function () { return s != null && this.getAttribute('data-sec') !== s; });
}
export function spearman(xs, ys) {
  const idx = xs.map((x, i) => i).filter(i => xs[i] != null && ys[i] != null && isFinite(xs[i]) && isFinite(ys[i]));
  if (idx.length < 10) return null;
  const rank = a => { const o = idx.slice().sort((i, j) => a[i] - a[j]); const r = {}; o.forEach((i, k) => r[i] = k); return idx.map(i => r[i]); };
  const rx = rank(xs), ry = rank(ys), mx = d3.mean(rx), my = d3.mean(ry);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < rx.length; i++) { sxy += (rx[i] - mx) * (ry[i] - my); sxx += (rx[i] - mx) ** 2; syy += (ry[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}
export function dodge(items, minGap) { // items: [{y}], pushes labels apart vertically
  items.sort((a, b) => a.y - b.y);
  for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < minGap) items[i].y = items[i - 1].y + minGap;
  return items;
}

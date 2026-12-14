// View 4, Correlations: clustered heatmap of three year daily return correlations, with pair detail.
import * as U from '../util.js';
const d3 = window.d3;
let pair = null;

export default async function correlations(el, app) {
  const { D, S } = app;
  el.innerHTML = '<div class="loading">Loading the correlation matrix…</div>';
  const [C, R] = await Promise.all([app.load('correlation'), app.load('returns3y')]);
  if (app.S.view !== 'correlations') return;
  el.innerHTML = '';
  if (!pair) pair = ['NVDA', 'AMD'].every(t => C.tickers.includes(t)) ? ['NVDA', 'AMD'] : [C.tickers[0], C.tickers[1]];
  const filtered = S.sectors.size > 0;
  const idx = d3.range(C.tickers.length).filter(i => app.active(D.byTicker[C.tickers[i]].sector));
  const n = idx.length, tick = idx.map(i => C.tickers[i]);

  const grid = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', 'minmax(0,1.25fr) minmax(0,1fr)');
  const p1 = U.panel(grid.node(), `Which stocks move together (${n} companies)`,
    `Correlation of daily returns, ${C.from_} to ${C.to}. Rows and columns are ordered by hierarchical clustering, so similar stocks form blocks on the diagonal. The colored strips show each stock's sector. Click a cell to compare that pair.`);
  const lg = p1.append('div').attr('class', 'legend').style('margin-bottom', '6px');
  lg.append('span').text('−1 opposite'); lg.append('span').attr('class', 'bar').style('background', 'linear-gradient(90deg,#b2182b,#f7f7f7,#2166ac)'); lg.append('span').text('+1 move together');
  const dendW = filtered ? 0 : 70, strip = 10, size = Math.max(320, Math.min(p1.node().clientWidth - 28 - dendW - strip - 4, 620));
  const wrap = p1.append('div').style('position', 'relative').style('width', (dendW + strip + size) + 'px').style('height', (strip + size) + 'px');
  const cv = wrap.append('canvas').attr('width', dendW + strip + size).attr('height', strip + size).style('cursor', 'crosshair').node();
  const ctx = cv.getContext('2d'), ox = dendW + strip, oy = strip, cell = size / n;
  // heatmap drawn at one pixel per cell, then scaled up without smoothing
  const off = document.createElement('canvas'); off.width = n; off.height = n;
  const octx = off.getContext('2d'), img = octx.createImageData(n, n);
  const lut = d3.range(201).map(k => d3.rgb(d3.interpolateRdBu(k / 200)));
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const c = lut[C.matrix[idx[a]][idx[b]] + 100], p = 4 * (a * n + b);
    img.data[p] = c.r; img.data[p + 1] = c.g; img.data[p + 2] = c.b; img.data[p + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false; ctx.drawImage(off, ox, oy, size, size);
  tick.forEach((t, i) => { ctx.fillStyle = U.sectorColor(D.byTicker[t].sector); ctx.fillRect(ox + i * cell, 0, Math.ceil(cell), strip - 2); ctx.fillRect(dendW, oy + i * cell, strip - 2, Math.ceil(cell)); });
  if (!filtered) { // dendrogram from the linkage matrix
    const N = C.tickers.length, pos = new Array(2 * N - 1), hgt = new Array(2 * N - 1).fill(0);
    C.leafOrder.forEach((leaf, k) => pos[leaf] = oy + (k + .5) * cell);
    const hmax = C.linkage.at(-1)[2], hx = h => dendW - 2 - (h / hmax) * (dendW - 6);
    ctx.strokeStyle = '#7a869a'; ctx.lineWidth = .6; ctx.beginPath();
    C.linkage.forEach(([a, b, h], k) => { const id = N + k; pos[id] = (pos[a] + pos[b]) / 2; hgt[id] = h;
      ctx.moveTo(hx(hgt[a]), pos[a]); ctx.lineTo(hx(h), pos[a]); ctx.lineTo(hx(h), pos[b]); ctx.lineTo(hx(hgt[b]), pos[b]); });
    ctx.stroke();
  }
  const mark = () => { const [i, j] = pair.map(t => tick.indexOf(t)); if (i < 0 || j < 0) return;
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5; const s = Math.max(6, cell);
    ctx.strokeRect(ox + j * cell - (s - cell) / 2, oy + i * cell - (s - cell) / 2, s, s); ctx.strokeRect(ox + i * cell - (s - cell) / 2, oy + j * cell - (s - cell) / 2, s, s); };
  mark();
  const at = e => { const r = cv.getBoundingClientRect(); const j = Math.floor((e.clientX - r.left - ox) / cell), i = Math.floor((e.clientY - r.top - oy) / cell); return i >= 0 && j >= 0 && i < n && j < n ? [i, j] : null; };
  d3.select(cv).on('mousemove', e => { const h = at(e); if (!h) return U.untip(); const [i, j] = h, a = D.byTicker[tick[i]], b = D.byTicker[tick[j]];
    U.tip(e, `<b>${a.ticker}</b> ${a.name} (${a.sector})<br><b>${b.ticker}</b> ${b.name} (${b.sector})<br>Correlation: <b>${(C.matrix[idx[i]][idx[j]] / 100).toFixed(2)}</b>`); })
    .on('mouseleave', U.untip)
    .on('click', e => { const h = at(e); if (!h || h[0] === h[1]) return; pair = [tick[h[0]], tick[h[1]]]; app.update({}); });
  const secCount = d3.rollups(tick, v => v.length, t => D.byTicker[t].sector).sort((a, b) => b[1] - a[1]);
  p1.append('div').attr('class', 'legend').style('margin-top', '8px').selectAll('span').data(secCount).join('span').html(d => `<i style="display:inline-block;width:9px;height:9px;background:${U.sectorColor(d[0])}"></i> ${U.short(d[0])} ${d[1]}`);

  // pair detail
  const right = grid.append('div').attr('class', 'grid').style('align-content', 'start');
  const [ta, tb] = pair, ra = R.ret[ta].map(v => v / 100), rb = R.ret[tb].map(v => v / 100);
  const corr = (x, y) => { const mx = d3.mean(x), my = d3.mean(y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } return sxy / Math.sqrt(sxx * syy); };
  const rho = corr(ra, rb);
  const p2 = U.panel(right.node(), `${ta} against ${tb}`, `Each dot is one trading day. Correlation over the period: <b>${rho.toFixed(2)}</b>. <button class="link" id="openA">open ${ta}</button> <button class="link" id="openB">open ${tb}</button>`);
  p2.select('#openA').on('click', () => app.select(ta, true)); p2.select('#openB').on('click', () => app.select(tb, true));
  const a = U.svgIn(p2, 300), m = { l: 44, r: 12, t: 8, b: 30 };
  const lim = Math.min(12, Math.max(d3.quantile(ra.map(Math.abs).sort(d3.ascending), .995), d3.quantile(rb.map(Math.abs).sort(d3.ascending), .995)));
  const x = d3.scaleLinear([-lim, lim], [m.l, a.w - m.r]).clamp(true), y = d3.scaleLinear([-lim, lim], [a.h - m.b, m.t]).clamp(true);
  U.axes(a.svg, x, y, a.w, a.h, m, { xFmt: d => d + '%', yFmt: d => d + '%', xLabel: `${ta} daily return`, yLabel: `${tb} daily return`, xTicks: 6 });
  a.svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', m.t).attr('y2', a.h - m.b).attr('stroke', '#9aa5b5');
  a.svg.append('line').attr('y1', y(0)).attr('y2', y(0)).attr('x1', m.l).attr('x2', a.w - m.r).attr('stroke', '#9aa5b5');
  a.svg.selectAll('circle').data(ra).join('circle').attr('cx', d => x(d)).attr('cy', (d, i) => y(rb[i])).attr('r', 2.2).attr('fill', '#2f6fed').attr('fill-opacity', .4)
    .on('mousemove', (e, d, i) => { const k = ra.indexOf(d); U.tip(e, `<b>${R.dates[k]}</b><br>${ta} ${U.pct(d / 100, 2)}<br>${tb} ${U.pct(rb[k] / 100, 2)}`); }).on('mouseleave', U.untip);
  const slope = rho * d3.deviation(rb) / d3.deviation(ra), ic = d3.mean(rb) - slope * d3.mean(ra);
  a.svg.append('line').attr('x1', x(-lim)).attr('x2', x(lim)).attr('y1', y(ic - slope * lim)).attr('y2', y(ic + slope * lim)).attr('stroke', '#14213d').attr('stroke-width', 1.5);

  const win = 60, roll = [];
  for (let i = win; i <= ra.length; i++) roll.push({ d: U.parseDate(R.dates[i - 1]), v: corr(ra.slice(i - win, i), rb.slice(i - win, i)) });
  const p3 = U.panel(right.node(), 'Is the relationship stable?', 'Correlation over a rolling window of 60 trading days. A flat line means the two stocks keep moving together.');
  const b = U.svgIn(p3, 190), mb = { l: 44, r: 12, t: 8, b: 22 };
  const bx = d3.scaleTime(d3.extent(roll, d => d.d), [mb.l, b.w - mb.r]), by = d3.scaleLinear([Math.min(-.2, d3.min(roll, d => d.v)), 1], [b.h - mb.b, mb.t]);
  U.axes(b.svg, bx, by, b.w, b.h, mb, { xTicks: 6 });
  b.svg.append('line').attr('x1', mb.l).attr('x2', b.w - mb.r).attr('y1', by(0)).attr('y2', by(0)).attr('stroke', '#9aa5b5');
  b.svg.append('line').attr('x1', mb.l).attr('x2', b.w - mb.r).attr('y1', by(rho)).attr('y2', by(rho)).attr('stroke', '#14213d').attr('stroke-dasharray', '4,3');
  b.svg.append('path').attr('d', d3.line().x(d => bx(d.d)).y(d => by(d.v))(roll)).attr('fill', 'none').attr('stroke', '#2f6fed').attr('stroke-width', 1.6);
  b.svg.append('text').attr('x', b.w - mb.r).attr('y', by(rho) - 4).attr('text-anchor', 'end').attr('font-size', 10.5).text(`whole period ${rho.toFixed(2)}`);
}

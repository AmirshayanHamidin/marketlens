// View 5, Attributes: do company attributes relate to performance? Scatter with selectable encodings, brush, table, rank correlations.
import * as U from '../util.js';
const d3 = window.d3;
const cfg = { x: 'size', y: 'cagr', r: 'size', color: 'sector', fullOnly: true };
let picked = [];

export default function attributes(el, app) {
  const { D, S } = app;
  const A = {
    size: { label: D.sizeLabel, f: d => d.size, fmt: U.money, log: true },
    tradedValue: { label: 'Daily traded value', f: d => d.tradedValue, fmt: U.money, log: true },
    lastClose: { label: 'Share price', f: d => d.lastClose, fmt: v => '$' + U.num(v), log: true },
    rangeRet: { label: 'Return in selected time range', f: d => app.retRange(d.ticker), fmt: U.pct },
    ret1y: { label: 'Return, 1 year', f: d => d.ret1y, fmt: U.pct },
    ret5y: { label: 'Return, 5 years', f: d => d.ret5y, fmt: U.pct },
    cagr: { label: 'Growth per year since first listing', f: d => d.cagr, fmt: U.pct },
    annVol: { label: 'Volatility', f: d => d.annVol, fmt: U.pct0 },
    maxDrawdown: { label: 'Worst drawdown', f: d => d.maxDrawdown, fmt: U.pct },
    beta3y: { label: 'Beta, 3 years', f: d => d.beta3y, fmt: U.num },
    founded: { label: 'Year founded', f: d => d.founded, fmt: v => v == null ? 'n/a' : String(v) },
    yearsInIndex: { label: 'Years in the index', f: d => d.dateAdded ? (new Date(D.asOf) - new Date(d.dateAdded)) / 31557600000 : null, fmt: v => U.num(v, 1) },
  };
  if (D.sizeKind === 'marketCap') { A.employees = { label: 'Employees', f: d => d.employees, fmt: d3.format(','), log: true }; A.revenueGrowth = { label: 'Revenue growth', f: d => d.revenueGrowth, fmt: U.pct }; }
  else delete A.tradedValue;
  const keys = Object.keys(A);
  const rows = D.companies.filter(c => app.active(c.sector) && (!cfg.fullOnly || c.fullHistory));
  const X = A[cfg.x], Yv = A[cfg.y], Rr = A[cfg.r];
  const pts = rows.map(c => ({ c, x: X.f(c), y: Yv.f(c), r: Rr.f(c) })).filter(p => p.x != null && p.y != null && (!X.log || p.x > 0) && (!Yv.log || p.y > 0));

  const grid = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', 'minmax(0,1.6fr) minmax(0,1fr)');
  const p1 = U.panel(grid.node(), 'Do company attributes relate to performance?', `${pts.length} companies. Drag a rectangle to select companies and fill the table. Click a dot to open that company.`);
  const ctl = p1.append('div').attr('class', 'controls');
  const sel = (lab, key, opts) => { ctl.append('span').text(lab); const s = ctl.append('select').on('change', function () { cfg[key] = this.value; picked = []; app.update({}); });
    s.selectAll('option').data(opts).join('option').attr('value', d => d[0]).property('selected', d => d[0] === cfg[key]).text(d => d[1]); };
  const opts = keys.map(k => [k, A[k].label]);
  sel('X', 'x', opts); sel('Y', 'y', opts); sel('Size', 'r', opts.filter(o => ['size', 'tradedValue', 'lastClose', 'annVol'].includes(o[0])));
  sel('Color', 'color', [['sector', 'Sector'], ['ret1y', 'Return, 1 year']]);
  const lab = ctl.append('label'); lab.append('input').attr('type', 'checkbox').property('checked', cfg.fullOnly).on('change', function () { cfg.fullOnly = this.checked; picked = []; app.update({}); });
  lab.append('span').text(' only companies listed since 2010');

  const a = U.svgIn(p1, 440), m = { l: 56, r: 14, t: 12, b: 34 };
  const sc = (def, dom, rng) => (def.log ? d3.scaleLog() : d3.scaleLinear()).domain(dom).range(rng).nice();
  const x = sc(X, d3.extent(pts, p => p.x), [m.l, a.w - m.r]), y = sc(Yv, d3.extent(pts, p => p.y), [a.h - m.b, m.t]);
  const r = d3.scaleSqrt(d3.extent(pts, p => p.r || 0), [2.5, 16]);
  const tf = def => def.log ? '~s' : (def.fmt === U.pct || def.fmt === U.pct0 ? '.0%' : null);
  U.axes(a.svg, x, y, a.w, a.h, m, { xFmt: tf(X), yFmt: tf(Yv), xLabel: X.label + (X.log ? ' (log scale)' : ''), yLabel: Yv.label, xTicks: 7 });
  const fill = p => cfg.color === 'sector' ? U.sectorColor(p.c.sector) : U.retColor(p.c.ret1y ?? 0);
  const brush = d3.brush().extent([[m.l, m.t], [a.w - m.r, a.h - m.b]]).on('end', ev => {
    if (!ev.selection) { picked = []; } else { const [[x0, y0], [x1, y1]] = ev.selection; picked = pts.filter(p => x(p.x) >= x0 && x(p.x) <= x1 && y(p.y) >= y0 && y(p.y) <= y1).map(p => p.c.ticker); }
    dots.attr('fill-opacity', p => !picked.length || picked.includes(p.c.ticker) ? .75 : .12); table();
  });
  a.svg.append('g').call(brush);
  const dots = a.svg.selectAll('circle').data(pts.sort((p, q) => (q.r || 0) - (p.r || 0))).join('circle').attr('cx', p => x(p.x)).attr('cy', p => y(p.y)).attr('r', p => r(p.r || 0))
    .attr('fill', fill).attr('fill-opacity', .75).attr('stroke', p => S.tickers.includes(p.c.ticker) ? '#111' : '#fff').attr('stroke-width', p => S.tickers.includes(p.c.ticker) ? 2 : .6).style('cursor', 'pointer')
    .on('mousemove', (e, p) => U.tip(e, `<b>${p.c.ticker}</b> ${p.c.name}<br>${p.c.sector}<br>${X.label}: ${X.fmt(p.x)}<br>${Yv.label}: ${Yv.fmt(p.y)}<br>${Rr.label}: ${Rr.fmt(p.r)}`))
    .on('mouseleave', U.untip).on('click', (e, p) => app.select(p.c.ticker, true));
  a.svg.selectAll('text.sel').data(pts.filter(p => S.tickers.includes(p.c.ticker))).join('text').attr('x', p => x(p.x) + r(p.r || 0) + 3).attr('y', p => y(p.y) + 4).attr('font-size', 11).attr('font-weight', 600).text(p => p.c.ticker);

  const right = grid.append('div').attr('class', 'grid').style('align-content', 'start');
  const p2 = U.panel(right.node(), 'Selected companies', '');
  const box = p2.append('div').attr('class', 'scroll').style('max-height', '230px');
  function table() {
    const list = (picked.length ? pts.filter(p => picked.includes(p.c.ticker)) : pts).slice().sort((p, q) => q.y - p.y);
    p2.select('.sub').text(picked.length ? `${list.length} companies inside the rectangle, sorted by ${Yv.label.toLowerCase()}.` : `Nothing selected yet, showing the top 30 by ${Yv.label.toLowerCase()}.`);
    box.html(''); const tb = box.append('table').attr('class', 't');
    tb.append('tr').html(`<th>Ticker</th><th>Sector</th><th class="num">X</th><th class="num">Y</th>`);
    (picked.length ? list : list.slice(0, 30)).forEach(p => { const tr = tb.append('tr').attr('class', 'row').on('click', () => app.select(p.c.ticker, true));
      tr.append('td').html(`<b>${p.c.ticker}</b> <span class="hint">${p.c.name.slice(0, 20)}</span>`); tr.append('td').html(`<i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${U.sectorColor(p.c.sector)}"></i> ${U.short(p.c.sector)}`);
      tr.append('td').attr('class', 'num').text(X.fmt(p.x)); tr.append('td').attr('class', 'num').text(Yv.fmt(p.y)); });
  }
  table();

  const cors = keys.filter(k => k !== cfg.y).map(k => ({ k, rho: U.spearman(rows.map(A[k].f), rows.map(Yv.f)) })).filter(d => d.rho != null).sort((p, q) => Math.abs(q.rho) - Math.abs(p.rho));
  const p3 = U.panel(right.node(), `What relates to ${Yv.label.toLowerCase()}?`, 'Spearman rank correlation of each attribute with the Y axis. Click a bar to put that attribute on the X axis.');
  const b = U.svgIn(p3, 22 * cors.length + 8), mb = { l: 190, r: 40 };
  const bx = d3.scaleLinear([-1, 1], [mb.l, b.w - mb.r]), by = d3.scaleBand(cors.map(d => d.k), [2, b.h - 4]).padding(.2);
  const g = b.svg.selectAll('g').data(cors).join('g').style('cursor', 'pointer').on('click', (e, d) => { cfg.x = d.k; picked = []; app.update({}); });
  g.append('text').attr('x', mb.l - 6).attr('y', d => by(d.k) + by.bandwidth() / 2 + 4).attr('text-anchor', 'end').attr('font-size', 11).attr('font-weight', d => d.k === cfg.x ? 700 : 400).text(d => A[d.k].label.slice(0, 30));
  g.append('rect').attr('x', d => Math.min(bx(0), bx(d.rho))).attr('width', d => Math.abs(bx(d.rho) - bx(0))).attr('y', d => by(d.k)).attr('height', by.bandwidth()).attr('fill', d => d.rho >= 0 ? '#2166ac' : '#d9482b');
  g.append('text').attr('x', d => d.rho >= 0 ? bx(d.rho) + 4 : bx(d.rho) - 4).attr('text-anchor', d => d.rho >= 0 ? 'start' : 'end').attr('y', d => by(d.k) + by.bandwidth() / 2 + 4).attr('font-size', 10.5).text(d => (d.rho > 0 ? '+' : '') + d.rho.toFixed(2));
  b.svg.append('line').attr('x1', bx(0)).attr('x2', bx(0)).attr('y1', 0).attr('y2', b.h).attr('stroke', '#14213d');
}

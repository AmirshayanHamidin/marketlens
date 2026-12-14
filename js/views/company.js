// View 3, Company Detail: one company against its sector, its peers, and the whole index.
import * as U from '../util.js';
const d3 = window.d3;

export default async function company(el, app) {
  const { D, S } = app, t = S.focus;
  if (!t) { el.innerHTML = '<div class="loading">Select a company from any view or use the search box.</div>'; return; }
  const c = D.byTicker[t];
  const daily = await app.load('daily/' + t);
  if (app.S.view !== 'company' || app.S.focus !== t) return;
  el.innerHTML = '';
  const top = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', '260px minmax(0,1.6fr) minmax(0,1fr)');

  // card
  const card = top.append('div').attr('class', 'panel');
  card.append('div').attr('class', 'bigname').text(t);
  card.append('div').style('margin-bottom', '6px').text(c.name);
  card.append('div').attr('class', 'chip').style('margin-bottom', '10px').html(`<i style="background:${U.sectorColor(c.sector)}"></i>${c.sector}`).on('click', () => app.toggleSector(c.sector));
  const rr = app.retRange(t);
  const kv = [['Sub industry', c.subIndustry], ['Headquarters', `${c.hqCity}, ${c.hqRegion}`], ['Founded', c.founded || 'n/a'], ['Joined index', c.dateAdded],
    ['Last close', '$' + U.num(c.lastClose)], [D.sizeLabel, U.money(c.size)], ['Return, 1 year', U.pct(c.ret1y)], ['Return, 5 years', U.pct(c.ret5y)],
    ['Return in range', U.pct(rr)], ['Growth per year', U.pct(c.cagr)], ['Volatility', U.pct0(c.annVol)], ['Worst drawdown', U.pct(c.maxDrawdown)], ['Beta, 3 years', U.num(c.beta3y)]];
  const dl = card.append('dl').attr('class', 'card-kv');
  kv.forEach(([k, v]) => { dl.append('dt').text(k); dl.append('dd').text(v); });

  // candlesticks
  const n = Math.min(126, daily.dates.length), o = daily.dates.length - n;
  const dd = d3.range(n).map(i => ({ date: U.parseDate(daily.dates[o + i]), ds: daily.dates[o + i], o: daily.o[o + i], h: daily.h[o + i], l: daily.l[o + i], c: daily.c[o + i], v: daily.v[o + i] }));
  const p1 = U.panel(top.node(), `${t}, last six months`, `Daily candlesticks and volume. The line is the ${c.sector} sector index, rebased to the first close.`);
  const a = U.svgIn(p1, 330), m = { l: 48, r: 8, t: 6, b: 22 }, volH = 60;
  const x = d3.scaleBand(dd.map(d => d.ds), [m.l, a.w - m.r]).padding(.25);
  const mIdx = new Map(D.market.dates.map((d, i) => [d, i])), sec = D.market.sectors[c.sector];
  const s0 = sec[mIdx.get(dd[0].ds)], secLine = dd.map(d => ({ ds: d.ds, v: dd[0].c * sec[mIdx.get(d.ds)] / s0 }));
  const y = d3.scaleLinear([Math.min(d3.min(dd, d => d.l), d3.min(secLine, d => d.v)), Math.max(d3.max(dd, d => d.h), d3.max(secLine, d => d.v))], [a.h - m.b - volH - 8, m.t]).nice();
  const yv = d3.scaleLinear([0, d3.max(dd, d => d.v)], [a.h - m.b, a.h - m.b - volH]);
  a.svg.append('g').attr('class', 'axis gridl').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5, '$,.0f').tickSize(-(a.w - m.l - m.r)));
  const firstOfMonth = dd.filter((d, i) => i === 0 || d.date.getMonth() !== dd[i - 1].date.getMonth()).map(d => d.ds);
  a.svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${a.h - m.b})`).call(d3.axisBottom(x).tickValues(firstOfMonth).tickFormat(d => d3.timeFormat('%b')(U.parseDate(d))).tickSizeOuter(0));
  const up = d => d.c >= d.o, col = d => up(d) ? '#2166ac' : '#d9482b';
  const g = a.svg.selectAll('g.cd').data(dd).join('g').attr('class', 'cd')
    .on('mousemove', (e, d) => U.tip(e, `<b>${U.fmtDate(d.date)}</b><br>Open $${d.o} High $${d.h}<br>Low $${d.l} Close $${d.c}<br>${up(d) ? 'Up' : 'Down'} ${U.pct(d.c / d.o - 1)} on the day<br>Volume ${d3.format(',')(d.v)}`)).on('mouseleave', U.untip);
  g.append('rect').attr('x', d => x(d.ds)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', a.h - m.b - m.t).attr('fill', 'transparent');
  g.append('line').attr('x1', d => x(d.ds) + x.bandwidth() / 2).attr('x2', d => x(d.ds) + x.bandwidth() / 2).attr('y1', d => y(d.h)).attr('y2', d => y(d.l)).attr('stroke', col);
  g.append('rect').attr('x', d => x(d.ds)).attr('width', x.bandwidth()).attr('y', d => y(Math.max(d.o, d.c))).attr('height', d => Math.max(1, Math.abs(y(d.o) - y(d.c)))).attr('fill', d => up(d) ? '#fff' : col(d)).attr('stroke', col);
  g.append('rect').attr('x', d => x(d.ds)).attr('width', x.bandwidth()).attr('y', d => yv(d.v)).attr('height', d => a.h - m.b - yv(d.v)).attr('fill', col).attr('opacity', .45);
  a.svg.append('path').attr('d', d3.line().x(d => x(d.ds) + x.bandwidth() / 2).y(d => y(d.v))(secLine)).attr('fill', 'none').attr('stroke', U.sectorColor(c.sector)).attr('stroke-width', 2).attr('stroke-dasharray', '5,3');
  a.svg.append('text').attr('x', a.w - m.r - 4).attr('y', m.t + 10).attr('text-anchor', 'end').attr('font-size', 10.5).attr('class', 'muted').text('hollow blue = up day, filled red = down day, dashed = sector');

  // peers and histogram
  const right = top.append('div').attr('class', 'grid');
  const peers = D.companies.filter(p => p.subIndustry === c.subIndustry && p.ticker !== t).sort((p, q) => q.size - p.size).slice(0, 7);
  const pool = peers.length ? peers : D.companies.filter(p => p.sector === c.sector && p.ticker !== t).sort((p, q) => q.size - p.size).slice(0, 7);
  const p2 = U.panel(right.node(), 'Peers', peers.length ? `Same sub industry: ${c.subIndustry}` : `No sub industry peers, showing the largest in ${c.sector}`);
  const tb = p2.append('table').attr('class', 't');
  tb.append('tr').html('<th>Ticker</th><th>One year price</th><th class="num">1 year</th><th class="num">In range</th>');
  const W = D.weekly.close, last = D.wDates.length;
  [c, ...pool].forEach(p => {
    const tr = tb.append('tr').attr('class', 'row').on('click', () => app.select(p.ticker, true));
    tr.append('td').html(`<b>${p.ticker}</b> <span class="hint">${p.name.slice(0, 18)}</span>`).style('font-weight', p === c ? 700 : 400);
    const vals = W[p.ticker].slice(last - 53).filter(v => v != null);
    const sv = tr.append('td').append('svg').attr('width', 90).attr('height', 18);
    if (vals.length > 2) sv.append('path').attr('d', d3.line().x((d, i) => 2 + i * 86 / (vals.length - 1)).y(d => 16 - 14 * (d - d3.min(vals)) / ((d3.max(vals) - d3.min(vals)) || 1))(vals))
      .attr('fill', 'none').attr('stroke', p === c ? '#14213d' : '#8b96a8').attr('stroke-width', p === c ? 1.8 : 1.2);
    tr.append('td').attr('class', 'num ' + U.cls(p.ret1y)).text(U.pct(p.ret1y, 0));
    const pr = app.retRange(p.ticker); tr.append('td').attr('class', 'num ' + U.cls(pr)).text(U.pct(pr, 0));
  });

  const p3 = U.panel(right.node(), 'Where it ranks', `One year return of all ${D.companies.length} companies. The dark bar holds ${t}.`);
  const h = U.svgIn(p3, 120), mh = { l: 8, r: 8, t: 6, b: 20 };
  const vals = D.companies.map(d => d.ret1y).filter(v => v != null);
  const hx = d3.scaleLinear([-0.8, 1.6], [mh.l, h.w - mh.r]).clamp(true);
  const bins = d3.bin().domain(hx.domain()).thresholds(36)(vals.map(v => Math.max(-0.8, Math.min(1.599, v))));
  const hy = d3.scaleLinear([0, d3.max(bins, d => d.length)], [h.h - mh.b, mh.t]);
  const mine = Math.max(-0.8, Math.min(1.599, c.ret1y ?? 0));
  h.svg.selectAll('rect').data(bins).join('rect').attr('x', d => hx(d.x0) + .5).attr('width', d => Math.max(0, hx(d.x1) - hx(d.x0) - 1)).attr('y', d => hy(d.length)).attr('height', d => hy(0) - hy(d.length))
    .attr('fill', d => c.ret1y != null && mine >= d.x0 && mine < d.x1 ? '#14213d' : '#b9c4d6')
    .on('mousemove', (e, d) => U.tip(e, `${d.length} companies returned ${U.pct(d.x0, 0)} to ${U.pct(d.x1, 0)}`)).on('mouseleave', U.untip);
  h.svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${h.h - mh.b})`).call(d3.axisBottom(hx).ticks(6, '+.0%').tickSizeOuter(0));
  const rank = c.ret1y == null ? null : vals.filter(v => v > c.ret1y).length + 1;
  p3.append('div').attr('class', 'hint').text(rank ? `${t} returned ${U.pct(c.ret1y)}, rank ${rank} of ${vals.length}.` : 'No one year return yet.');

  // long run
  const wc = W[t], pts = D.wDates.map((d, i) => ({ d, v: wc[i] })).filter(p => p.v != null);
  let peak = -Infinity; pts.forEach(p => { peak = Math.max(peak, p.v); p.dd = p.v / peak - 1; });
  const p4 = U.panel(el, `${t} since ${pts[0].d.getFullYear()}`, 'Weekly close on a log scale with the drawdown from the previous peak below, on a shared time axis. The shaded band is the global time range.');
  const L = U.svgIn(p4, 260), ml = { l: 48, r: 10, t: 6, b: 22 }, split = 165;
  const lx = d3.scaleTime([D.wDates[0], D.wDates.at(-1)], [ml.l, L.w - ml.r]);
  const ly = d3.scaleLog(d3.extent(pts, p => p.v), [split, ml.t]).nice();
  const ld = d3.scaleLinear([d3.min(pts, p => p.dd), 0], [L.h - ml.b, split + 12]);
  L.svg.append('rect').attr('x', lx(D.wDates[S.range[0]])).attr('width', lx(D.wDates[S.range[1]]) - lx(D.wDates[S.range[0]])).attr('y', ml.t).attr('height', L.h - ml.b - ml.t).attr('fill', '#2f6fed').attr('opacity', .08);
  L.svg.append('g').attr('class', 'axis gridl').attr('transform', `translate(${ml.l},0)`).call(d3.axisLeft(ly).ticks(4).tickFormat(d => '$' + d3.format(',.4~g')(d)).tickSize(-(L.w - ml.l - ml.r)));
  L.svg.append('g').attr('class', 'axis').attr('transform', `translate(${ml.l},0)`).call(d3.axisLeft(ld).ticks(3, '.0%'));
  L.svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${L.h - ml.b})`).call(d3.axisBottom(lx).ticks(d3.timeYear.every(1)).tickSizeOuter(0));
  L.svg.append('path').attr('d', d3.line().x(p => lx(p.d)).y(p => ly(p.v))(pts)).attr('fill', 'none').attr('stroke', '#14213d').attr('stroke-width', 1.5);
  L.svg.append('path').attr('d', d3.area().x(p => lx(p.d)).y0(ld(0)).y1(p => ld(p.dd))(pts)).attr('fill', '#d9482b').attr('opacity', .55);
  const rule = L.svg.append('line').attr('y1', ml.t).attr('y2', L.h - ml.b).attr('stroke', '#14213d').attr('opacity', 0);
  L.svg.append('rect').attr('x', ml.l).attr('y', ml.t).attr('width', L.w - ml.l - ml.r).attr('height', L.h - ml.b - ml.t).attr('fill', 'transparent')
    .on('mousemove', e => { const d0 = lx.invert(d3.pointer(e)[0]); const i = Math.min(pts.length - 1, d3.bisector(p => p.d).left(pts, d0)); const p = pts[i];
      rule.attr('x1', lx(p.d)).attr('x2', lx(p.d)).attr('opacity', .5); U.tip(e, `<b>${U.fmtDate(p.d)}</b><br>Close $${p.v}<br>Drawdown ${U.pct(p.dd)}`); })
    .on('mouseleave', () => { rule.attr('opacity', 0); U.untip(); });
}

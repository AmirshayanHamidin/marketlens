// View 1, Market Overview: treemap by year, sector share over time, sector leaderboard.
import * as U from '../util.js';
const d3 = window.d3;
let timer = null;

export default function overview(el, app) {
  const { D, S } = app, Y = D.yearly, year = S.year;
  const grid = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', 'minmax(0,1.9fr) minmax(0,1fr)');
  const left = U.panel(grid.node(), `All ${D.companies.length} companies in ${year}`,
    `Area is ${D.sizeLabel.toLowerCase()}, color is the return in ${year}. Click a company to open its detail view.`);
  const ctl = left.append('div').attr('class', 'controls');
  const play = ctl.append('button').text(timer ? 'Pause' : 'Play').on('click', () => {
    if (timer) { clearInterval(timer); timer = null; play.text('Play'); return; }
    if (app.S.year >= Y.years.at(-1)) app.S.year = Y.years[0] - 1;
    timer = setInterval(() => {
      if (app.S.view !== 'overview' || app.S.year >= Y.years.at(-1)) { clearInterval(timer); timer = null; app.update({}); return; }
      app.update({ year: app.S.year + 1 });
    }, 900);
    app.update({ year: app.S.year + 1 });
  });
  ctl.append('span').text(Y.years[0]);
  ctl.append('input').attr('type', 'range').attr('min', Y.years[0]).attr('max', Y.years.at(-1)).attr('value', year).style('flex', '1')
    .on('input', function () { app.update({ year: +this.value }); });
  ctl.append('span').text(Y.years.at(-1));
  const lg = ctl.append('span').attr('class', 'legend');
  lg.append('span').text('−50%');
  lg.append('span').attr('class', 'bar').style('background', 'linear-gradient(90deg,#d9482b,#f1efea,#2166ac)');
  lg.append('span').text('+50% return');

  // treemap
  const { svg, w, h } = U.svgIn(left, 520);
  const rows = Object.entries(Y.byYear[year]).map(([t, v]) => ({ t, size: v[0], ret: v[1], c: D.byTicker[t] }));
  const root = d3.hierarchy({ children: d3.groups(rows, d => d.c.sector).map(([k, v]) => ({ sector: k, children: v })) })
    .sum(d => d.size || 0).sort((a, b) => b.value - a.value);
  d3.treemap().size([w, h]).paddingTop(15).paddingInner(1).paddingOuter(1).round(true)(root);
  const sg = svg.selectAll('g.sec').data(root.children).join('g').attr('class', 'sec').attr('data-sec', d => d.data.sector)
    .attr('opacity', d => app.active(d.data.sector) ? 1 : .25);
  sg.append('rect').attr('x', d => d.x0).attr('y', d => d.y0).attr('width', d => d.x1 - d.x0).attr('height', d => d.y1 - d.y0)
    .attr('fill', '#fff').attr('stroke', d => U.sectorColor(d.data.sector)).attr('stroke-width', 1.5);
  sg.append('text').attr('x', d => d.x0 + 4).attr('y', d => d.y0 + 11).attr('font-size', 10.5).attr('font-weight', 600)
    .attr('fill', d => U.sectorColor(d.data.sector)).style('cursor', 'pointer')
    .text(d => (d.x1 - d.x0) > 70 ? `${U.short(d.data.sector)} ${U.pct0(d.value / root.value, 0)}` : '')
    .on('click', (e, d) => app.toggleSector(d.data.sector));
  const cell = sg.selectAll('g.cell').data(d => d.leaves()).join('g').attr('class', 'cell').attr('transform', d => `translate(${d.x0},${d.y0})`).style('cursor', 'pointer')
    .on('mousemove', (e, d) => U.tip(e, `<b>${d.data.t}</b> ${d.data.c.name}<br>${d.data.c.sector}<br>${D.sizeLabel}: ${U.money(d.data.size)}<br>Return in ${year}: ${U.pct(d.data.ret)}`))
    .on('mouseenter', (e, d) => U.hoverSector(el, d.data.c.sector)).on('mouseleave', () => { U.untip(); U.hoverSector(el, null); })
    .on('click', (e, d) => app.select(d.data.t, true));
  cell.append('rect').attr('width', d => Math.max(0, d.x1 - d.x0)).attr('height', d => Math.max(0, d.y1 - d.y0))
    .attr('fill', d => d.data.ret == null ? '#ddd' : U.retColor(d.data.ret))
    .attr('stroke', d => S.tickers.includes(d.data.t) ? '#111' : 'none').attr('stroke-width', 2);
  cell.filter(d => d.x1 - d.x0 > 34 && d.y1 - d.y0 > 16).append('text').attr('x', 3).attr('y', 11).attr('font-size', 10)
    .attr('fill', d => Math.abs(d.data.ret || 0) > .3 ? '#fff' : '#14213d').text(d => d.data.t);
  cell.filter(d => d.x1 - d.x0 > 44 && d.y1 - d.y0 > 30).append('text').attr('x', 3).attr('y', 22).attr('font-size', 9)
    .attr('fill', d => Math.abs(d.data.ret || 0) > .3 ? '#fff' : '#5b6779').text(d => U.pct(d.data.ret, 0));

  const right = grid.append('div').attr('class', 'grid');
  // stacked area of sector share
  const p2 = U.panel(right.node(), `Sector share of total ${D.sizeLabel.toLowerCase()}`, 'Each band is one sector. The line marks the selected year. Click a band to filter.');
  const a = U.svgIn(p2, 250), m = { l: 34, r: 8, t: 6, b: 20 };
  const byYear = d3.groups(Y.composition, d => d.year).map(([yr, v]) => Object.assign({ year: yr }, Object.fromEntries(v.map(r => [r.sector, r.share]))));
  const stack = d3.stack().keys(D.sectors)(byYear);
  const x = d3.scaleLinear(d3.extent(Y.years), [m.l, a.w - m.r]), y = d3.scaleLinear([0, 1], [a.h - m.b, m.t]);
  U.axes(a.svg, x, y, a.w, a.h, m, { xFmt: 'd', yFmt: '.0%', xTicks: 8 });
  a.svg.selectAll('path.band').data(stack).join('path').attr('class', 'band').attr('data-sec', d => d.key)
    .attr('d', d3.area().x(d => x(d.data.year)).y0(d => y(d[0])).y1(d => y(d[1])))
    .attr('fill', d => U.sectorColor(d.key)).attr('fill-opacity', d => app.active(d.key) ? .85 : .2).style('cursor', 'pointer')
    .on('mousemove', (e, d) => { const yr = Math.round(x.invert(d3.pointer(e)[0])); const r = Y.composition.find(c => c.year === yr && c.sector === d.key);
      U.tip(e, `<b>${d.key}</b><br>${yr}: ${r ? U.pct0(r.share) : 'n/a'} of the total<br>${r ? r.companies : 0} companies`); U.hoverSector(el, d.key); })
    .on('mouseleave', () => { U.untip(); U.hoverSector(el, null); }).on('click', (e, d) => app.toggleSector(d.key));
  a.svg.append('line').attr('x1', x(year)).attr('x2', x(year)).attr('y1', m.t).attr('y2', a.h - m.b).attr('stroke', '#111').attr('stroke-dasharray', '3,2');

  // leaderboard
  const p3 = U.panel(right.node(), `Sector leaderboard, ${year}`, 'Average company return in each sector for the selected year.');
  const b = U.svgIn(p3, 250), mb = { l: 128, r: 46, t: 2, b: 4 };
  const lead = Y.composition.filter(c => c.year === year && c.ret != null).sort((p, q) => q.ret - p.ret);
  const ext = d3.extent(lead, d => d.ret);
  const bx = d3.scaleLinear([Math.min(0, ext[0]), Math.max(0, ext[1])], [mb.l, b.w - mb.r]).nice();
  const by = d3.scaleBand(lead.map(d => d.sector), [mb.t, b.h - mb.b]).padding(.2);
  const row = b.svg.selectAll('g').data(lead).join('g').attr('data-sec', d => d.sector).attr('opacity', d => app.active(d.sector) ? 1 : .3).style('cursor', 'pointer')
    .on('mouseenter', (e, d) => U.hoverSector(el, d.sector)).on('mouseleave', () => U.hoverSector(el, null)).on('click', (e, d) => app.toggleSector(d.sector));
  row.append('text').attr('x', mb.l - 6).attr('y', d => by(d.sector) + by.bandwidth() / 2 + 4).attr('text-anchor', 'end').attr('font-size', 11).text(d => U.short(d.sector));
  row.append('rect').attr('x', d => Math.min(bx(0), bx(d.ret))).attr('y', d => by(d.sector)).attr('width', d => Math.abs(bx(d.ret) - bx(0))).attr('height', by.bandwidth()).attr('fill', d => U.sectorColor(d.sector));
  row.append('text').attr('x', d => d.ret >= 0 ? bx(d.ret) + 4 : bx(0) + 4).attr('y', d => by(d.sector) + by.bandwidth() / 2 + 4).attr('font-size', 11).text(d => U.pct(d.ret));
  b.svg.append('line').attr('x1', bx(0)).attr('x2', bx(0)).attr('y1', 0).attr('y2', b.h).attr('stroke', '#14213d');
}
